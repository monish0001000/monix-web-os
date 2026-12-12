/**
 * MONIX GRANDMASTER CHESS — PLAYER PROFILE SERVICE
 * Authoritative Firestore profile lifecycle, public/private data separation,
 * and privilege protection for player ratings and statistics.
 */

import type { User } from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  runTransaction,
  type Firestore,
} from "firebase/firestore";
import { getChessFirebase } from "../firebase";
import {
  ChessPlayerProfile,
  ChessPrivateAccount,
  ChessUserPreferences,
  computePlayerRank,
  createDefaultPlayerStats,
  createDefaultPreferences,
  UsernameReservation,
} from "./types";
import {
  checkUsernameChangeCooldown,
  generateCandidateUsername,
  generateCollisionSafeUsername,
  validateUsernameFormat,
} from "./usernameService";

const LOCAL_PROFILES_PREFIX = "monix_chess_profile_";
const LOCAL_PRIVATE_PREFIX = "monix_chess_private_";
const LOCAL_USERNAMES_KEY = "monix_chess_reserved_usernames";

/**
 * Local memory / storage fallback helpers for unconfigured or offline environments.
 */
function getLocalFallbackProfile(uid: string): ChessPlayerProfile | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_PROFILES_PREFIX}${uid}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveLocalFallbackProfile(profile: ChessPlayerProfile): void {
  try {
    localStorage.setItem(`${LOCAL_PROFILES_PREFIX}${profile.uid}`, JSON.stringify(profile));
  } catch (err) {
    console.warn("[PlayerProfileService] Failed to cache profile locally:", err);
  }
}

function getLocalFallbackPrivate(uid: string): ChessPrivateAccount | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_PRIVATE_PREFIX}${uid}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveLocalFallbackPrivate(account: ChessPrivateAccount): void {
  try {
    localStorage.setItem(`${LOCAL_PRIVATE_PREFIX}${account.uid}`, JSON.stringify(account));
  } catch (err) {
    console.warn("[PlayerProfileService] Failed to cache private account locally:", err);
  }
}

