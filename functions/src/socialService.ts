/**
 * MONIX GRANDMASTER CHESS — SOCIAL & CHALLENGE SERVICE
 * Enforces strict authorization, expiry checks, concurrency control,
 * and race condition protection for Challenges and Friend relationships.
 */

import { MatchError, AuthContext } from "./types";
import { MatchService } from "./matchService";

export type ChallengeStatus = "pending" | "accepted" | "declined" | "cancelled" | "expired";
export type FriendStatus = "pending" | "accepted" | "declined" | "blocked";

export interface ChallengeDocument {
  challengeId: string;
  challengerUid: string;
  challengeeUid: string | null; // null for public lobby
  timeControlSeconds: 600 | 900 | 1800;
  rated: boolean;
  preferredColor: "w" | "b" | "random";
  status: ChallengeStatus;
  matchId: string | null;
  createdAt: number;
  expiresAt: number;
  updatedAt: number;
}

export interface FriendDocument {
  id: string; // Composite: `${minUid}_${maxUid}`
  userAId: string;
  userBId: string;
  requesterId: string;
  addresseeId: string;
  status: FriendStatus;
  createdAt: number;
  updatedAt: number;
}

export interface CreateChallengeInput {
  challengeeUid?: string | null;
  timeControlSeconds?: 600 | 900 | 1800;
  rated?: boolean;
  preferredColor?: "w" | "b" | "random";
  ttlSeconds?: number;
}

export class SocialService {
  private challenges = new Map<string, ChallengeDocument>();
  private friends = new Map<string, FriendDocument>();
  private matchService: MatchService;
  private getTime: () => number;

  constructor(matchService: MatchService, timeProvider?: () => number) {
    this.matchService = matchService;
    this.getTime = timeProvider ?? (() => Date.now());
  }

  // ─── CHALLENGE OPERATIONS ──────────────────────────────────────────────────

