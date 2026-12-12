import {
  ChessGameResult,
  ChessMatchRecord,
  ChessRatingLedgerEntry,
} from "./types";

export const INITIAL_RATING = 1200;
export const PROVISIONAL_THRESHOLD = 10;
export const K_PROVISIONAL = 32;
export const K_ESTABLISHED = 16;
export const MIN_RATING = 100;
export const MIN_MOVES_FOR_RATED = 2; // games aborted before 2 ply (1 full turn) have no rating impact

export const INITIAL_EPA = 0;
export const MIN_EPA = 0;
export const EPA_WIN = 1;
export const EPA_LOSS = -1;
export const EPA_DRAW = 0.5;

/**
 * Computes the EPA point delta for a completed match outcome.
 * Aborted matches (< 2 ply) grant 0 delta.
 */
export function calculateEpaDelta(
  outcome: "win" | "loss" | "draw",
  totalMovesCount: number
): number {
  if (totalMovesCount < MIN_MOVES_FOR_RATED) return 0;
  if (outcome === "win") return EPA_WIN;
  if (outcome === "loss") return EPA_LOSS;
  return EPA_DRAW;
}

/**
 * Safely applies an EPA delta while enforcing a strict 0 floor (EPA never goes negative).
 */
export function applyEpaDelta(currentEpa: number, resultDelta: number): number {
  const base = Number.isFinite(currentEpa) ? currentEpa : INITIAL_EPA;
  const next = Math.max(MIN_EPA, base + resultDelta);
  return Math.round(next * 10) / 10;
}

export const POINTS_WIN = 25;
export const POINTS_DRAW = 10;
export const POINTS_LOSS = 0;
export const POINTS_STREAK_BONUS_PER_WIN = 5;
export const POINTS_MAX_STREAK_BONUS = 25;

/**
 * Calculates documented match points awarded to a player:
 * - Win: 25 base points + streak bonus (5 pts per consecutive win above 1, capped at +25)
 * - Draw: 10 points
 * - Loss or aborted (< 2 ply): 0 points
 */
export function calculateMatchPoints(params: {
  outcome: "win" | "draw" | "loss";
  newWinningStreak: number;
  totalMovesCount: number;
}): number {
  if (params.totalMovesCount < MIN_MOVES_FOR_RATED) return 0;
  if (params.outcome === "draw") return POINTS_DRAW;
  if (params.outcome === "loss") return POINTS_LOSS;
  const bonus = Math.min(
    POINTS_MAX_STREAK_BONUS,
    Math.max(0, params.newWinningStreak - 1) * POINTS_STREAK_BONUS_PER_WIN
  );
  return POINTS_WIN + bonus;
}

export interface EloCalculationResult {
  whiteDelta: number;
  blackDelta: number;
  newWhiteRating: number;
  newBlackRating: number;
  whiteExpected: number;
  blackExpected: number;
  whiteK: number;
  blackK: number;
  isAborted: boolean;
}

/**
 * Calculates the expected score for player A against player B using standard logistic curve:
 * E_A = 1 / (1 + 10^((R_B - R_A) / 400))
 */
export function calculateExpectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

/**
 * Returns the appropriate K-factor based on provisional status.
 * Provisional players (games <= 10) have K=32 to calibrate quickly.
 * Established players have K=16.
 */
export function getKFactor(ratedGamesCount: number): number {
  return ratedGamesCount < PROVISIONAL_THRESHOLD ? K_PROVISIONAL : K_ESTABLISHED;
}

/**
 * Deterministically calculates Elo rating updates for both players.
 * Ensures:
 * - Excludes unrated games (returns 0 delta)
 * - Aborted games before minimum moves return 0 delta
 * - Computes mathematically sound expected score and delta
 * - Enforces minimum rating floor
 */
export function calculateEloUpdate(params: {
  whiteRating: number;
  blackRating: number;
  result: ChessGameResult;
  whiteRatedGames: number;
  blackRatedGames: number;
  isRated: boolean;
  totalMovesCount: number;
}): EloCalculationResult {
  const {
    whiteRating,
    blackRating,
    result,
    whiteRatedGames,
    blackRatedGames,
    isRated,
    totalMovesCount,
  } = params;

  const whiteExpected = calculateExpectedScore(whiteRating, blackRating);
  const blackExpected = calculateExpectedScore(blackRating, whiteRating);
  const whiteK = getKFactor(whiteRatedGames);
  const blackK = getKFactor(blackRatedGames);

  // If game is unrated or aborted early, no rating changes occur
  const isAborted = totalMovesCount < MIN_MOVES_FOR_RATED;
  if (!isRated || isAborted) {
    return {
      whiteDelta: 0,
      blackDelta: 0,
      newWhiteRating: whiteRating,
      newBlackRating: blackRating,
      whiteExpected,
      blackExpected,
      whiteK,
      blackK,
      isAborted,
    };
  }

  // Scores: White score and Black score
  let whiteActual = 0.5;
  let blackActual = 0.5;

  if (result === "1-0") {
    whiteActual = 1.0;
    blackActual = 0.0;
  } else if (result === "0-1") {
    whiteActual = 0.0;
    blackActual = 1.0;
  } else {
    whiteActual = 0.5;
    blackActual = 0.5;
  }

  // Calculate integer deltas
  const rawWhiteDelta = whiteK * (whiteActual - whiteExpected);
  const rawBlackDelta = blackK * (blackActual - blackExpected);

  const whiteDelta = Math.round(rawWhiteDelta);
  const blackDelta = Math.round(rawBlackDelta);

  const newWhiteRating = Math.max(MIN_RATING, whiteRating + whiteDelta);
  const newBlackRating = Math.max(MIN_RATING, blackRating + blackDelta);

  return {
    whiteDelta,
    blackDelta,
    newWhiteRating,
    newBlackRating,
    whiteExpected,
    blackExpected,
    whiteK,
    blackK,
    isAborted: false,
  };
}

/**
 * Creates atomic, idempotent ledger entries for a completed match.
 * Deterministic IDs ensure repeated attempts will produce identical ledger IDs.
 */
export function generateRatingLedgerEntries(
  match: ChessMatchRecord,
  eloResult: EloCalculationResult
): ChessRatingLedgerEntry[] {
  const entries: ChessRatingLedgerEntry[] = [];
  const timestamp = match.endedAt || Date.now();

  // White player entry
  const whiteScore = match.result === "1-0" ? 1 : match.result === "0-1" ? 0 : 0.5;
  entries.push({
    id: `ledger_${match.id}_${match.white.uid}`,
    matchId: match.id,
    uid: match.white.uid,
    opponentUid: match.black.uid,
    preRating: match.white.rating,
    postRating: eloResult.newWhiteRating,
    delta: eloResult.whiteDelta,
    kFactor: eloResult.whiteK,
    expectedScore: eloResult.whiteExpected,
    actualScore: whiteScore,
    isProvisional: eloResult.whiteK === K_PROVISIONAL,
    timestamp,
  });

  // Black player entry
  const blackScore = match.result === "0-1" ? 1 : match.result === "1-0" ? 0 : 0.5;
  entries.push({
    id: `ledger_${match.id}_${match.black.uid}`,
    matchId: match.id,
    uid: match.black.uid,
    opponentUid: match.white.uid,
    preRating: match.black.rating,
    postRating: eloResult.newBlackRating,
    delta: eloResult.blackDelta,
    kFactor: eloResult.blackK,
    expectedScore: eloResult.blackExpected,
    actualScore: blackScore,
    isProvisional: eloResult.blackK === K_PROVISIONAL,
    timestamp,
  });

  return entries;
}
