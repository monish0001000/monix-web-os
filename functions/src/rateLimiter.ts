/**
 * MONIX GRANDMASTER CHESS — RATE LIMITER & FAIR-PLAY SUSPICIOUS SIGNAL DETECTOR
 *
 * Provides:
 * 1. Sliding Window Rate Limiting (per UID and IP) to defend against move-spam and DoS.
 * 2. Fair-Play Move Timing Signal Detection (telemetry only; NO automated bans per guidelines).
 *    - Flags suspicious uniform sub-100ms move bursts.
 *    - Records move elapsed times and client-to-server clock drifts.
 */

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

export interface SuspiciousSignal {
  type: "RAPID_MOVE_BURST" | "CLOCK_DISCREPANCY" | "REPEATED_ILLEGAL_MOVES";
  uid: string;
  matchId: string;
  details: string;
  timestamp: number;
}

export class SlidingWindowRateLimiter {
  private requests = new Map<string, number[]>();
  private windowMs: number;
  private maxRequests: number;

  constructor(windowMs = 2000, maxRequests = 10) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
  }

  /**
   * Checks if an action is permitted under the rate limit.
   * Returns true if allowed, false if rate-limited.
   */
  check(key: string, now = Date.now()): boolean {
    const timestamps = this.requests.get(key) || [];
    const valid = timestamps.filter((t) => now - t < this.windowMs);

    if (valid.length >= this.maxRequests) {
      this.requests.set(key, valid);
      return false; // Rate limit exceeded
    }

    valid.push(now);
    this.requests.set(key, valid);
    return true;
  }

  reset(key?: string) {
    if (key) {
      this.requests.delete(key);
    } else {
      this.requests.clear();
    }
  }
}

export class FairPlaySignalCollector {
  private signals: SuspiciousSignal[] = [];
  private moveTimes = new Map<string, number[]>(); // `${matchId}_${uid}` -> elapsedMs[]

  /**
   * Evaluates move timing and records non-punitive signals for human review.
   * STRICT GUARDRAIL: Does not automatically penalize or ban players.
   */
  recordMoveTiming(matchId: string, uid: string, elapsedMs: number, now = Date.now()): SuspiciousSignal | null {
    const key = `${matchId}_${uid}`;
    const history = this.moveTimes.get(key) || [];
    history.push(elapsedMs);
    this.moveTimes.set(key, history);

    // If 8+ consecutive moves have < 80ms elapsed time (superhuman bot burst)
    if (history.length >= 8) {
      const recent = history.slice(-8);
      const isSuperhumanBurst = recent.every((t) => t < 80);
      if (isSuperhumanBurst) {
        const signal: SuspiciousSignal = {
          type: "RAPID_MOVE_BURST",
          uid,
          matchId,
          details: `Player submitted 8 consecutive moves with avg elapsed time ${Math.round(recent.reduce((a, b) => a + b, 0) / 8)}ms`,
          timestamp: now,
        };
        this.signals.push(signal);
        return signal;
      }
    }

    return null;
  }

  getSignalsForMatch(matchId: string): SuspiciousSignal[] {
    return this.signals.filter((s) => s.matchId === matchId);
  }

  clear() {
    this.signals = [];
    this.moveTimes.clear();
  }
}
