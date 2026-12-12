/**
 * MONIX GRANDMASTER CHESS — AUTHENTICATION & PLAYER IDENTITY TEST SUITE
 * Exhaustive unit and integration test suite covering:
 * - Stable immutable UID handling
 * - New user profile creation & collision-safe username assignment
 * - Existing user sign-in & session restoration
 * - Duplicate profile initialization defense (preserves ratings & stats)
 * - Public profile vs private account data separation (no email leakage)
 * - Username format validation & reserved system names enforcement
 * - Username 30-day change policy & atomic transfer
 * - Privilege protection: prevention of client rating/stats tampering
 * - Error mapping for popup cancellation, blocked popups, and network failures
 * - Sign-out cleanup without corrupting local games
 * - Unauthenticated operations protection
 */

import { describe, it, expect, beforeEach } from "vitest";
import type { User } from "firebase/auth";
import {
  checkUsernameChangeCooldown,
  generateCandidateUsername,
  generateCollisionSafeUsername,
  validateUsernameFormat,
} from "./usernameService";
import { PlayerProfileService } from "./playerProfileService";
import {
  COUNTRY_CODES,
  formatE164Phone,
  mapFirebaseAuthError,
} from "./chessAuthService";
import { useChessAuthStore } from "./useChessAuth";
import { getFirebaseConfigDiagnostics } from "../firebase";
import { InMemoryFriendService } from "../friendService";
import { InMemoryRealtimePresenceEngine } from "../realtimePresence";

const mockStorage: Record<string, string> = {};
globalThis.localStorage = {
  getItem: (k: string) => (k in mockStorage ? mockStorage[k] : null),
  setItem: (k: string, v: string) => {
    mockStorage[k] = String(v);
  },
  removeItem: (k: string) => {
    delete mockStorage[k];
  },
  clear: () => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
  },
  length: 0,
  key: () => null,
};

function mockFirebaseUser(overrides: Partial<User> = {}): User {
  return {
    uid: "test_uid_9901",
    email: "operative99@monix.internal",
    emailVerified: true,
    displayName: "Alex Operative",
    photoURL: "https://monix.internal/avatars/alex.png",
    phoneNumber: null,
    isAnonymous: false,
    tenantId: null,
    providerId: "firebase",
    providerData: [
      {
        providerId: "google.com",
        uid: "google_1029384756",
        displayName: "Alex Operative",
        email: "operative99@monix.internal",
        phoneNumber: null,
        photoURL: "https://monix.internal/avatars/alex.png",
      },
    ],
    metadata: {
      creationTime: new Date().toISOString(),
      lastSignInTime: new Date().toISOString(),
    },
    refreshToken: "mock_refresh_token",
    delete: async () => {},
    getIdToken: async () => "mock_id_token",
    getIdTokenResult: async () => ({
      authTime: new Date().toISOString(),
      claims: {},
      expirationTime: new Date().toISOString(),
      issuedAtTime: new Date().toISOString(),
      signInProvider: "google.com",
      signInSecondFactor: null,
      token: "mock_id_token",
    }),
    reload: async () => {},
    toJSON: () => ({}),
    ...overrides,
  } as unknown as User;
}

