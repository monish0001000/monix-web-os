/**
 * MONIX GRANDMASTER CHESS — AUTHORITATIVE MATCH SERVICE
 * Core backend service enforcing security, correctness, ACID transactions,
 * authoritative clock deduction, and realtime distribution.
 */

import {
  ChessMatchDocument,
  MatchError,
  AuthContext,
  CreateMatchRequest,
  CreateMatchResponse,
  JoinMatchRequest,
  JoinMatchResponse,
  SubmitMoveRequest,
  SubmitMoveResponse,
  ResignMatchRequest,
  ResignMatchResponse,
  OfferDrawRequest,
  OfferDrawResponse,
  RespondDrawOfferRequest,
  RespondDrawOfferResponse,
  ClaimDrawRequest,
  ClaimDrawResponse,
  ClaimTimeoutRequest,
  ClaimTimeoutResponse,
  ClaimAbandonmentRequest,
  ClaimAbandonmentResponse,
  RequestRematchRequest,
  RequestRematchResponse,
  AcceptRematchRequest,
  AcceptRematchResponse,
  GetMatchStateRequest,
  GetMatchStateResponse,
  UpdatePresenceRequest,
  UpdatePresenceResponse,
  MatchMove,
  ActiveColor,
} from "./types";
import {
  START_POSITION_FEN,
  validateAndApplyMove,
  replayMoveHistory,
  generatePGN,
  hasInsufficientMatingMaterial,
  getHalfMoveClock,
} from "./rulesEngine";
import {
  SUPPORTED_TIME_CONTROLS,
  validateTimeControl,
  deriveAuthoritativeClocks,
} from "./clockManager";
import {
  calculateRatingAdjustment,
  createDefaultPlayerRating,
} from "./ratingEngine";
import { ITransactionStore, TransactionContext } from "./store/transactionStore";
import { IRealtimeChannel, buildLiveDelta } from "./realtimeChannel";

export const DISCONNECT_GRACE_PERIOD_MS = 60 * 1000; // 60 seconds

export interface MatchServiceDependencies {
  store: ITransactionStore;
  realtime: IRealtimeChannel;
  timeProvider?: () => number;
}

export class MatchService {
  private store: ITransactionStore;
  private realtime: IRealtimeChannel;
  private getTime: () => number;

  constructor(deps: MatchServiceDependencies) {
    this.store = deps.store;
    this.realtime = deps.realtime;
    this.getTime = deps.timeProvider ?? (() => Date.now());
  }

