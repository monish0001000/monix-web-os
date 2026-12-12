/**
 * MONIX GRANDMASTER CHESS — WORKSTREAM C TEST SUITE
 * Complete automated test coverage for Challenge & Invitation Lifecycle,
 * Concurrency protection, State Transitions, and Authoritative Match Start.
 */

import { describe, it as test, beforeEach } from "vitest";
import assert from "node:assert/strict";
import { ChessChallengeService } from "../challengeService";
import { InMemoryChessStorageAdapter } from "../storageAdapter";
import {
  ChallengeLifecycleError,
  TimeControl,
  ChessUserIdentity,
} from "../types";

describe("Workstream C: Chess Challenge & Invitation Lifecycle", () => {
  let storage: InMemoryChessStorageAdapter;
  let service: ChessChallengeService;

  const playerA: ChessUserIdentity = {
    id: "user_alice_01",
    name: "Alice_Tactics",
    avatar: "https://api.dicebear.com/7.x/bottts/svg?seed=Alice",
    rating: 2100,
  };

  const playerB: ChessUserIdentity = {
    id: "user_bob_02",
    name: "Bob_Grandmaster",
    avatar: "https://api.dicebear.com/7.x/bottts/svg?seed=Bob",
    rating: 2250,
  };

  const playerEve: ChessUserIdentity = {
    id: "user_eve_unauthorized",
    name: "Eve_Intruder",
    avatar: "https://api.dicebear.com/7.x/bottts/svg?seed=Eve",
  };

  beforeEach(() => {
    storage = new InMemoryChessStorageAdapter();
    service = new ChessChallengeService(storage);
  });

  // ─── Test 1: Challenge Creation & Time Controls ───────────────────────────
  test("1. Two authenticated users can create a challenge with all 7 time controls (30s, 1m, 3m, 5m, 10m, 15m, 30m)", async () => {
    const expectedSeconds: Record<TimeControl, number> = {
      "30s": 30,
      "1m": 60,
      "3m": 180,
      "5m": 300,
      "10m": 600,
      "15m": 900,
      "30m": 1800,
    };

    for (const tc of ["30s", "1m", "3m", "5m", "10m", "15m", "30m"] as TimeControl[]) {
      const sender = { ...playerA, id: `${playerA.id}_${tc}` };
      const challenge = await service.createChallenge({
        challenger: sender,
        recipient: playerB,
        timeControl: tc,
      });

      assert.equal(challenge.challengerId, sender.id);
      assert.equal(challenge.recipientId, playerB.id);
      assert.equal(challenge.timeControl, tc);
      assert.equal(challenge.status, "PENDING");
      assert.ok(challenge.expiresAt > Date.now());
      assert.equal(challenge.timeControlSeconds, expectedSeconds[tc]);
      await service.cancelChallenge(challenge.id, sender);
    }
  });

  test("2. Rejects unauthorized or invalid time controls on the server", async () => {
    await assert.rejects(
      async () => {
        await service.createChallenge({
          challenger: playerA,
          recipient: playerB,
          timeControl: "20m" as any, // Disallowed time control
        });
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "INVALID_TIME_CONTROL");
        return true;
      }
    );
  });

  test("3. Prevents players from challenging themselves", async () => {
    await assert.rejects(
      async () => {
        await service.createChallenge({
          challenger: playerA,
          recipient: playerA, // Same user
          timeControl: "15m",
        });
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "SELF_CHALLENGE_FORBIDDEN");
        return true;
      }
    );
  });

  // ─── Test 2: Legal Transition PENDING -> ACCEPTED ─────────────────────────
  test("4. PENDING -> ACCEPTED creates exactly one valid authoritative match with assigned colors", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "15m",
    });

    const result = await service.acceptChallenge(challenge.id, playerB);

    assert.equal(result.challenge.status, "ACCEPTED");
    assert.ok(result.challenge.matchId);
    assert.equal(result.isIdempotent, false);

    const match = result.match;
    assert.equal(match.id, result.challenge.matchId);
    assert.equal(match.timeControl, "15m");
    assert.equal(match.timeControlSeconds, 900);
    assert.equal(match.status, "WAITING_FOR_PLAYERS");

    // Colors must be assigned once and persist
    const whiteId = match.whitePlayer.id;
    const blackId = match.blackPlayer.id;
    assert.ok(whiteId === playerA.id || whiteId === playerB.id);
    assert.ok(blackId === playerA.id || blackId === playerB.id);
    assert.notEqual(whiteId, blackId);

    // Initial board position
    assert.equal(match.fen, "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    assert.equal(match.moves.length, 0);
  });

  // ─── Test 3: Concurrency & Duplicate Match Prevention ─────────────────────
  test("5. Concurrent accept requests produce exactly ONE match (no duplicate matches)", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "10m",
    });

    // Fire 5 concurrent accept requests simultaneously
    const results = await Promise.all([
      service.acceptChallenge(challenge.id, playerB),
      service.acceptChallenge(challenge.id, playerB),
      service.acceptChallenge(challenge.id, playerB),
      service.acceptChallenge(challenge.id, playerB),
      service.acceptChallenge(challenge.id, playerB),
    ]);

    const matchIds = new Set(results.map((r) => r.match.id));
    // Must result in exactly 1 match ID across all parallel calls
    assert.equal(matchIds.size, 1);

    // First call was not idempotent; subsequent calls were idempotent
    const nonIdempotentCount = results.filter((r) => !r.isIdempotent).length;
    assert.equal(nonIdempotentCount, 1);
  });

  // ─── Test 4: Legal Transition PENDING -> DECLINED ─────────────────────────
  test("6. PENDING -> DECLINED marks challenge DECLINED and cannot later be accepted", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "10m",
    });

    const declined = await service.declineChallenge(challenge.id, playerB, "Busy right now");
    assert.equal(declined.status, "DECLINED");
    assert.equal(declined.declineReason, "Busy right now");

    // Cannot later accept a declined challenge
    await assert.rejects(
      async () => {
        await service.acceptChallenge(challenge.id, playerB);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "CHALLENGE_ALREADY_RESOLVED");
        return true;
      }
    );
  });

  // ─── Test 5: Legal Transition PENDING -> CANCELLED ────────────────────────
  test("7. PENDING -> CANCELLED marks challenge CANCELLED by challenger and cannot be accepted", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "30m",
    });

    const cancelled = await service.cancelChallenge(challenge.id, playerA, "Misclick");
    assert.equal(cancelled.status, "CANCELLED");

    // Recipient cannot accept cancelled challenge
    await assert.rejects(
      async () => {
        await service.acceptChallenge(challenge.id, playerB);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "CHALLENGE_ALREADY_RESOLVED");
        return true;
      }
    );
  });

  // ─── Test 6: Legal Transition PENDING -> EXPIRED ──────────────────────────
  test("8. PENDING -> EXPIRED rejects acceptance after expiry time has elapsed", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "10m",
      expirySeconds: -1, // Expired immediately in the past
    });

    await assert.rejects(
      async () => {
        await service.acceptChallenge(challenge.id, playerB);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "CHALLENGE_EXPIRED");
        return true;
      }
    );

    // Verify persisted challenge is now EXPIRED
    const refreshed = await storage.getChallenge(challenge.id);
    assert.equal(refreshed?.status, "EXPIRED");
  });

  // ─── Test 7: Unauthorized Access Protection ──────────────────────────────
  test("9. Unauthorized third party cannot accept another user's challenge", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "15m",
    });

    // Eve attempts to intercept and accept
    await assert.rejects(
      async () => {
        await service.acceptChallenge(challenge.id, playerEve);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "UNAUTHORIZED_ACTION");
        return true;
      }
    );
  });

  test("10. Challenger cannot accept their own challenge", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "15m",
    });

    await assert.rejects(
      async () => {
        await service.acceptChallenge(challenge.id, playerA);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.ok(err.code === "SELF_CHALLENGE_FORBIDDEN" || err.code === "UNAUTHORIZED_ACTION");
        return true;
      }
    );
  });

  test("11. Non-challenger cannot cancel another user's challenge", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "15m",
    });

    await assert.rejects(
      async () => {
        await service.cancelChallenge(challenge.id, playerB);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "UNAUTHORIZED_ACTION");
        return true;
      }
    );
  });

  // ─── Test 8: Authoritative Match Start Synchronization ────────────────────
  test("12. Authoritative Start Gate: board begins ONLY when both clients have confirmed match state", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "10m",
    });

    const { match } = await service.acceptChallenge(challenge.id, playerB);
    assert.equal(match.status, "WAITING_FOR_PLAYERS");

    // Client 1 confirms readiness
    const afterClient1 = await service.confirmMatchReady(match.id, match.whitePlayer.id);
    assert.equal(afterClient1.status, "READY");
    assert.equal(afterClient1.whitePlayer.confirmed, true);
    assert.equal(afterClient1.blackPlayer.confirmed, false);
    assert.equal(afterClient1.startedAt, undefined);

    // Client 2 confirms readiness -> match status transitions to IN_PROGRESS
    const afterClient2 = await service.confirmMatchReady(match.id, match.blackPlayer.id);
    assert.equal(afterClient2.status, "IN_PROGRESS");
    assert.equal(afterClient2.whitePlayer.confirmed, true);
    assert.equal(afterClient2.blackPlayer.confirmed, true);
    assert.ok(afterClient2.startedAt && afterClient2.startedAt > 0);
  });

  // ─── Test 9: Realtime Subscriptions ───────────────────────────────────────
  test("13. Realtime subscription updates for challenge lifecycle and user lists", async () => {
    let lastReceivedStatus = "";
    const unsubscribe = service.subscribeUserChallenges(playerB.id, (challenges) => {
      if (challenges.length > 0) {
        lastReceivedStatus = challenges[0].status;
      }
    });

    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "15m",
    });

    assert.equal(lastReceivedStatus, "PENDING");

    await service.acceptChallenge(challenge.id, playerB);
    assert.equal(lastReceivedStatus, "ACCEPTED");

    unsubscribe();
  });

  // ─── Test 10: State Machine Conflicting Transitions ───────────────────────
  test("14. Cannot cancel or decline an already accepted challenge", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "10m",
    });

    await service.acceptChallenge(challenge.id, playerB);

    // Challenger tries to cancel after acceptance
    await assert.rejects(
      async () => {
        await service.cancelChallenge(challenge.id, playerA);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "CHALLENGE_ALREADY_RESOLVED");
        return true;
      }
    );

    // Recipient tries to decline after acceptance
    await assert.rejects(
      async () => {
        await service.declineChallenge(challenge.id, playerB);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "CHALLENGE_ALREADY_RESOLVED");
        return true;
      }
    );
  });

  test("15. Double cancel or double decline is rejected", async () => {
    const challenge1 = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "15m",
    });

    await service.cancelChallenge(challenge1.id, playerA);
    await assert.rejects(
      async () => {
        await service.cancelChallenge(challenge1.id, playerA);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "CHALLENGE_ALREADY_RESOLVED");
        return true;
      }
    );

    const challenge2 = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "15m",
    });

    await service.declineChallenge(challenge2.id, playerB);
    await assert.rejects(
      async () => {
        await service.declineChallenge(challenge2.id, playerB);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "CHALLENGE_ALREADY_RESOLVED");
        return true;
      }
    );
  });

  test("16. Non-participant cannot confirm match readiness", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "10m",
    });
    const { match } = await service.acceptChallenge(challenge.id, playerB);

    await assert.rejects(
      async () => {
        await service.confirmMatchReady(match.id, playerEve.id);
      },
      (err: any) => {
        assert.ok(err instanceof ChallengeLifecycleError);
        assert.equal(err.code, "UNAUTHORIZED_ACTION");
        return true;
      }
    );
  });

  test("17. Sequential accept calls are strictly idempotent and return exact same match & colors", async () => {
    const challenge = await service.createChallenge({
      challenger: playerA,
      recipient: playerB,
      timeControl: "30m",
    });

    const first = await service.acceptChallenge(challenge.id, playerB);
    const second = await service.acceptChallenge(challenge.id, playerB);

    assert.equal(first.isIdempotent, false);
    assert.equal(second.isIdempotent, true);
    assert.equal(first.match.id, second.match.id);
    assert.equal(first.match.whitePlayer.id, second.match.whitePlayer.id);
    assert.equal(first.match.blackPlayer.id, second.match.blackPlayer.id);
    assert.equal(second.match.whiteTimeRemainingMs, 1800 * 1000);
    assert.equal(second.match.blackTimeRemainingMs, 1800 * 1000);
  });
});
