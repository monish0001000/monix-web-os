/**
 * MONIX GRANDMASTER CHESS — MULTIPLAYER GAMEPLAY & MOVE ENGINE SERVICE
 * Authoritative move execution, clock synchronization, concurrency protection,
 * draw offers, resignations, timeout enforcement, and match archiving.
 */

import { Chess } from "chess.js";
import {
  ChessMatch,
  ChessMoveRecord,
  PlayerColor,
  MatchStatus,
  ChessChallenge,
} from "./types";
import { getChessStorageAdapter, ChessStorageAdapter } from "./storageAdapter";
import { ChessMatchService } from "./matchService";

export interface SubmitMoveParams {
  matchId: string;
  from: string;
  to: string;
  promotion?: string;
  expectedPly: number;
  playerId: string;
}

export interface SubmitMoveResult {
  success: boolean;
  match: ChessMatch;
  newPly: number;
  isGameOver: boolean;
  san: string;
  error?: string;
}

export type MultiplayerErrorCode =
  | "MATCH_NOT_FOUND"
  | "MATCH_NOT_IN_PROGRESS"
  | "NOT_A_PARTICIPANT"
  | "NOT_YOUR_TURN"
  | "STALE_SEQUENCE_CONFLICT"
  | "ILLEGAL_MOVE"
  | "PLAYER_TIMEOUT"
  | "DRAW_OFFER_INVALID"
  | "GRACE_PERIOD_ACTIVE";

export class MultiplayerError extends Error {
  constructor(public readonly code: MultiplayerErrorCode, message: string) {
    super(message);
    this.name = "MultiplayerError";
  }
}

export interface LiveClockSnapshot {
  whiteMs: number;
  blackMs: number;
  activeColor: PlayerColor | null;
  isExpired: boolean;
}

/**
 * Authoritative client-side chess clock derivation from match timestamps.
 * Never writes to Firestore on timer ticks; computes exact remaining time
 * from `lastMoveAt` (falling back to `lastTurnTimestamp` / `startedAt`),
 * keeping the non-moving player's clock paused.
 */
export function computeLiveClocks(
  match: Pick<
    ChessMatch,
    | "status"
    | "currentTurn"
    | "whiteTimeRemainingMs"
    | "blackTimeRemainingMs"
    | "lastMoveAt"
    | "lastTurnTimestamp"
    | "startedAt"
  >,
  nowMs: number = Date.now()
): LiveClockSnapshot {
  if (match.status !== "IN_PROGRESS") {
    return {
      whiteMs: Math.max(0, match.whiteTimeRemainingMs),
      blackMs: Math.max(0, match.blackTimeRemainingMs),
      activeColor: null,
      isExpired: false,
    };
  }

  const refTs = match.lastMoveAt ?? match.lastTurnTimestamp ?? match.startedAt ?? nowMs;
  const elapsed = Math.max(0, nowMs - refTs);

  const whiteMs =
    match.currentTurn === "w"
      ? Math.max(0, match.whiteTimeRemainingMs - elapsed)
      : Math.max(0, match.whiteTimeRemainingMs);
  const blackMs =
    match.currentTurn === "b"
      ? Math.max(0, match.blackTimeRemainingMs - elapsed)
      : Math.max(0, match.blackTimeRemainingMs);

  const activeRemaining = match.currentTurn === "w" ? whiteMs : blackMs;

  return {
    whiteMs,
    blackMs,
    activeColor: match.currentTurn,
    isExpired: activeRemaining <= 0,
  };
}

/**
 * Applies a validated local optimistic move to a `ChessMatch` snapshot so the UI
 * can render immediately before the Firestore transaction resolves.
 */
