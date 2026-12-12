/**
 * MONIX GRANDMASTER CHESS — FIREBASE AUTHENTICATION SERVICE
 * Manages Google Sign-In, session restoration, local persistence, token refresh,
 * cancellation handling, recoverable error states, and clean sign-out.
 */

import {
  GoogleAuthProvider,
  RecaptchaVerifier,
  linkWithPhoneNumber,
  reauthenticateWithPopup,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  onIdTokenChanged,
  browserLocalPersistence,
  setPersistence,
  type Auth,
  type ConfirmationResult,
  type User,
} from "firebase/auth";

export interface CountryDialCode {
  code: string;
  dial: string;
  name: string;
  flag: string;
}

export const COUNTRY_CODES: CountryDialCode[] = [
  { code: "IN", dial: "+91", name: "India", flag: "IN" },
  { code: "US", dial: "+1", name: "United States", flag: "US" },
  { code: "GB", dial: "+44", name: "United Kingdom", flag: "GB" },
  { code: "AU", dial: "+61", name: "Australia", flag: "AU" },
  { code: "SG", dial: "+65", name: "Singapore", flag: "SG" },
  { code: "AE", dial: "+971", name: "UAE", flag: "AE" },
  { code: "DE", dial: "+49", name: "Germany", flag: "DE" },
  { code: "FR", dial: "+33", name: "France", flag: "FR" },
  { code: "JP", dial: "+81", name: "Japan", flag: "JP" },
  { code: "CA", dial: "+1", name: "Canada", flag: "CA" },
];

export function formatE164Phone(dialCode: string, nationalNumber: string): string | null {
  const cleanDial = dialCode.trim().startsWith("+")
    ? "+" + dialCode.replace(/\D/g, "")
    : "+" + dialCode.replace(/\D/g, "");
  const cleanDigits = nationalNumber.replace(/\D/g, "").replace(/^0+/, "");
  const full = `${cleanDial}${cleanDigits}`;
  return /^\+[1-9]\d{6,14}$/.test(full) ? full : null;
}
import { getChessFirebase } from "../firebase";
import { PlayerProfileService } from "./playerProfileService";
import {
  AuthErrorInfo,
  AuthState,
  ChessPlayerProfile,
  ChessPrivateAccount,
} from "./types";

/**
 * Translates Firebase Auth error codes into clear, actionable messages.
 */
export function mapFirebaseAuthError(error: unknown): AuthErrorInfo {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = String((error as { code: unknown }).code);
    switch (code) {
      case "auth/popup-closed-by-user":
        return {
          code,
          message: "Sign-in popup was closed before completing authentication.",
          recoverable: true,
          rawError: error,
        };
      case "auth/popup-blocked":
        return {
          code,
          message: "Sign-in popup was blocked by your browser. Please allow popups for MONIX OS.",
          recoverable: true,
          rawError: error,
        };
      case "auth/cancelled-popup-request":
        return {
          code,
          message: "Another sign-in request was already in progress.",
          recoverable: true,
          rawError: error,
        };
      case "auth/network-request-failed":
        return {
          code,
          message: "Network connection failed. Please check your internet connection.",
          recoverable: true,
          rawError: error,
        };
      case "auth/unauthorized-domain":
        return {
          code,
          message:
            "This domain is not authorized for OAuth in the Firebase Console. Please add it to Authorized Domains.",
          recoverable: false,
          rawError: error,
        };
      case "auth/operation-not-allowed":
        return {
          code,
          message: "Phone sign-in is not enabled in Firebase Console (Sign-in method → Phone).",
          recoverable: false,
          rawError: error,
        };
      case "auth/billing-not-enabled":
        return {
          code,
          message: "SMS delivery requires Firebase Blaze billing or a Console test phone number.",
          recoverable: false,
          rawError: error,
        };
      case "auth/invalid-phone-number":
      case "auth/missing-phone-number":
        return {
          code,
          message: "Please enter a valid mobile number.",
          recoverable: true,
          rawError: error,
        };
      case "auth/invalid-verification-code":
        return {
          code,
          message: "Invalid OTP code. Please try again.",
          recoverable: true,
          rawError: error,
        };
      case "auth/code-expired":
        return {
          code,
          message: "OTP expired. Please request a new code.",
          recoverable: true,
          rawError: error,
        };
      case "auth/too-many-requests":
      case "auth/quota-exceeded":
        return {
          code,
          message: "Too many attempts. Please wait before trying again.",
          recoverable: true,
          rawError: error,
        };
      case "auth/captcha-check-failed":
        return {
          code,
          message: "Verification check failed. Please retry.",
          recoverable: true,
          rawError: error,
        };
      case "auth/credential-already-in-use":
        return {
          code,
          message: "This mobile number is already linked to another account.",
          recoverable: true,
          rawError: error,
        };
      case "auth/provider-already-linked":
        return {
          code,
          message: "A mobile number is already linked to this Google account.",
          recoverable: true,
          rawError: error,
        };
      case "auth/requires-recent-login":
        return {
          code,
          message: "Please re-authenticate with Google before linking your mobile number.",
          recoverable: true,
          rawError: error,
        };
      case "auth/user-disabled":
        return {
          code,
          message: "This account has been disabled by an administrator.",
          recoverable: false,
          rawError: error,
        };
      case "auth/account-exists-with-different-credential":
        return {
          code,
          message: "An account already exists with the same email using a different sign-in provider.",
          recoverable: true,
          rawError: error,
        };
      case "auth/invalid-api-key":
      case "auth/app-not-authorized":
        return {
          code,
          message: "Firebase API key or app configuration is invalid for this project.",
          recoverable: false,
          rawError: error,
        };
      case "auth/redirect-cancelled-by-user":
        return {
          code,
          message: "Google Sign-In redirect was cancelled before completion.",
          recoverable: true,
          rawError: error,
        };
      case "auth/redirect-operation-pending":
        return {
          code,
          message: "A Google Sign-In redirect is already in progress.",
          recoverable: true,
          rawError: error,
        };
      case "auth/not-configured":
        return {
          code,
          message:
            "Firebase is not configured. Please provide VITE_FIREBASE_API_KEY and VITE_FIREBASE_APP_ID.",
          recoverable: true,
          rawError: error,
        };
      default:
        return {
          code,
          message: (error as unknown as Error).message || "An unexpected authentication error occurred.",
          recoverable: true,
          rawError: error,
        };
    }
  }

  const msg = error instanceof Error ? error.message : String(error);
  return {
    code: "auth/unknown",
    message: msg || "Authentication failed.",
    recoverable: true,
    rawError: error,
  };
}

