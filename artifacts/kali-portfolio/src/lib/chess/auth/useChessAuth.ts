/**
 * MONIX GRANDMASTER CHESS — REACT AUTH HOOK & GLOBAL STORE
 * Seamless reactive binding between Firebase Auth session, Firestore profile,
 * and MONIX desktop components.
 */

import { create } from "zustand";
import type { ConfirmationResult, User } from "firebase/auth";
import { getChessFirebase } from "../firebase";
import { ChessAuthService } from "./chessAuthService";
import { PlayerProfileService } from "./playerProfileService";
import {
  AuthErrorInfo,
  AuthState,
  ChessPlayerProfile,
  ChessPrivateAccount,
  ChessUserPreferences,
} from "./types";

interface ChessAuthState {
  user: User | null;
  profile: ChessPlayerProfile | null;
  privateAccount: ChessPrivateAccount | null;
  authState: AuthState;
  isPhoneVerified: boolean;
  phoneNumber: string | null;
  error: AuthErrorInfo | null;
  isConfigured: boolean;
  initialized: boolean;

  // Actions
  initialize: () => () => void;
  signIn: () => Promise<void>;
  reauthenticateGoogle: () => Promise<void>;
  completePhoneVerification: (confirmationResult: ConfirmationResult, otpCode: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (updates: {
    displayName?: string;
    customAvatarUrl?: string | null;
    bio?: string;
    preferences?: Partial<ChessUserPreferences>;
  }) => Promise<void>;
  changeUsername: (newUsername: string) => Promise<{ success: boolean; error?: string }>;
  clearError: () => void;
  setFallbackUserForDev: (mockUser: User) => Promise<void>;
}

let activeSubscriptionCleanup: (() => void) | null = null;

export const useChessAuthStore = create<ChessAuthState>((set, get) => ({
  user: null,
  profile: null,
  privateAccount: null,
  authState: "unauthenticated",
  isPhoneVerified: false,
  phoneNumber: null,
  error: null,
  isConfigured: false,
  initialized: false,

  initialize: () => {
    const { isConfigured } = getChessFirebase();
    set({ isConfigured });

    if (activeSubscriptionCleanup) {
      activeSubscriptionCleanup();
      activeSubscriptionCleanup = null;
    }

    if (!isConfigured) {
      set({
        authState: "unauthenticated",
        initialized: true,
      });
      return () => {};
    }

    set({ authState: "authenticating" });

    activeSubscriptionCleanup = ChessAuthService.subscribe((data) => {
      set({
        user: data.user,
        profile: data.profile,
        privateAccount: data.privateAccount,
        authState: data.state,
        isPhoneVerified: Boolean(data.user?.phoneNumber),
        phoneNumber: data.user?.phoneNumber ?? null,
        error: data.error,
        initialized: true,
      });
    });

    return () => {
      if (activeSubscriptionCleanup) {
        activeSubscriptionCleanup();
        activeSubscriptionCleanup = null;
      }
    };
  },

  signIn: async () => {
    const { isConfigured } = getChessFirebase();
    if (!isConfigured) {
      set({
        authState: "error",
        error: {
          code: "auth/not-configured",
          message:
            "Firebase is not configured with public credentials. Please set VITE_FIREBASE_API_KEY and VITE_FIREBASE_APP_ID.",
          recoverable: true,
        },
      });
      return;
    }

    set({ authState: "authenticating", error: null });

    try {
      const { user, profile, privateAccount, redirected, phoneVerificationRequired } =
        await ChessAuthService.signInWithGoogle();
      if (redirected || !user) {
        return;
      }
      if (phoneVerificationRequired || !user.phoneNumber) {
        set({
          user,
          profile: null,
          privateAccount: null,
          authState: "phone_verification_required",
          isPhoneVerified: false,
          phoneNumber: null,
          error: null,
        });
        return;
      }
      set({
        user,
        profile,
        privateAccount,
        authState: "authenticated",
        isPhoneVerified: true,
        phoneNumber: user.phoneNumber,
        error: null,
      });
    } catch (err) {
      const authError = err as AuthErrorInfo;
      set({
        authState: "error",
        error: authError,
      });
    }
  },

  reauthenticateGoogle: async () => {
    set({ error: null });
    try {
      const user = await ChessAuthService.reauthenticateWithGoogle();
      set({ user });
    } catch (err) {
      set({ error: err as AuthErrorInfo });
      throw err;
    }
  },

  completePhoneVerification: async (confirmationResult: ConfirmationResult, otpCode: string) => {
    set({ authState: "authenticating", error: null });
    try {
      const { user, profile, privateAccount } = await ChessAuthService.verifyAndLinkPhoneOtp(
        confirmationResult,
        otpCode
      );
      set({
        user,
        profile,
        privateAccount,
        authState: "authenticated",
        isPhoneVerified: Boolean(user.phoneNumber),
        phoneNumber: user.phoneNumber ?? null,
        error: null,
      });
    } catch (err) {
      const authError = err as AuthErrorInfo;
      set({
        authState: "phone_verification_required",
        error: authError,
      });
      throw authError;
    }
  },

  signOut: async () => {
    try {
      await ChessAuthService.signOut();
      set({
        user: null,
        profile: null,
        privateAccount: null,
        authState: "unauthenticated",
        isPhoneVerified: false,
        phoneNumber: null,
        error: null,
      });
    } catch (err) {
      console.error("[useChessAuth] Sign-out error:", err);
    }
  },

  updateProfile: async (updates) => {
    const { user, profile } = get();
    if (!user || !profile) {
      throw new Error("Must be authenticated to update profile.");
    }

    try {
      const updated = await PlayerProfileService.updatePublicProfile(user.uid, updates);
      set({ profile: updated });
    } catch (err) {
      console.error("[useChessAuth] Update profile error:", err);
      throw err;
    }
  },

  changeUsername: async (newUsername: string) => {
    const { user, profile } = get();
    if (!user || !profile) {
      return { success: false, error: "Must be authenticated to change username." };
    }

    const result = await PlayerProfileService.changeUsername(user, newUsername);
    if (result.success && result.newUsername) {
      set({
        profile: {
          ...profile,
          username: result.newUsername,
          updatedAt: Date.now(),
        },
      });
    }
    return result;
  },

  clearError: () => {
    const u = get().user;
    set({
      error: null,
      authState: u ? (u.phoneNumber ? "authenticated" : "phone_verification_required") : "unauthenticated",
    });
  },

  setFallbackUserForDev: async (mockUser: User) => {
    set({ authState: "authenticating", user: mockUser });
    const { profile, privateAccount } = await PlayerProfileService.getOrCreateProfile(mockUser, null);
    const verified = Boolean(mockUser.phoneNumber);
    set({
      user: mockUser,
      profile,
      privateAccount,
      authState: verified ? "authenticated" : "phone_verification_required",
      isPhoneVerified: verified,
      phoneNumber: mockUser.phoneNumber ?? null,
      error: null,
      initialized: true,
    });
  },
}));

export function useChessAuth() {
  const store = useChessAuthStore();
  return store;
}

export const useMonixAuth = useChessAuth;
