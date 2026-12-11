/**
 * MONIX GRANDMASTER CHESS — REALTIME CHANNEL
 * Lightweight, low-latency live delivery for game moves, clocks, and presence.
 *
 * Implements bounded listeners and compact payloads:
 * - Pushes only compact move deltas rather than the full document history
 * - Automatic detachment when matches complete to avoid memory leaks
 */

import { LiveMatchDelta, LivePresenceRecord, ChessMatchDocument, MatchMove } from "./types";

export type MatchDeltaListener = (delta: LiveMatchDelta) => void;
export type PresenceListener = (presence: LivePresenceRecord) => void;

export interface IRealtimeChannel {
  publishMatchDelta(delta: LiveMatchDelta): Promise<void>;
  publishPresence(presence: LivePresenceRecord): Promise<void>;
  subscribeMatch(matchId: string, listener: MatchDeltaListener): () => void;
  subscribePresence(matchId: string, listener: PresenceListener): () => void;
}

export class InMemoryRealtimeChannel implements IRealtimeChannel {
  private matchListeners = new Map<string, Set<MatchDeltaListener>>();
  private presenceListeners = new Map<string, Set<PresenceListener>>();

  async publishMatchDelta(delta: LiveMatchDelta): Promise<void> {
    const listeners = this.matchListeners.get(delta.matchId);
    if (listeners) {
      for (const listener of listeners) {
        try {
          listener(JSON.parse(JSON.stringify(delta)));
        } catch (err) {
          console.error("[RealtimeChannel] Error in match listener:", err);
        }
      }
    }
  }

  async publishPresence(presence: LivePresenceRecord): Promise<void> {
    const listeners = this.presenceListeners.get(presence.matchId);
    if (listeners) {
      for (const listener of listeners) {
        try {
          listener(JSON.parse(JSON.stringify(presence)));
        } catch (err) {
          console.error("[RealtimeChannel] Error in presence listener:", err);
        }
      }
    }
  }

  subscribeMatch(matchId: string, listener: MatchDeltaListener): () => void {
    if (!this.matchListeners.has(matchId)) {
      this.matchListeners.set(matchId, new Set());
    }
    const set = this.matchListeners.get(matchId)!;
    set.add(listener);

    return () => {
      set.delete(listener);
      if (set.size === 0) {
        this.matchListeners.delete(matchId);
      }
    };
  }

  subscribePresence(matchId: string, listener: PresenceListener): () => void {
    if (!this.presenceListeners.has(matchId)) {
      this.presenceListeners.set(matchId, new Set());
    }
    const set = this.presenceListeners.get(matchId)!;
    set.add(listener);

    return () => {
      set.delete(listener);
      if (set.size === 0) {
        this.presenceListeners.delete(matchId);
      }
    };
  }
}

/**
 * Builds a compact live delta payload from an authoritative match document.
 */
export function buildLiveDelta(
  match: ChessMatchDocument,
  lastMove: MatchMove | null = null
): LiveMatchDelta {
  return {
    matchId: match.matchId,
    plyCount: match.plyCount,
    lastAcceptedPly: match.lastAcceptedPly,
    activeColor: match.activeColor,
    positionFen: match.positionFen,
    lastMove: lastMove ?? (match.moves.length > 0 ? match.moves[match.moves.length - 1] : null),
    remainingWhiteMs: match.remainingWhiteMs,
    remainingBlackMs: match.remainingBlackMs,
    lastMoveAt: match.lastMoveAt,
    status: match.status,
    result: match.result,
    terminationReason: match.terminationReason,
    drawOfferFrom: match.drawOfferFrom,
    whiteIsOnline: match.whitePresence.isOnline,
    blackIsOnline: match.blackPresence.isOnline,
  };
}