export interface AuthSessionData {
  user: User | null;
  profile: ChessPlayerProfile | null;
  privateAccount: ChessPrivateAccount | null;
  state: AuthState;
  error: AuthErrorInfo | null;
}

export class ChessAuthService {
  private static persistenceConfigured = false;
  private static activePresenceUid: string | null = null;
  private static cachedRecaptcha: RecaptchaVerifier | null = null;
  private static cachedRecaptchaContainer: string | HTMLElement | null = null;

  /**
   * Configures browserLocalPersistence so sign-in state survives browser reloads,
   * closing windows, and returning to MONIX Web OS.
   */
  static async configurePersistence(auth: Auth): Promise<void> {
    if (this.persistenceConfigured) return;
    try {
      await setPersistence(auth, browserLocalPersistence);
      this.persistenceConfigured = true;
    } catch (err) {
      console.warn("[ChessAuth] Failed to set browser local persistence:", err);
    }
  }

  /**
   * Performs genuine Google Sign-In with popup, with redirect fallback if popup is blocked.
   * Handles cancellation, blocked popups, and restores or creates the player's profile.
   */
  static async signInWithGoogle(): Promise<{
    user: User | null;
    profile: ChessPlayerProfile | null;
    privateAccount: ChessPrivateAccount | null;
    redirected?: boolean;
    phoneVerificationRequired?: boolean;
  }> {
    const { auth, isConfigured } = getChessFirebase();

    if (!auth || !isConfigured) {
      throw new Error(
        "Firebase Authentication is not configured. Please supply VITE_FIREBASE_API_KEY and VITE_FIREBASE_APP_ID."
      );
    }

    await this.configurePersistence(auth);

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });

    try {
      const credential = await signInWithPopup(auth, provider);
      const user = credential.user;

      if (!user.phoneNumber) {
        return {
          user,
          profile: null,
          privateAccount: null,
          phoneVerificationRequired: true,
        };
      }

      this.activePresenceUid = user.uid;

      // Recover or initialize persistent profile without corrupting existing stats
      const { profile, privateAccount } = await PlayerProfileService.getOrCreateProfile(user);

      return { user, profile, privateAccount, phoneVerificationRequired: false };
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "";
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        try {
          await signInWithRedirect(auth, provider);
          return { user: null, profile: null, privateAccount: null, redirected: true };
        } catch (redirectErr) {
          throw mapFirebaseAuthError(redirectErr);
        }
      }
      const mapped = mapFirebaseAuthError(err);
      throw mapped;
    }
  }

  static async reauthenticateWithGoogle(): Promise<User> {
    const { auth, isConfigured } = getChessFirebase();
    if (!auth || !isConfigured || !auth.currentUser) {
      throw mapFirebaseAuthError({ code: "auth/not-configured" });
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      const res = await reauthenticateWithPopup(auth.currentUser, provider);
      return res.user;
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  }

  static clearRecaptchaVerifier(): void {
    if (this.cachedRecaptcha) {
      try {
        this.cachedRecaptcha.clear();
      } catch {}
      this.cachedRecaptcha = null;
      this.cachedRecaptchaContainer = null;
    }
  }

  static createRecaptchaVerifier(containerOrId: string | HTMLElement): RecaptchaVerifier {
    const { auth, isConfigured } = getChessFirebase();
    if (!auth || !isConfigured) {
      throw mapFirebaseAuthError({ code: "auth/not-configured" });
    }
    if (this.cachedRecaptcha && this.cachedRecaptchaContainer === containerOrId) {
      return this.cachedRecaptcha;
    }
    this.clearRecaptchaVerifier();
    const verifier = new RecaptchaVerifier(auth, containerOrId, { size: "invisible" });
    this.cachedRecaptcha = verifier;
    this.cachedRecaptchaContainer = containerOrId;
    return verifier;
  }

  static async sendPhoneVerificationOtp(
    phoneE164: string,
    verifier: RecaptchaVerifier
  ): Promise<ConfirmationResult> {
    const { auth, isConfigured } = getChessFirebase();
    if (!auth || !isConfigured || !auth.currentUser) {
      throw mapFirebaseAuthError({
        code: "auth/not-configured",
        message: "Sign in with Google first.",
      });
    }
    try {
      return await linkWithPhoneNumber(auth.currentUser, phoneE164, verifier);
    } catch (err) {
      this.clearRecaptchaVerifier();
      throw mapFirebaseAuthError(err);
    }
  }

  static async verifyAndLinkPhoneOtp(
    confirmationResult: ConfirmationResult,
    otpCode: string
  ): Promise<{
    user: User;
    profile: ChessPlayerProfile;
    privateAccount: ChessPrivateAccount;
  }> {
    const { auth } = getChessFirebase();
    try {
      const cred = await confirmationResult.confirm(otpCode.trim());
      const user = cred.user;
      await user.getIdToken(true);
      if (auth?.currentUser) {
        await auth.currentUser.reload();
      }
      this.activePresenceUid = user.uid;
      const { profile, privateAccount } = await PlayerProfileService.getOrCreateProfile(user);
      return { user, profile, privateAccount };
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  }

  /**
   * Signs out the current user, marks presence offline, and cleans up active subscriptions.
   * Does NOT touch or delete completed game records or ratings.
   */
  static async signOut(): Promise<void> {
    const { auth } = getChessFirebase();

    if (this.activePresenceUid) {
      try {
        await PlayerProfileService.updatePresence(this.activePresenceUid, "offline");
      } catch (err) {
        console.warn("[ChessAuth] Failed to set offline presence on sign-out:", err);
      }
      this.activePresenceUid = null;
    }

    if (typeof localStorage !== "undefined") {
      try {
        localStorage.removeItem("monix_chess_active_match_id");
      } catch {}
    }

    if (auth && auth.currentUser) {
      await signOut(auth);
    }
  }

  /**
   * Subscribes to Firebase Auth session changes and token refresh events.
   * Automatically restores existing player profile on page load.
   */
  static subscribe(
    callback: (data: AuthSessionData) => void
  ): () => void {
    const { auth, isConfigured } = getChessFirebase();

    if (!auth || !isConfigured) {
      callback({
        user: null,
        profile: null,
        privateAccount: null,
        state: "unauthenticated",
        error: null,
      });
      return () => {};
    }

    let active = true;

    // Set persistence early & consume any pending redirect result
    void this.configurePersistence(auth).then(() =>
      getRedirectResult(auth).catch((err) => {
        if (!active) return;
        const mapped = mapFirebaseAuthError(err);
        callback({
          user: null,
          profile: null,
          privateAccount: null,
          state: "error",
          error: mapped,
        });
      })
    );

    // Watch auth state changes (sign-in, reload, sign-out)
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!active) return;

      if (!user) {
        this.activePresenceUid = null;
        callback({
          user: null,
          profile: null,
          privateAccount: null,
          state: "unauthenticated",
          error: null,
        });
        return;
      }

      if (!user.phoneNumber) {
        this.activePresenceUid = null;
        callback({
          user,
          profile: null,
          privateAccount: null,
          state: "phone_verification_required",
          error: null,
        });
        return;
      }

      callback({
        user,
        profile: null,
        privateAccount: null,
        state: "authenticating",
        error: null,
      });

      try {
        this.activePresenceUid = user.uid;
        const { profile, privateAccount } = await PlayerProfileService.getOrCreateProfile(user);

        if (!active) return;
        callback({
          user,
          profile,
          privateAccount,
          state: "authenticated",
          error: null,
        });
      } catch (err) {
        if (!active) return;
        const mapped = mapFirebaseAuthError(err);
        callback({
          user,
          profile: null,
          privateAccount: null,
          state: "error",
          error: mapped,
        });
      }
    });

    // Also monitor token refresh to keep session fresh
    const unsubToken = onIdTokenChanged(auth, (user) => {
      if (!active || !user) return;
      // Session token refreshed seamlessly in background
    });

    return () => {
      active = false;
      unsubAuth();
      unsubToken();
    };
  }
}
