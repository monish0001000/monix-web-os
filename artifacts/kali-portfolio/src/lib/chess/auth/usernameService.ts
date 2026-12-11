/**
 * MONIX GRANDMASTER CHESS — USERNAME & IDENTITY SERVICE
 * Collision-safe username generation, format validation, reserved name protection,
 * and 30-day cooldown policy enforcement.
 */

import { USERNAME_POLICY, UsernameValidationResult } from "./types";

/**
 * Validates a proposed username against length, character set, and reserved system words.
 */
export function validateUsernameFormat(raw: string): UsernameValidationResult {
  const trimmed = (raw || "").trim();

  if (!trimmed) {
    return { valid: false, error: "Username cannot be empty." };
  }

  if (/[A-Z]/.test(trimmed)) {
    return {
      valid: false,
      error: "Username may only contain lowercase letters, numbers, and underscores.",
    };
  }

  const username = trimmed.toLowerCase();

  if (username.length < USERNAME_POLICY.MIN_LENGTH) {
    return {
      valid: false,
      error: `Username must be at least ${USERNAME_POLICY.MIN_LENGTH} characters.`,
    };
  }

  if (username.length > USERNAME_POLICY.MAX_LENGTH) {
    return {
      valid: false,
      error: `Username cannot exceed ${USERNAME_POLICY.MAX_LENGTH} characters.`,
    };
  }

  if (!USERNAME_POLICY.REGEX.test(username)) {
    return {
      valid: false,
      error: "Username may only contain lowercase letters, numbers, and underscores.",
    };
  }

  if (username.startsWith("_") || username.endsWith("_")) {
    return {
      valid: false,
      error: "Username cannot start or end with an underscore.",
    };
  }

  if (username.includes("__")) {
    return {
      valid: false,
      error: "Username cannot contain consecutive underscores.",
    };
  }

  if (USERNAME_POLICY.RESERVED_NAMES.has(username)) {
    return {
      valid: false,
      error: `"${username}" is a reserved system name. Please choose another username.`,
    };
  }

  return { valid: true };
}

/**
 * Normalizes text into a clean alphanumeric + underscore slug suitable for a username.
 */
export function sanitizeToUsernameBase(input: string): string {
  return (input || "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Derives an initial candidate username from a user's Google display name, email, or UID.
 */
export function generateCandidateUsername(
  displayName?: string | null,
  email?: string | null,
  uid?: string
): string {
  let base = "";

  if (displayName) {
    base = sanitizeToUsernameBase(displayName);
  }

  if (!base && email) {
    const emailPrefix = email.split("@")[0];
    base = sanitizeToUsernameBase(emailPrefix);
  }

  if (!base && uid) {
    base = `player_${uid.slice(0, 6).toLowerCase()}`;
  }

  if (!base || base.length < USERNAME_POLICY.MIN_LENGTH) {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    base = base ? `${base}_${randomSuffix}` : `player_${randomSuffix}`;
  }

  // Ensure reserved words cannot be used as exact base
  if (USERNAME_POLICY.RESERVED_NAMES.has(base)) {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    base = `${base}_${randomSuffix}`;
  }

  // Ensure base leaves room for a potential 5-char collision suffix (_1234)
  if (base.length > USERNAME_POLICY.MAX_LENGTH - 5) {
    base = base.slice(0, USERNAME_POLICY.MAX_LENGTH - 5).replace(/_+$/, "");
  }

  return base;
}

/**
 * Generates an untaken, collision-safe username by checking availability against
 * an asynchronous existence predicate (e.g. Firestore `/usernames/{username}`).
 */
export async function generateCollisionSafeUsername(
  base: string,
  isTakenFn: (candidate: string) => Promise<boolean>
): Promise<string> {
  let cleanBase = sanitizeToUsernameBase(base);
  if (!cleanBase || cleanBase.length < USERNAME_POLICY.MIN_LENGTH) {
    cleanBase = "player";
  }

  // Check if raw base is valid and available
  const initialValid = validateUsernameFormat(cleanBase);
  if (initialValid.valid) {
    const taken = await isTakenFn(cleanBase);
    if (!taken) {
      return cleanBase;
    }
  }

  // Truncate base to allow appending "_XXXX" (5 chars) within max length
  const maxBaseLength = USERNAME_POLICY.MAX_LENGTH - 5;
  const truncatedBase = cleanBase.slice(0, maxBaseLength).replace(/_+$/, "");

  // Attempt up to 25 unique random suffixes
  for (let attempt = 0; attempt < 25; attempt++) {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const candidate = `${truncatedBase}_${randomSuffix}`;

    const validCheck = validateUsernameFormat(candidate);
    if (validCheck.valid) {
      const isTaken = await isTakenFn(candidate);
      if (!isTaken) {
        return candidate;
      }
    }
  }

  // Deterministic fallback with timestamp suffix
  const timeSuffix = Date.now().toString(36).slice(-4);
  return `${truncatedBase.slice(0, USERNAME_POLICY.MAX_LENGTH - 5)}_${timeSuffix}`;
}

/**
 * Checks whether the user is eligible to change their username under the 30-day cooldown policy.
 */
export function checkUsernameChangeCooldown(
  lastChangedAt: number,
  now = Date.now()
): { allowed: boolean; daysRemaining: number } {
  if (!lastChangedAt || lastChangedAt <= 0) {
    return { allowed: true, daysRemaining: 0 };
  }

  const cooldownMs = USERNAME_POLICY.COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  const elapsed = now - lastChangedAt;

  if (elapsed >= cooldownMs) {
    return { allowed: true, daysRemaining: 0 };
  }

  const msRemaining = cooldownMs - elapsed;
  const daysRemaining = Math.ceil(msRemaining / (24 * 60 * 60 * 1000));

  return { allowed: false, daysRemaining };
}
