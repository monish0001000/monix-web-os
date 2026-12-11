/**
 * MONIX GRANDMASTER CHESS — TRUSTED RATING ENGINE (ELO)
 * Calculates post-match rating adjustments idempotently upon match completion.
 */

import { MatchResult, PlayerRating } from "./types";

export const DEFAULT_INITIAL_RATING = 1500;
export const DEFAULT_INITIAL_RD = 350;

/**
 * Calculates expected score E = 1 / (1 + 10^((oppRating - playerRating) / 400))
 */
export function calculateExpectedScore(playerRating: number, opponentRating: number): number {
  return 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
}

/**
 * Determines K-factor based on games played:
 * - K=32 for provisional players (<30 games)
 * - K=16 for established players
 */
export function getKFactor(gamesPlayed: number): number {
  return gamesPlayed < 30 ? 32 : 16;
}

export interface RatingAdjustmentResult {
  newWhiteRating: number;
  newBlackRating: number;
  whiteDelta: number;
  blackDelta: number;
}

/**
 * Computes authoritative Elo rating updates for both players.
 */
export function calculateRatingAdjustment(
  whiteRecord: PlayerRating,
  blackRecord: PlayerRating,
  result: MatchResult
): RatingAdjustmentResult {
  if (result === "*") {
    return {
      newWhiteRating: whiteRecord.rating,
      newBlackRating: blackRecord.rating,
      whiteDelta: 0,
      blackDelta: 0,
    };
  }

  const whiteExpected = calculateExpectedScore(whiteRecord.rating, blackRecord.rating);
  const blackExpected = calculateExpectedScore(blackRecord.rating, whiteRecord.rating);

  let whiteScore = 0.5;
  let blackScore = 0.5;

  if (result === "1-0") {
    whiteScore = 1.0;
    blackScore = 0.0;
  } else if (result === "0-1") {
    whiteScore = 0.0;
    blackScore = 1.0;
  }

  const kWhite = getKFactor(whiteRecord.gamesPlayed);
  const kBlack = getKFactor(blackRecord.gamesPlayed);

  const whiteDelta = Math.round(kWhite * (whiteScore - whiteExpected));
  const blackDelta = Math.round(kBlack * (blackScore - blackExpected));

  return {
    newWhiteRating: Math.max(100, whiteRecord.rating + whiteDelta),
    newBlackRating: Math.max(100, blackRecord.rating + blackDelta),
    whiteDelta,
    blackDelta,
  };
}

/**
 * Creates a default rating record for a new player.
 */
export function createDefaultPlayerRating(uid: string, now: number): PlayerRating {
  return {
    uid,
    rating: DEFAULT_INITIAL_RATING,
    rd: DEFAULT_INITIAL_RD,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    updatedAt: now,
  };
}
