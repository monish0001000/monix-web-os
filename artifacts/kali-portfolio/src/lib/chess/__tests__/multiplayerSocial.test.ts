import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { InMemoryChessStorageAdapter, setChessStorageAdapter } from "../storageAdapter";
import { ChessChallengeService } from "../challengeService";
import { ChessMultiplayerService, MultiplayerError, computeLiveClocks } from "../multiplayerService";
import { ChessMatchmakingService } from "../matchmakingService";
import { ChessMatchService } from "../matchService";
import { InMemoryFriendService } from "../friendService";
import { InMemoryRealtimePresenceEngine } from "../realtimePresence";
import { applyEpaDelta, calculateEpaDelta, INITIAL_EPA, MIN_EPA } from "../elo";
import { sanitizeChatText } from "../../../components/chess/MatchChatPanel";
import { deriveConnectionQuality } from "../../../components/chess/ConnectionStatusBar";
import type { ChessUserIdentity } from "../types";

const mockStorage: Record<string, string> = {};
globalThis.localStorage = {
  getItem: (k: string) => (k in mockStorage ? mockStorage[k] : null),
  setItem: (k: string, v: string) => {
    mockStorage[k] = String(v);
  },
  removeItem: (k: string) => {
    delete mockStorage[k];
  },
  clear: () => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
  },
  length: 0,
  key: () => null,
};

