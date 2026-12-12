/**
 * MONIX GRANDMASTER CHESS — WORKSTREAM C: CHALLENGE & INVITATION LIFECYCLE SERVICE
 * Complete authoritative backend & client service for creating, managing,
 * accepting, declining, cancelling, and expiring chess challenges, as well as
 * initializing and confirming authoritative matches.
 */

import {
  ALLOWED_TIME_CONTROLS,
  ChallengeLifecycleError,
  ChallengeStatus,
  ChessChallenge,
  ChessMatch,
  ChessPlayer,
  ChessUserIdentity,
  TimeControl,
  TIME_CONTROL_SECONDS,
} from "./types";
import { getChessStorageAdapter, ChessStorageAdapter } from "./storageAdapter";
import { challengeNotificationBus } from "./challengeEvents";

export interface CreateChallengeParams {
  challenger: ChessUserIdentity;
  recipient: ChessUserIdentity;
  timeControl: TimeControl;
  expirySeconds?: number;
  isRematch?: boolean;
  previousMatchId?: string;
}

export interface AcceptChallengeResult {
  challenge: ChessChallenge;
  match: ChessMatch;
  isIdempotent: boolean;
}

export class ChessChallengeService {
  private storageOverride?: ChessStorageAdapter;

  constructor(storage?: ChessStorageAdapter) {
    this.storageOverride = storage;
  }

  private get storage(): ChessStorageAdapter {
    return this.storageOverride ?? getChessStorageAdapter();
  }

  /**
   * Create a new challenge.
   * Enforces server-side time control validation, recipient eligibility, and self-challenge prevention.
   */
  async createChallenge(params: CreateChallengeParams): Promise<ChessChallenge> {
    const { challenger, recipient, timeControl, expirySeconds = 90 } = params;

    // 1. Enforce allowed time controls
    if (!ALLOWED_TIME_CONTROLS.includes(timeControl)) {
      throw new ChallengeLifecycleError(
        "INVALID_TIME_CONTROL",
        `Time control "${timeControl}" is not permitted. Allowed: ${ALLOWED_TIME_CONTROLS.join(", ")}`
      );
    }

    // 2. Prevent self-challenge
    if (challenger.id === recipient.id) {
      throw new ChallengeLifecycleError(
        "SELF_CHALLENGE_FORBIDDEN",
        "A player cannot challenge themselves."
      );
    }

    if (!recipient.id || !recipient.name) {
      throw new ChallengeLifecycleError(
        "RECIPIENT_INELIGIBLE",
        "Target recipient identity is missing or invalid."
      );
    }

    // 3. Enforce single active match invariant before sending a challenge
    if (this.storage.findActiveMatchForUser) {
      const existingMatch = await this.storage.findActiveMatchForUser(challenger.id);
      if (existingMatch) {
        throw new ChallengeLifecycleError(
          "ALREADY_IN_MATCH",
          "Finish your active match before sending a new challenge."
        );
      }
    }

    // 4. Only one active pending challenge between the same pair of players
    if (this.storage.findPendingChallengeBetween) {
      const existingPending = await this.storage.findPendingChallengeBetween(challenger.id, recipient.id);
      if (existingPending) {
        throw new ChallengeLifecycleError(
          "DUPLICATE_CHALLENGE",
          "A pending challenge already exists between you and this player."
        );
      }
    }

    // 5. Enforce rolling window rate limit (5 requests / 60s)
    if (this.storage.checkAndRecordChallengeRateLimit) {
      const rl = await this.storage.checkAndRecordChallengeRateLimit(challenger.id, 5, 60_000);
      if (!rl.allowed) {
        throw new ChallengeLifecycleError(
          "RATE_LIMITED",
          `Too many requests sent. Please wait before trying again. (Retry in ${rl.retryAfterSeconds}s)`,
          rl.retryAfterSeconds
        );
      }
    }

    const durationSeconds = TIME_CONTROL_SECONDS[timeControl];
    const now = Date.now();
    const challengeId = `chal_${now}_${Math.random().toString(36).substring(2, 9)}`;

    const result = await this.storage.runTransaction(async (tx) => {
      const challenge: ChessChallenge = {
        id: challengeId,
        challengerId: challenger.id,
        challengerName: challenger.name,
        challengerAvatar: challenger.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${challenger.id}`,
        recipientId: recipient.id,
        recipientName: recipient.name,
        recipientAvatar: recipient.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${recipient.id}`,
        timeControl,
        timeControlSeconds: durationSeconds,
        status: "PENDING",
        createdAt: now,
        expiresAt: now + expirySeconds * 1000,
        ...(params.isRematch ? { isRematch: true } : {}),
        ...(params.previousMatchId ? { previousMatchId: params.previousMatchId } : {}),
      };

      await tx.setChallenge(challenge);
      return challenge;
    });

    // Notify Workstream B event bus
    challengeNotificationBus.sendChallengeNotification({
      id: result.id,
      challengerUid: challenger.id,
      challengerName: challenger.name,
      challengerRating: challenger.rating || 1500,
      challengerAvatar: challenger.avatar,
      timeControl: result.timeControl,
      createdAt: result.createdAt,
      expiresAt: result.expiresAt,
    });

    return result;
  }

