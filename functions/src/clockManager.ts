/**
 * MONIX GRANDMASTER CHESS — SERVER-AUTHORITATIVE CLOCK MANAGER
 *
 * Implements authoritative clock semantics without continuous DB updates:
 * - Time controls: 10 min (600s), 15 min (900s), 30 min (1800s).
 * - Authoritative remaining time is stored at each committed move boundary.
 * - Active player's real-time remaining clock is derived from trusted server timing:
 *   remaining[activeColor] = Math.max(0, storedRemaining - (now - lastMoveAt))
 * - Resolves concurrency races between move submissions and timeout claims deterministically.
 */

import { ChessMatchDocument, ActiveColor, TimeControlSeconds, MatchError } from "./types";

export const SUPPORTED_TIME_CONTROLS: Record<TimeControlSeconds, number> = {
  600: 600 * 1000,   // 10 minutes (600,000 ms)
  900: 900 * 1000,   // 15 minutes (900,000 ms)
  1800: 1800 * 1000, // 30 minutes (1,800,000 ms)
};

export interface DerivedClocks {
  remainingWhiteMs: number;
  remainingBlackMs: number;
  isExpired: boolean;
  expiredColor?: ActiveColor;
  elapsedSinceLastMoveMs: number;
}

/**
 * Derives the active clock values from trusted server timestamp `now`.
 * Non-active player's clock is static. Active player's clock decreases by elapsed time.
 */
export function deriveAuthoritativeClocks(
  match: ChessMatchDocument,
  serverNow: number
): DerivedClocks {
  if (match.status !== "active" || match.lastMoveAt === null) {
    return {
      remainingWhiteMs: match.remainingWhiteMs,
      remainingBlackMs: match.remainingBlackMs,
      isExpired: false,
      elapsedSinceLastMoveMs: 0,
    };
  }

  const elapsed = Math.max(0, serverNow - match.lastMoveAt);

  if (match.activeColor === "w") {
    const remaining = Math.max(0, match.remainingWhiteMs - elapsed);
    const isExpired = remaining <= 0;
    return {
      remainingWhiteMs: remaining,
      remainingBlackMs: match.remainingBlackMs,
      isExpired,
      expiredColor: isExpired ? "w" : undefined,
      elapsedSinceLastMoveMs: elapsed,
    };
  } else {
    const remaining = Math.max(0, match.remainingBlackMs - elapsed);
    const isExpired = remaining <= 0;
    return {
      remainingWhiteMs: match.remainingWhiteMs,
      remainingBlackMs: remaining,
      isExpired,
      expiredColor: isExpired ? "b" : undefined,
      elapsedSinceLastMoveMs: elapsed,
    };
  }
}

/**
 * Deducts elapsed time for the active player when a move is committed.
 * If elapsed time exceeds remaining time, throws CLOCK_EXPIRED error.
 */
export function deductElapsedClockTime(
  match: ChessMatchDocument,
  serverNow: number
): {
  newRemainingWhiteMs: number;
  newRemainingBlackMs: number;
  elapsedMs: number;
} {
  const referenceTime = match.lastMoveAt ?? match.startedAt ?? serverNow;
  const elapsed = Math.max(0, serverNow - referenceTime);

  if (match.activeColor === "w") {
    const newWhite = match.remainingWhiteMs - elapsed;
    if (newWhite < 0) {
      throw new MatchError(
        "CLOCK_EXPIRED",
        `White clock expired: remaining=${match.remainingWhiteMs}ms, elapsed=${elapsed}ms.`
      );
    }
    return {
      newRemainingWhiteMs: newWhite,
      newRemainingBlackMs: match.remainingBlackMs,
      elapsedMs: elapsed,
    };
  } else {
    const newBlack = match.remainingBlackMs - elapsed;
    if (newBlack < 0) {
      throw new MatchError(
        "CLOCK_EXPIRED",
        `Black clock expired: remaining=${match.remainingBlackMs}ms, elapsed=${elapsed}ms.`
      );
    }
    return {
      newRemainingWhiteMs: match.remainingWhiteMs,
      newRemainingBlackMs: newBlack,
      elapsedMs: elapsed,
    };
  }
}

/**
 * Validates requested time control seconds.
 */
export function validateTimeControl(tcSeconds?: number): TimeControlSeconds {
  if (!tcSeconds) return 600; // Default 10 min
  if (tcSeconds in SUPPORTED_TIME_CONTROLS) {
    return tcSeconds as TimeControlSeconds;
  }
  throw new MatchError(
    "INVALID_MOVE_INPUT",
    `Unsupported time control: ${tcSeconds}s. Supported values: 600 (10m), 900 (15m), 1800 (30m).`
  );
}
