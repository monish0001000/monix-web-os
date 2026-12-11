/**
 * MONIX GRANDMASTER CHESS — CLIENT ADAPTER (MonixChessClient)
 * Bridges the existing MonixChess UI to the authoritative Firebase multiplayer backend.
 *
 * Features:
 * - Submits moves to trusted Cloud Functions with idempotency keys and sequence numbers.
 * - Subscribes to low-latency delta feeds via Realtime Database / Firestore listeners.
 * - Calculates smooth, 60fps local countdowns reconciled with authoritative server timestamps.
 * - Automatic state reconciliation on network reconnect or browser page refresh.
 * - Automatic detachment of bounded listeners upon match termination.
 */

import {
  ChessMatchDocument,
  SubmitMoveResponse,
  ActiveColor,
  MatchError,
  LiveMatchDelta,
  TimeControlSeconds,
} from "../types";
import { IRealtimeChannel } from "../realtimeChannel";
import { MatchService } from "../matchService";

export interface ChessClientCallbacks {
  onMatchUpdated: (match: ChessMatchDocument) => void;
  onClocksTick: (clocks: { whiteMs: number; blackMs: number }) => void;
  onError: (error: { code: string; message: string }) => void;
  onGameOver: (result: string, reason: string) => void;
}

export class MonixChessClient {
  private currentMatch: ChessMatchDocument | null = null;
  private currentUserUid: string;
  private service: MatchService;
  private realtime: IRealtimeChannel;
  private callbacks: Partial<ChessClientCallbacks> = {};
  private clockInterval: any = null;
  private unsubscribeDelta: (() => void) | null = null;

  constructor(
    currentUserUid: string,
    service: MatchService,
    realtime: IRealtimeChannel,
    callbacks: Partial<ChessClientCallbacks> = {}
  ) {
    this.currentUserUid = currentUserUid;
    this.service = service;
    this.realtime = realtime;
    this.callbacks = callbacks;
  }

  getCurrentMatch(): ChessMatchDocument | null {
    return this.currentMatch;
  }

  getPlayerColor(): ActiveColor | null {
    if (!this.currentMatch) return null;
    if (this.currentMatch.whiteUid === this.currentUserUid) return "w";
    if (this.currentMatch.blackUid === this.currentUserUid) return "b";
    return null;
  }

  isMyTurn(): boolean {
    const color = this.getPlayerColor();
    return Boolean(color && this.currentMatch?.activeColor === color && this.currentMatch?.status === "active");
  }

  // ─── Lifecycle & Subscriptions ─────────────────────────────────────────────
  async createMatch(timeControlSeconds: TimeControlSeconds = 600, opponentUid?: string): Promise<ChessMatchDocument> {
    const res = await this.service.createMatch(
      { timeControlSeconds, opponentUid },
      { uid: this.currentUserUid }
    );
    this.attachMatch(res.match);
    return res.match;
  }

  async joinMatch(matchId: string): Promise<ChessMatchDocument> {
    const res = await this.service.joinMatch({ matchId }, { uid: this.currentUserUid });
    this.attachMatch(res.match);
    return res.match;
  }

  async syncMatch(matchId: string): Promise<ChessMatchDocument> {
    const res = await this.service.getMatchState({ matchId }, { uid: this.currentUserUid });
    this.attachMatch(res.match);
    return res.match;
  }

  attachMatch(match: ChessMatchDocument): void {
    this.detach();
    this.currentMatch = match;
    this.callbacks.onMatchUpdated?.(match);

    // Subscribe to low-latency realtime delta channel
    this.unsubscribeDelta = this.realtime.subscribeMatch(match.matchId, (delta: LiveMatchDelta) => {
      this.handleIncomingDelta(delta);
    });

    this.startSmoothClockTicker();

    if (match.status === "completed" && match.result && match.terminationReason) {
      this.callbacks.onGameOver?.(match.result, match.terminationReason);
    }
  }

  detach(): void {
    if (this.clockInterval) {
      clearInterval(this.clockInterval);
      this.clockInterval = null;
    }
    if (this.unsubscribeDelta) {
      this.unsubscribeDelta();
      this.unsubscribeDelta = null;
    }
  }

  // ─── Move Submission ───────────────────────────────────────────────────────
  async submitMove(from: string, to: string, promotion?: string): Promise<SubmitMoveResponse> {
    if (!this.currentMatch) {
      throw new Error("No active match attached.");
    }

    const expectedPly = this.currentMatch.plyCount + 1;
    const idempotencyKey = `${this.currentMatch.matchId}:${expectedPly}:${from}${to}`;

    try {
      const res = await this.service.submitMove(
        {
          matchId: this.currentMatch.matchId,
          from,
          to,
          promotion,
          expectedPly,
          idempotencyKey,
        },
        { uid: this.currentUserUid }
      );

      return res;
    } catch (err: any) {
      this.callbacks.onError?.({
        code: err.code || "MOVE_ERROR",
        message: err.message || "Failed to submit move.",
      });
      throw err;
    }
  }

