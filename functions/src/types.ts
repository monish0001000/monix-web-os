/**
 * MONIX GRANDMASTER CHESS — AUTHORITATIVE MULTIPLAYER ENGINE
 * Master Architecture Contract & Data Schemas (Workstream D & Workstream 0 Compliant)
 */

export type MatchStatus = "pending" | "active" | "completed" | "abandoned";
export type MatchResult = "1-0" | "0-1" | "1/2-1/2" | "*";
export type ActiveColor = "w" | "b";
export type TimeControlSeconds = 600 | 900 | 1800; // 10, 15, 30 minutes

export type TerminationReason =
  | "checkmate"
  | "stalemate"
  | "insufficient_material"
  | "threefold_repetition"
  | "fifty_move_rule"
  | "timeout"
  | "resignation"
  | "draw_agreement"
  | "abandoned";

export interface PlayerPresence {
  isOnline: boolean;
  lastSeenAt: number; // Server epoch ms
  disconnectGraceUntil: number | null; // Server epoch ms (null when online)
}

export interface MatchMove {
  ply: number; // 1-indexed ply number
  san: string; // Standard Algebraic Notation (e.g., "e4", "Nf3", "O-O")
  uci: string; // UCI format (e.g., "e2e4", "g1f3", "e1g1")
  from: string; // e.g., "e2"
  to: string; // e.g., "e4"
  promotion?: string; // "q" | "r" | "b" | "n"
  fenAfter: string; // Authoritative FEN after move was applied
  playedBy: ActiveColor;
  playedByUid: string;
  playedAt: number; // Trusted server timestamp epoch ms
  elapsedMs: number; // Clock time consumed on this move
  remainingWhiteMs: number;
  remainingBlackMs: number;
  idempotencyKey?: string;
}

export interface ChessMatchDocument {
  matchId: string;
  schemaVersion: number; // Fixed at 1 for current contract
  whiteUid: string;
  blackUid: string;
  status: MatchStatus;
  timeControlSeconds: TimeControlSeconds;
  initialClockMs: number; // 600000, 900000, or 1800000
  remainingWhiteMs: number;
  remainingBlackMs: number;
  activeColor: ActiveColor;
  initialFen: string; // Initial position (defaults to standard starting FEN)
  positionFen: string; // Current authoritative board FEN
  plyCount: number; // Total plies played (0 initially)
  lastAcceptedPly: number; // Sequence number of last accepted move
  startedAt: number | null; // Server epoch ms when match became active
  lastMoveAt: number | null; // Server epoch ms of last committed move
  createdAt: number; // Server epoch ms when created
  updatedAt: number; // Server epoch ms when updated
  result: MatchResult | null; // "1-0" | "0-1" | "1/2-1/2" | null while in progress
  winnerUid: string | null;
  terminationReason: TerminationReason | null;
  drawOfferFrom: string | null; // UID of player who offered draw, or null
  rematchRequestedBy: string | null; // UID of player who requested rematch
  rematchMatchId: string | null; // Linked matchId if rematch was accepted
  whitePresence: PlayerPresence;
  blackPresence: PlayerPresence;
  moves: MatchMove[]; // Authoritative ordered move history
  pgn: string; // Durable standard PGN
  sanHistory: string[]; // Ordered SAN list for rapid replay & threefold checks
  ratingProcessed?: boolean; // Prevents duplicate rating finalization
}

export interface PlayerRating {
  uid: string;
  rating: number; // Default 1500
  rd: number; // Rating deviation (default 350)
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  updatedAt: number;
}

// ─── Realtime Delivery Channel Payloads ─────────────────────────────────────
export interface LiveMatchDelta {
  matchId: string;
  plyCount: number;
  lastAcceptedPly: number;
  activeColor: ActiveColor;
  positionFen: string;
  lastMove: MatchMove | null;
  remainingWhiteMs: number;
  remainingBlackMs: number;
  lastMoveAt: number | null;
  status: MatchStatus;
  result: MatchResult | null;
  terminationReason: TerminationReason | null;
  drawOfferFrom: string | null;
  whiteIsOnline: boolean;
  blackIsOnline: boolean;
}

export interface LivePresenceRecord {
  uid: string;
  matchId: string;
  isOnline: boolean;
  lastSeenAt: number;
}

// ─── Operation Request / Response Types ─────────────────────────────────────
export interface AuthContext {
  uid: string;
  email?: string | null;
}

export interface CreateMatchRequest {
  opponentUid?: string;
  timeControlSeconds?: TimeControlSeconds;
  preferredColor?: "w" | "b" | "random";
  initialFen?: string;
}

export interface CreateMatchResponse {
  success: boolean;
  matchId: string;
  match: ChessMatchDocument;
}

export interface JoinMatchRequest {
  matchId: string;
}

