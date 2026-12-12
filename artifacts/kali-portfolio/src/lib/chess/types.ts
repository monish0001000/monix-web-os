/**
 * MONIX GRANDMASTER CHESS — WORKSTREAM 0 SHARED SCHEMA & CONTRACTS
 * Authoritative data model for Chess Challenges, Invitations, Matches, and Presence.
 */

export type TimeControl = "30s" | "1m" | "3m" | "5m" | "10m" | "15m" | "30m";

export const ALLOWED_TIME_CONTROLS: readonly TimeControl[] = [
  "30s",
  "1m",
  "3m",
  "5m",
  "10m",
  "15m",
  "30m",
] as const;

export const TIME_CONTROL_SECONDS: Record<TimeControl, number> = {
  "30s": 30,
  "1m": 60,
  "3m": 180,
  "5m": 300,
  "10m": 600,
  "15m": 900,
  "30m": 1800,
};

export const TIME_CONTROL_DESCRIPTIONS: Record<TimeControl, { label: string; mode: string; detail: string }> = {
  "30s": {
    label: "30 sec",
    mode: "Hyperbullet",
    detail: "30 seconds per player • Instant reflex duel",
  },
  "1m": {
    label: "1 min",
    mode: "Bullet",
    detail: "1 minute per player • Fast-paced bullet",
  },
  "3m": {
    label: "3 min",
    mode: "Blitz",
    detail: "3 minutes per player • Sharp blitz tactics",
  },
  "5m": {
    label: "5 min",
    mode: "Blitz",
    detail: "5 minutes per player • Classic blitz match",
  },
  "10m": {
    label: "10 min",
    mode: "Rapid",
    detail: "10 minutes per player • Quick tactical contest",
  },
  "15m": {
    label: "15 min",
    mode: "Rapid",
    detail: "15 minutes per player • Balanced competitive chess",
  },
  "30m": {
    label: "30 min",
    mode: "Classical",
    detail: "30 minutes per player • Deep strategic calculations",
  },
};

export type ChallengeStatus =
  | "PENDING"
  | "ACCEPTED"
  | "DECLINED"
  | "EXPIRED"
  | "CANCELLED";

export type MatchStatus =
  | "WAITING_FOR_PLAYERS"
  | "READY"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "ABORTED";

export type PlayerColor = "w" | "b";

export interface ChessUserIdentity {
  id: string; // Firebase Auth UID or verified peer ID
  name: string;
  avatar?: string;
  rating?: number;
}

export interface ChessPlayer extends ChessUserIdentity {
  color: PlayerColor;
  confirmed: boolean; // Both clients must confirm ready before board starts
  confirmedAt?: number;
}

export interface ChessChallenge {
  id: string;
  challengerId: string;
  challengerName: string;
  challengerAvatar?: string;
  recipientId: string;
  recipientName: string;
  recipientAvatar?: string;
  timeControl: TimeControl;
  timeControlSeconds: number;
  status: ChallengeStatus;
  createdAt: number;
  expiresAt: number;
  resolvedAt?: number;
  matchId?: string;
  declineReason?: string;
  cancelReason?: string;
  isRematch?: boolean;
  previousMatchId?: string;
}

export interface ChessMatch {
  id: string;
  challengeId: string;
  participants?: string[];
  timeControl: TimeControl;
  timeControlSeconds: number;
  whitePlayer: ChessPlayer;
  blackPlayer: ChessPlayer;
  status: MatchStatus;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  currentTurn: PlayerColor;
  fen: string;
  moves: string[];
  moveRecords?: ChessMoveRecord[];
  currentPly?: number;
  lastMove?: { from: string; to: string } | null;
  lastMoveAt?: number;
  lastTurnTimestamp?: number;
  whiteTimeRemainingMs: number;
  blackTimeRemainingMs: number;
  winner?: PlayerColor | "draw" | null;
  endReason?: string;
  drawOffer?: PlayerColor | null;
  whiteConnected?: boolean;
  blackConnected?: boolean;
  whiteLastHeartbeat?: number;
  blackLastHeartbeat?: number;
  whiteDisconnectedAt?: number | null;
  blackDisconnectedAt?: number | null;
  whiteLatencyMs?: number | null;
  blackLatencyMs?: number | null;
  whiteDownlinkMbps?: number | null;
  blackDownlinkMbps?: number | null;
  resignedBy?: string;
  forfeitedBy?: string;
  abortedBy?: string;
  processedMoveIds?: string[];
  matchVersion?: number;
}

