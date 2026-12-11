/**
 * MONIX GRANDMASTER CHESS — AUTHORITATIVE MULTIPLAYER & PERSISTENCE CONTRACTS
 * 
 * Strict shared TypeScript interface specifications for MONIX Online Chess.
 * All clients (Web UI) and server endpoints (Cloud Functions) MUST adhere
 * strictly to these schema contracts.
 */

// ─── Basic Primitives ─────────────────────────────────────────────────────────

export type PlayerColor = 'w' | 'b';
export type TimeControlType = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'custom';
export type MatchStatus = 'pending' | 'in_progress' | 'completed' | 'aborted';
export type PresenceState = 'online' | 'offline' | 'in_game' | 'idle';
export type FriendRequestStatus = 'pending' | 'accepted' | 'declined' | 'blocked';
export type ChallengeStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';

export type GameTerminationReason =
  | 'checkmate'
  | 'timeout'
  | 'resignation'
  | 'stalemate'
  | 'threefold_repetition'
  | 'insufficient_material'
  | 'fifty_move_rule'
  | 'agreement'
  | 'abandonment';

// ─── 1. User Profile & Preferences ───────────────────────────────────────────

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
  theme: 'dark' | 'light';
  boardStyle: 'monix_neon' | 'cyber_slate' | 'classic_wood' | 'terminal_green';
  pieceStyle: 'cyber_vector' | 'neo_hologram' | 'classic';
  soundEnabled: boolean;
  autoQueen: boolean;
  showLegalMoves: boolean;
  showHighlights: boolean;
  confirmResignation: boolean;
}

export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string;
  photoURL: string | null;
  customAvatarUrl?: string | null;
  bio?: string;
  title?: 'GM' | 'IM' | 'FM' | 'NM' | 'OPERATIVE' | null;
  createdAt: number;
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

// ─── 2. Social & Presence ─────────────────────────────────────────────────────

export interface FriendRelationship {
  id: string; // Composite ID: `${minUid}_${maxUid}`
  userAId: string;
  userBId: string;
  requesterId: string;
  addresseeId: string;
  status: FriendRequestStatus;
  createdAt: number;
  updatedAt: number;
}

export interface Presence {
  uid: string;
  displayName: string;
  photoURL: string | null;
  state: PresenceState;
  activeMatchId: string | null;
  lastSeen: number;
  platform: 'web_desktop' | 'web_mobile';
  clientVersion: string;
}

// ─── 3. Challenges & Matchmaking ──────────────────────────────────────────────

export interface TimeControlConfig {
  type: TimeControlType;
  initialSeconds: number; // e.g. 180 for 3 min, 600 for 10 min
  incrementSeconds: number; // e.g. 0, 1, 2, 5
}

export interface Challenge {
  id: string;
  challengerUid: string;
  challengerDisplayName: string;
  challengerPhotoURL: string | null;
  challengerRating: number;
  challengeeUid: string | null; // null for open public lobby challenge
  challengeeDisplayName: string | null;
  challengeeRating: number | null;
  timeControl: TimeControlConfig;
  rated: boolean;
  preferredColor: 'w' | 'b' | 'random';
  status: ChallengeStatus;
  matchId: string | null; // set once challenge is accepted and match spawned
  createdAt: number;
  expiresAt: number;
}

// ─── 4. Authoritative Match State & Chess Moves ───────────────────────────────

export interface MatchPlayerInfo {
  uid: string;
  displayName: string;
  photoURL: string | null;
  rating: number;
  ratingDelta?: number;
  isOnline: boolean;
  disconnectedAt?: number | null;
}

export interface MatchClockState {
  whiteRemainingMs: number;
  blackRemainingMs: number;
  turnStartedAt: number; // Server epoch timestamp ms when current turn began
  lastMoveTimestamp: number; // Server epoch timestamp ms of last completed move
  serverTimeOffsetMs?: number; // Estimated client-to-server clock offset
}

export interface ChessMove {
  ply: number; // 1-based sequential ply (1 = white 1st, 2 = black 1st, 3 = white 2nd...)
  moveNumber: number; // Full move number: Math.floor((ply + 1) / 2)
  color: PlayerColor;
  from: string; // e.g. 'e2'
  to: string; // e.g. 'e4'
  promotion?: 'q' | 'r' | 'b' | 'n';
  san: string; // e.g. 'e4', 'Nf3', 'O-O', 'Qxf7#'
  captured?: string | null;
  fenBefore: string;
  fenAfter: string;
  spentTimeMs: number;
  whiteTimeRemainingMs: number;
  blackTimeRemainingMs: number;
  timestamp: number; // Server timestamp ms
  idempotencyKey: string; // Unique idempotency hash: `${matchId}_ply_${ply}`
}

export interface MatchResult {
  winner: PlayerColor | null; // null represents draw
  reason: GameTerminationReason;
  whiteRatingDelta: number;
  blackRatingDelta: number;
  whiteNewRating: number;
  blackNewRating: number;
  finalFen: string;
  pgn: string;
  completedAt: number;
}

export interface OnlineMatch {
  id: string;
  whitePlayer: MatchPlayerInfo;
  blackPlayer: MatchPlayerInfo;
  timeControl: TimeControlConfig;
  rated: boolean;
  status: MatchStatus;
  currentFen: string;
  currentPly: number; // Authoritative sequence number
  activeTurn: PlayerColor;
  clocks: MatchClockState;
  moveHistory: ChessMove[];
  drawOfferedBy: PlayerColor | null;
  result: MatchResult | null;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
  lastActivityAt: number;
}

// ─── 5. Durable Game History & Archives ───────────────────────────────────────

export interface GameHistorySummary {
  matchId: string;
  whiteUid: string;
  blackUid: string;
  whiteDisplayName: string;
  blackDisplayName: string;
  whiteRating: number;
  blackRating: number;
  winner: PlayerColor | null;
  reason: GameTerminationReason;
  timeControl: TimeControlConfig;
  rated: boolean;
  playedAt: number;
  totalPlies: number;
  finalFen: string;
}

export interface GameHistoryDetail extends GameHistorySummary {
  pgn: string;
  moves: ChessMove[];
}

// ─── 6. Cloud Functions Callable API Contracts ────────────────────────────────

export interface MakeMoveRequest {
  matchId: string;
  expectedPly: number; // Guard against race conditions and concurrent submits
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
  idempotencyKey: string;
}

export interface MakeMoveResponse {
  success: boolean;
  ply: number;
  fen: string;
  san: string;
  isGameOver: boolean;
  result?: MatchResult;
  error?: string;
}

export interface ClaimTimeoutRequest {
  matchId: string;
}

export interface ClaimTimeoutResponse {
  success: boolean;
  timeoutConfirmed: boolean;
  result?: MatchResult;
  error?: string;
}

export interface ResignMatchRequest {
  matchId: string;
}

export interface ResignMatchResponse {
  success: boolean;
  result?: MatchResult;
  error?: string;
}

export interface OfferDrawRequest {
  matchId: string;
}

export interface RespondDrawRequest {
  matchId: string;
  accept: boolean;
}

export interface CreateChallengeRequest {
  challengeeUid?: string | null;
  timeControl: TimeControlConfig;
  rated: boolean;
  preferredColor: 'w' | 'b' | 'random';
}

export interface RespondChallengeRequest {
  challengeId: string;
  accept: boolean;
}

export interface CancelChallengeRequest {
  challengeId: string;
}