export function applyOptimisticMove(
  match: ChessMatch,
  params: { from: string; to: string; promotion?: string; playerId: string; nowMs?: number }
): ChessMatch {
  const { from, to, promotion, playerId, nowMs = Date.now() } = params;
  if (match.status !== "IN_PROGRESS") {
    throw new MultiplayerError("MATCH_NOT_IN_PROGRESS", `Match is currently "${match.status}".`);
  }

  const isWhite = match.whitePlayer.id === playerId;
  const isBlack = match.blackPlayer.id === playerId;
  if (!isWhite && !isBlack) {
    throw new MultiplayerError("NOT_A_PARTICIPANT", "You are not a participant in this match.");
  }

  const moverColor: PlayerColor = isWhite ? "w" : "b";
  if (match.currentTurn !== moverColor) {
    throw new MultiplayerError("NOT_YOUR_TURN", `It is not ${moverColor === "w" ? "White" : "Black"}'s turn.`);
  }

  const clocks = computeLiveClocks(match, nowMs);
  if (clocks.isExpired) {
    throw new MultiplayerError("PLAYER_TIMEOUT", "Your clock has already expired.");
  }

  const engine = new Chess(match.fen);
  let moveResult: ReturnType<Chess["move"]>;
  try {
    moveResult = engine.move({ from, to, promotion: promotion || undefined });
  } catch (err: any) {
    throw new MultiplayerError("ILLEGAL_MOVE", err?.message || "Illegal move.");
  }
  if (!moveResult) {
    throw new MultiplayerError("ILLEGAL_MOVE", "Illegal move.");
  }

  const newMoves = [...match.moves, moveResult.san];
  const nextTurn: PlayerColor = moverColor === "w" ? "b" : "w";

  return {
    ...match,
    fen: engine.fen(),
    moves: newMoves,
    currentPly: newMoves.length,
    currentTurn: nextTurn,
    lastMove: { from, to },
    lastMoveAt: nowMs,
    lastTurnTimestamp: nowMs,
    whiteTimeRemainingMs: clocks.whiteMs,
    blackTimeRemainingMs: clocks.blackMs,
    drawOffer: null,
  };
}

export class ChessMultiplayerService {
  private storageOverride?: ChessStorageAdapter;

  constructor(storage?: ChessStorageAdapter) {
    this.storageOverride = storage;
  }

  private get storage(): ChessStorageAdapter {
    return this.storageOverride ?? getChessStorageAdapter();
  }