  // ─── 1. CREATE MATCH ───────────────────────────────────────────────────────
  async createMatch(
    req: CreateMatchRequest,
    auth: AuthContext
  ): Promise<CreateMatchResponse> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Valid authentication is required to create a match.");
    }

    const tc = validateTimeControl(req.timeControlSeconds);
    const clockMs = SUPPORTED_TIME_CONTROLS[tc];
    const now = this.getTime();
    const matchId = `match_${now}_${Math.random().toString(36).substring(2, 9)}`;

    let whiteUid = auth.uid;
    let blackUid = req.opponentUid ?? "";

    if (req.preferredColor === "b") {
      blackUid = auth.uid;
      whiteUid = req.opponentUid ?? "";
    } else if (req.preferredColor === "random") {
      if (Math.random() < 0.5) {
        whiteUid = auth.uid;
        blackUid = req.opponentUid ?? "";
      } else {
        blackUid = auth.uid;
        whiteUid = req.opponentUid ?? "";
      }
    }

    const isDirectMatch = Boolean(req.opponentUid && whiteUid && blackUid);
    const status = isDirectMatch ? "active" : "pending";
    const initialFen = req.initialFen ?? START_POSITION_FEN;

    const match: ChessMatchDocument = {
      matchId,
      schemaVersion: 1,
      whiteUid,
      blackUid,
      status,
      timeControlSeconds: tc,
      initialClockMs: clockMs,
      remainingWhiteMs: clockMs,
      remainingBlackMs: clockMs,
      activeColor: "w",
      initialFen,
      positionFen: initialFen,
      plyCount: 0,
      lastAcceptedPly: 0,
      startedAt: status === "active" ? now : null,
      lastMoveAt: status === "active" ? now : null,
      createdAt: now,
      updatedAt: now,
      result: null,
      winnerUid: null,
      terminationReason: null,
      drawOfferFrom: null,
      rematchRequestedBy: null,
      rematchMatchId: null,
      whitePresence: {
        isOnline: whiteUid === auth.uid,
        lastSeenAt: now,
        disconnectGraceUntil: null,
      },
      blackPresence: {
        isOnline: blackUid === auth.uid,
        lastSeenAt: now,
        disconnectGraceUntil: null,
      },
      moves: [],
      pgn: "",
      sanHistory: [],
      ratingProcessed: false,
    };

    await this.store.runTransaction(async (txn) => {
      txn.setMatch(match);
    });

    await this.realtime.publishMatchDelta(buildLiveDelta(match));

    return { success: true, matchId, match };
  }

  // ─── 2. JOIN MATCH ─────────────────────────────────────────────────────────
  async joinMatch(
    req: JoinMatchRequest,
    auth: AuthContext
  ): Promise<JoinMatchResponse> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Valid authentication is required to join a match.");
    }

    const now = this.getTime();
    let updatedMatch: ChessMatchDocument | null = null;

    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", `Match "${req.matchId}" was not found.`);

      if (match.status !== "pending") {
        if (match.whiteUid === auth.uid || match.blackUid === auth.uid) {
          // Already a participant reconnecting
          updatedMatch = match;
          return;
        }
        throw new MatchError("MATCH_ALREADY_FULL", "Match is not open for new participants.");
      }

      if (match.whiteUid === auth.uid || match.blackUid === auth.uid) {
        updatedMatch = match;
        return;
      }

      if (!match.whiteUid) {
        match.whiteUid = auth.uid;
        match.whitePresence.isOnline = true;
        match.whitePresence.lastSeenAt = now;
      } else if (!match.blackUid) {
        match.blackUid = auth.uid;
        match.blackPresence.isOnline = true;
        match.blackPresence.lastSeenAt = now;
      } else {
        throw new MatchError("MATCH_ALREADY_FULL", "Match already has two players.");
      }

      match.status = "active";
      match.startedAt = now;
      match.lastMoveAt = now;
      match.updatedAt = now;

      txn.setMatch(match);
      updatedMatch = match;
    });

    if (!updatedMatch) {
      throw new MatchError("MATCH_NOT_FOUND", "Could not complete join.");
    }

    await this.realtime.publishMatchDelta(buildLiveDelta(updatedMatch));

    return { success: true, match: updatedMatch };
  }

  // ─── 3. SUBMIT MOVE (TRUSTED 12-STEP SERVER OPERATION) ─────────────────────
  async submitMove(
    req: SubmitMoveRequest,
    auth: AuthContext
  ): Promise<SubmitMoveResponse> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication is required to submit a move.");
    }

    const now = this.getTime();
    let committedResponse: SubmitMoveResponse | null = null;
    let finalMatchState: ChessMatchDocument | null = null;
    let timeoutAdjudicated = false;
    let timeoutMessage = "";

    await this.store.runTransaction(async (txn) => {
      // Step 1 & 2: Fetch and verify active match
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", `Match "${req.matchId}" not found.`);

      if (match.status !== "active") {
        throw new MatchError("MATCH_NOT_ACTIVE", `Match is not active (current status: "${match.status}").`);
      }

      // Step 3: Verify user is an active participant
      const isWhite = match.whiteUid === auth.uid;
      const isBlack = match.blackUid === auth.uid;
      if (!isWhite && !isBlack) {
        throw new MatchError("NOT_PARTICIPANT", "You are not a participant in this match.");
      }
      const playerColor: ActiveColor = isWhite ? "w" : "b";

      // Step 4: Verify idempotency / duplicate submission
      if (req.idempotencyKey && match.moves.length > 0) {
        const lastMove = match.moves[match.moves.length - 1];
        if (lastMove.idempotencyKey === req.idempotencyKey) {
          committedResponse = {
            success: true,
            committedPly: lastMove.ply,
            positionFen: match.positionFen,
            san: lastMove.san,
            uci: lastMove.uci,
            activeColor: match.activeColor,
            remainingWhiteMs: match.remainingWhiteMs,
            remainingBlackMs: match.remainingBlackMs,
            status: match.status,
            result: match.result,
            terminationReason: match.terminationReason,
            isGameOver: (match.status as string) === "completed",
            idempotentReplay: true,
          };
          finalMatchState = match;
          return;
        }
      }

      // Step 5: Verify expected position version / ply sequence
      const nextExpectedPly = match.plyCount + 1;
      if (req.expectedPly !== nextExpectedPly) {
        throw new MatchError(
          "STALE_PLY",
          `Expected ply ${req.expectedPly} does not match server sequence (${nextExpectedPly}).`
        );
      }

      // Step 6: Verify authenticated player's turn
      if (match.activeColor !== playerColor) {
        throw new MatchError("OUT_OF_TURN", `It is ${match.activeColor === "w" ? "White" : "Black"}'s turn.`);
      }

      // Step 7: Authoritative clock deduction & timeout rejection
      const lastReferenceTime = match.lastMoveAt ?? match.startedAt ?? now;
      const elapsedMs = Math.max(0, now - lastReferenceTime);

      let newWhiteMs = match.remainingWhiteMs;
      let newBlackMs = match.remainingBlackMs;

      if (playerColor === "w") {
        newWhiteMs = match.remainingWhiteMs - elapsedMs;
        if (newWhiteMs <= 0) {
          // Authoritative clock expired: adjudicate timeout loss
          match.remainingWhiteMs = 0;
          match.status = "completed";
          match.terminationReason = "timeout";
          match.updatedAt = now;

          // FIDE 6.9: check if black has insufficient mating material
          const chessCheck = replayMoveHistory(match.moves, match.initialFen);
          if (hasInsufficientMatingMaterial(chessCheck, "b")) {
            match.result = "1/2-1/2";
            match.winnerUid = null;
          } else {
            match.result = "0-1";
            match.winnerUid = match.blackUid;
          }

          match.pgn = generatePGN(match.whiteUid, match.blackUid, match.result ?? "*", match.moves);
          await this.finalizeRatings(match, txn, now);
          txn.setMatch(match);
          finalMatchState = match;
          timeoutAdjudicated = true;
          timeoutMessage = `White's clock expired (${match.remainingWhiteMs}ms remaining, ${elapsedMs}ms elapsed). Game adjudicated as timeout.`;
          return;
        }
      } else {
        newBlackMs = match.remainingBlackMs - elapsedMs;
        if (newBlackMs <= 0) {
          // Authoritative clock expired: adjudicate timeout loss
          match.remainingBlackMs = 0;
          match.status = "completed";
          match.terminationReason = "timeout";
          match.updatedAt = now;

          // FIDE 6.9: check if white has insufficient mating material
          const chessCheck = replayMoveHistory(match.moves, match.initialFen);
          if (hasInsufficientMatingMaterial(chessCheck, "w")) {
            match.result = "1/2-1/2";
            match.winnerUid = null;
          } else {
            match.result = "1-0";
            match.winnerUid = match.whiteUid;
          }

          match.pgn = generatePGN(match.whiteUid, match.blackUid, match.result ?? "*", match.moves);
          await this.finalizeRatings(match, txn, now);
          txn.setMatch(match);
          finalMatchState = match;
          timeoutAdjudicated = true;
          timeoutMessage = `Black's clock expired (${match.remainingBlackMs}ms remaining, ${elapsedMs}ms elapsed). Game adjudicated as timeout.`;
          return;
        }
      }

      // Step 8 & 9: Parse & validate move using trusted rules engine
      const executionResult = validateAndApplyMove(
        match.moves,
        match.positionFen,
        {
          from: req.from,
          to: req.to,
          promotion: req.promotion,
        },
        match.initialFen
      );

      // Step 10: Build committed move record
      const committedMove: MatchMove = {
        ply: nextExpectedPly,
        san: executionResult.san,
        uci: executionResult.uci,
        from: executionResult.from,
        to: executionResult.to,
        promotion: executionResult.promotion,
        fenAfter: executionResult.fenAfter,
        playedBy: playerColor,
        playedByUid: auth.uid,
        playedAt: now,
        elapsedMs,
        remainingWhiteMs: Math.max(0, newWhiteMs),
        remainingBlackMs: Math.max(0, newBlackMs),
        idempotencyKey: req.idempotencyKey,
      };

      // Step 11: Atomic update of state
      match.moves.push(committedMove);
      match.sanHistory.push(committedMove.san);
      match.plyCount = nextExpectedPly;
      match.lastAcceptedPly = nextExpectedPly;
      match.positionFen = executionResult.fenAfter;
      match.activeColor = executionResult.nextActiveColor;
      match.remainingWhiteMs = Math.max(0, newWhiteMs);
      match.remainingBlackMs = Math.max(0, newBlackMs);
      match.lastMoveAt = now;
      match.updatedAt = now;
      match.drawOfferFrom = null; // A move cancels any pending draw offer

      // Update presence timestamp for player
      if (playerColor === "w") {
        match.whitePresence.lastSeenAt = now;
        match.whitePresence.isOnline = true;
        match.whitePresence.disconnectGraceUntil = null;
      } else {
        match.blackPresence.lastSeenAt = now;
        match.blackPresence.isOnline = true;
        match.blackPresence.disconnectGraceUntil = null;
      }

      // Game ending conditions
      if (executionResult.isGameOver) {
        match.status = "completed";
        match.result = executionResult.result;
        match.terminationReason = executionResult.terminationReason;
        match.winnerUid = executionResult.result === "1-0" ? match.whiteUid : executionResult.result === "0-1" ? match.blackUid : null;
        await this.finalizeRatings(match, txn, now);
      }

      // Regenerate durable PGN
      match.pgn = generatePGN(
        match.whiteUid,
        match.blackUid,
        match.result ?? "*",
        match.moves
      );

      txn.setMatch(match);
      finalMatchState = match;

      committedResponse = {
        success: true,
        committedPly: nextExpectedPly,
        positionFen: match.positionFen,
        san: committedMove.san,
        uci: committedMove.uci,
        activeColor: match.activeColor,
        remainingWhiteMs: match.remainingWhiteMs,
        remainingBlackMs: match.remainingBlackMs,
        status: match.status,
        result: match.result,
        terminationReason: match.terminationReason,
        isGameOver: match.status === "completed",
      };
    });

    if (timeoutAdjudicated && finalMatchState) {
      await this.realtime.publishMatchDelta(buildLiveDelta(finalMatchState));
      throw new MatchError("CLOCK_EXPIRED", timeoutMessage);
    }

    if (!committedResponse || !finalMatchState) {
      throw new MatchError("ILLEGAL_MOVE", "Move transaction did not complete.");
    }

    // Step 12: Publish committed live delta to realtime channel
    const lastCommittedMove = (finalMatchState as ChessMatchDocument).moves.slice(-1)[0] ?? null;
    await this.realtime.publishMatchDelta(buildLiveDelta(finalMatchState, lastCommittedMove));

    return committedResponse;
  }

  // ─── 4. CLAIM TIMEOUT ──────────────────────────────────────────────────────
  async claimTimeout(
    req: ClaimTimeoutRequest,
    auth: AuthContext
  ): Promise<ClaimTimeoutResponse> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication is required to claim a timeout.");
    }

    const now = this.getTime();
    let updatedMatch: ChessMatchDocument | null = null;

    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");

      if (match.status !== "active") {
        throw new MatchError("MATCH_NOT_ACTIVE", "Match is not active.");
      }

      if (match.whiteUid !== auth.uid && match.blackUid !== auth.uid) {
        throw new MatchError("NOT_PARTICIPANT", "You are not a participant in this match.");
      }

      const derived = deriveAuthoritativeClocks(match, now);
      if (!derived.isExpired || !derived.expiredColor) {
        throw new MatchError("CLOCK_NOT_EXPIRED", "The active player's clock has not expired.");
      }

      const timedOutColor = derived.expiredColor;
      match.status = "completed";
      match.terminationReason = "timeout";
      match.updatedAt = now;

      if (timedOutColor === "w") {
        match.remainingWhiteMs = 0;
        const chessCheck = replayMoveHistory(match.moves, match.initialFen);
        if (hasInsufficientMatingMaterial(chessCheck, "b")) {
          match.result = "1/2-1/2";
          match.winnerUid = null;
        } else {
          match.result = "0-1";
          match.winnerUid = match.blackUid;
        }
      } else {
        match.remainingBlackMs = 0;
        const chessCheck = replayMoveHistory(match.moves, match.initialFen);
        if (hasInsufficientMatingMaterial(chessCheck, "w")) {
          match.result = "1/2-1/2";
          match.winnerUid = null;
        } else {
          match.result = "1-0";
          match.winnerUid = match.whiteUid;
        }
      }

      match.pgn = generatePGN(match.whiteUid, match.blackUid, match.result ?? "*", match.moves);
      await this.finalizeRatings(match, txn, now);
      txn.setMatch(match);
      updatedMatch = match;
    });

    if (!updatedMatch) throw new MatchError("MATCH_NOT_FOUND", "Timeout claim failed.");
    await this.realtime.publishMatchDelta(buildLiveDelta(updatedMatch));
    return { success: true, match: updatedMatch };
  }

  // ─── 5. RESIGN MATCH ───────────────────────────────────────────────────────
  async resignMatch(
    req: ResignMatchRequest,
    auth: AuthContext
  ): Promise<ResignMatchResponse> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication is required to resign.");
    }

    const now = this.getTime();
    let updatedMatch: ChessMatchDocument | null = null;

    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");

      if (match.status === "completed" || match.status === "abandoned") {
        // Idempotent: already ended
        updatedMatch = match;
        return;
      }

      const isWhite = match.whiteUid === auth.uid;
      const isBlack = match.blackUid === auth.uid;
      if (!isWhite && !isBlack) {
        throw new MatchError("NOT_PARTICIPANT", "You are not a participant in this match.");
      }

      match.status = "completed";
      match.terminationReason = "resignation";
      match.updatedAt = now;

      if (isWhite) {
        match.result = "0-1";
        match.winnerUid = match.blackUid;
      } else {
        match.result = "1-0";
        match.winnerUid = match.whiteUid;
      }

      match.pgn = generatePGN(match.whiteUid, match.blackUid, match.result, match.moves);
      await this.finalizeRatings(match, txn, now);
      txn.setMatch(match);
      updatedMatch = match;
    });

    if (!updatedMatch) throw new MatchError("MATCH_NOT_FOUND", "Resign failed.");
    await this.realtime.publishMatchDelta(buildLiveDelta(updatedMatch));
    return { success: true, match: updatedMatch };
  }

  // ─── 6. OFFER DRAW ─────────────────────────────────────────────────────────
  async offerDraw(
    req: OfferDrawRequest,
    auth: AuthContext
  ): Promise<OfferDrawResponse> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication is required.");
    }

    const now = this.getTime();
    let drawOfferer = "";

    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");
      if (match.status !== "active") throw new MatchError("MATCH_NOT_ACTIVE", "Match is not active.");

      if (match.whiteUid !== auth.uid && match.blackUid !== auth.uid) {
        throw new MatchError("NOT_PARTICIPANT", "You are not a participant in this match.");
      }

      match.drawOfferFrom = auth.uid;
      match.updatedAt = now;
      txn.setMatch(match);
      drawOfferer = auth.uid;
    });

    const m = await this.store.getMatch(req.matchId);
    if (m) await this.realtime.publishMatchDelta(buildLiveDelta(m));

    return { success: true, drawOfferFrom: drawOfferer };
  }

  // ─── 7. RESPOND TO DRAW OFFER ──────────────────────────────────────────────
  async respondDrawOffer(
    req: RespondDrawOfferRequest,
    auth: AuthContext
  ): Promise<RespondDrawOfferResponse> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication is required.");
    }

    const now = this.getTime();
    let updatedMatch: ChessMatchDocument | null = null;

    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");
      if (match.status !== "active") throw new MatchError("MATCH_NOT_ACTIVE", "Match is not active.");

      if (match.whiteUid !== auth.uid && match.blackUid !== auth.uid) {
        throw new MatchError("NOT_PARTICIPANT", "You are not a participant.");
      }

      if (!match.drawOfferFrom) {
        throw new MatchError("NO_DRAW_OFFER_PENDING", "There is no pending draw offer.");
      }

      if (match.drawOfferFrom === auth.uid) {
        throw new MatchError("CANNOT_ACCEPT_OWN_DRAW_OFFER", "Cannot accept your own draw offer.");
      }

      if (req.accept) {
        match.status = "completed";
        match.result = "1/2-1/2";
        match.winnerUid = null;
        match.terminationReason = "draw_agreement";
        match.drawOfferFrom = null;
        match.updatedAt = now;

        match.pgn = generatePGN(match.whiteUid, match.blackUid, "1/2-1/2", match.moves);
        await this.finalizeRatings(match, txn, now);
      } else {
        match.drawOfferFrom = null;
        match.updatedAt = now;
      }

      txn.setMatch(match);
      updatedMatch = match;
    });

    if (!updatedMatch) throw new MatchError("MATCH_NOT_FOUND", "Respond draw offer failed.");
    await this.realtime.publishMatchDelta(buildLiveDelta(updatedMatch));

    return { success: true, accepted: req.accept, match: updatedMatch };
  }

  // ─── 8. CLAIM DRAW (RULES-BASED) ───────────────────────────────────────────
  async claimDraw(
    req: ClaimDrawRequest,
    auth: AuthContext
  ): Promise<ClaimDrawResponse> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication is required.");
    }

    const now = this.getTime();
    let updatedMatch: ChessMatchDocument | null = null;

    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");
      if (match.status !== "active") throw new MatchError("MATCH_NOT_ACTIVE", "Match is not active.");

      if (match.whiteUid !== auth.uid && match.blackUid !== auth.uid) {
        throw new MatchError("NOT_PARTICIPANT", "You are not a participant in this match.");
      }

      const chess = replayMoveHistory(match.moves, match.initialFen);
      let isValidClaim = false;

      if (req.claimType === "threefold_repetition") {
        isValidClaim = chess.isThreefoldRepetition();
      } else if (req.claimType === "fifty_move_rule") {
        isValidClaim = getHalfMoveClock(chess) >= 100;
      } else if (req.claimType === "insufficient_material") {
        isValidClaim = chess.isInsufficientMaterial();
      }

      if (!isValidClaim) {
        throw new MatchError("DRAW_CLAIM_INVALID", `Draw claim "${req.claimType}" is not valid for this position.`);
      }

      match.status = "completed";
      match.result = "1/2-1/2";
      match.winnerUid = null;
      match.terminationReason = req.claimType;
      match.updatedAt = now;

      match.pgn = generatePGN(match.whiteUid, match.blackUid, "1/2-1/2", match.moves);
      await this.finalizeRatings(match, txn, now);
      txn.setMatch(match);
      updatedMatch = match;
    });

    if (!updatedMatch) throw new MatchError("MATCH_NOT_FOUND", "Claim draw failed.");
    await this.realtime.publishMatchDelta(buildLiveDelta(updatedMatch));
    return { success: true, match: updatedMatch };
  }

  // ─── 9. CLAIM ABANDONMENT (DISCONNECT GRACE PERIOD EXPIRED) ────────────────
  async claimAbandonment(
    req: ClaimAbandonmentRequest,
    auth: AuthContext
  ): Promise<ClaimAbandonmentResponse> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication is required.");
    }

    const now = this.getTime();
    let updatedMatch: ChessMatchDocument | null = null;

    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");
      if (match.status !== "active") throw new MatchError("MATCH_NOT_ACTIVE", "Match is not active.");

      const isWhite = match.whiteUid === auth.uid;
      const isBlack = match.blackUid === auth.uid;
      if (!isWhite && !isBlack) throw new MatchError("NOT_PARTICIPANT", "You are not a participant.");

      const opponentPresence = isWhite ? match.blackPresence : match.whitePresence;

      if (opponentPresence.isOnline) {
        throw new MatchError("PLAYER_NOT_DISCONNECTED", "Opponent is currently online.");
      }

      if (!opponentPresence.disconnectGraceUntil || now < opponentPresence.disconnectGraceUntil) {
        throw new MatchError("GRACE_PERIOD_ACTIVE", "Opponent's reconnection grace period is still active.");
      }

      match.status = "abandoned";
      match.terminationReason = "abandoned";
      match.winnerUid = auth.uid;
      match.result = isWhite ? "1-0" : "0-1";
      match.updatedAt = now;

      match.pgn = generatePGN(match.whiteUid, match.blackUid, match.result, match.moves);
      await this.finalizeRatings(match, txn, now);
      txn.setMatch(match);
      updatedMatch = match;
    });

    if (!updatedMatch) throw new MatchError("MATCH_NOT_FOUND", "Claim abandonment failed.");
    await this.realtime.publishMatchDelta(buildLiveDelta(updatedMatch));
    return { success: true, match: updatedMatch };
  }

  // ─── 10. REMATCH (REQUEST & ACCEPT) ────────────────────────────────────────
  async requestRematch(
    req: RequestRematchRequest,
    auth: AuthContext
  ): Promise<RequestRematchResponse> {
    if (!auth || !auth.uid) throw new MatchError("UNAUTHENTICATED", "Authentication is required.");

    const now = this.getTime();
    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");

      if (match.status !== "completed" && match.status !== "abandoned") {
        throw new MatchError("MATCH_NOT_ACTIVE", "Can only request rematch after game is finished.");
      }

      if (match.whiteUid !== auth.uid && match.blackUid !== auth.uid) {
        throw new MatchError("NOT_PARTICIPANT", "You are not a participant in this match.");
      }

      match.rematchRequestedBy = auth.uid;
      match.updatedAt = now;
      txn.setMatch(match);
    });

    return { success: true, rematchRequestedBy: auth.uid };
  }

  async acceptRematch(
    req: AcceptRematchRequest,
    auth: AuthContext
  ): Promise<AcceptRematchResponse> {
    if (!auth || !auth.uid) throw new MatchError("UNAUTHENTICATED", "Authentication is required.");

    const now = this.getTime();
    let newMatch: ChessMatchDocument | null = null;
    const newMatchId = `match_${now}_${Math.random().toString(36).substring(2, 9)}`;

    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");

      if (!match.rematchRequestedBy) {
        throw new MatchError("REMATCH_NOT_REQUESTED", "No rematch has been requested.");
      }

      if (match.rematchRequestedBy === auth.uid) {
        throw new MatchError("CANNOT_ACCEPT_OWN_REMATCH", "Cannot accept your own rematch request.");
      }

      // Create new match with SWAPPED colors
      const newWhiteUid = match.blackUid;
      const newBlackUid = match.whiteUid;
      const clockMs = match.initialClockMs;

      newMatch = {
        matchId: newMatchId,
        schemaVersion: 1,
        whiteUid: newWhiteUid,
        blackUid: newBlackUid,
        status: "active",
        timeControlSeconds: match.timeControlSeconds,
        initialClockMs: clockMs,
        remainingWhiteMs: clockMs,
        remainingBlackMs: clockMs,
        activeColor: "w",
        initialFen: START_POSITION_FEN,
        positionFen: START_POSITION_FEN,
        plyCount: 0,
        lastAcceptedPly: 0,
        startedAt: now,
        lastMoveAt: now,
        createdAt: now,
        updatedAt: now,
        result: null,
        winnerUid: null,
        terminationReason: null,
        drawOfferFrom: null,
        rematchRequestedBy: null,
        rematchMatchId: null,
        whitePresence: { isOnline: true, lastSeenAt: now, disconnectGraceUntil: null },
        blackPresence: { isOnline: true, lastSeenAt: now, disconnectGraceUntil: null },
        moves: [],
        pgn: "",
        sanHistory: [],
        ratingProcessed: false,
      };

      match.rematchMatchId = newMatchId;
      match.updatedAt = now;

      txn.setMatch(match);
      txn.setMatch(newMatch);
    });

    if (!newMatch) throw new MatchError("MATCH_NOT_FOUND", "Rematch creation failed.");
    await this.realtime.publishMatchDelta(buildLiveDelta(newMatch));

    return { success: true, newMatchId, newMatch };
  }

  // ─── 11. GET MATCH STATE (FOR RECONNECTION & INITIAL LOAD) ─────────────────
  async getMatchState(
    req: GetMatchStateRequest,
    auth: AuthContext
  ): Promise<GetMatchStateResponse> {
    if (!auth || !auth.uid) throw new MatchError("UNAUTHENTICATED", "Authentication is required.");

    const match = await this.store.getMatch(req.matchId);
    if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");

    if (match.whiteUid !== auth.uid && match.blackUid !== auth.uid) {
      throw new MatchError("NOT_PARTICIPANT", "You are not an authorized participant in this match.");
    }

    const now = this.getTime();
    const derived = deriveAuthoritativeClocks(match, now);

    return {
      success: true,
      match,
      derivedClocks: {
        remainingWhiteMs: derived.remainingWhiteMs,
        remainingBlackMs: derived.remainingBlackMs,
        isExpired: derived.isExpired,
        expiredColor: derived.expiredColor,
      },
    };
  }

  // ─── 12. UPDATE PRESENCE & DISCONNECT GRACE PERIOD ─────────────────────────
  async updatePresence(
    req: UpdatePresenceRequest,
    auth: AuthContext
  ): Promise<UpdatePresenceResponse> {
    if (!auth || !auth.uid) throw new MatchError("UNAUTHENTICATED", "Authentication is required.");

    const now = this.getTime();
    let graceUntil: number | null = null;

    await this.store.runTransaction(async (txn) => {
      const match = await txn.getMatch(req.matchId);
      if (!match) throw new MatchError("MATCH_NOT_FOUND", "Match not found.");

      const isWhite = match.whiteUid === auth.uid;
      const isBlack = match.blackUid === auth.uid;
      if (!isWhite && !isBlack) throw new MatchError("NOT_PARTICIPANT", "Not a participant.");

      if (req.isOnline) {
        if (isWhite) {
          match.whitePresence.isOnline = true;
          match.whitePresence.lastSeenAt = now;
          match.whitePresence.disconnectGraceUntil = null;
        } else {
          match.blackPresence.isOnline = true;
          match.blackPresence.lastSeenAt = now;
          match.blackPresence.disconnectGraceUntil = null;
        }
        graceUntil = null;
      } else {
        // Player went offline: establish reconnect grace period (60s)
        graceUntil = now + DISCONNECT_GRACE_PERIOD_MS;
        if (isWhite) {
          match.whitePresence.isOnline = false;
          match.whitePresence.lastSeenAt = now;
          match.whitePresence.disconnectGraceUntil = graceUntil;
        } else {
          match.blackPresence.isOnline = false;
          match.blackPresence.lastSeenAt = now;
          match.blackPresence.disconnectGraceUntil = graceUntil;
        }
      }

      match.updatedAt = now;
      txn.setMatch(match);
    });

    await this.realtime.publishPresence({
      uid: auth.uid,
      matchId: req.matchId,
      isOnline: req.isOnline,
      lastSeenAt: now,
    });

    return { success: true, isOnline: req.isOnline, disconnectGraceUntil: graceUntil };
  }

  // ─── 13. IDEMPOTENT RATING FINALIZATION ────────────────────────────────────
  private async finalizeRatings(
    match: ChessMatchDocument,
    txn: TransactionContext,
    now: number
  ): Promise<void> {
    // Protect against duplicate rating calculation deliveries
    if (match.ratingProcessed) return;
    if (!match.result || match.result === "*") return;
    if (!match.whiteUid || !match.blackUid) return;

    let whiteRating = await txn.getRating(match.whiteUid);
    if (!whiteRating) whiteRating = createDefaultPlayerRating(match.whiteUid, now);

    let blackRating = await txn.getRating(match.blackUid);
    if (!blackRating) blackRating = createDefaultPlayerRating(match.blackUid, now);

    const adj = calculateRatingAdjustment(whiteRating, blackRating, match.result);

    whiteRating.rating = adj.newWhiteRating;
    whiteRating.gamesPlayed += 1;
    whiteRating.updatedAt = now;

    blackRating.rating = adj.newBlackRating;
    blackRating.gamesPlayed += 1;
    blackRating.updatedAt = now;

    if (match.result === "1-0") {
      whiteRating.wins += 1;
      blackRating.losses += 1;
    } else if (match.result === "0-1") {
      whiteRating.losses += 1;
      blackRating.wins += 1;
    } else if (match.result === "1/2-1/2") {
      whiteRating.draws += 1;
      blackRating.draws += 1;
    }

    txn.setRating(whiteRating);
    txn.setRating(blackRating);

    match.ratingProcessed = true;
  }
}
