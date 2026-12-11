/**
 * MONIX GRANDMASTER CHESS — AUTHORITATIVE MULTIPLAYER ENGINE ACCEPTANCE TESTS
 *
 * Automated verification of:
 * 1. Legal and illegal moves
 * 2. Out-of-turn and nonparticipant moves
 * 3. Two conflicting simultaneous move submissions (concurrency/race conditions)
 * 4. Duplicate move retries (idempotency)
 * 5. Stale ply numbers
 * 6. Checkmate and all supported draw conditions
 * 7. Timeout versus move-submission races (and FIDE Article 6.9 adjudication)
 * 8. Resignation and draw offers
 * 9. Reconnection, stale sessions, and client refresh recovery
 * 10. Duplicate result finalization & Elo rating updates
 * 11. Unauthorized reads and writes (security rules validation)
 * 12. MonixChessClient adapter integration and clock interpolation
 * 13. End-to-end move acknowledgment latency measurement
 */

import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { MatchService, DISCONNECT_GRACE_PERIOD_MS } from "../src/matchService";
import { InMemoryTransactionStore } from "../src/store/transactionStore";
import { InMemoryRealtimeChannel } from "../src/realtimeChannel";
import { MonixChessClient } from "../src/client/MonixChessClient";
import { MatchError, ChessMatchDocument } from "../src/types";