  /**
   * Concurrency-safe Accept Challenge.
   * Atomic Firestore transaction:
   *  - Verifies challenge exists and is PENDING
   *  - Verifies caller is the authorized recipient
   *  - Rejects if expired (and transitions status to EXPIRED)
   *  - Idempotent: returns existing match if already ACCEPTED with the same caller
   *  - Prevents race conditions from generating duplicate matches
   *  - Persists White and Black assignments exactly once
   */
  async acceptChallenge(
    challengeId: string,
    recipientUser: ChessUserIdentity,
    forceColorForTesting?: "w" | "b" // Allows tests to test deterministic colors if needed
  ): Promise<AcceptChallengeResult> {
    if (this.storage.findActiveMatchForUser) {
      const existingRecMatch = await this.storage.findActiveMatchForUser(recipientUser.id);
      if (existingRecMatch && existingRecMatch.challengeId !== challengeId) {
        throw new ChallengeLifecycleError(
          "ALREADY_IN_MATCH",
          "Finish your current active match before accepting another challenge."
        );
      }
    }

    let isExpired = false;
    const result = await this.storage.runTransaction(async (tx) => {
      const challenge = await tx.getChallenge(challengeId);
      if (!challenge) {
        throw new ChallengeLifecycleError(
          "CHALLENGE_NOT_FOUND",
          `Challenge with ID "${challengeId}" does not exist.`
        );
      }

      // Authorization verification
      if (challenge.recipientId !== recipientUser.id) {
        throw new ChallengeLifecycleError(
          "UNAUTHORIZED_ACTION",
          `User ${recipientUser.id} is not authorized to accept this challenge (recipient is ${challenge.recipientId}).`
        );
      }

      // Challenger cannot accept their own challenge
      if (challenge.challengerId === recipientUser.id) {
        throw new ChallengeLifecycleError(
          "SELF_CHALLENGE_FORBIDDEN",
          "Challenger cannot accept their own challenge."
        );
      }

      // Idempotency check: if already accepted, return existing match
      if (challenge.status === "ACCEPTED" && challenge.matchId) {
        const existingMatch = await tx.getMatch(challenge.matchId);
        if (existingMatch) {
          return {
            challenge,
            match: existingMatch,
            isIdempotent: true,
          };
        }
      }

      // Rejection of conflicting transitions
      if (challenge.status === "DECLINED" || challenge.status === "CANCELLED") {
        throw new ChallengeLifecycleError(
          "CHALLENGE_ALREADY_RESOLVED",
          `Cannot accept challenge: it has already been ${challenge.status}.`
        );
      }

      // Expiry check
      const now = Date.now();
      if (now > challenge.expiresAt || challenge.status === "EXPIRED") {
        isExpired = true;
        challenge.status = "EXPIRED";
        challenge.resolvedAt = now;
        await tx.updateChallenge(challenge.id, {
          status: "EXPIRED",
          resolvedAt: now,
        });
        return {
          challenge,
          match: null as any,
          isIdempotent: false,
        };
      }

      if (challenge.status !== "PENDING") {
        throw new ChallengeLifecycleError(
          "CHALLENGE_ALREADY_RESOLVED",
          `Challenge is in invalid state for acceptance: ${challenge.status}`
        );
      }

      // Assign White and Black colors ONCE and persist them
      // 50% probability unless explicitly passed (e.g. in test fixtures)
      const challengerIsWhite =
        forceColorForTesting !== undefined
          ? forceColorForTesting === "w"
          : Math.random() < 0.5;

      const whitePlayer: ChessPlayer = {
        id: challengerIsWhite ? challenge.challengerId : challenge.recipientId,
        name: challengerIsWhite ? challenge.challengerName : challenge.recipientName,
        avatar: challengerIsWhite ? challenge.challengerAvatar : challenge.recipientAvatar,
        color: "w",
        confirmed: false,
      };

      const blackPlayer: ChessPlayer = {
        id: challengerIsWhite ? challenge.recipientId : challenge.challengerId,
        name: challengerIsWhite ? challenge.recipientName : challenge.challengerName,
        avatar: challengerIsWhite ? challenge.recipientAvatar : challenge.challengerAvatar,
        color: "b",
        confirmed: false,
      };

      const matchId = `match_${now}_${Math.random().toString(36).substring(2, 9)}`;

      const newMatch: ChessMatch = {
        id: matchId,
        challengeId: challenge.id,
        participants: [whitePlayer.id, blackPlayer.id],
        timeControl: challenge.timeControl,
        timeControlSeconds: challenge.timeControlSeconds,
        whitePlayer,
        blackPlayer,
        status: "WAITING_FOR_PLAYERS",
        createdAt: now,
        currentTurn: "w",
        fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        moves: [],
        lastMoveAt: now,
        lastTurnTimestamp: now,
        whiteTimeRemainingMs: challenge.timeControlSeconds * 1000,
        blackTimeRemainingMs: challenge.timeControlSeconds * 1000,
      };

      const updatedChallenge: ChessChallenge = {
        ...challenge,
        status: "ACCEPTED",
        matchId,
        resolvedAt: now,
      };

      await tx.setMatch(newMatch);
      await tx.setChallenge(updatedChallenge);

      return {
        challenge: updatedChallenge,
        match: newMatch,
        isIdempotent: false,
      };
    });

    if (isExpired) {
      challengeNotificationBus.resolveChallengeNotification(challengeId, "expired");
      throw new ChallengeLifecycleError(
        "CHALLENGE_EXPIRED",
        "This invitation has expired and can no longer be accepted."
      );
    }

    challengeNotificationBus.resolveChallengeNotification(challengeId, "accepted");
    return result;
  }