export interface JoinMatchResponse {
  success: boolean;
  match: ChessMatchDocument;
}

export interface SubmitMoveRequest {
  matchId: string;
  from: string; // e.g. "e2"
  to: string; // e.g. "e4"
  promotion?: string; // "q" | "r" | "b" | "n"
  expectedPly: number; // Client's expected ply (must equal match.plyCount + 1)
  idempotencyKey?: string;
}

export interface SubmitMoveResponse {
  success: boolean;
  committedPly: number;
  positionFen: string;
  san: string;
  uci: string;
  activeColor: ActiveColor;
  remainingWhiteMs: number;
  remainingBlackMs: number;
  status: MatchStatus;
  result: MatchResult | null;
  terminationReason: TerminationReason | null;
  isGameOver: boolean;
  idempotentReplay?: boolean;
}

export interface ResignMatchRequest {
  matchId: string;
}

export interface ResignMatchResponse {
  success: boolean;
  match: ChessMatchDocument;
}

export interface OfferDrawRequest {
  matchId: string;
}

export interface OfferDrawResponse {
  success: boolean;
  drawOfferFrom: string;
}

export interface RespondDrawOfferRequest {
  matchId: string;
  accept: boolean;
}

export interface RespondDrawOfferResponse {
  success: boolean;
  accepted: boolean;
  match: ChessMatchDocument;
}

export interface ClaimDrawRequest {
  matchId: string;
  claimType: "threefold_repetition" | "fifty_move_rule" | "insufficient_material";
}

export interface ClaimDrawResponse {
  success: boolean;
  match: ChessMatchDocument;
}

export interface ClaimTimeoutRequest {
  matchId: string;
}

export interface ClaimTimeoutResponse {
  success: boolean;
  match: ChessMatchDocument;
}

export interface ClaimAbandonmentRequest {
  matchId: string;
}

export interface ClaimAbandonmentResponse {
  success: boolean;
  match: ChessMatchDocument;
}

export interface RequestRematchRequest {
  matchId: string;
}

export interface RequestRematchResponse {
  success: boolean;
  rematchRequestedBy: string;
}

export interface AcceptRematchRequest {
  matchId: string;
}

export interface AcceptRematchResponse {
  success: boolean;
  newMatchId: string;
  newMatch: ChessMatchDocument;
}

export interface GetMatchStateRequest {
  matchId: string;
}

export interface GetMatchStateResponse {
  success: boolean;
  match: ChessMatchDocument;
  derivedClocks: {
    remainingWhiteMs: number;
    remainingBlackMs: number;
    isExpired: boolean;
    expiredColor?: ActiveColor;
  };
}

export interface UpdatePresenceRequest {
  matchId: string;
  isOnline: boolean;
}

export interface UpdatePresenceResponse {
  success: boolean;
  isOnline: boolean;
  disconnectGraceUntil: number | null;
}

// ─── Match Error Codes ──────────────────────────────────────────────────────
export type MatchErrorCode =
  | "UNAUTHENTICATED"
  | "NOT_PARTICIPANT"
  | "MATCH_NOT_FOUND"
  | "MATCH_NOT_ACTIVE"
  | "MATCH_ALREADY_FULL"
  | "OUT_OF_TURN"
  | "STALE_PLY"
  | "INVALID_MOVE_INPUT"
  | "ILLEGAL_MOVE"
  | "CLOCK_EXPIRED"
  | "CLOCK_NOT_EXPIRED"
  | "NO_DRAW_OFFER_PENDING"
  | "CANNOT_ACCEPT_OWN_DRAW_OFFER"
  | "DRAW_CLAIM_INVALID"
  | "GRACE_PERIOD_ACTIVE"
  | "PLAYER_NOT_DISCONNECTED"
  | "MATCH_ALREADY_FINALIZED"
  | "REMATCH_NOT_REQUESTED"
  | "CANNOT_ACCEPT_OWN_REMATCH"
  | "SELF_CHALLENGE_FORBIDDEN"
  | "CHALLENGE_NOT_FOUND"
  | "EXPIRED_CHALLENGE"
  | "CHALLENGE_NOT_PENDING"
  | "UNAUTHORIZED"
  | "SELF_ACCEPT_FORBIDDEN"
  | "SELF_FRIEND_FORBIDDEN"
  | "ALREADY_FRIENDS"
  | "REQUEST_ALREADY_SENT"
  | "BLOCKED"
  | "FRIEND_REQUEST_NOT_FOUND"
  | "REQUEST_NOT_PENDING"
  | "NOT_FRIENDS"
  | "FORBIDDEN";

export class MatchError extends Error {
  constructor(public readonly code: MatchErrorCode, message: string) {
    super(message);
    this.name = "MatchError";
  }
}