  /**
   * Authoritatively submits a chess move within an atomic storage transaction.
   * Guarantees:
   * 1. Concurrency safety: rejects out-of-order moves if expectedPly does not match match.moves.length.
   * 2. Rule validation: validates move with a fresh chess.js instance against authoritative FEN.
   * 3. Clock synchronization: deducts elapsed time from the mover's clock; detects timeouts.
   * 4. Game termination: detects checkmate, stalemate, 3-fold repetition, 50-move rule, insufficient material.
   * 5. Record keeping: updates authoritative FEN, moves SAN list, and full move records.
   * 6. Match archiving: automatically writes to persistent match archive & rating system on completion.
   */
  async submitMove(params: SubmitMoveParams): Promise<SubmitMoveResult> {
    const { matchId, from, to, promotion, expectedPly, playerId } = params;

    const txResult = await this.storage.runTransaction(async (tx) => {
      const match = await tx.getMatch(matchId);
      if (!match) {
        throw new MultiplayerError("MATCH_NOT_FOUND", `Match "${matchId}" not found.`);
      }

      if (match.status !== "IN_PROGRESS") {
        throw new MultiplayerError(
          "MATCH_NOT_IN_PROGRESS",
          `Cannot make move: match is currently "${match.status}".`
        );
      }

      const isWhite = match.whitePlayer.id === playerId;
      const isBlack = match.blackPlayer.id === playerId;
      if (!isWhite && !isBlack) {
        throw new MultiplayerError(
          "NOT_A_PARTICIPANT",
          `User "${playerId}" is not a participant in match "${matchId}".`
        );
      }

      const moverColor: PlayerColor = isWhite ? "w" : "b";
      if (match.currentTurn !== moverColor) {
        throw new MultiplayerError(
          "NOT_YOUR_TURN",
          `It is not ${moverColor === "w" ? "White" : "Black"}'s turn.`
        );
      }

      // Concurrency / Sequence check
      const currentPly = match.moves.length;
      if (expectedPly !== currentPly) {
        throw new MultiplayerError(
          "STALE_SEQUENCE_CONFLICT",
          `Move conflict: client expected ply ${expectedPly}, but authoritative ply is ${currentPly}.`
        );
      }

      // Reconstruct board position from authoritative FEN
      let engine: Chess;
      try {
        engine = new Chess(match.fen);
      } catch (err) {
        throw new MultiplayerError(
          "ILLEGAL_MOVE",
          `Failed to load authoritative FEN "${match.fen}": ${String(err)}`
        );
      }

      // Attempt the move on chess.js
      let moveResult: any;
      try {
        moveResult = engine.move({
          from,
          to,
          promotion: promotion || undefined,
        });
      } catch (err: any) {
        throw new MultiplayerError(
          "ILLEGAL_MOVE",
          `Illegal move "${from}-${to}": ${err?.message || "Rejected by chess engine rules."}`
        );
      }

      if (!moveResult) {
        throw new MultiplayerError(
          "ILLEGAL_MOVE",
          `Illegal move "${from}-${to}" rejected by chess engine.`
        );
      }

      const now = Date.now();
      const lastTurnTime = match.lastMoveAt ?? match.lastTurnTimestamp ?? match.startedAt ?? now;
      const elapsedMs = Math.max(0, now - lastTurnTime);

      let whiteTimeRemainingMs = match.whiteTimeRemainingMs;
      let blackTimeRemainingMs = match.blackTimeRemainingMs;

      if (moverColor === "w") {
        whiteTimeRemainingMs = Math.max(0, whiteTimeRemainingMs - elapsedMs);
      } else {
        blackTimeRemainingMs = Math.max(0, blackTimeRemainingMs - elapsedMs);
      }

      // Reject moves if the moving player's clock has already expired
      const moverTime = moverColor === "w" ? whiteTimeRemainingMs : blackTimeRemainingMs;
      if (moverTime <= 0) {
        throw new MultiplayerError(
          "PLAYER_TIMEOUT",
          `Time expired for ${moverColor === "w" ? "White" : "Black"}; move rejected.`
        );
      }

      // Check game termination
      let status: MatchStatus = "IN_PROGRESS";
      let winner: PlayerColor | "draw" | null = null;
      let endReason: string | undefined = undefined;

      if (engine.isCheckmate()) {
        status = "COMPLETED";
        winner = moverColor;
        endReason = "checkmate";
      } else if (engine.isStalemate()) {
        status = "COMPLETED";
        winner = "draw";
        endReason = "stalemate";
      } else if (engine.isDraw()) {
        status = "COMPLETED";
        winner = "draw";
        endReason = "draw";
      }

      const newMoves = [...match.moves, moveResult.san];
      const newPly = newMoves.length;

      const moveRecord: ChessMoveRecord = {
        from,
        to,
        promotion,
        san: moveResult.san,
        ply: newPly,
        color: moverColor,
        timestamp: now,
        whiteTimeRemainingMs,
        blackTimeRemainingMs,
      };

      const nextTurn: PlayerColor = moverColor === "w" ? "b" : "w";

      const updatedMatch: ChessMatch = {
        ...match,
        fen: engine.fen(),
        moves: newMoves,
        moveRecords: [...(match.moveRecords || []), moveRecord],
        currentPly: newPly,
        currentTurn: status === "COMPLETED" ? match.currentTurn : nextTurn,
        lastMove: { from, to },
        lastMoveAt: now,
        lastTurnTimestamp: now,
        whiteTimeRemainingMs,
        blackTimeRemainingMs,
        status,
        winner,
        endReason,
        drawOffer: null, // clear any outstanding draw offer after a move
        completedAt: status === "COMPLETED" ? now : undefined,
      };

      await tx.setMatch(updatedMatch);

      return {
        success: true,
        match: updatedMatch,
        newPly,
        isGameOver: status === "COMPLETED",
        san: moveResult.san,
      };
    });

    if (txResult.isGameOver) {
      void this.archiveCompletedMatch(txResult.match);
    }

    return txResult;
  }

  /**
   * Optimistically applies a move to the UI immediately and rolls back if the
   * authoritative transaction rejects it (e.g. stale ply, timeout, or illegal move).
   */
  async submitMoveOptimistic(
    params: SubmitMoveParams & {
      currentMatch: ChessMatch;
      onOptimisticUpdate: (optimisticMatch: ChessMatch) => void;
      onRollback: (previousMatch: ChessMatch, error: Error) => void;
    }
  ): Promise<SubmitMoveResult> {
    const { currentMatch, onOptimisticUpdate, onRollback, ...moveParams } = params;
    const optimisticMatch = applyOptimisticMove(currentMatch, moveParams);
    onOptimisticUpdate(optimisticMatch);

    try {
      return await this.submitMove(moveParams);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      onRollback(currentMatch, error);
      throw error;
    }
  }