  // ─── Match Actions ─────────────────────────────────────────────────────────
  async resign(): Promise<void> {
    if (!this.currentMatch) return;
    const res = await this.service.resignMatch(
      { matchId: this.currentMatch.matchId },
      { uid: this.currentUserUid }
    );
    this.attachMatch(res.match);
  }

  async offerDraw(): Promise<void> {
    if (!this.currentMatch) return;
    await this.service.offerDraw(
      { matchId: this.currentMatch.matchId },
      { uid: this.currentUserUid }
    );
  }

  async respondDrawOffer(accept: boolean): Promise<void> {
    if (!this.currentMatch) return;
    const res = await this.service.respondDrawOffer(
      { matchId: this.currentMatch.matchId, accept },
      { uid: this.currentUserUid }
    );
    this.attachMatch(res.match);
  }

  async claimDraw(claimType: "threefold_repetition" | "fifty_move_rule" | "insufficient_material"): Promise<void> {
    if (!this.currentMatch) return;
    const res = await this.service.claimDraw(
      { matchId: this.currentMatch.matchId, claimType },
      { uid: this.currentUserUid }
    );
    this.attachMatch(res.match);
  }

  async claimTimeout(): Promise<void> {
    if (!this.currentMatch) return;
    const res = await this.service.claimTimeout(
      { matchId: this.currentMatch.matchId },
      { uid: this.currentUserUid }
    );
    this.attachMatch(res.match);
  }

  async requestRematch(): Promise<void> {
    if (!this.currentMatch) return;
    await this.service.requestRematch(
      { matchId: this.currentMatch.matchId },
      { uid: this.currentUserUid }
    );
  }

  async acceptRematch(): Promise<ChessMatchDocument> {
    if (!this.currentMatch) throw new Error("No match attached.");
    const res = await this.service.acceptRematch(
      { matchId: this.currentMatch.matchId },
      { uid: this.currentUserUid }
    );
    this.attachMatch(res.newMatch);
    return res.newMatch;
  }

  // ─── Realtime Delta Reconciliation ─────────────────────────────────────────
  private handleIncomingDelta(delta: LiveMatchDelta): void {
    if (!this.currentMatch || this.currentMatch.matchId !== delta.matchId) return;

    // Fast-path state update from compact delta
    this.currentMatch.positionFen = delta.positionFen;
    this.currentMatch.plyCount = delta.plyCount;
    this.currentMatch.lastAcceptedPly = delta.lastAcceptedPly;
    this.currentMatch.activeColor = delta.activeColor;
    this.currentMatch.remainingWhiteMs = delta.remainingWhiteMs;
    this.currentMatch.remainingBlackMs = delta.remainingBlackMs;
    this.currentMatch.lastMoveAt = delta.lastMoveAt;
    this.currentMatch.status = delta.status;
    this.currentMatch.result = delta.result;
    this.currentMatch.terminationReason = delta.terminationReason;
    this.currentMatch.drawOfferFrom = delta.drawOfferFrom;
    this.currentMatch.whitePresence.isOnline = delta.whiteIsOnline;
    this.currentMatch.blackPresence.isOnline = delta.blackIsOnline;

    if (delta.lastMove && !this.currentMatch.moves.some((m) => m.ply === delta.lastMove!.ply)) {
      this.currentMatch.moves.push(delta.lastMove);
      this.currentMatch.sanHistory.push(delta.lastMove.san);
    }

    this.callbacks.onMatchUpdated?.(this.currentMatch);

    if (delta.status === "completed" && delta.result && delta.terminationReason) {
      this.callbacks.onGameOver?.(delta.result, delta.terminationReason);
      // Clean up clock ticker when game completes
      if (this.clockInterval) {
        clearInterval(this.clockInterval);
        this.clockInterval = null;
      }
    }
  }

  // ─── Smooth Client Clock Interpolation ─────────────────────────────────────
  private startSmoothClockTicker(): void {
    if (this.clockInterval) clearInterval(this.clockInterval);

    this.clockInterval = setInterval(() => {
      if (!this.currentMatch || this.currentMatch.status !== "active" || !this.currentMatch.lastMoveAt) {
        return;
      }

      const now = Date.now();
      const elapsed = Math.max(0, now - this.currentMatch.lastMoveAt);

      let w = this.currentMatch.remainingWhiteMs;
      let b = this.currentMatch.remainingBlackMs;

      if (this.currentMatch.activeColor === "w") {
        w = Math.max(0, w - elapsed);
      } else {
        b = Math.max(0, b - elapsed);
      }

      this.callbacks.onClocksTick?.({ whiteMs: w, blackMs: b });
    }, 100);
  }
}