describe("MONIX Chess Authentication & Player Identity", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("1. validates username format & enforces reserved system names", () => {
    expect(validateUsernameFormat("alex").valid).toBe(true);
    expect(validateUsernameFormat("operative_007").valid).toBe(true);
    expect(validateUsernameFormat("gm_monish").valid).toBe(true);
    expect(validateUsernameFormat("player123").valid).toBe(true);

    const shortCheck = validateUsernameFormat("ab");
    expect(shortCheck.valid).toBe(false);
    expect(shortCheck.error).toContain("at least 3");

    const longCheck = validateUsernameFormat("a".repeat(21));
    expect(longCheck.valid).toBe(false);
    expect(longCheck.error).toContain("exceed 20");

    const upperCheck = validateUsernameFormat("Alex_GM");
    expect(upperCheck.valid).toBe(false);

    expect(validateUsernameFormat("alex@chess").valid).toBe(false);
    expect(validateUsernameFormat("alex.smith").valid).toBe(false);
    expect(validateUsernameFormat("alex smith").valid).toBe(false);
    expect(validateUsernameFormat("alex-gm").valid).toBe(false);
    expect(validateUsernameFormat("_alex").valid).toBe(false);
    expect(validateUsernameFormat("alex_").valid).toBe(false);
    expect(validateUsernameFormat("alex__gm").valid).toBe(false);

    for (const reserved of ["admin", "root", "system", "monix", "moderator", "bot", "support"]) {
      const resCheck = validateUsernameFormat(reserved);
      expect(resCheck.valid).toBe(false);
      expect(resCheck.error).toContain("reserved system name");
    }
  });

  it("2. generates collision-safe usernames", async () => {
    const baseFromDisplay = generateCandidateUsername("Magnus Carlsen", null, "uid_123");
    expect(baseFromDisplay.startsWith("magnus_carlsen")).toBe(true);

    const baseFromEmail = generateCandidateUsername(null, "garry.kasparov@monix.io", "uid_456");
    expect(baseFromEmail.startsWith("garry_kasparov")).toBe(true);

    const baseFromUid = generateCandidateUsername(null, null, "ABCDEF12345");
    expect(baseFromUid.startsWith("player_")).toBe(true);

    const reservedBase = generateCandidateUsername("Admin", null, "uid_999");
    expect(reservedBase).not.toBe("admin");
    expect(reservedBase.startsWith("admin_")).toBe(true);

    const takenNames = new Set(["hikaru", "hikaru_1001", "hikaru_1002"]);
    const safeName = await generateCollisionSafeUsername("hikaru", async (candidate) =>
      takenNames.has(candidate)
    );
    expect(takenNames.has(safeName)).toBe(false);
    expect(safeName.startsWith("hikaru_")).toBe(true);
  });

  it("3. enforces 30-day username change cooldown policy", () => {
    const now = 1700000000000;
    const dayMs = 24 * 60 * 60 * 1000;

    expect(checkUsernameChangeCooldown(0, now).allowed).toBe(true);

    const recentChange = checkUsernameChangeCooldown(now - 10 * dayMs, now);
    expect(recentChange.allowed).toBe(false);
    expect(recentChange.daysRemaining).toBe(20);

    const almostCooldown = checkUsernameChangeCooldown(now - 29.5 * dayMs, now);
    expect(almostCooldown.allowed).toBe(false);
    expect(almostCooldown.daysRemaining).toBe(1);

    const matureChange = checkUsernameChangeCooldown(now - 31 * dayMs, now);
    expect(matureChange.allowed).toBe(true);
    expect(matureChange.daysRemaining).toBe(0);
  });

  it("4. creates and restores profiles using immutable UID without exposing email publicly", async () => {
    const userA = mockFirebaseUser({
      uid: "firebase_uid_alpha_001",
      displayName: "Bobby Fischer",
      email: "bobby@monix.org",
    });

    const { profile: profA, privateAccount: privA } = await PlayerProfileService.getOrCreateProfile(userA, null);
    expect(profA.uid).toBe("firebase_uid_alpha_001");
    expect(profA.displayName).toBe("Bobby Fischer");
    expect(profA.username.startsWith("bobby_fischer")).toBe(true);
    expect(profA.ratings.rapid).toBe(1200);
    expect(profA.ratings.blitz).toBe(1200);
    expect(profA.ratings.bullet).toBe(1200);
    expect(profA.epa).toBe(0);
    expect(profA.stats.overall.totalGames).toBe(0);

    expect((profA as unknown as { email?: unknown }).email).toBeUndefined();
    expect(privA.uid).toBe("firebase_uid_alpha_001");
    expect(privA.email).toBe("bobby@monix.org");
    expect(privA.providerId).toBe("google.com");

    // Duplicate initialization preserves existing ratings & stats
    profA.ratings.rapid = 1842;
    profA.ratings.blitz = 1790;
    profA.stats.overall.totalGames = 45;
    profA.stats.overall.totalWins = 30;
    profA.stats.overall.winRate = 67;
    localStorage.setItem(`monix_chess_profile_${userA.uid}`, JSON.stringify(profA));

    const { profile: restoredProf } = await PlayerProfileService.getOrCreateProfile(userA, null);
    expect(restoredProf.uid).toBe(userA.uid);
    expect(restoredProf.ratings.rapid).toBe(1842);
    expect(restoredProf.ratings.blitz).toBe(1790);
    expect(restoredProf.stats.overall.totalGames).toBe(45);
    expect(restoredProf.stats.overall.totalWins).toBe(30);
    expect(restoredProf.status).toBe("online");
  });

  it("5. blocks client rating & stat tampering during public profile updates", async () => {
    const userA = mockFirebaseUser({
      uid: "firebase_uid_alpha_002",
      displayName: "Bobby Fischer",
      email: "bobby@monix.org",
    });

    const { profile: profA } = await PlayerProfileService.getOrCreateProfile(userA, null);
    profA.ratings.rapid = 1842;
    profA.stats.overall.totalWins = 30;
    localStorage.setItem(`monix_chess_profile_${userA.uid}`, JSON.stringify(profA));

    const maliciousUpdate = {
      displayName: "Bobby The Master",
      bio: "Unbeatable GM",
      ratings: { rapid: 2900, blitz: 2900, bullet: 2900 },
      stats: { overall: { totalWins: 9999 } },
      createdAt: 0,
    } as unknown as { displayName: string; bio: string };

    const sanitizedResult = await PlayerProfileService.updatePublicProfile(userA.uid, maliciousUpdate, null);
    expect(sanitizedResult.displayName).toBe("Bobby The Master");
    expect(sanitizedResult.bio).toBe("Unbeatable GM");
    expect(sanitizedResult.ratings.rapid).toBe(1842);
    expect(sanitizedResult.stats.overall.totalWins).toBe(30);
  });

  it("6. enforces atomic username change and cooldown", async () => {
    const userA = mockFirebaseUser({
      uid: "firebase_uid_alpha_003",
      displayName: "Bobby Fischer",
      email: "bobby@monix.org",
    });
    await PlayerProfileService.getOrCreateProfile(userA, null);

    const change1 = await PlayerProfileService.changeUsername(userA, "bobby_the_great", null);
    expect(change1.success).toBe(true);
    expect(change1.newUsername).toBe("bobby_the_great");

    const change2 = await PlayerProfileService.changeUsername(userA, "bobby_grandmaster", null);
    expect(change2.success).toBe(false);
    expect(change2.error).toContain("once every 30 days");

    const changeInvalid = await PlayerProfileService.changeUsername(userA, "bobby@world", null);
    expect(changeInvalid.success).toBe(false);
    expect(changeInvalid.error).toContain("letters, numbers");

    const changeReserved = await PlayerProfileService.changeUsername(userA, "admin", null);
    expect(changeReserved.success).toBe(false);
    expect(changeReserved.error).toContain("reserved system name");
  });

  it("7. maps Firebase Auth errors cleanly", () => {
    const closedErr = mapFirebaseAuthError({ code: "auth/popup-closed-by-user" });
    expect(closedErr.recoverable).toBe(true);
    expect(closedErr.message).toContain("closed before completing");

    const blockedErr = mapFirebaseAuthError({ code: "auth/popup-blocked" });
    expect(blockedErr.recoverable).toBe(true);
    expect(blockedErr.message).toContain("blocked by your browser");

    const netErr = mapFirebaseAuthError({ code: "auth/network-request-failed" });
    expect(netErr.recoverable).toBe(true);
    expect(netErr.message).toContain("internet connection");

    const disabledErr = mapFirebaseAuthError({ code: "auth/operation-not-allowed" });
    expect(disabledErr.recoverable).toBe(false);
    expect(disabledErr.message).toContain("Sign-in method");
  });

  it("8. guards unauthenticated operations and preserves match archive on presence updates", async () => {
    await expect(
      PlayerProfileService.getOrCreateProfile(null as unknown as User, null)
    ).rejects.toThrow("verified Firebase Auth UID");

    const unauthChange = await PlayerProfileService.changeUsername(null as unknown as User, "new_name", null);
    expect(unauthChange.success).toBe(false);
    expect(unauthChange.error).toContain("Authentication required");

    const userA = mockFirebaseUser({ uid: "firebase_uid_alpha_004" });
    const { profile } = await PlayerProfileService.getOrCreateProfile(userA, null);
    profile.ratings.rapid = 1842;
    localStorage.setItem(`monix_chess_profile_${userA.uid}`, JSON.stringify(profile));

    await PlayerProfileService.updatePresence(userA.uid, "in_game", null);
    const inGameProf = JSON.parse(localStorage.getItem(`monix_chess_profile_${userA.uid}`)!);
    expect(inGameProf.status).toBe("in_game");

    localStorage.setItem("monix_chess_matches_archive_v1", JSON.stringify([{ id: "match_123", result: "1-0" }]));
    await PlayerProfileService.updatePresence(userA.uid, "offline", null);
    const offlineProf = JSON.parse(localStorage.getItem(`monix_chess_profile_${userA.uid}`)!);
    expect(offlineProf.status).toBe("offline");
    expect(offlineProf.ratings.rapid).toBe(1842);

    const matchArchive = JSON.parse(localStorage.getItem("monix_chess_matches_archive_v1")!);
    expect(matchArchive).toHaveLength(1);
    expect(matchArchive[0].id).toBe("match_123");
  });

  it("9. reports Firebase config diagnostics accurately", () => {
    const diag = getFirebaseConfigDiagnostics();
    expect(diag.projectId).toBe("monix-portfolio");
    expect(diag.authDomain).toBe("monix-portfolio.firebaseapp.com");
    if (diag.isConfigured) {
      expect(diag.missingKeys).toHaveLength(0);
    } else {
      expect(diag.missingKeys).toContain("VITE_FIREBASE_API_KEY");
      expect(diag.missingKeys).toContain("VITE_FIREBASE_APP_ID");
    }
  });

  it("10. discovers all registered players with empty search, cursor pagination, presence, and exact friend status", async () => {
    const presence = new InMemoryRealtimePresenceEngine();
    const friendSvc = new InMemoryFriendService(presence);

    await presence.start("u2");

    friendSvc.addUser({
      uid: "u1",
      username: "me_player",
      displayName: "Me Player",
      photoURL: null,
      rating: 1500,
      rank: "Operative",
      createdAt: 1000,
      updatedAt: 1000,
    });
    friendSvc.addUser({
      uid: "u2",
      username: "magnus_c",
      displayName: "Magnus Carlsen",
      photoURL: "https://example.com/magnus.png",
      rating: 2800,
      rank: "Grandmaster",
      createdAt: 1000,
      updatedAt: 2000,
    });
    friendSvc.addUser({
      uid: "u3",
      username: "hikaru_n",
      displayName: "Hikaru Nakamura",
      photoURL: null,
      rating: 2750,
      rank: "Grandmaster",
      createdAt: 1000,
      updatedAt: 3000,
    });
    friendSvc.addUser({
      uid: "u4",
      username: "ding_l",
      displayName: "Ding Liren",
      photoURL: null,
      rating: 2700,
      rank: "Grandmaster",
      createdAt: 1000,
      updatedAt: 4000,
    });

    // u1 sends request to u3, u4 sends request to u1
    await friendSvc.sendFriendRequest("u1", "u3");
    await friendSvc.sendFriendRequest("u4", "u1");

    // Empty search -> paginated directory ordered by rating desc
    const page1 = await friendSvc.discoverPlayers({ currentUid: "u1", pageSize: 2 });
    expect(page1.players).toHaveLength(2);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe(2);
    expect(page1.players[0].uid).toBe("u2");
    expect(page1.players[0].statusLabel).toBe("Online");
    expect(page1.players[0].friendStatus).toBe("Add Friend");
    expect(page1.players[1].uid).toBe("u3");
    expect(page1.players[1].statusLabel).toBe("Offline");
    expect(page1.players[1].friendStatus).toBe("Request Sent");

    const page2 = await friendSvc.discoverPlayers({
      currentUid: "u1",
      pageSize: 2,
      cursor: page1.nextCursor,
    });
    expect(page2.players).toHaveLength(1);
    expect(page2.hasMore).toBe(false);
    expect(page2.players[0].uid).toBe("u4");
    expect(page2.players[0].friendStatus).toBe("Request Received");

    // Accept u4 -> u1 request
    await friendSvc.acceptFriendRequest("u1", page2.players[0].relationshipId!);
    const afterAccept = await friendSvc.discoverPlayers({ currentUid: "u1", searchTerm: "ding" });
    expect(afterAccept.players).toHaveLength(1);
    expect(afterAccept.players[0].friendStatus).toBe("Already Friends");

    // Duplicate request prevention
    await expect(friendSvc.sendFriendRequest("u1", "u4")).rejects.toThrow("already friends");
    await expect(friendSvc.sendFriendRequest("u1", "u3")).rejects.toThrow("pending friend request");
  });

  it("11. validates E.164 phone formatting (+91 default) and Phone OTP / linking error codes", () => {
    expect(COUNTRY_CODES[0].dial).toBe("+91");
    expect(formatE164Phone("+91", "98765 43210")).toBe("+919876543210");
    expect(formatE164Phone("+91", "09876543210")).toBe("+919876543210");
    expect(formatE164Phone("+1", "4155552671")).toBe("+14155552671");
    expect(formatE164Phone("+91", "123")).toBeNull();

    expect(mapFirebaseAuthError({ code: "auth/invalid-verification-code" }).message).toContain("Invalid OTP");
    expect(mapFirebaseAuthError({ code: "auth/code-expired" }).message).toContain("expired");
    expect(mapFirebaseAuthError({ code: "auth/credential-already-in-use" }).message).toContain(
      "already linked to another MONIX account"
    );
    expect(mapFirebaseAuthError({ code: "auth/billing-not-enabled" }).message).toContain("Blaze billing");
    expect(mapFirebaseAuthError({ code: "auth/requires-recent-login" }).message).toContain("re-authenticate");
  });

  it("12. enforces centralized phone-verified gate in auth store (unverified user cannot enter desktop)", async () => {
    const unverifiedGoogleOnly = mockFirebaseUser({
      uid: "google_uid_only_1",
      displayName: "Unverified Google",
      email: "unverified@monix.dev",
      phoneNumber: null,
    });

    await useChessAuthStore.getState().setFallbackUserForDev(unverifiedGoogleOnly);
    expect(useChessAuthStore.getState().isPhoneVerified).toBe(false);
    expect(useChessAuthStore.getState().phoneNumber).toBeNull();

    const verifiedUser = mockFirebaseUser({
      uid: "google_uid_only_1",
      displayName: "Verified Operative",
      email: "verified@monix.dev",
      phoneNumber: "+919876543210",
    });

    await useChessAuthStore.getState().setFallbackUserForDev(verifiedUser);
    expect(useChessAuthStore.getState().isPhoneVerified).toBe(true);
    expect(useChessAuthStore.getState().phoneNumber).toBe("+919876543210");
    expect(useChessAuthStore.getState().user?.uid).toBe("google_uid_only_1");
  });
});