  /**
   * Resigns the match for the calling player.
   */
  async resignMatch(matchId: string, playerId: string): Promise<ChessMatch> {
    const completed = await this.storage.runTransaction(async (tx) => {
      const match = await tx.getMatch(matchId);
      if (!match) {
        throw new MultiplayerError("MATCH_NOT_FOUND", `Match "${matchId}" not found.`);
      }

      if (match.status !== "IN_PROGRESS" && match.status !== "READY" && match.status !== "WAITING_FOR_PLAYERS") {
        throw new MultiplayerError(
          "MATCH_NOT_IN_PROGRESS",
          `Cannot resign: match is currently ${match.status}.`
        );
      }

      const isWhite = match.whitePlayer.id === playerId;
      const isBlack = match.blackPlayer.id === playerId;
      if (!isWhite && !isBlack) {
        throw new MultiplayerError("NOT_A_PARTICIPANT", "You are not a participant in this match.");
      }

      const winner: PlayerColor = isWhite ? "b" : "w";
      const now = Date.now();

      const updatedMatch: ChessMatch = {
        ...match,
        status: "COMPLETED",
        winner,
        endReason: "resignation",
        resignedBy: playerId,
        drawOffer: null,
        completedAt: now,
      };

      await tx.setMatch(updatedMatch);
      return updatedMatch;
    });

    void this.archiveCompletedMatch(completed);
    return completed;
  }

  /**
   * Explicit walkout / leave match or abandonment forfeit.
   * Immediately closes the match and awards the win to the opponent.
   */
  async forfeitMatch(
    matchId: string,
    playerId: string,
    reason: "forfeit" | "abandonment" = "forfeit"
  ): Promise<ChessMatch> {
    const completed = await this.storage.runTransaction(async (tx) => {
      const match = await tx.getMatch(matchId);
      if (!match) {
        throw new MultiplayerError("MATCH_NOT_FOUND", `Match "${matchId}" not found.`);
      }
      if (match.status === "COMPLETED" || match.status === "ABORTED") {
        return match;
      }

      const isWhite = match.whitePlayer.id === playerId;
      const isBlack = match.blackPlayer.id === playerId;
      if (!isWhite && !isBlack) {
        throw new MultiplayerError("NOT_A_PARTICIPANT", "You are not a participant in this match.");
      }

      const winner: PlayerColor = isWhite ? "b" : "w";
      const now = Date.now();

      const updatedMatch: ChessMatch = {
        ...match,
        status: "COMPLETED",
        winner,
        endReason: reason,
        forfeitedBy: playerId,
        drawOffer: null,
        completedAt: now,
      };

      await tx.setMatch(updatedMatch);
      return updatedMatch;
    });

    if (completed.status === "COMPLETED") {
      void this.archiveCompletedMatch(completed);
    }
    return completed;
  }

  /**
   * Claims an abandonment win after the opponent's disconnection grace period expires.
   */
  async claimDisconnectForfeit(
    matchId: string,
    claimantId: string,
    gracePeriodMs = 60_000
  ): Promise<ChessMatch> {
    const completed = await this.storage.runTransaction(async (tx) => {
      const match = await tx.getMatch(matchId);
      if (!match || match.status !== "IN_PROGRESS") {
        throw new MultiplayerError("MATCH_NOT_IN_PROGRESS", "Match is not active.");
      }

      const isWhite = match.whitePlayer.id === claimantId;
      const isBlack = match.blackPlayer.id === claimantId;
      if (!isWhite && !isBlack) {
        throw new MultiplayerError("NOT_A_PARTICIPANT", "Not a participant in this match.");
      }

      const oppConnected = isWhite ? match.blackConnected : match.whiteConnected;
      const oppLastHb = isWhite ? match.blackLastHeartbeat : match.whiteLastHeartbeat;
      const oppDisconnectedAt = isWhite ? match.blackDisconnectedAt : match.whiteDisconnectedAt;
      const now = Date.now();
      const refTime = oppDisconnectedAt ?? oppLastHb;

      if (oppConnected !== false && (!refTime || now - refTime < gracePeriodMs)) {
        throw new MultiplayerError(
          "GRACE_PERIOD_ACTIVE",
          "Opponent reconnection grace period has not expired yet."
        );
      }
      if (oppConnected === false && oppDisconnectedAt && now - oppDisconnectedAt < gracePeriodMs) {
        throw new MultiplayerError(
          "GRACE_PERIOD_ACTIVE",
          "Opponent reconnection grace period has not expired yet."
        );
      }

      const claimantColor: PlayerColor = isWhite ? "w" : "b";
      const updatedMatch: ChessMatch = {
        ...match,
        status: "COMPLETED",
        winner: claimantColor,
        endReason: "abandonment",
        forfeitedBy: isWhite ? match.blackPlayer.id : match.whitePlayer.id,
        drawOffer: null,
        completedAt: now,
      };

      await tx.setMatch(updatedMatch);
      return updatedMatch;
    });

    void this.archiveCompletedMatch(completed);
    return completed;
  }