function getLocalReservedUsernames(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LOCAL_USERNAMES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLocalReservedUsername(username: string, uid: string): void {
  try {
    const map = getLocalReservedUsernames();
    map[username.toLowerCase()] = uid;
    localStorage.setItem(LOCAL_USERNAMES_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn("[PlayerProfileService] Failed to record local username reservation:", err);
  }
}

function releaseLocalReservedUsername(username: string): void {
  try {
    const map = getLocalReservedUsernames();
    delete map[username.toLowerCase()];
    localStorage.setItem(LOCAL_USERNAMES_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn("[PlayerProfileService] Failed to release local username reservation:", err);
  }
}

const inFlightProfileLoads = new Map<
  string,
  Promise<{ profile: ChessPlayerProfile; privateAccount: ChessPrivateAccount }>
>();

export class PlayerProfileService {
  /**
   * Retrieves or creates a player's profile based on verified Firebase Auth UID.
   * Deduplicates concurrent calls for the same UID and NEVER overwrites existing
   * ratings or statistics on repeat logins.
   */
  static async getOrCreateProfile(
    user: User,
    dbOverride?: Firestore | null
  ): Promise<{ profile: ChessPlayerProfile; privateAccount: ChessPrivateAccount }> {
    if (!user || !user.uid) {
      throw new Error("Cannot get or create profile without a verified Firebase Auth UID.");
    }

    const cacheKey = `${user.uid}:${dbOverride ? "custom" : "default"}`;
    const existingFlight = inFlightProfileLoads.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }

    const promise = this.loadOrCreateProfileInternal(user, dbOverride).finally(() => {
      inFlightProfileLoads.delete(cacheKey);
    });
    inFlightProfileLoads.set(cacheKey, promise);
    return promise;
  }

  private static async loadOrCreateProfileInternal(
    user: User,
    dbOverride?: Firestore | null
  ): Promise<{ profile: ChessPlayerProfile; privateAccount: ChessPrivateAccount }> {

    const { db, isConfigured } = getChessFirebase();
    const activeDb = dbOverride !== undefined ? dbOverride : (isConfigured ? db : null);
    const uid = user.uid;
    const now = Date.now();

    // ── 1. Cloud Firestore Path (when Firebase is active) ───────────────────
    if (activeDb) {
      const profileRef = doc(activeDb, "chess_profiles", uid);
      const privateRef = doc(activeDb, "chess_private", uid);

      const [profileSnap, privateSnap] = await Promise.all([
        getDoc(profileRef),
        getDoc(privateRef),
      ]);

      if (profileSnap.exists()) {
        const existingProfile = profileSnap.data() as ChessPlayerProfile;
        let existingPrivate = privateSnap.exists()
          ? (privateSnap.data() as ChessPrivateAccount)
          : null;

        const resolvedPhotoURL = existingProfile.customAvatarUrl
          ? existingProfile.customAvatarUrl
          : user.photoURL || existingProfile.photoURL || null;
        const resolvedDisplayName =
          existingProfile.displayName || user.displayName || existingProfile.username;

        // Session restoration: update last login, status, and safe metadata via merge
        // without mutating server-protected ratings, points, rank, or statistics.
        const safeLoginPatch: Record<string, unknown> = {
          lastLoginAt: now,
          updatedAt: now,
          status: "online",
        };
        if (!existingProfile.customAvatarUrl && user.photoURL && user.photoURL !== existingProfile.photoURL) {
          safeLoginPatch.photoURL = user.photoURL;
        }
        if (!existingProfile.displayName && resolvedDisplayName) {
          safeLoginPatch.displayName = resolvedDisplayName;
          safeLoginPatch.displayNameLower = resolvedDisplayName.toLowerCase();
        }
        if (!existingProfile.usernameLower && existingProfile.username) {
          safeLoginPatch.usernameLower = existingProfile.username.toLowerCase();
        }
        if (!existingProfile.displayNameLower && resolvedDisplayName) {
          safeLoginPatch.displayNameLower = resolvedDisplayName.toLowerCase();
        }

        const updatedProfile: ChessPlayerProfile = {
          ...existingProfile,
          displayName: resolvedDisplayName,
          displayNameLower: resolvedDisplayName.toLowerCase(),
          usernameLower: (existingProfile.usernameLower || existingProfile.username).toLowerCase(),
          lastLoginAt: now,
          updatedAt: now,
          status: "online",
          photoURL: resolvedPhotoURL,
        };

        // Ensure private account document exists and is up to date
        if (!existingPrivate) {
          existingPrivate = {
            uid,
            email: user.email || null,
            emailVerified: user.emailVerified || false,
            providerId: user.providerData?.[0]?.providerId || "google.com",
            usernameLastChangedAt: 0,
            createdAt: existingProfile.createdAt || now,
            updatedAt: now,
          };
          await setDoc(privateRef, existingPrivate, { merge: true });
        } else {
          await setDoc(
            privateRef,
            {
              email: user.email || null,
              emailVerified: user.emailVerified || false,
              updatedAt: now,
            },
            { merge: true }
          );
        }

        await setDoc(profileRef, safeLoginPatch, { merge: true });

        // Cache locally for offline availability
        saveLocalFallbackProfile(updatedProfile);
        saveLocalFallbackPrivate(existingPrivate);

        return { profile: updatedProfile, privateAccount: existingPrivate };
      }

      // ── New User Profile Creation with Collision-Safe Username ───────────
      const baseCandidate = generateCandidateUsername(user.displayName, user.email, uid);
      const chosenUsername = await generateCollisionSafeUsername(
        baseCandidate,
        async (candidate) => {
          const uSnap = await getDoc(doc(activeDb, "usernames", candidate.toLowerCase()));
          return uSnap.exists();
        }
      );

      const initialElo = 1200;
      const newProfile: ChessPlayerProfile = {
        uid,
        username: chosenUsername,
        usernameLower: chosenUsername.toLowerCase(),
        displayName: user.displayName || chosenUsername,
        displayNameLower: (user.displayName || chosenUsername).toLowerCase(),
        photoURL: user.photoURL || null,
        customAvatarUrl: null,
        bio: "MONIX Chess Operative",
        title: "OPERATIVE",
        rank: computePlayerRank(initialElo).rank,
        points: initialElo,
        epa: 0,
        rating: initialElo,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
        status: "online",
        ratings: {
          bullet: initialElo,
          blitz: initialElo,
          rapid: initialElo,
        },
        stats: createDefaultPlayerStats(uid),
        preferences: createDefaultPreferences(),
      };

      const newPrivate: ChessPrivateAccount = {
        uid,
        email: user.email || null,
        emailVerified: user.emailVerified || false,
        providerId: user.providerData?.[0]?.providerId || "google.com",
        usernameLastChangedAt: 0,
        createdAt: now,
        updatedAt: now,
      };

      const reservation: UsernameReservation = {
        username: chosenUsername,
        uid,
        createdAt: now,
      };

      // Atomically commit username reservation, public profile, and private account
      await runTransaction(activeDb, async (tx) => {
        const usernameRef = doc(activeDb, "usernames", chosenUsername.toLowerCase());
        const uCheck = await tx.get(usernameRef);
        if (uCheck.exists()) {
          throw new Error(`Username "${chosenUsername}" was claimed during setup. Please retry.`);
        }
        tx.set(usernameRef, reservation);
        tx.set(profileRef, newProfile);
        tx.set(privateRef, newPrivate);
      });

      saveLocalFallbackProfile(newProfile);
      saveLocalFallbackPrivate(newPrivate);
      saveLocalReservedUsername(chosenUsername, uid);

      return { profile: newProfile, privateAccount: newPrivate };
    }

    // ── 2. Local / Offline Fallback Path ─────────────────────────────────────
    const cachedProfile = getLocalFallbackProfile(uid);
    let cachedPrivate = getLocalFallbackPrivate(uid);

    if (cachedProfile) {
      cachedProfile.lastLoginAt = now;
      cachedProfile.updatedAt = now;
      cachedProfile.status = "online";
      saveLocalFallbackProfile(cachedProfile);

      if (!cachedPrivate) {
        cachedPrivate = {
          uid,
          email: user.email || null,
          emailVerified: user.emailVerified || false,
          providerId: user.providerData?.[0]?.providerId || "google.com",
          usernameLastChangedAt: 0,
          createdAt: cachedProfile.createdAt,
          updatedAt: now,
        };
        saveLocalFallbackPrivate(cachedPrivate);
      }

      return { profile: cachedProfile, privateAccount: cachedPrivate };
    }

    const reservedLocal = getLocalReservedUsernames();
    const baseCandidate = generateCandidateUsername(user.displayName, user.email, uid);
    const chosenUsername = await generateCollisionSafeUsername(
      baseCandidate,
      async (c) => Boolean(reservedLocal[c.toLowerCase()])
    );

    const initialElo = 1200;
    const newProfile: ChessPlayerProfile = {
      uid,
      username: chosenUsername,
      usernameLower: chosenUsername.toLowerCase(),
      displayName: user.displayName || chosenUsername,
      displayNameLower: (user.displayName || chosenUsername).toLowerCase(),
      photoURL: user.photoURL || null,
      customAvatarUrl: null,
      bio: "MONIX Chess Operative",
      title: "OPERATIVE",
      rank: computePlayerRank(initialElo).rank,
      points: initialElo,
      epa: 0,
      rating: initialElo,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      status: "online",
      ratings: {
        bullet: initialElo,
        blitz: initialElo,
        rapid: initialElo,
      },
      stats: createDefaultPlayerStats(uid),
      preferences: createDefaultPreferences(),
    };

    const newPrivate: ChessPrivateAccount = {
      uid,
      email: user.email || null,
      emailVerified: user.emailVerified || false,
      providerId: user.providerData?.[0]?.providerId || "google.com",
      usernameLastChangedAt: 0,
      createdAt: now,
      updatedAt: now,
    };

    saveLocalFallbackProfile(newProfile);
    saveLocalFallbackPrivate(newPrivate);
    saveLocalReservedUsername(chosenUsername, uid);

    return { profile: newProfile, privateAccount: newPrivate };
  }

  /**
   * Updates non-privileged public profile fields (displayName, bio, avatar, preferences).
   * Refuses to modify ratings, statistics, createdAt, or UID.
   */
  static async updatePublicProfile(
    uid: string,
    updates: {
      displayName?: string;
      customAvatarUrl?: string | null;
      bio?: string;
      preferences?: Partial<ChessUserPreferences>;
    },
    dbOverride?: Firestore | null
  ): Promise<ChessPlayerProfile> {
    if (!uid) throw new Error("UID is required to update profile.");

    const { db, isConfigured } = getChessFirebase();
    const activeDb = dbOverride !== undefined ? dbOverride : (isConfigured ? db : null);
    const now = Date.now();

    // Sanitized patch
    const patch: Partial<ChessPlayerProfile> = {
      updatedAt: now,
    };
    if (updates.displayName !== undefined) {
      const trimmed = updates.displayName.trim();
      patch.displayName = trimmed;
      patch.displayNameLower = trimmed.toLowerCase();
    }
    if (updates.customAvatarUrl !== undefined) patch.customAvatarUrl = updates.customAvatarUrl;
    if (updates.bio !== undefined) patch.bio = updates.bio.trim().slice(0, 200);

    let current = getLocalFallbackProfile(uid);

    if (activeDb) {
      const profileRef = doc(activeDb, "chess_profiles", uid);
      const snap = await getDoc(profileRef);
      if (!snap.exists()) throw new Error(`Profile for UID ${uid} not found.`);
      current = snap.data() as ChessPlayerProfile;

      const mergedPreferences = updates.preferences
        ? { ...current.preferences, ...updates.preferences }
        : current.preferences;

      const mergedProfile: ChessPlayerProfile = {
        ...current,
        ...patch,
        preferences: mergedPreferences,
      };

      await updateDoc(profileRef, {
        ...patch,
        preferences: mergedPreferences,
      });

      saveLocalFallbackProfile(mergedProfile);
      return mergedProfile;
    }

    if (!current) throw new Error(`Local profile for UID ${uid} not found.`);

    const mergedPreferences = updates.preferences
      ? { ...current.preferences, ...updates.preferences }
      : current.preferences;

    const mergedProfile: ChessPlayerProfile = {
      ...current,
      ...patch,
      preferences: mergedPreferences,
    };

    saveLocalFallbackProfile(mergedProfile);
    return mergedProfile;
  }

  /**
   * Changes the user's username subject to:
   * 1. Format validation
   * 2. Reserved name filter
   * 3. 30-day cooldown period
   * 4. Atomic release of old reservation and claim of new reservation.
   */
  static async changeUsername(
    user: User,
    rawNewUsername: string,
    dbOverride?: Firestore | null
  ): Promise<{ success: boolean; newUsername?: string; error?: string }> {
    if (!user || !user.uid) {
      return { success: false, error: "Authentication required to change username." };
    }

    const uid = user.uid;
    const newUsername = (rawNewUsername || "").trim().toLowerCase();

    // 1. Validate format & reserved names
    const valResult = validateUsernameFormat(newUsername);
    if (!valResult.valid) {
      return { success: false, error: valResult.error };
    }

    const { db, isConfigured } = getChessFirebase();
    const activeDb = dbOverride !== undefined ? dbOverride : (isConfigured ? db : null);
    const now = Date.now();

    // 2. Cloud Firestore transaction
    if (activeDb) {
      const profileRef = doc(activeDb, "chess_profiles", uid);
      const privateRef = doc(activeDb, "chess_private", uid);
      const newUsernameRef = doc(activeDb, "usernames", newUsername);

      try {
        await runTransaction(activeDb, async (tx) => {
          const [profileSnap, privateSnap, newUsernameSnap] = await Promise.all([
            tx.get(profileRef),
            tx.get(privateRef),
            tx.get(newUsernameRef),
          ]);

          if (!profileSnap.exists()) throw new Error("Player profile not found.");
          const profile = profileSnap.data() as ChessPlayerProfile;
          const currentUsername = profile.username.toLowerCase();

          if (currentUsername === newUsername) {
            throw new Error("New username is identical to current username.");
          }

          if (newUsernameSnap.exists()) {
            throw new Error(`Username "${newUsername}" is already taken.`);
          }

          if (privateSnap.exists()) {
            const privateData = privateSnap.data() as ChessPrivateAccount;
            const cooldownCheck = checkUsernameChangeCooldown(
              privateData.usernameLastChangedAt || 0,
              now
            );
            if (!cooldownCheck.allowed) {
              throw new Error(
                `Username can only be changed once every 30 days. ${cooldownCheck.daysRemaining} days remaining.`
              );
            }
          }

          // Release old reservation
          const oldUsernameRef = doc(activeDb, "usernames", currentUsername);
          tx.delete(oldUsernameRef);

          // Claim new reservation
          const newReservation: UsernameReservation = {
            username: newUsername,
            uid,
            createdAt: now,
          };
          tx.set(newUsernameRef, newReservation);

          // Update profile
          tx.update(profileRef, {
            username: newUsername,
            usernameLower: newUsername.toLowerCase(),
            updatedAt: now,
          });

          // Update private account cooldown tracker
          tx.set(
            privateRef,
            {
              usernameLastChangedAt: now,
              updatedAt: now,
            },
            { merge: true }
          );
        });

        // Update local caches
        const cached = getLocalFallbackProfile(uid);
        if (cached) {
          releaseLocalReservedUsername(cached.username);
          cached.username = newUsername;
          cached.updatedAt = now;
          saveLocalFallbackProfile(cached);
          saveLocalReservedUsername(newUsername, uid);
        }

        const cachedPrivate = getLocalFallbackPrivate(uid);
        if (cachedPrivate) {
          cachedPrivate.usernameLastChangedAt = now;
          cachedPrivate.updatedAt = now;
          saveLocalFallbackPrivate(cachedPrivate);
        }

        return { success: true, newUsername };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { success: false, error: msg };
      }
    }

    // ── Local Fallback Mode ────────────────────────────────────────────────
    const localProfile = getLocalFallbackProfile(uid);
    const localPrivate = getLocalFallbackPrivate(uid);

    if (!localProfile) return { success: false, error: "Local profile not found." };
    if (localProfile.username.toLowerCase() === newUsername) {
      return { success: false, error: "New username is identical to current username." };
    }

    const reserved = getLocalReservedUsernames();
    if (reserved[newUsername] && reserved[newUsername] !== uid) {
      return { success: false, error: `Username "${newUsername}" is already taken.` };
    }

    if (localPrivate) {
      const cooldownCheck = checkUsernameChangeCooldown(localPrivate.usernameLastChangedAt, now);
      if (!cooldownCheck.allowed) {
        return {
          success: false,
          error: `Username can only be changed once every 30 days. ${cooldownCheck.daysRemaining} days remaining.`,
        };
      }
    }

    releaseLocalReservedUsername(localProfile.username);
    saveLocalReservedUsername(newUsername, uid);

    localProfile.username = newUsername;
    localProfile.updatedAt = now;
    saveLocalFallbackProfile(localProfile);

    if (localPrivate) {
      localPrivate.usernameLastChangedAt = now;
      localPrivate.updatedAt = now;
      saveLocalFallbackPrivate(localPrivate);
    }

    return { success: true, newUsername };
  }

  /**
   * Updates presence state (online, offline, in_game, idle).
   */
  static async updatePresence(
    uid: string,
    status: "online" | "offline" | "in_game" | "idle",
    dbOverride?: Firestore | null
  ): Promise<void> {
    if (!uid) return;

    const { db, isConfigured } = getChessFirebase();
    const activeDb = dbOverride !== undefined ? dbOverride : (isConfigured ? db : null);
    const now = Date.now();

    if (activeDb) {
      try {
        const profileRef = doc(activeDb, "chess_profiles", uid);
        const patch: Record<string, unknown> = {
          status,
          updatedAt: now,
        };
        if (status === "online") {
          patch.lastLoginAt = now;
        }
        await updateDoc(profileRef, patch);
      } catch (err) {
        console.warn("[PlayerProfileService] Failed to update presence:", err);
      }
    }

    const local = getLocalFallbackProfile(uid);
    if (local) {
      local.status = status;
      local.updatedAt = now;
      saveLocalFallbackProfile(local);
    }
  }
}