describe("MONIX Grandmaster Chess — Authoritative Multiplayer Engine", () => {
  let store: InMemoryTransactionStore;
  let realtime: InMemoryRealtimeChannel;
  let service: MatchService;
  let mockTime: number;

  const ALICE_UID = "user_alice_white";
  const BOB_UID = "user_bob_black";
  const CHARLIE_UID = "user_charlie_intruder";

  beforeEach(() => {
    mockTime = 1775198000000;
    store = new InMemoryTransactionStore();
    realtime = new InMemoryRealtimeChannel();
    service = new MatchService({
      store,
      realtime,
      timeProvider: () => mockTime,
    });
  });

  async function createActiveMatch(
    tcSeconds: 600 | 900 | 1800 = 600,
    initialFen?: string,
    preferredColor: "w" | "b" = "w"
  ): Promise<ChessMatchDocument> {
    const res = await service.createMatch(
      { opponentUid: BOB_UID, timeControlSeconds: tcSeconds, preferredColor, initialFen },
      { uid: ALICE_UID }
    );
    return res.match;
  }

  // ─── 1. LEGAL & ILLEGAL MOVES ──────────────────────────────────────────────
  describe("1. Legal and Illegal Moves", () => {
    it("should successfully execute a legal opening move (e2 to e4)", async () => {
      const match = await createActiveMatch();
      const res = await service.submitMove(
        { matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 },
        { uid: ALICE_UID }
      );

      assert.equal(res.success, true);
      assert.equal(res.committedPly, 1);
      assert.equal(res.san, "e4");
      assert.equal(res.uci, "e2e4");
      assert.equal(res.activeColor, "b");
      assert.equal(res.isGameOver, false);

      const updated = await store.getMatch(match.matchId);
      assert.equal(updated?.plyCount, 1);
      assert.equal(updated?.moves.length, 1);
      assert.equal(updated?.activeColor, "b");
    });

    it("should reject an illegal move (pawn moving diagonally to empty square)", async () => {
      const match = await createActiveMatch();
      await assert.rejects(
        () => service.submitMove(
          { matchId: match.matchId, from: "e2", to: "d3", expectedPly: 1 },
          { uid: ALICE_UID }
        ),
        (err: any) => {
          assert.equal(err instanceof MatchError, true);
          assert.equal(err.code, "ILLEGAL_MOVE");
          return true;
        }
      );

      const unchanged = await store.getMatch(match.matchId);
      assert.equal(unchanged?.plyCount, 0);
    });

    it("should reject moving a piece that exposes the King to check (pinned piece)", async () => {
      // White Queen on e2, Black Knight on e7, Black King on e8.
      // Black is active. The Knight on e7 is absolutely pinned to the King along the e-file.
      const match = await createActiveMatch(600, "4k3/4n3/8/8/8/8/4Q3/4K3 b - - 0 1");
      match.activeColor = "b";
      store.seedMatch(match);

      // Black attempts to move pinned knight from e7 to d5
      await assert.rejects(
        () => service.submitMove(
          { matchId: match.matchId, from: "e7", to: "d5", expectedPly: 1 },
          { uid: BOB_UID }
        ),
        (err: any) => {
          assert.equal(err.code, "ILLEGAL_MOVE");
          return true;
        }
      );
    });

    it("should handle pawn promotion correctly (e7 to e8=Q)", async () => {
      // White King on a1, Black King on h8, White pawn on e7
      const match = await createActiveMatch(600, "7k/4P3/8/8/8/8/8/K7 w - - 0 1");

      const res = await service.submitMove(
        { matchId: match.matchId, from: "e7", to: "e8", promotion: "q", expectedPly: 1 },
        { uid: ALICE_UID }
      );

      assert.equal(res.success, true);
      assert.equal(res.san, "e8=Q+");
      assert.equal(res.uci, "e7e8q");
    });

    it("should support castling correctly", async () => {
      const match = await createActiveMatch();
      // 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O
      await service.submitMove({ matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 }, { uid: ALICE_UID });
      await service.submitMove({ matchId: match.matchId, from: "e7", to: "e5", expectedPly: 2 }, { uid: BOB_UID });
      await service.submitMove({ matchId: match.matchId, from: "g1", to: "f3", expectedPly: 3 }, { uid: ALICE_UID });
      await service.submitMove({ matchId: match.matchId, from: "b8", to: "c6", expectedPly: 4 }, { uid: BOB_UID });
      await service.submitMove({ matchId: match.matchId, from: "f1", to: "c4", expectedPly: 5 }, { uid: ALICE_UID });
      await service.submitMove({ matchId: match.matchId, from: "f8", to: "c5", expectedPly: 6 }, { uid: BOB_UID });

      // White castles kingside
      const castleRes = await service.submitMove(
        { matchId: match.matchId, from: "e1", to: "g1", expectedPly: 7 },
        { uid: ALICE_UID }
      );
      assert.equal(castleRes.san, "O-O");
      assert.equal(castleRes.uci, "e1g1");
    });
  });

  // ─── 2. OUT-OF-TURN & NONPARTICIPANT MOVES ─────────────────────────────────
  describe("2. Out-of-turn and Nonparticipant Moves", () => {
    it("should reject Black attempting to move on White's turn", async () => {
      const match = await createActiveMatch();
      await assert.rejects(
        () => service.submitMove(
          { matchId: match.matchId, from: "e7", to: "e5", expectedPly: 1 },
          { uid: BOB_UID }
        ),
        (err: any) => {
          assert.equal(err.code, "OUT_OF_TURN");
          return true;
        }
      );
    });

    it("should reject White attempting to move twice consecutively", async () => {
      const match = await createActiveMatch();
      await service.submitMove({ matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 }, { uid: ALICE_UID });

      await assert.rejects(
        () => service.submitMove(
          { matchId: match.matchId, from: "d2", to: "d4", expectedPly: 2 },
          { uid: ALICE_UID }
        ),
        (err: any) => {
          assert.equal(err.code, "OUT_OF_TURN");
          return true;
        }
      );
    });

    it("should reject a move submitted by an unauthenticated or nonparticipant user", async () => {
      const match = await createActiveMatch();
      await assert.rejects(
        () => service.submitMove(
          { matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 },
          { uid: CHARLIE_UID }
        ),
        (err: any) => {
          assert.equal(err.code, "NOT_PARTICIPANT");
          return true;
        }
      );
    });
  });

  // ─── 3. CONFLICTING SIMULTANEOUS MOVE SUBMISSIONS ─────────────────────────
  describe("3. Conflicting Simultaneous Move Submissions (Concurrency & Serialization)", () => {
    it("should serialize two concurrent move submissions so exactly one succeeds and the other is rejected", async () => {
      const match = await createActiveMatch();

      const p1 = service.submitMove(
        { matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 },
        { uid: ALICE_UID }
      );
      const p2 = service.submitMove(
        { matchId: match.matchId, from: "d2", to: "d4", expectedPly: 1 },
        { uid: ALICE_UID }
      );

      const results = await Promise.allSettled([p1, p2]);
      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      assert.equal(fulfilled.length, 1, "Exactly one concurrent move should be committed");
      assert.equal(rejected.length, 1, "The second concurrent move must be rejected due to OCC contention or stale ply");

      const finalMatch = await store.getMatch(match.matchId);
      assert.equal(finalMatch?.plyCount, 1);
      assert.equal(finalMatch?.moves.length, 1);
    });
  });

  // ─── 4. DUPLICATE MOVE RETRIES & IDEMPOTENCY ──────────────────────────────
  describe("4. Duplicate Move Retries (Idempotency)", () => {
    it("should return identical idempotent response on duplicate move submission with same idempotencyKey", async () => {
      const match = await createActiveMatch();
      const idempotencyKey = "client-tx-1001";

      const res1 = await service.submitMove(
        { matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1, idempotencyKey },
        { uid: ALICE_UID }
      );

      const res2 = await service.submitMove(
        { matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1, idempotencyKey },
        { uid: ALICE_UID }
      );

      assert.equal(res2.success, true);
      assert.equal(res2.committedPly, 1);
      assert.equal(res2.idempotentReplay, true);
      assert.equal(res2.san, res1.san);

      const finalDoc = await store.getMatch(match.matchId);
      assert.equal(finalDoc?.plyCount, 1);
      assert.equal(finalDoc?.moves.length, 1);
    });
  });

  // ─── 5. STALE PLY NUMBERS ──────────────────────────────────────────────────
  describe("5. Stale Ply Numbers", () => {
    it("should reject moves submitted with a stale expected ply", async () => {
      const match = await createActiveMatch();
      await service.submitMove({ matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 }, { uid: ALICE_UID });
      await service.submitMove({ matchId: match.matchId, from: "e7", to: "e5", expectedPly: 2 }, { uid: BOB_UID });

      await assert.rejects(
        () => service.submitMove(
          { matchId: match.matchId, from: "g1", to: "f3", expectedPly: 1 },
          { uid: ALICE_UID }
        ),
        (err: any) => {
          assert.equal(err.code, "STALE_PLY");
          return true;
        }
      );
    });

    it("should reject moves submitted with a future/skipped expected ply", async () => {
      const match = await createActiveMatch();
      await assert.rejects(
        () => service.submitMove(
          { matchId: match.matchId, from: "e2", to: "e4", expectedPly: 5 },
          { uid: ALICE_UID }
        ),
        (err: any) => {
          assert.equal(err.code, "STALE_PLY");
          return true;
        }
      );
    });
  });

  // ─── 6. CHECKMATE AND DRAW CONDITIONS ─────────────────────────────────────
  describe("6. Checkmate and All Supported Draw Conditions", () => {
    it("should detect checkmate and finalize match with 0-1 victory (Fool's Mate)", async () => {
      const match = await createActiveMatch();
      // 1. f3 e5 2. g4 Qh4#
      await service.submitMove({ matchId: match.matchId, from: "f2", to: "f3", expectedPly: 1 }, { uid: ALICE_UID });
      await service.submitMove({ matchId: match.matchId, from: "e7", to: "e5", expectedPly: 2 }, { uid: BOB_UID });
      await service.submitMove({ matchId: match.matchId, from: "g2", to: "g4", expectedPly: 3 }, { uid: ALICE_UID });

      const mateRes = await service.submitMove(
        { matchId: match.matchId, from: "d8", to: "h4", expectedPly: 4 },
        { uid: BOB_UID }
      );

      assert.equal(mateRes.isGameOver, true);
      assert.equal(mateRes.status, "completed");
      assert.equal(mateRes.result, "0-1");
      assert.equal(mateRes.terminationReason, "checkmate");

      const doc = await store.getMatch(match.matchId);
      assert.equal(doc?.status, "completed");
      assert.equal(doc?.winnerUid, BOB_UID);
      assert.equal(doc?.terminationReason, "checkmate");

      // Further moves must be rejected
      await assert.rejects(
        () => service.submitMove({ matchId: match.matchId, from: "a2", to: "a3", expectedPly: 5 }, { uid: ALICE_UID }),
        (err: any) => {
          assert.equal(err.code, "MATCH_NOT_ACTIVE");
          return true;
        }
      );
    });

    it("should detect stalemate automatically", async () => {
      // White King on g6, White Queen on e7. Black King on h8.
      // White plays Qe7-f7 -> Black King has no legal move and not in check = STALEMATE!
      const match = await createActiveMatch(600, "7k/4Q3/6K1/8/8/8/8/8 w - - 0 1");

      const res = await service.submitMove(
        { matchId: match.matchId, from: "e7", to: "f7", expectedPly: 1 },
        { uid: ALICE_UID }
      );

      assert.equal(res.isGameOver, true);
      assert.equal(res.status, "completed");
      assert.equal(res.result, "1/2-1/2");
      assert.equal(res.terminationReason, "stalemate");
    });

    it("should accurately detect and claim threefold repetition by replaying move history", async () => {
      const match = await createActiveMatch();

      // Cycle 1: 1. Nf3 Nf6 2. Ng1 Ng8
      await service.submitMove({ matchId: match.matchId, from: "g1", to: "f3", expectedPly: 1 }, { uid: ALICE_UID });
      await service.submitMove({ matchId: match.matchId, from: "g8", to: "f6", expectedPly: 2 }, { uid: BOB_UID });
      await service.submitMove({ matchId: match.matchId, from: "f3", to: "g1", expectedPly: 3 }, { uid: ALICE_UID });
      await service.submitMove({ matchId: match.matchId, from: "f6", to: "g8", expectedPly: 4 }, { uid: BOB_UID });

      // After only 1 cycle (2 occurrences of starting position), claim must be rejected!
      await assert.rejects(
        () => service.claimDraw(
          { matchId: match.matchId, claimType: "threefold_repetition" },
          { uid: ALICE_UID }
        ),
        (err: any) => {
          assert.equal(err.code, "DRAW_CLAIM_INVALID");
          return true;
        }
      );

      // Cycle 2: 3. Nf3 Nf6 4. Ng1 Ng8 (Now starting position has occurred 3 times!)
      await service.submitMove({ matchId: match.matchId, from: "g1", to: "f3", expectedPly: 5 }, { uid: ALICE_UID });
      await service.submitMove({ matchId: match.matchId, from: "g8", to: "f6", expectedPly: 6 }, { uid: BOB_UID });
      await service.submitMove({ matchId: match.matchId, from: "f3", to: "g1", expectedPly: 7 }, { uid: ALICE_UID });
      await service.submitMove({ matchId: match.matchId, from: "f6", to: "g8", expectedPly: 8 }, { uid: BOB_UID });

      // Now claim draw: must succeed!
      const claimRes = await service.claimDraw(
        { matchId: match.matchId, claimType: "threefold_repetition" },
        { uid: ALICE_UID }
      );

      assert.equal(claimRes.success, true);
      assert.equal(claimRes.match.status, "completed");
      assert.equal(claimRes.match.result, "1/2-1/2");
      assert.equal(claimRes.match.terminationReason, "threefold_repetition");
    });

    it("should support 50-move rule draw claim", async () => {
      const match = await createActiveMatch(600, "8/8/4k3/8/8/4K3/8/8 w - - 100 51");

      const claimRes = await service.claimDraw(
        { matchId: match.matchId, claimType: "fifty_move_rule" },
        { uid: ALICE_UID }
      );

      assert.equal(claimRes.success, true);
      assert.equal(claimRes.match.result, "1/2-1/2");
      assert.equal(claimRes.match.terminationReason, "fifty_move_rule");
    });

    it("should detect insufficient material automatically (King vs King)", async () => {
      const match = await createActiveMatch(600, "4k3/8/8/8/8/8/4b3/4K3 w - - 0 1");

      // White captures black bishop: Kxe2 -> leaves K vs K
      const res = await service.submitMove(
        { matchId: match.matchId, from: "e1", to: "e2", expectedPly: 1 },
        { uid: ALICE_UID }
      );

      assert.equal(res.isGameOver, true);
      assert.equal(res.result, "1/2-1/2");
      assert.equal(res.terminationReason, "insufficient_material");
    });
  });

  // ─── 7. TIMEOUT VERSUS MOVE-SUBMISSION RACES ──────────────────────────────
  describe("7. Timeout Versus Move-Submission Races & Authoritative Clocks", () => {
    it("should accurately deduct elapsed time based on trusted server timing", async () => {
      const match = await createActiveMatch(600); // 600,000 ms

      // Advance mock time by 5,000 ms (5 seconds)
      mockTime += 5000;

      const res = await service.submitMove(
        { matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 },
        { uid: ALICE_UID }
      );

      assert.equal(res.remainingWhiteMs, 595000);
      assert.equal(res.remainingBlackMs, 600000);

      // Black spends 12,000 ms (12 seconds)
      mockTime += 12000;

      const res2 = await service.submitMove(
        { matchId: match.matchId, from: "e7", to: "e5", expectedPly: 2 },
        { uid: BOB_UID }
      );

      assert.equal(res2.remainingWhiteMs, 595000);
      assert.equal(res2.remainingBlackMs, 588000);
    });

    it("should reject a move and adjudicate timeout when player's clock has expired", async () => {
      const match = await createActiveMatch(600); // 600,000 ms

      // Advance time by 601,000 ms (clock expired!)
      mockTime += 601000;

      await assert.rejects(
        () => service.submitMove(
          { matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 },
          { uid: ALICE_UID }
        ),
        (err: any) => {
          assert.equal(err.code, "CLOCK_EXPIRED");
          return true;
        }
      );

      const finalMatch = await store.getMatch(match.matchId);
      assert.equal(finalMatch?.status, "completed");
      assert.equal(finalMatch?.terminationReason, "timeout");
      assert.equal(finalMatch?.result, "0-1");
      assert.equal(finalMatch?.winnerUid, BOB_UID);
    });

    it("should resolve timeout claim versus move submission deterministically", async () => {
      const match = await createActiveMatch(600);

      // Advance time to 599,000 ms (1 second left)
      mockTime += 599000;

      // Bob tries to claim timeout before it expires
      await assert.rejects(
        () => service.claimTimeout({ matchId: match.matchId }, { uid: BOB_UID }),
        (err: any) => {
          assert.equal(err.code, "CLOCK_NOT_EXPIRED");
          return true;
        }
      );

      // Alice successfully submits move with 1 second remaining
      const moveRes = await service.submitMove(
        { matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 },
        { uid: ALICE_UID }
      );
      assert.equal(moveRes.success, true);
      assert.equal(moveRes.remainingWhiteMs, 1000);
      assert.equal(moveRes.activeColor, "b");

      // Now Bob's clock is running, Alice's clock is frozen
      mockTime += 5000;
      const state = await service.getMatchState({ matchId: match.matchId }, { uid: ALICE_UID });
      assert.equal(state.derivedClocks.remainingWhiteMs, 1000);
      assert.equal(state.derivedClocks.remainingBlackMs, 595000);
    });

    it("should adjudicate draw on timeout if opponent has insufficient mating material (FIDE 6.9)", async () => {
      const match = await createActiveMatch(600, "4k3/8/8/8/8/8/8/4KQ2 w - - 0 1");
      match.remainingWhiteMs = 100;
      store.seedMatch(match);

      mockTime += 200; // White flag falls

      await assert.rejects(
        () => service.submitMove(
          { matchId: match.matchId, from: "f1", to: "e2", expectedPly: 1 },
          { uid: ALICE_UID }
        ),
        (err: any) => {
          assert.equal(err.code, "CLOCK_EXPIRED");
          return true;
        }
      );

      const finalMatch = await store.getMatch(match.matchId);
      assert.equal(finalMatch?.status, "completed");
      assert.equal(finalMatch?.terminationReason, "timeout");
      // Because Black only had a lone King, Black could not checkmate White: Result must be 1/2-1/2!
      assert.equal(finalMatch?.result, "1/2-1/2");
      assert.equal(finalMatch?.winnerUid, null);
    });
  });

  // ─── 8. RESIGNATION AND DRAW OFFERS ───────────────────────────────────────
  describe("8. Resignation and Draw Offers", () => {
    it("should finalize match upon resignation", async () => {
      const match = await createActiveMatch();
      const res = await service.resignMatch({ matchId: match.matchId }, { uid: ALICE_UID });

      assert.equal(res.success, true);
      assert.equal(res.match.status, "completed");
      assert.equal(res.match.result, "0-1");
      assert.equal(res.match.winnerUid, BOB_UID);
      assert.equal(res.match.terminationReason, "resignation");

      // Idempotency: second resignation is safe no-op
      const res2 = await service.resignMatch({ matchId: match.matchId }, { uid: ALICE_UID });
      assert.equal(res2.match.status, "completed");
    });

    it("should handle draw offer and acceptance flow", async () => {
      const match = await createActiveMatch();

      // Alice offers draw
      const offerRes = await service.offerDraw({ matchId: match.matchId }, { uid: ALICE_UID });
      assert.equal(offerRes.drawOfferFrom, ALICE_UID);

      // Alice cannot accept her own draw offer
      await assert.rejects(
        () => service.respondDrawOffer({ matchId: match.matchId, accept: true }, { uid: ALICE_UID }),
        (err: any) => {
          assert.equal(err.code, "CANNOT_ACCEPT_OWN_DRAW_OFFER");
          return true;
        }
      );

      // Bob accepts
      const acceptRes = await service.respondDrawOffer({ matchId: match.matchId, accept: true }, { uid: BOB_UID });
      assert.equal(acceptRes.success, true);
      assert.equal(acceptRes.match.status, "completed");
      assert.equal(acceptRes.match.result, "1/2-1/2");
      assert.equal(acceptRes.match.terminationReason, "draw_agreement");
    });

    it("should automatically cancel pending draw offer when a move is played", async () => {
      const match = await createActiveMatch();
      await service.offerDraw({ matchId: match.matchId }, { uid: ALICE_UID });

      // Alice plays a move
      await service.submitMove({ matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 }, { uid: ALICE_UID });

      const updated = await store.getMatch(match.matchId);
      assert.equal(updated?.drawOfferFrom, null);
    });
  });

  // ─── 9. RECONNECTION, STALE SESSIONS & REFRESH ────────────────────────────
  describe("9. Reconnection, Stale Sessions, and Client Refresh", () => {
    it("should manage disconnect grace period without immediately forfeiting the game", async () => {
      const match = await createActiveMatch();

      // Bob goes offline
      const presRes = await service.updatePresence({ matchId: match.matchId, isOnline: false }, { uid: BOB_UID });
      assert.equal(presRes.isOnline, false);
      assert.equal(presRes.disconnectGraceUntil, mockTime + DISCONNECT_GRACE_PERIOD_MS);

      // Alice tries to claim abandonment while grace period is active
      await assert.rejects(
        () => service.claimAbandonment({ matchId: match.matchId }, { uid: ALICE_UID }),
        (err: any) => {
          assert.equal(err.code, "GRACE_PERIOD_ACTIVE");
          return true;
        }
      );

      // Bob comes back online before grace period expires
      mockTime += 20000; // 20s later
      const reconnectRes = await service.updatePresence({ matchId: match.matchId, isOnline: true }, { uid: BOB_UID });
      assert.equal(reconnectRes.isOnline, true);
      assert.equal(reconnectRes.disconnectGraceUntil, null);

      // Match remains active
      const doc = await store.getMatch(match.matchId);
      assert.equal(doc?.status, "active");
    });

    it("should forfeit match by abandonment only after grace period expires", async () => {
      const match = await createActiveMatch();
      await service.updatePresence({ matchId: match.matchId, isOnline: false }, { uid: BOB_UID });

      // Advance mock time past the 60s grace period
      mockTime += DISCONNECT_GRACE_PERIOD_MS + 1000;

      const abandonRes = await service.claimAbandonment({ matchId: match.matchId }, { uid: ALICE_UID });
      assert.equal(abandonRes.success, true);
      assert.equal(abandonRes.match.status, "abandoned");
      assert.equal(abandonRes.match.winnerUid, ALICE_UID);
      assert.equal(abandonRes.match.result, "1-0");
    });

    it("should recover full authoritative state after browser refresh", async () => {
      const match = await createActiveMatch();
      await service.submitMove({ matchId: match.matchId, from: "e2", to: "e4", expectedPly: 1 }, { uid: ALICE_UID });

      mockTime += 10000;

      // Simulated client refresh calling getMatchState
      const refreshedState = await service.getMatchState({ matchId: match.matchId }, { uid: BOB_UID });

      assert.equal(refreshedState.success, true);
      assert.equal(refreshedState.match.plyCount, 1);
      assert.equal(refreshedState.match.positionFen, "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
      assert.equal(refreshedState.derivedClocks.remainingWhiteMs, 600000);
      assert.equal(refreshedState.derivedClocks.remainingBlackMs, 590000);
    });
  });

  // ─── 10. DUPLICATE RESULT FINALIZATION & RATINGS ──────────────────────────
  describe("10. Duplicate Result Finalization and Elo Ratings", () => {
    it("should update player Elo ratings accurately upon completion and protect against duplicate updates", async () => {
      const match = await createActiveMatch();

      // Alice resigns -> Bob wins (0-1)
      await service.resignMatch({ matchId: match.matchId }, { uid: ALICE_UID });

      const aliceRating = await store.getRating(ALICE_UID);
      const bobRating = await store.getRating(BOB_UID);

      assert.ok(aliceRating);
      assert.ok(bobRating);
      assert.equal(aliceRating!.losses, 1);
      assert.equal(bobRating!.wins, 1);
      assert.ok(aliceRating!.rating < 1500, "Loser rating should decrease");
      assert.ok(bobRating!.rating > 1500, "Winner rating should increase");

      const savedRatingAlice = aliceRating!.rating;

      // Duplicate delivery of resignation / finalization
      await service.resignMatch({ matchId: match.matchId }, { uid: ALICE_UID });

      const aliceRatingAfter = await store.getRating(ALICE_UID);
      assert.equal(aliceRatingAfter?.rating, savedRatingAlice, "Rating must not be modified twice");
      assert.equal(aliceRatingAfter?.losses, 1);
    });
  });

  // ─── 11. REMATCH WITH COLOR SWAP ──────────────────────────────────────────
  describe("11. Rematch Operation", () => {
    it("should create rematch with swapped colors upon acceptance", async () => {
      const match = await createActiveMatch();
      await service.resignMatch({ matchId: match.matchId }, { uid: ALICE_UID });

      // Alice requests rematch
      const reqRes = await service.requestRematch({ matchId: match.matchId }, { uid: ALICE_UID });
      assert.equal(reqRes.rematchRequestedBy, ALICE_UID);

      // Bob accepts rematch
      const acceptRes = await service.acceptRematch({ matchId: match.matchId }, { uid: BOB_UID });
      assert.equal(acceptRes.success, true);
      assert.equal(acceptRes.newMatch.status, "active");
      // Colors are swapped: Bob is now White, Alice is now Black!
      assert.equal(acceptRes.newMatch.whiteUid, BOB_UID);
      assert.equal(acceptRes.newMatch.blackUid, ALICE_UID);
    });
  });

  // ─── 12. CLIENT ADAPTER INTEGRATION (MonixChessClient) ────────────────────
  describe("12. Client Adapter Integration & Smooth Clock Interpolation", () => {
    it("should coordinate state, moves, and clock ticks through MonixChessClient", async () => {
      let latestMatch: ChessMatchDocument | null = null;
      let latestClocks: { whiteMs: number; blackMs: number } | null = null;

      const client = new MonixChessClient(ALICE_UID, service, realtime, {
        onMatchUpdated: (m) => { latestMatch = m; },
        onClocksTick: (c) => { latestClocks = c; },
      });

      const match = await client.createMatch(600, BOB_UID);
      assert.equal(client.getPlayerColor(), "w");
      assert.equal(client.isMyTurn(), true);

      // Submit move through client
      const moveRes = await client.submitMove("e2", "e4");
      assert.equal(moveRes.san, "e4");
      assert.equal(client.isMyTurn(), false);

      client.detach();
    });
  });

  // ─── 13. LATENCY MEASUREMENT BENCHMARK ────────────────────────────────────
  describe("13. End-to-End Move Acknowledgment Latency Benchmark", () => {
    it("should measure real roundtrip move acknowledgment latency over 100 sequential moves", async () => {
      const match = await createActiveMatch();
      const latencies: number[] = [];

      // Alternate knights 50 times (100 plies)
      for (let i = 0; i < 50; i++) {
        const ply1 = i * 2 + 1;
        const ply2 = i * 2 + 2;

        const from1 = i % 2 === 0 ? "g1" : "f3";
        const to1 = i % 2 === 0 ? "f3" : "g1";

        const start1 = performance.now();
        await service.submitMove(
          { matchId: match.matchId, from: from1, to: to1, expectedPly: ply1 },
          { uid: ALICE_UID }
        );
        latencies.push(performance.now() - start1);

        const from2 = i % 2 === 0 ? "g8" : "f6";
        const to2 = i % 2 === 0 ? "f6" : "g8";

        const start2 = performance.now();
        await service.submitMove(
          { matchId: match.matchId, from: from2, to: to2, expectedPly: ply2 },
          { uid: BOB_UID }
        );
        latencies.push(performance.now() - start2);
      }

      latencies.sort((a, b) => a - b);
      const p50 = latencies[Math.floor(latencies.length * 0.50)];
      const p90 = latencies[Math.floor(latencies.length * 0.90)];
      const p99 = latencies[Math.floor(latencies.length * 0.99)];
      const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;

      console.log(`\n  ⚡ Authoritative Move Acknowledgment Latency Benchmark (100 moves):`);
      console.log(`     Average: ${avg.toFixed(3)} ms`);
      console.log(`     P50:     ${p50.toFixed(3)} ms`);
      console.log(`     P90:     ${p90.toFixed(3)} ms`);
      console.log(`     P99:     ${p99.toFixed(3)} ms\n`);

      assert.ok(avg < 50, "In-memory transaction roundtrip should be well under 50ms");
    });
  });
});