  /**
   * Offers a draw to the opponent.
   */
  async offerDraw(matchId: string, playerId: string): Promise<ChessMatch> {
    return await this.storage.runTransaction(async (tx) => {
      const match = await tx.getMatch(matchId);
      if (!match || match.status !== "IN_PROGRESS") {
        throw new MultiplayerError("MATCH_NOT_IN_PROGRESS", "Match is not active.");
      }

      const isWhite = match.whitePlayer.id === playerId;
      const isBlack = match.blackPlayer.id === playerId;
      if (!isWhite && !isBlack) {
        throw new MultiplayerError("NOT_A_PARTICIPANT", "Not a participant in this match.");
      }

      if (match.drawOffer) {
        throw new MultiplayerError("DRAW_OFFER_INVALID", "A draw offer is already pending.");
      }

      const offeringColor: PlayerColor = isWhite ? "w" : "b";
      const updatedMatch: ChessMatch = {
        ...match,
        drawOffer: offeringColor,
      };

      await tx.setMatch(updatedMatch);
      return updatedMatch;
    });
  }

  /**
   * Responds to an incoming draw offer (accept or decline).
   */
  async respondDraw(matchId: string, playerId: string, accept: boolean): Promise<ChessMatch> {
    const updated = await this.storage.runTransaction(async (tx) => {
      const match = await tx.getMatch(matchId);
      if (!match || match.status !== "IN_PROGRESS") {
        throw new MultiplayerError("MATCH_NOT_IN_PROGRESS", "Match is not active.");
      }

      const isWhite = match.whitePlayer.id === playerId;
      const isBlack = match.blackPlayer.id === playerId;
      if (!isWhite && !isBlack) {
        throw new MultiplayerError("NOT_A_PARTICIPANT", "Not a participant in this match.");
      }

      const responderColor: PlayerColor = isWhite ? "w" : "b";
      if (!match.drawOffer || match.drawOffer === responderColor) {
        throw new MultiplayerError("DRAW_OFFER_INVALID", "No pending draw offer to respond to.");
      }

      const now = Date.now();

      if (accept) {
        const updatedMatch: ChessMatch = {
          ...match,
          status: "COMPLETED",
          winner: "draw",
          endReason: "draw",
          drawOffer: null,
          completedAt: now,
        };
        await tx.setMatch(updatedMatch);
        return updatedMatch;
      } else {
        const updatedMatch: ChessMatch = {
          ...match,
          drawOffer: null,
        };
        await tx.setMatch(updatedMatch);
        return updatedMatch;
      }
    });

    if (updated.status === "COMPLETED") {
      void this.archiveCompletedMatch(updated);
    }
    return updated;
  }

  /**
   * Claims a win on time if the opponent's clock has expired.
   */
  async claimTimeout(matchId: string, claimantId: string): Promise<ChessMatch> {
    const completed = await this.storage.runTransaction(async (tx) => {
      const match = await tx.getMatch(matchId);
      if (!match || match.status !== "IN_PROGRESS") {
        throw new MultiplayerError("MATCH_NOT_IN_PROGRESS", "Match is not active.");
      }

      const isWhite = match.whitePlayer.id === claimantId;
      const isBlack = match.blackPlayer.id === claimantId;
      if (!isWhite && !isBlack) {
        throw new MultiplayerError("NOT_A_PARTICIPANT", "Not a participant in this match.");
      }

      const claimantColor: PlayerColor = isWhite ? "w" : "b";
      const opponentColor: PlayerColor = isWhite ? "b" : "w";
      const now = Date.now();

      const lastTurnTime = match.lastMoveAt ?? match.lastTurnTimestamp ?? match.startedAt ?? now;
      const elapsed = Math.max(0, now - lastTurnTime);

      let whiteTimeRemainingMs = match.whiteTimeRemainingMs;
      let blackTimeRemainingMs = match.blackTimeRemainingMs;

      if (match.currentTurn === "w") {
        whiteTimeRemainingMs = Math.max(0, whiteTimeRemainingMs - elapsed);
      } else {
        blackTimeRemainingMs = Math.max(0, blackTimeRemainingMs - elapsed);
      }

      const opponentTime = opponentColor === "w" ? whiteTimeRemainingMs : blackTimeRemainingMs;
      if (opponentTime > 0) {
        throw new MultiplayerError("PLAYER_TIMEOUT", "Opponent time has not expired yet.");
      }

      const updatedMatch: ChessMatch = {
        ...match,
        status: "COMPLETED",
        winner: claimantColor,
        endReason: "timeout",
        whiteTimeRemainingMs,
        blackTimeRemainingMs,
        completedAt: now,
      };

      await tx.setMatch(updatedMatch);
      return updatedMatch;
    });

    void this.archiveCompletedMatch(completed);
    return completed;
  }