  /**
   * Decline a challenge.
   * Can only be called by the recipient when challenge is PENDING.
   */
  async declineChallenge(
    challengeId: string,
    recipientUser: ChessUserIdentity,
    reason?: string
  ): Promise<ChessChallenge> {
    const result = await this.storage.runTransaction(async (tx) => {
      const challenge = await tx.getChallenge(challengeId);
      if (!challenge) {
        throw new ChallengeLifecycleError(
          "CHALLENGE_NOT_FOUND",
          `Challenge with ID "${challengeId}" does not exist.`
        );
      }

      if (challenge.recipientId !== recipientUser.id) {
        throw new ChallengeLifecycleError(
          "UNAUTHORIZED_ACTION",
          "Only the recipient can decline this challenge."
        );
      }

      if (challenge.status !== "PENDING") {
        throw new ChallengeLifecycleError(
          "CHALLENGE_ALREADY_RESOLVED",
          `Challenge is already ${challenge.status} and cannot be declined.`
        );
      }

      const now = Date.now();
      const updated: ChessChallenge = {
        ...challenge,
        status: "DECLINED",
        declineReason: reason || "Declined by opponent",
        resolvedAt: now,
      };

      await tx.setChallenge(updated);
      return updated;
    });

    challengeNotificationBus.resolveChallengeNotification(challengeId, "declined");
    return result;
  }

  /**
   * Cancel an outgoing challenge.
   * Can only be called by the challenger when challenge is PENDING.
   */
  async cancelChallenge(
    challengeId: string,
    challengerUser: ChessUserIdentity,
    reason?: string
  ): Promise<ChessChallenge> {
    const result = await this.storage.runTransaction(async (tx) => {
      const challenge = await tx.getChallenge(challengeId);
      if (!challenge) {
        throw new ChallengeLifecycleError(
          "CHALLENGE_NOT_FOUND",
          `Challenge with ID "${challengeId}" does not exist.`
        );
      }

      if (challenge.challengerId !== challengerUser.id) {
        throw new ChallengeLifecycleError(
          "UNAUTHORIZED_ACTION",
          "Only the challenger can cancel this challenge."
        );
      }

      if (challenge.status !== "PENDING") {
        throw new ChallengeLifecycleError(
          "CHALLENGE_ALREADY_RESOLVED",
          `Challenge is already ${challenge.status} and cannot be cancelled.`
        );
      }

      const now = Date.now();
      const updated: ChessChallenge = {
        ...challenge,
        status: "CANCELLED",
        cancelReason: reason || "Cancelled by challenger",
        resolvedAt: now,
      };

      await tx.setChallenge(updated);
      return updated;
    });

    challengeNotificationBus.resolveChallengeNotification(challengeId, "cancelled");
    return result;
  }