describe("MONIX Chess Real-Time Multiplayer, Matchmaking & Social", () => {
  let storage: InMemoryChessStorageAdapter;
  let challengeService: ChessChallengeService;
  let multiplayerService: ChessMultiplayerService;
  let matchmakingService: ChessMatchmakingService;
  let presenceEngine: InMemoryRealtimePresenceEngine;
  let friendService: InMemoryFriendService;

  const alice: ChessUserIdentity = { id: "uid_alice", name: "Alice", rating: 1550 };
  const bob: ChessUserIdentity = { id: "uid_bob", name: "Bob", rating: 1500 };

  beforeEach(() => {
    ChessMatchService.setLocalOnlyMode(true);
    localStorage.clear();
    storage = new InMemoryChessStorageAdapter();
    setChessStorageAdapter(storage);
    challengeService = new ChessChallengeService(storage);
    multiplayerService = new ChessMultiplayerService(storage);
    matchmakingService = new ChessMatchmakingService(null);
    presenceEngine = new InMemoryRealtimePresenceEngine();
    friendService = new InMemoryFriendService(presenceEngine);

    friendService.addUser({
      uid: alice.id,
      username: "alice_gm",
      displayName: "Alice",
      photoURL: null,
      rating: 1550,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    friendService.addUser({
      uid: bob.id,
      username: "bob_tactician",
      displayName: "Bob",
      photoURL: null,
      rating: 1500,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  afterAll(() => {
    ChessMatchService.setLocalOnlyMode(false);
  });

  it("1. executes transactional moves, enforces turn & expectedPly, and syncs active match listener", async () => {
    const chal = await challengeService.createChallenge({
      challenger: alice,
      recipient: bob,
      timeControl: "10m",
    });
    const { match } = await challengeService.acceptChallenge(chal.id, bob, "w");
    await challengeService.confirmMatchReady(match.id, alice.id);
    const liveMatch = await challengeService.confirmMatchReady(match.id, bob.id);
    expect(liveMatch.status).toBe("IN_PROGRESS");

    let latestMoves: string[] = [];
    const unsub = multiplayerService.subscribeMatch(liveMatch.id, (m) => {
      if (m) latestMoves = m.moves;
    });

    // White (Alice) plays e4
    const move1 = await multiplayerService.submitMove({
      matchId: liveMatch.id,
      from: "e2",
      to: "e4",
      expectedPly: 0,
      playerId: alice.id,
    });
    expect(move1.san).toBe("e4");
    expect(move1.newPly).toBe(1);
    expect(latestMoves).toEqual(["e4"]);

    // Wrong turn rejected
    await expect(
      multiplayerService.submitMove({
        matchId: liveMatch.id,
        from: "d2",
        to: "d4",
        expectedPly: 1,
        playerId: alice.id,
      })
    ).rejects.toThrow(MultiplayerError);

    // Stale expectedPly rejected
    await expect(
      multiplayerService.submitMove({
        matchId: liveMatch.id,
        from: "e7",
        to: "e5",
        expectedPly: 0,
        playerId: bob.id,
      })
    ).rejects.toThrow("Move conflict");

    // Illegal chess move rejected
    await expect(
      multiplayerService.submitMove({
        matchId: liveMatch.id,
        from: "e7",
        to: "e3",
        expectedPly: 1,
        playerId: bob.id,
      })
    ).rejects.toThrow("Illegal move");

    // Black (Bob) plays e5
    const move2 = await multiplayerService.submitMove({
      matchId: liveMatch.id,
      from: "e7",
      to: "e5",
      expectedPly: 1,
      playerId: bob.id,
    });
    expect(move2.san).toBe("e5");
    expect(latestMoves).toEqual(["e4", "e5"]);

    unsub();
  });

  it("2. detects checkmate, draw offers, and resignations transactionally", async () => {
    // Scholar's mate sequence
    const chal = await challengeService.createChallenge({
      challenger: alice,
      recipient: bob,
      timeControl: "10m",
    });
    const { match } = await challengeService.acceptChallenge(chal.id, bob, "w");
    await challengeService.confirmMatchReady(match.id, alice.id);
    await challengeService.confirmMatchReady(match.id, bob.id);

    const sequence: Array<[string, string, string]> = [
      [alice.id, "e2", "e4"],
      [bob.id, "e7", "e5"],
      [alice.id, "d1", "h5"],
      [bob.id, "b8", "c6"],
      [alice.id, "f1", "c4"],
      [bob.id, "g8", "f6"],
      [alice.id, "h5", "f7"],
    ];

    let ply = 0;
    let lastRes;
    for (const [uid, from, to] of sequence) {
      lastRes = await multiplayerService.submitMove({
        matchId: match.id,
        from,
        to,
        expectedPly: ply++,
        playerId: uid,
      });
    }

    expect(lastRes?.isGameOver).toBe(true);
    expect(lastRes?.match.status).toBe("COMPLETED");
    expect(lastRes?.match.winner).toBe("w");
    expect(lastRes?.match.endReason).toBe("checkmate");

    // Second match: draw offer & accept
    const chal2 = await challengeService.createChallenge({
      challenger: alice,
      recipient: bob,
      timeControl: "15m",
    });
    const { match: m2 } = await challengeService.acceptChallenge(chal2.id, bob, "w");
    await challengeService.confirmMatchReady(m2.id, alice.id);
    await challengeService.confirmMatchReady(m2.id, bob.id);

    const withOffer = await multiplayerService.offerDraw(m2.id, alice.id);
    expect(withOffer.drawOffer).toBe("w");

    // Offering player cannot accept their own draw offer
    await expect(multiplayerService.respondDraw(m2.id, alice.id, true)).rejects.toThrow(
      "No pending draw offer"
    );

    const acceptedDraw = await multiplayerService.respondDraw(m2.id, bob.id, true);
    expect(acceptedDraw.status).toBe("COMPLETED");
    expect(acceptedDraw.winner).toBe("draw");
    expect(acceptedDraw.endReason).toBe("draw");
  });

  it("3. pairs two players via matchmaking queue and recovers active match", async () => {
    const q1 = await matchmakingService.joinQueue(alice, "10m");
    expect(q1.matched).toBe(false);
    expect(q1.ticket.status).toBe("WAITING");

    const q2 = await matchmakingService.joinQueue(bob, "10m");
    expect(q2.matched).toBe(true);
    expect(q2.match).toBeDefined();
    expect(q2.match?.timeControl).toBe("10m");

    const recovered = await multiplayerService.getActiveMatchForUser(alice.id);
    expect(recovered?.id).toBe(q2.match?.id);
  });

  it("4. manages friend discovery, requests, acceptance, and live presence", async () => {
    const results = await friendService.searchPlayers("bob", alice.id, 10);
    expect(results).toHaveLength(1);
    expect(results[0].username).toBe("bob_tactician");

    const rel = await friendService.sendFriendRequest(alice.id, bob.id);
    expect(rel.status).toBe("pending");

    let aliceFriendsCount = 0;
    const unsub = friendService.subscribeFriends(alice.id, (list) => {
      aliceFriendsCount = list.length;
    });

    await friendService.acceptFriendRequest(bob.id, rel.id);
    // Allow microtask queue in notifySubscribers to flush
    await new Promise((r) => setTimeout(r, 10));
    expect(aliceFriendsCount).toBe(1);

    await presenceEngine.start(bob.id);
    const pres = await presenceEngine.getUserPresence(bob.id);
    expect(pres.state).toBe("online");
    unsub();
  });

  it("5. enforces authoritative chess clock, rejects expired moves, supports claimTimeout & optimistic rollback", async () => {
    const chal = await challengeService.createChallenge({
      challenger: alice,
      recipient: bob,
      timeControl: "30s",
    });
    const { match } = await challengeService.acceptChallenge(chal.id, bob, "w");
    await challengeService.confirmMatchReady(match.id, alice.id);
    const liveMatch = await challengeService.confirmMatchReady(match.id, bob.id);

    expect(liveMatch.whiteTimeRemainingMs).toBe(30_000);
    expect(liveMatch.blackTimeRemainingMs).toBe(30_000);
    expect(typeof liveMatch.lastMoveAt).toBe("number");

    // Simulate 5s elapsed for White: Black's clock stays paused at 30_000ms
    const futureSnapshot = computeLiveClocks(liveMatch, (liveMatch.lastMoveAt || Date.now()) + 5000);
    expect(futureSnapshot.whiteMs).toBe(25_000);
    expect(futureSnapshot.blackMs).toBe(30_000);
    expect(futureSnapshot.activeColor).toBe("w");
    expect(futureSnapshot.isExpired).toBe(false);

    // Optimistic move rollback when transaction fails (stale expectedPly)
    let uiMatch = liveMatch;
    await expect(
      multiplayerService.submitMoveOptimistic({
        matchId: liveMatch.id,
        from: "e2",
        to: "e4",
        expectedPly: 99, // intentionally stale
        playerId: alice.id,
        currentMatch: liveMatch,
        onOptimisticUpdate: (opt) => {
          uiMatch = opt;
          expect(opt.moves).toEqual(["e4"]);
        },
        onRollback: (prev) => {
          uiMatch = prev;
        },
      })
    ).rejects.toThrow("Move conflict");
    expect(uiMatch.moves).toEqual([]);

    // Expire White's clock via backdated lastMoveAt
    await storage.runTransaction(async (tx) => {
      await tx.updateMatch(liveMatch.id, {
        lastMoveAt: Date.now() - 35_000,
        lastTurnTimestamp: Date.now() - 35_000,
      });
    });

    // White's move must be rejected when time already expired
    await expect(
      multiplayerService.submitMove({
        matchId: liveMatch.id,
        from: "e2",
        to: "e4",
        expectedPly: 0,
        playerId: alice.id,
      })
    ).rejects.toThrow("Time expired");

    // Black claims timeout win
    const timedOut = await multiplayerService.claimTimeout(liveMatch.id, bob.id);
    expect(timedOut.status).toBe("COMPLETED");
    expect(timedOut.winner).toBe("b");
    expect(timedOut.endReason).toBe("timeout");
  });

  it("synchronizes resignation cleanly and blocks further moves or duplicate resignation", async () => {
    const chal = await challengeService.createChallenge({
      challenger: alice,
      recipient: bob,
      timeControl: "5m",
    });
    const { match } = await challengeService.acceptChallenge(chal.id, bob, "w");
    await challengeService.confirmMatchReady(match.id, alice.id);
    const live = await challengeService.confirmMatchReady(match.id, bob.id);

    const resigned = await multiplayerService.resignMatch(live.id, alice.id);
    expect(resigned.status).toBe("COMPLETED");
    expect(resigned.winner).toBe("b");
    expect(resigned.endReason).toBe("resignation");
    expect(resigned.resignedBy).toBe(alice.id);

    await expect(
      multiplayerService.submitMove({
        matchId: live.id,
        from: "e2",
        to: "e4",
        expectedPly: 0,
        playerId: alice.id,
      })
    ).rejects.toThrow("COMPLETED");

    await expect(multiplayerService.resignMatch(live.id, bob.id)).rejects.toThrow(
      "COMPLETED"
    );
  });

  it("handles voluntary walkout (forfeitMatch) and stops completed match immediately", async () => {
    const chal = await challengeService.createChallenge({
      challenger: alice,
      recipient: bob,
      timeControl: "3m",
    });
    const { match } = await challengeService.acceptChallenge(chal.id, bob, "w");
    await challengeService.confirmMatchReady(match.id, alice.id);
    const live = await challengeService.confirmMatchReady(match.id, bob.id);

    const forfeited = await multiplayerService.forfeitMatch(live.id, bob.id);
    expect(forfeited.status).toBe("COMPLETED");
    expect(forfeited.winner).toBe("w");
    expect(forfeited.endReason).toBe("forfeit");
    expect(forfeited.forfeitedBy).toBe(bob.id);

    await expect(
      multiplayerService.submitMove({
        matchId: live.id,
        from: "d2",
        to: "d4",
        expectedPly: 0,
        playerId: alice.id,
      })
    ).rejects.toThrow("COMPLETED");
  });

  it("enforces disconnection grace period before abandonment forfeit can be claimed", async () => {
    const chal = await challengeService.createChallenge({
      challenger: alice,
      recipient: bob,
      timeControl: "10m",
    });
    const { match } = await challengeService.acceptChallenge(chal.id, bob, "w");
    await challengeService.confirmMatchReady(match.id, alice.id);
    const live = await challengeService.confirmMatchReady(match.id, bob.id);

    // Bob disconnects now
    await multiplayerService.markDisconnected(live.id, bob.id);

    // Grace period not yet elapsed (60s)
    await expect(
      multiplayerService.claimDisconnectForfeit(live.id, alice.id, 60_000)
    ).rejects.toThrow("grace period");

    // Backdate Bob's blackDisconnectedAt timestamp by 65s
    await storage.runTransaction(async (tx) => {
      await tx.updateMatch(live.id, {
        blackDisconnectedAt: Date.now() - 65_000,
      });
    });

    const abandoned = await multiplayerService.claimDisconnectForfeit(live.id, alice.id, 60_000);
    expect(abandoned.status).toBe("COMPLETED");
    expect(abandoned.winner).toBe("w");
    expect(abandoned.endReason).toBe("abandonment");
    expect(abandoned.forfeitedBy).toBe(bob.id);
  });

  it("handles draw offer, decline, accept, and rejects draw on completed matches", async () => {
    const chal = await challengeService.createChallenge({
      challenger: alice,
      recipient: bob,
      timeControl: "5m",
    });
    const { match } = await challengeService.acceptChallenge(chal.id, bob, "w");
    await challengeService.confirmMatchReady(match.id, alice.id);
    const live = await challengeService.confirmMatchReady(match.id, bob.id);

    // Alice offers draw
    await multiplayerService.offerDraw(live.id, alice.id);
    // Duplicate offer rejected
    await expect(multiplayerService.offerDraw(live.id, bob.id)).rejects.toThrow("already pending");

    // Bob declines draw
    const declined = await multiplayerService.respondDraw(live.id, bob.id, false);
    expect(declined.status).toBe("IN_PROGRESS");
    expect(declined.drawOffer).toBeNull();

    // Alice offers again, Bob accepts
    await multiplayerService.offerDraw(live.id, alice.id);
    const drawn = await multiplayerService.respondDraw(live.id, bob.id, true);
    expect(drawn.status).toBe("COMPLETED");
    expect(drawn.winner).toBe("draw");
    expect(drawn.endReason).toBe("draw");

    // Cannot offer or accept draw after completion
    await expect(multiplayerService.offerDraw(live.id, alice.id)).rejects.toThrow(
      "Match is not active"
    );
  });

  it("enforces EPA scoring (+1 win, -1 loss, +0.5 draw, min 0) and idempotent match recording", async () => {
    expect(INITIAL_EPA).toBe(0);
    expect(MIN_EPA).toBe(0);

    // 10 -> 11 on win, 10 -> 9 on loss, 1 -> 0 on loss, 0 -> 0 on loss, +0.5 on draw, 0 on < 2 ply
    expect(applyEpaDelta(10, calculateEpaDelta("win", 12))).toBe(11);
    expect(applyEpaDelta(10, calculateEpaDelta("loss", 12))).toBe(9);
    expect(applyEpaDelta(1, calculateEpaDelta("loss", 12))).toBe(0);
    expect(applyEpaDelta(0, calculateEpaDelta("loss", 12))).toBe(0);
    expect(applyEpaDelta(2, calculateEpaDelta("draw", 12))).toBe(2.5);
    expect(applyEpaDelta(5, calculateEpaDelta("draw", 1))).toBe(5);

    const record = {
      id: "epa_match_1",
      white: { uid: alice.id, displayName: alice.name, rating: 1200 },
      black: { uid: bob.id, displayName: bob.name, rating: 1200 },
      result: "1-0" as const,
      winner: "white" as const,
      termination: "checkmate" as const,
      timeControl: { initialSeconds: 300, incrementSeconds: 0, name: "5 min" },
      pgn: "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#",
      moves: ["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"],
      finalFen: "r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4",
      rated: true,
      mode: "pvp" as const,
      startedAt: Date.now() - 12_000,
      endedAt: Date.now(),
      participants: [alice.id, bob.id],
      idempotencyKey: "epa_match_1_idemp",
    };

    const first = await ChessMatchService.recordCompletedMatch(record);
    expect(first.match.id).toBe("epa_match_1");
    // Duplicate recording must be ignored
    const second = await ChessMatchService.recordCompletedMatch(record);
    expect(second.match.id).toBe("epa_match_1");

    const aliceProfile = await ChessMatchService.getPlayerProfile(alice.id);
    const bobProfile = await ChessMatchService.getPlayerProfile(bob.id);
    expect(aliceProfile.epa).toBe(1);
    expect(aliceProfile.wins).toBe(1);
    expect(bobProfile.epa).toBe(0); // Clamped at 0
    expect(bobProfile.losses).toBe(1);
  });

  it("sanitizes chat messages and derives connection quality accurately", () => {
    expect(sanitizeChatText("  Hello <script>alert(1)</script>\x00  ")).toBe(
      "Hello scriptalert(1)/script"
    );
    expect(sanitizeChatText("a".repeat(600)).length).toBe(500);

    expect(deriveConnectionQuality(35, "Online")).toBe("Excellent");
    expect(deriveConnectionQuality(85, "Online")).toBe("Good");
    expect(deriveConnectionQuality(180, "Online")).toBe("Fair");
    expect(deriveConnectionQuality(420, "Online")).toBe("Poor");
    expect(deriveConnectionQuality(30, "Reconnecting")).toBe("Fair");
    expect(deriveConnectionQuality(30, "Disconnected")).toBe("Poor");
  });
});