export interface ChessMoveRecord {
  from: string;
  to: string;
  promotion?: string;
  san: string;
  ply: number;
  color: PlayerColor;
  timestamp: number;
  whiteTimeRemainingMs: number;
  blackTimeRemainingMs: number;
}

// ─── Match History & Rating Archive Schema ────────────────────────────────────

export type ChessTermination =
  | "checkmate"
  | "stalemate"
  | "draw"
  | "resignation"
  | "forfeit"
  | "abandonment"
  | "timeout";

export type ChessGameResult = "1-0" | "0-1" | "1/2-1/2";
export type ChessWinner = "white" | "black" | "draw";

export interface ChessMatchTimeControl {
  initialSeconds: number;
  incrementSeconds: number;
  name: string;
}

export interface ChessPlayerInfo {
  uid: string;
  displayName: string;
  avatarUrl?: string;
  rating: number;
  ratingDelta?: number;
}

export interface ChessMatchRecord {
  id: string;
  white: ChessPlayerInfo;
  black: ChessPlayerInfo;
  result: ChessGameResult;
  winner: ChessWinner;
  termination: ChessTermination;
  timeControl: ChessMatchTimeControl;
  moves: string[];
  finalFen: string;
  pgn: string;
  rated: boolean;
  mode: "pve" | "pvp" | "online";
  difficulty?: string;
  startedAt: number;
  endedAt: number;
  participants: string[];
  idempotencyKey: string;
  processed: boolean;
}

export interface ChessPlayerStats {
  games: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface ChessPlayerProfile {
  uid: string;
  displayName: string;
  email?: string | null;
  photoURL?: string | null;
  rating: number;
  provisional: boolean;
  peakRating: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  points?: number;
  epa?: number;
  currentStreak?: number;
  bestStreak?: number;
  whiteStats: ChessPlayerStats;
  blackStats: ChessPlayerStats;
  createdAt: number;
  updatedAt: number;
}

export interface RatingProgressionPoint {
  matchId: string;
  timestamp: number;
  rating: number;
  delta: number;
  opponentUid: string;
  opponentName: string;
  opponentRating: number;
  result: ChessGameResult;
  isWin: boolean;
  isDraw: boolean;
  isProvisional: boolean;
}

export interface ChessRatingLedgerEntry {
  id: string;
  matchId: string;
  uid: string;
  opponentUid: string;
  preRating: number;
  postRating: number;
  delta: number;
  kFactor: number;
  expectedScore: number;
  actualScore: number;
  isProvisional: boolean;
  timestamp: number;
}

export type ResultFilter = "all" | "win" | "loss" | "draw";
export type DateRangeFilter = "all" | "24h" | "7d" | "30d";
export type ColorFilter = "all" | "w" | "b";
export type TimeControlFilter = "all" | "bullet" | "blitz" | "rapid" | "classical";

export interface MatchHistoryFilters {
  result?: ResultFilter;
  dateRange?: DateRangeFilter;
  opponent?: string;
  color?: ColorFilter;
  timeControl?: TimeControlFilter;
}

export interface PaginatedMatchesResult {
  matches: ChessMatchRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface OpponentHeadToHead {
  opponentUid: string;
  opponentName: string;
  opponentRating: number;
  opponentAvatar?: string;
  totalGames: number;
  playerWins: number;
  opponentWins: number;
  draws: number;
  recentMatches: ChessMatchRecord[];
}

export interface FriendPresence {
  id: string;
  name: string;
  avatar?: string;
  status: "online" | "in-game" | "offline";
  lastSeen: number;
  rating?: number;
  customStatus?: string;
}

export type ChallengeLifecycleErrorCode =
  | "INVALID_TIME_CONTROL"
  | "SELF_CHALLENGE_FORBIDDEN"
  | "RECIPIENT_INELIGIBLE"
  | "CHALLENGE_NOT_FOUND"
  | "CHALLENGE_EXPIRED"
  | "CHALLENGE_ALREADY_RESOLVED"
  | "UNAUTHORIZED_ACTION"
  | "CONCURRENT_ACCEPT_CONFLICT"
  | "MATCH_NOT_FOUND"
  | "MATCH_ALREADY_STARTED"
  | "RATE_LIMITED"
  | "DUPLICATE_CHALLENGE"
  | "ALREADY_IN_MATCH";

export class ChallengeLifecycleError extends Error {
  constructor(
    public readonly code: ChallengeLifecycleErrorCode,
    message: string,
    public readonly retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "ChallengeLifecycleError";
  }
}