  /**
   * Lazily check and expire a challenge if its expiration time has elapsed.
   */
  async checkAndExpireChallenge(challengeId: string): Promise<ChessChallenge | null> {
    return await this.storage.runTransaction(async (tx) => {
      const challenge = await tx.getChallenge(challengeId);
      if (!challenge) return null;

      if (challenge.status === "PENDING" && Date.now() > challenge.expiresAt) {
        const now = Date.now();
        const updated: ChessChallenge = {
          ...challenge,
          status: "EXPIRED",
          resolvedAt: now,
        };
        await tx.setChallenge(updated);
        challengeNotificationBus.resolveChallengeNotification(challengeId, "expired");
        return updated;
      }

      return challenge;
    });
  }

  /**
   * Confirm client readiness for match start.
   * The board begins ONLY when both clients have received confirmed match state (status: "IN_PROGRESS").
   */
  async confirmMatchReady(matchId: string, userId: string): Promise<ChessMatch> {
    return await this.storage.runTransaction(async (tx) => {
      const match = await tx.getMatch(matchId);
      if (!match) {
        throw new ChallengeLifecycleError("MATCH_NOT_FOUND", `Match "${matchId}" not found.`);
      }

      const isWhite = match.whitePlayer.id === userId;
      const isBlack = match.blackPlayer.id === userId;

      if (!isWhite && !isBlack) {
        throw new ChallengeLifecycleError(
          "UNAUTHORIZED_ACTION",
          `User ${userId} is not a participant in match ${matchId}.`
        );
      }

      const now = Date.now();
      let whitePlayer = { ...match.whitePlayer };
      let blackPlayer = { ...match.blackPlayer };

      if (isWhite) {
        whitePlayer.confirmed = true;
        whitePlayer.confirmedAt = now;
      }
      if (isBlack) {
        blackPlayer.confirmed = true;
        blackPlayer.confirmedAt = now;
      }

      let status = match.status;
      let startedAt = match.startedAt;
      let lastMoveAt = match.lastMoveAt;
      let lastTurnTimestamp = match.lastTurnTimestamp;
      let whiteTimeRemainingMs = match.whiteTimeRemainingMs;
      let blackTimeRemainingMs = match.blackTimeRemainingMs;

      // Start the match ONLY when BOTH players have confirmed readiness
      if (whitePlayer.confirmed && blackPlayer.confirmed) {
        if (status !== "IN_PROGRESS") {
          status = "IN_PROGRESS";
          startedAt = startedAt || now;
          lastMoveAt = now;
          lastTurnTimestamp = now;
          whiteTimeRemainingMs = match.timeControlSeconds * 1000;
          blackTimeRemainingMs = match.timeControlSeconds * 1000;
        }
      } else if (whitePlayer.confirmed || blackPlayer.confirmed) {
        status = "READY";
      }

      const updatedMatch: ChessMatch = {
        ...match,
        whitePlayer,
        blackPlayer,
        status,
        startedAt,
        lastMoveAt,
        lastTurnTimestamp,
        whiteTimeRemainingMs,
        blackTimeRemainingMs,
      };

      await tx.setMatch(updatedMatch);
      return updatedMatch;
    });
  }

  // ─── Realtime Subscriptions ────────────────────────────────────────────────

  subscribeChallenge(id: string, callback: (c: ChessChallenge | null) => void): () => void {
    return this.storage.subscribeChallenge(id, callback);
  }

  subscribeMatch(id: string, callback: (m: ChessMatch | null) => void): () => void {
    return this.storage.subscribeMatch(id, callback);
  }

  subscribeUserChallenges(userId: string, callback: (challenges: ChessChallenge[]) => void): () => void {
    return this.storage.subscribeUserChallenges(userId, callback);
  }
}

let defaultChallengeService: ChessChallengeService = new ChessChallengeService();

export function getChessChallengeService(): ChessChallengeService {
  return defaultChallengeService;
}

export function setChessChallengeService(service: ChessChallengeService) {
  defaultChallengeService = service;
}