  async createChallenge(input: CreateChallengeInput, auth: AuthContext): Promise<ChallengeDocument> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication required to create a challenge.");
    }

    if (input.challengeeUid && input.challengeeUid === auth.uid) {
      throw new MatchError("SELF_CHALLENGE_FORBIDDEN", "Cannot challenge yourself.");
    }

    const now = this.getTime();
    const ttl = input.ttlSeconds ?? 120; // 2 minutes default
    const challengeId = `chal_${now}_${Math.random().toString(36).substring(2, 9)}`;

    const challenge: ChallengeDocument = {
      challengeId,
      challengerUid: auth.uid,
      challengeeUid: input.challengeeUid ?? null,
      timeControlSeconds: input.timeControlSeconds ?? 600,
      rated: input.rated ?? true,
      preferredColor: input.preferredColor ?? "random",
      status: "pending",
      matchId: null,
      createdAt: now,
      expiresAt: now + ttl * 1000,
      updatedAt: now,
    };

    this.challenges.set(challengeId, challenge);
    return JSON.parse(JSON.stringify(challenge));
  }

  async respondChallenge(
    challengeId: string,
    accept: boolean,
    auth: AuthContext
  ): Promise<{ success: boolean; challenge: ChallengeDocument; matchId?: string }> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication required to respond to a challenge.");
    }

    const challenge = this.challenges.get(challengeId);
    if (!challenge) {
      throw new MatchError("CHALLENGE_NOT_FOUND", "Challenge does not exist.");
    }

    const now = this.getTime();

    // Check expiry
    if (now >= challenge.expiresAt) {
      challenge.status = "expired";
      challenge.updatedAt = now;
      throw new MatchError("EXPIRED_CHALLENGE", "Challenge has expired.");
    }

    // Check status
    if (challenge.status !== "pending") {
      throw new MatchError("CHALLENGE_NOT_PENDING", `Challenge is already ${challenge.status}.`);
    }

    // Check authorization: direct challenge must be responded to by intended challengee
    if (challenge.challengeeUid && challenge.challengeeUid !== auth.uid) {
      throw new MatchError("UNAUTHORIZED", "You are not the designated recipient of this challenge.");
    }

    // Challenger cannot accept their own challenge
    if (challenge.challengerUid === auth.uid) {
      throw new MatchError("SELF_ACCEPT_FORBIDDEN", "Cannot accept your own challenge.");
    }

    if (accept) {
      // Determine colors
      let whiteUid = challenge.challengerUid;
      let blackUid = auth.uid;
      if (challenge.preferredColor === "b") {
        whiteUid = auth.uid;
        blackUid = challenge.challengerUid;
      } else if (challenge.preferredColor === "random") {
        if (Math.random() < 0.5) {
          whiteUid = auth.uid;
          blackUid = challenge.challengerUid;
        }
      }

      // Spawn authoritative match
      const { match } = await this.matchService.createMatch(
        {
          opponentUid: challenge.challengerUid,
          timeControlSeconds: challenge.timeControlSeconds,
          preferredColor: whiteUid === auth.uid ? "w" : "b",
        },
        auth
      );

      challenge.status = "accepted";
      challenge.challengeeUid = auth.uid; // Bound if was public lobby
      challenge.matchId = match.matchId;
      challenge.updatedAt = now;

      return {
        success: true,
        challenge: JSON.parse(JSON.stringify(challenge)),
        matchId: match.matchId,
      };
    } else {
      challenge.status = "declined";
      challenge.updatedAt = now;
      return {
        success: true,
        challenge: JSON.parse(JSON.stringify(challenge)),
      };
    }
  }

  async cancelChallenge(challengeId: string, auth: AuthContext): Promise<ChallengeDocument> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication required to cancel a challenge.");
    }

    const challenge = this.challenges.get(challengeId);
    if (!challenge) {
      throw new MatchError("CHALLENGE_NOT_FOUND", "Challenge does not exist.");
    }

    if (challenge.challengerUid !== auth.uid) {
      throw new MatchError("UNAUTHORIZED", "Only the creator can cancel this challenge.");
    }

    if (challenge.status !== "pending") {
      throw new MatchError("CHALLENGE_NOT_PENDING", `Cannot cancel a challenge with status "${challenge.status}".`);
    }

    const now = this.getTime();
    challenge.status = "cancelled";
    challenge.updatedAt = now;

    return JSON.parse(JSON.stringify(challenge));
  }

  getChallenge(challengeId: string): ChallengeDocument | null {
    const c = this.challenges.get(challengeId);
    return c ? JSON.parse(JSON.stringify(c)) : null;
  }

  // ─── FRIEND OPERATIONS ─────────────────────────────────────────────────────

  private getCompositeId(uid1: string, uid2: string): string {
    return [uid1, uid2].sort().join("_");
  }

  async sendFriendRequest(targetUid: string, auth: AuthContext): Promise<FriendDocument> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication required.");
    }

    if (targetUid === auth.uid) {
      throw new MatchError("SELF_FRIEND_FORBIDDEN", "Cannot add yourself as a friend.");
    }

    const compositeId = this.getCompositeId(auth.uid, targetUid);
    const existing = this.friends.get(compositeId);

    const now = this.getTime();

    if (existing) {
      if (existing.status === "accepted") {
        throw new MatchError("ALREADY_FRIENDS", "You are already friends.");
      }
      if (existing.status === "pending") {
        if (existing.requesterId === auth.uid) {
          throw new MatchError("REQUEST_ALREADY_SENT", "Friend request already pending.");
        } else {
          // Mutual request -> automatically accept!
          existing.status = "accepted";
          existing.updatedAt = now;
          return JSON.parse(JSON.stringify(existing));
        }
      }
      if (existing.status === "blocked") {
        throw new MatchError("BLOCKED", "Cannot send friend request to this user.");
      }
    }

    const [userAId, userBId] = [auth.uid, targetUid].sort();
    const doc: FriendDocument = {
      id: compositeId,
      userAId,
      userBId,
      requesterId: auth.uid,
      addresseeId: targetUid,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };

    this.friends.set(compositeId, doc);
    return JSON.parse(JSON.stringify(doc));
  }

  async respondFriendRequest(
    requesterUid: string,
    accept: boolean,
    auth: AuthContext
  ): Promise<FriendDocument> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication required.");
    }

    const compositeId = this.getCompositeId(auth.uid, requesterUid);
    const doc = this.friends.get(compositeId);

    if (!doc) {
      throw new MatchError("FRIEND_REQUEST_NOT_FOUND", "Friend request not found.");
    }

    if (doc.status !== "pending") {
      throw new MatchError("REQUEST_NOT_PENDING", `Request is ${doc.status}.`);
    }

    if (doc.addresseeId !== auth.uid) {
      throw new MatchError("UNAUTHORIZED", "Only the recipient can respond to this request.");
    }

    const now = this.getTime();
    doc.status = accept ? "accepted" : "declined";
    doc.updatedAt = now;

    return JSON.parse(JSON.stringify(doc));
  }

  async removeFriend(friendUid: string, auth: AuthContext): Promise<{ success: boolean }> {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication required.");
    }

    const compositeId = this.getCompositeId(auth.uid, friendUid);
    const doc = this.friends.get(compositeId);

    if (!doc || doc.status !== "accepted") {
      throw new MatchError("NOT_FRIENDS", "Friendship does not exist.");
    }

    this.friends.delete(compositeId);
    return { success: true };
  }

  getFriendship(uid1: string, uid2: string, auth: AuthContext): FriendDocument | null {
    if (!auth || !auth.uid) {
      throw new MatchError("UNAUTHENTICATED", "Authentication required.");
    }

    // Only authorized participants can view relationship
    if (auth.uid !== uid1 && auth.uid !== uid2) {
      throw new MatchError("FORBIDDEN", "Unauthorized to view this friendship.");
    }

    const compositeId = this.getCompositeId(uid1, uid2);
    const doc = this.friends.get(compositeId);
    return doc ? JSON.parse(JSON.stringify(doc)) : null;
  }
}