  /**
   * Updates player connection heartbeat & lightweight telemetry (latency / downlink)
   * without writing per-second clock values.
   */
  async sendHeartbeat(
    matchId: string,
    playerId: string,
    role?: PlayerColor,
    telemetry?: { latencyMs?: number | null; downlinkMbps?: number | null }
  ): Promise<void> {
    try {
      const now = Date.now();
      if (this.storage.updateMatchFields && role) {
        const patch: Partial<ChessMatch> =
          role === "w"
            ? {
                whiteConnected: true,
                whiteLastHeartbeat: now,
                whiteDisconnectedAt: null,
                ...(telemetry?.latencyMs !== undefined ? { whiteLatencyMs: telemetry.latencyMs } : {}),
                ...(telemetry?.downlinkMbps !== undefined ? { whiteDownlinkMbps: telemetry.downlinkMbps } : {}),
              }
            : {
                blackConnected: true,
                blackLastHeartbeat: now,
                blackDisconnectedAt: null,
                ...(telemetry?.latencyMs !== undefined ? { blackLatencyMs: telemetry.latencyMs } : {}),
                ...(telemetry?.downlinkMbps !== undefined ? { blackDownlinkMbps: telemetry.downlinkMbps } : {}),
              };
        await this.storage.updateMatchFields(matchId, patch);
        return;
      }

      await this.storage.runTransaction(async (tx) => {
        const match = await tx.getMatch(matchId);
        if (!match || match.status === "COMPLETED" || match.status === "ABORTED") return;

        const isWhite = match.whitePlayer.id === playerId;
        const isBlack = match.blackPlayer.id === playerId;

        if (isWhite) {
          await tx.updateMatch(matchId, {
            whiteConnected: true,
            whiteLastHeartbeat: now,
            whiteDisconnectedAt: null,
            ...(telemetry?.latencyMs !== undefined ? { whiteLatencyMs: telemetry.latencyMs } : {}),
            ...(telemetry?.downlinkMbps !== undefined ? { whiteDownlinkMbps: telemetry.downlinkMbps } : {}),
          });
        } else if (isBlack) {
          await tx.updateMatch(matchId, {
            blackConnected: true,
            blackLastHeartbeat: now,
            blackDisconnectedAt: null,
            ...(telemetry?.latencyMs !== undefined ? { blackLatencyMs: telemetry.latencyMs } : {}),
            ...(telemetry?.downlinkMbps !== undefined ? { blackDownlinkMbps: telemetry.downlinkMbps } : {}),
          });
        }
      });
    } catch {
      // Non-critical background ping
    }
  }

  /**
   * Best-effort notification when a player hides/closes their browser tab during an active match.
   */
  async markDisconnected(matchId: string, playerId: string, role?: PlayerColor): Promise<void> {
    try {
      const now = Date.now();
      if (this.storage.updateMatchFields && role) {
        await this.storage.updateMatchFields(
          matchId,
          role === "w"
            ? { whiteConnected: false, whiteDisconnectedAt: now }
            : { blackConnected: false, blackDisconnectedAt: now }
        );
        return;
      }
      await this.storage.runTransaction(async (tx) => {
        const match = await tx.getMatch(matchId);
        if (!match || match.status === "COMPLETED" || match.status === "ABORTED") return;
        const isWhite = match.whitePlayer.id === playerId;
        const isBlack = match.blackPlayer.id === playerId;
        if (isWhite) {
          await tx.updateMatch(matchId, { whiteConnected: false, whiteDisconnectedAt: now });
        } else if (isBlack) {
          await tx.updateMatch(matchId, { blackConnected: false, blackDisconnectedAt: now });
        }
      });
    } catch {
      // Best effort on pagehide
    }
  }

