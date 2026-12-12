/**
 * MONIX GRANDMASTER CHESS — REACT AUTH HOOK & GLOBAL STORE
 * Seamless reactive binding between Firebase Auth session, Firestore profile,
 * and MONIX desktop components.
 */

import { create } from "zustand";
import type { User } from "firebase/auth";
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
  error: AuthErrorInfo | null;
  isConfigured: boolean;
  initialized: boolean;

  // Actions
  initialize: () => () => void;
  signIn: () => Promise<void>;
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
let isInitializingOrActive = false;

export const useChessAuthStore = create<ChessAuthState>((set, get) => ({
  user: null,
  profile: null,
  privateAccount: null,
  authState: "unauthenticated",
  error: null,
  isConfigured: false,
  initialized: false,

  initialize: () => {
    const { isConfigured } = getChessFirebase();
    set({ isConfigured });

    // Idempotent: if OS-level subscription is already active, do NOT tear down or reset authState
    if (isInitializingOrActive && activeSubscriptionCleanup) {
      return () => {};
    }

    if (!isConfigured) {
      set({
        authState: "unauthenticated",
        initialized: true,
      });
      return () => {};
    }

    isInitializingOrActive = true;
    if (!get().initialized) {
      set({ authState: "authenticating" });
    }

    activeSubscriptionCleanup = ChessAuthService.subscribe((data) => {
      set({
        user: data.user,
        profile: data.profile,
        privateAccount: data.privateAccount,
        authState: data.state,
        error: data.error,
        initialized: true,
      });
    });

    return () => {
      isInitializingOrActive = false;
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
      const { user, profile, privateAccount, redirected } =
        await ChessAuthService.signInWithGoogle();
      if (redirected || !user) {
        return;
      }
      set({
        user,
        profile,
        privateAccount,
        authState: "authenticated",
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

  signOut: async () => {
    try {
      await ChessAuthService.signOut();
      set({
        user: null,
        profile: null,
        privateAccount: null,
        authState: "unauthenticated",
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
      authState: u ? "authenticated" : "unauthenticated",
    });
  },

  setFallbackUserForDev: async (mockUser: User) => {
    set({ authState: "authenticating", user: mockUser });
    const { profile, privateAccount } = await PlayerProfileService.getOrCreateProfile(mockUser, null);
    set({
      user: mockUser,
      profile,
      privateAccount,
      authState: "authenticated",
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
