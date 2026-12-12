/**
 * MONIX GRANDMASTER CHESS — AUTHENTICATION & PLAYER IDENTITY TYPES
 * Authoritative schema compliant with MONIX Web OS Workstream A.
 */

import type { User } from "firebase/auth";

export type PresenceState = "online" | "offline" | "in_game" | "idle";
export type PlayerTitle = "GM" | "IM" | "FM" | "NM" | "OPERATIVE" | null;

export interface RatingCategoryStats {
  rating: number;
  rd: number; // Rating Deviation (Glicko-2)
  vol: number; // Rating Volatility (Glicko-2)
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  highestRating: number;
  lowestRating: number;
}

export interface PlayerStatistics {
  uid: string;
  bullet: RatingCategoryStats;
  blitz: RatingCategoryStats;
  rapid: RatingCategoryStats;
  daily: RatingCategoryStats;
  pve: {
    gamesPlayed: number;
    wins: number;
    losses: number;
    draws: number;
    highestTierDefeated: string | null;
  };
  overall: {
    totalGames: number;
    totalWins: number;
    totalLosses: number;
    totalDraws: number;
    winRate: number; // 0 - 100%
    currentWinStreak: number;
    bestWinStreak: number;
  };
  updatedAt: number;
}

export interface ChessUserPreferences {
  theme: "dark" | "light";
  boardStyle: "monix_neon" | "cyber_slate" | "classic_wood" | "terminal_green";
  pieceStyle: "cyber_vector" | "neo_hologram" | "classic";
  soundEnabled: boolean;
  autoQueen: boolean;
  showLegalMoves: boolean;
  showHighlights: boolean;
  confirmResignation: boolean;
}

/**
 * Public Player Profile: safe for other players and public leaderboards to see.
 * Strictly NEVER contains user email, phone number, or private credentials.
 */
export interface ChessPlayerProfile {
  uid: string; // Immutable primary key (Firebase Auth UID)
  username: string; // Unique, collision-safe identifier (lowercase alphanumeric + _)
  usernameLower?: string; // Indexed lowercase username for Firestore prefix search
  displayName: string;
  displayNameLower?: string;
  photoURL: string | null;
  customAvatarUrl?: string | null;
  bio?: string;
  title?: PlayerTitle;
  rank?: string;
  points?: number;
  epa?: number;
  rating?: number;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number;
  status: PresenceState;
  ratings: {
    bullet: number;
    blitz: number;
    rapid: number;
  };
  stats: PlayerStatistics;
  preferences: ChessUserPreferences;
}

export function computePlayerRank(elo: number): {
  rank: string;
  tierColor: string;
  nextTierElo: number | null;
} {
  if (elo >= 2400) return { rank: "Grandmaster", tierColor: "#ff6600", nextTierElo: null };
  if (elo >= 2200) return { rank: "International Master", tierColor: "#ff0080", nextTierElo: 2400 };
  if (elo >= 2000) return { rank: "National Master", tierColor: "#a855f7", nextTierElo: 2200 };
  if (elo >= 1800) return { rank: "Candidate Master", tierColor: "#00e5ff", nextTierElo: 2000 };
  if (elo >= 1600) return { rank: "Strategist", tierColor: "#38bdf8", nextTierElo: 1800 };
  if (elo >= 1400) return { rank: "Operative", tierColor: "#4ade80", nextTierElo: 1600 };
  if (elo >= 1200) return { rank: "Tactician", tierColor: "#fbbf24", nextTierElo: 1400 };
  return { rank: "Cadet", tierColor: "#94a3b8", nextTierElo: 1200 };
}

/**
 * Private Account Settings: readable and writable ONLY by the owning authenticated user.
 */
export interface ChessPrivateAccount {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  providerId: string;
  usernameLastChangedAt: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * Username reservation document in `/usernames/{username}`.
 * Maps unique username to owner UID to guarantee uniqueness at the database level.
 */
export interface UsernameReservation {
  username: string;
  uid: string;
  createdAt: number;
}

export type AuthState =
  | "unauthenticated"
  | "authenticating"
  | "phone_verification_required"
  | "authenticated"
  | "error";

export interface AuthErrorInfo {
  code: string;
  message: string;
  recoverable: boolean;
  rawError?: unknown;
}

export interface UsernameValidationResult {
  valid: boolean;
  error?: string;
}

export const USERNAME_POLICY = {
  MIN_LENGTH: 3,
  MAX_LENGTH: 20,
  REGEX: /^[a-z0-9_]{3,20}$/,
  COOLDOWN_DAYS: 30,
  RESERVED_NAMES: new Set([
    "admin",
    "administrator",
    "system",
    "root",
    "monix",
    "monix_os",
    "moderator",
    "mod",
    "support",
    "security",
    "guest",
    "anonymous",
    "bot",
    "ai",
    "computer",
    "grandmaster",
    "gm",
    "superuser",
    "chess",
    "operator",
    "operative",
    "staff",
    "official",
    "null",
    "undefined",
    "verified",
  ]),
};

export function createDefaultCategoryStats(initialRating = 1200): RatingCategoryStats {
  return {
    rating: initialRating,
    rd: 350,
    vol: 0.06,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    highestRating: initialRating,
    lowestRating: initialRating,
  };
}

export function createDefaultPlayerStats(uid: string): PlayerStatistics {
  const now = Date.now();
  return {
    uid,
    bullet: createDefaultCategoryStats(1200),
    blitz: createDefaultCategoryStats(1200),
    rapid: createDefaultCategoryStats(1200),
    daily: createDefaultCategoryStats(1200),
    pve: {
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      highestTierDefeated: null,
    },
    overall: {
      totalGames: 0,
      totalWins: 0,
      totalLosses: 0,
      totalDraws: 0,
      winRate: 0,
      currentWinStreak: 0,
      bestWinStreak: 0,
    },
    updatedAt: now,
  };
}

export function createDefaultPreferences(): ChessUserPreferences {
  return {
    theme: "light",
    boardStyle: "monix_neon",
    pieceStyle: "cyber_vector",
    soundEnabled: true,
    autoQueen: true,
    showLegalMoves: true,
    showHighlights: true,
    confirmResignation: true,
  };
}