  /**
   * Retrieves active match for user if any exists (to resume on refresh).
   */
  async getActiveMatchForUser(userId: string): Promise<ChessMatch | null> {
    const activeId =
      typeof localStorage !== "undefined"
        ? localStorage.getItem("monix_chess_active_match_id")
        : null;

    if (activeId) {
      const match = await this.storage.getMatch(activeId);
      if (
        match &&
        (match.status === "WAITING_FOR_PLAYERS" ||
          match.status === "READY" ||
          match.status === "IN_PROGRESS")
      ) {
        if (match.whitePlayer.id === userId || match.blackPlayer.id === userId) {
          return match;
        }
      }
      if (match && match.status === "COMPLETED") {
        if (typeof localStorage !== "undefined") {
          localStorage.removeItem("monix_chess_active_match_id");
        }
      }
    }

    if (this.storage.findActiveMatchForUser) {
      const found = await this.storage.findActiveMatchForUser(userId);
      if (found) {
        this.setActiveMatchId(found.id);
        return found;
      }
    }

    return null;
  }

  /**
   * Sets the active match ID in local storage for refresh recovery.
   */
  setActiveMatchId(matchId: string | null): void {
    if (typeof localStorage === "undefined") return;
    if (matchId) {
      localStorage.setItem("monix_chess_active_match_id", matchId);
    } else {
      localStorage.removeItem("monix_chess_active_match_id");
    }
  }

  /**
   * Subscribes to real-time updates for an authoritative match.
   */
  subscribeMatch(matchId: string, callback: (match: ChessMatch | null) => void): () => void {
    return this.storage.subscribeMatch(matchId, callback);
  }

  /**
   * Subscribes to real-time challenges involving this user.
   */
  subscribeUserChallenges(userId: string, callback: (challenges: ChessChallenge[]) => void): () => void {
    return this.storage.subscribeUserChallenges(userId, callback);
  }

  /**
   * Archives a completed match into permanent stats and Elo rating ledger.
   */
  private async archiveCompletedMatch(match: ChessMatch): Promise<void> {
    try {
      const gameResult =
        match.winner === "w" ? "1-0" : match.winner === "b" ? "0-1" : "1/2-1/2";
      const winner =
        match.winner === "w" ? "white" : match.winner === "b" ? "black" : "draw";
      const termination =
        match.endReason === "checkmate"
          ? "checkmate"
          : match.endReason === "stalemate"
          ? "stalemate"
          : match.endReason === "timeout"
          ? "timeout"
          : match.endReason === "resignation" || match.endReason === "resign"
          ? "resignation"
          : "draw";

      await ChessMatchService.recordCompletedMatch({
        id: match.id,
        white: {
          uid: match.whitePlayer.id,
          displayName: match.whitePlayer.name,
          avatarUrl: match.whitePlayer.avatar,
          rating: match.whitePlayer.rating || 1500,
        },
        black: {
          uid: match.blackPlayer.id,
          displayName: match.blackPlayer.name,
          avatarUrl: match.blackPlayer.avatar,
          rating: match.blackPlayer.rating || 1500,
        },
        result: gameResult,
        winner,
        termination,
        timeControl: {
          initialSeconds: match.timeControlSeconds,
          incrementSeconds: 0,
          name: match.timeControl,
        },
        moves: match.moves,
        finalFen: match.fen,
        rated: true,
        mode: "online",
        startedAt: match.startedAt || match.createdAt,
        endedAt: match.completedAt || Date.now(),
        participants: [match.whitePlayer.id, match.blackPlayer.id],
        idempotencyKey: `online_match_${match.id}`,
      });
    } catch (err) {
      console.warn("[MultiplayerService] Failed to record completed match in ledger:", err);
    }
  }
}

// Global multiplayer service instance
let defaultMultiplayerService: ChessMultiplayerService | null = null;

export function getChessMultiplayerService(): ChessMultiplayerService {
  if (!defaultMultiplayerService) {
    defaultMultiplayerService = new ChessMultiplayerService();
  }
  return defaultMultiplayerService;
}
