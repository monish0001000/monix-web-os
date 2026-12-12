import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { Chess } from "chess.js";
import {
  calculateEloUpdate,
  calculateExpectedScore,
  getKFactor,
  K_ESTABLISHED,
  K_PROVISIONAL,
} from "./elo";
import { generatePgn, validateAndReimportPgn } from "./pgn";
import {
  calculatePlayerStatsFromMatches,
  ChessMatchService,
} from "./matchService";
import { ChessMatchRecord } from "./types";

const mockStorage: Record<string, string> = {};
globalThis.localStorage = {
  getItem: (k: string) => mockStorage[k] || null,
  setItem: (k: string, v: string) => {
    mockStorage[k] = v;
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

describe("MONIX Chess Dashboard, Elo & Match Archive", () => {
  beforeEach(() => {
    ChessMatchService.setLocalOnlyMode(true);
    localStorage.clear();
  });

  afterAll(() => {
    ChessMatchService.setLocalOnlyMode(false);
  });

  it("1. computes Elo formula and provisional policy accurately", () => {
    const expEqual = calculateExpectedScore(1200, 1200);
    expect(Math.abs(expEqual - 0.5)).toBeLessThan(0.0001);

    const expHigher = calculateExpectedScore(1600, 1200);
    expect(expHigher).toBeGreaterThan(0.9);

    const expA = calculateExpectedScore(1500, 1300);
    const expB = calculateExpectedScore(1300, 1500);
    expect(Math.abs(expA + expB - 1.0)).toBeLessThan(0.0001);

    expect(getKFactor(0)).toBe(K_PROVISIONAL);
    expect(getKFactor(9)).toBe(K_PROVISIONAL);
    expect(getKFactor(10)).toBe(K_ESTABLISHED);
    expect(getKFactor(50)).toBe(K_ESTABLISHED);

    const eloProvisionalWin = calculateEloUpdate({
      whiteRating: 1200,
      blackRating: 1200,
      result: "1-0",
      whiteRatedGames: 2,
      blackRatedGames: 2,
      isRated: true,
      totalMovesCount: 20,
    });
    expect(eloProvisionalWin.whiteDelta).toBe(16);
    expect(eloProvisionalWin.blackDelta).toBe(-16);
    expect(eloProvisionalWin.newWhiteRating).toBe(1216);
    expect(eloProvisionalWin.newBlackRating).toBe(1184);

    const eloEstablishedDraw = calculateEloUpdate({
      whiteRating: 1500,
      blackRating: 1500,
      result: "1/2-1/2",
      whiteRatedGames: 25,
      blackRatedGames: 30,
      isRated: true,
      totalMovesCount: 40,
    });
    expect(eloEstablishedDraw.whiteDelta).toBe(0);
    expect(eloEstablishedDraw.blackDelta).toBe(0);

    const eloUnrated = calculateEloUpdate({
      whiteRating: 1200,
      blackRating: 1400,
      result: "1-0",
      whiteRatedGames: 5,
      blackRatedGames: 15,
      isRated: false,
      totalMovesCount: 25,
    });
    expect(eloUnrated.whiteDelta).toBe(0);
    expect(eloUnrated.blackDelta).toBe(0);

    const eloAborted = calculateEloUpdate({
      whiteRating: 1200,
      blackRating: 1400,
      result: "1-0",
      whiteRatedGames: 5,
      blackRatedGames: 15,
      isRated: true,
      totalMovesCount: 1,
    });
    expect(eloAborted.whiteDelta).toBe(0);
    expect(eloAborted.isAborted).toBe(true);
  });

  it("2. exports PGN, formats tags, and validates re-import with chess.js", () => {
    const scholarsMatch: ChessMatchRecord = {
      id: "match_scholars_mate",
      white: { uid: "user_a", displayName: "Alice", rating: 1200 },
      black: { uid: "user_b", displayName: "Bob", rating: 1200 },
      result: "1-0",
      winner: "white",
      termination: "checkmate",
      timeControl: { initialSeconds: 600, incrementSeconds: 0, name: "10 min | Rapid" },
      moves: ["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"],
      finalFen: "r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4",
      pgn: "",
      rated: true,
      mode: "pvp",
      startedAt: 1700000000000,
      endedAt: 1700000060000,
      participants: ["user_a", "user_b"],
      idempotencyKey: "idemp_scholars_mate",
      processed: true,
    };

    const pgnText = generatePgn(scholarsMatch);
    expect(pgnText).toContain('[Event "MONIX Grandmaster Chess Rated Match"]');
    expect(pgnText).toContain('[White "Alice"]');
    expect(pgnText).toContain('[Black "Bob"]');
    expect(pgnText).toContain('[Result "1-0"]');
    expect(pgnText).toContain('[Termination "checkmate"]');
    expect(pgnText).toContain("1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0");

    const validationResult = validateAndReimportPgn(pgnText, scholarsMatch.finalFen);
    expect(validationResult.isValid).toBe(true);
    expect(validationResult.totalMoves).toBe(7);

    const operaMoves = [
      "e4", "e5", "Nf3", "d6", "d4", "Bg4", "dxe5", "Bxf3", "Qxf3", "dxe5",
      "Bc4", "Nf6", "Qb3", "Qe7", "Nc3", "c6", "Bg5", "b5", "Nxb5", "cxb5",
      "Bxb5+", "Nbd7", "O-O-O", "Rd8", "Rxd7", "Rxd7", "Rd1", "Qe6", "Bxd7+", "Nxd7",
      "Qb8+", "Nxb8", "Rd8#"
    ];
    const operaGame = new Chess();
    operaMoves.forEach((m) => operaGame.move(m));
    const operaFinalFen = operaGame.fen();

    const operaMatch: ChessMatchRecord = {
      id: "match_opera_game",
      white: { uid: "paul_morphy", displayName: "Paul Morphy", rating: 2600 },
      black: { uid: "allies", displayName: "Duke & Count", rating: 1900 },
      result: "1-0",
      winner: "white",
      termination: "checkmate",
      timeControl: { initialSeconds: 1800, incrementSeconds: 0, name: "30 min | Classical" },
      moves: operaMoves,
      finalFen: operaFinalFen,
      pgn: "",
      rated: true,
      mode: "pvp",
      startedAt: 1700000000000,
      endedAt: 1700000000000 + 1800000,
      participants: ["paul_morphy", "allies"],
      idempotencyKey: "idemp_opera_game",
      processed: true,
    };

    const operaPgn = generatePgn(operaMatch);
    const operaValidation = validateAndReimportPgn(operaPgn, operaFinalFen);
    expect(operaValidation.isValid).toBe(true);
    expect(operaValidation.totalMoves).toBe(33);
  });

  it("3. encodes all termination reasons in PGN", () => {
    const terminations = ["checkmate", "stalemate", "draw", "resignation", "timeout"] as const;
    for (const term of terminations) {
      const testMatch: ChessMatchRecord = {
        id: `match_term_${term}`,
        white: { uid: "user_test", displayName: "Tester", rating: 1200 },
        black: { uid: "user_opp", displayName: "Opponent", rating: 1200 },
        result: term === "checkmate" || term === "resignation" || term === "timeout" ? "1-0" : "1/2-1/2",
        winner: term === "stalemate" || term === "draw" ? "draw" : "white",
        termination: term,
        timeControl: { initialSeconds: 300, incrementSeconds: 0, name: "5 min | Blitz" },
        moves: ["e4", "e5", "Nf3", "Nc6"],
        finalFen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
        pgn: "",
        rated: true,
        mode: "pvp",
        startedAt: Date.now() - 300000,
        endedAt: Date.now(),
        participants: ["user_test", "user_opp"],
        idempotencyKey: `idemp_${term}`,
        processed: true,
      };
      const pgn = generatePgn(testMatch);
      expect(pgn).toContain(`[Termination "${term}"]`);
    }
  });

  it("4. enforces idempotency and deduplicates match recording", async () => {
    const matchToRecord = {
      id: "match_idemp_001",
      white: { uid: "player_one", displayName: "Player 1", rating: 1200 },
      black: { uid: "player_two", displayName: "Player 2", rating: 1200 },
      result: "1-0" as const,
      winner: "white" as const,
      termination: "checkmate" as const,
      timeControl: { initialSeconds: 600, incrementSeconds: 0, name: "10 min | Rapid" },
      moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "Ng5", "d5", "exd5", "Nxd5", "Nxf7", "Kxf7", "Qf3+"],
      finalFen: "r1bq1b1r/ppp2kpp/2n5/3n4/2B5/5Q2/PPPP1PPP/RNB1K2R b KQ - 1 7",
      rated: true,
      mode: "pvp" as const,
      startedAt: Date.now() - 600000,
      endedAt: Date.now(),
      participants: ["player_one", "player_two"],
      idempotencyKey: "unique_idemp_token_abc123",
    };

    const record1 = await ChessMatchService.recordCompletedMatch(matchToRecord);
    expect(record1.match.id).toBe("match_idemp_001");
    expect(record1.whiteDelta).toBe(16);
    expect(record1.blackDelta).toBe(-16);

    const profileAfterFirst = await ChessMatchService.getPlayerProfile("player_one");
    expect(profileAfterFirst.rating).toBe(1216);
    expect(profileAfterFirst.epa).toBe(1);
    expect(profileAfterFirst.gamesPlayed).toBe(1);
    expect(profileAfterFirst.wins).toBe(1);

    const record2 = await ChessMatchService.recordCompletedMatch(matchToRecord);
    expect(record2.match.id).toBe("match_idemp_001");

    const profileAfterRetry = await ChessMatchService.getPlayerProfile("player_one");
    expect(profileAfterRetry.rating).toBe(1216);
    expect(profileAfterRetry.epa).toBe(1);
    expect(profileAfterRetry.gamesPlayed).toBe(1);
    expect(profileAfterRetry.wins).toBe(1);
  });

  it("5. calculates player statistics accurately from match history", () => {
    const sampleMatches: ChessMatchRecord[] = [
      {
        id: "m1",
        white: { uid: "test_user", displayName: "Tester", rating: 1200 },
        black: { uid: "other_1", displayName: "Other 1", rating: 1200 },
        result: "1-0",
        winner: "white",
        termination: "checkmate",
        timeControl: { initialSeconds: 600, incrementSeconds: 0, name: "10 min" },
        moves: ["e4", "e5"],
        finalFen: "",
        pgn: "",
        rated: true,
        mode: "pvp",
        startedAt: 100,
        endedAt: 200,
        participants: ["test_user", "other_1"],
        idempotencyKey: "k1",
        processed: true,
      },
      {
        id: "m2",
        white: { uid: "other_2", displayName: "Other 2", rating: 1200 },
        black: { uid: "test_user", displayName: "Tester", rating: 1200 },
        result: "1-0",
        winner: "white",
        termination: "resignation",
        timeControl: { initialSeconds: 600, incrementSeconds: 0, name: "10 min" },
        moves: ["d4", "d5"],
        finalFen: "",
        pgn: "",
        rated: true,
        mode: "pvp",
        startedAt: 300,
        endedAt: 400,
        participants: ["other_2", "test_user"],
        idempotencyKey: "k2",
        processed: true,
      },
      {
        id: "m3",
        white: { uid: "test_user", displayName: "Tester", rating: 1200 },
        black: { uid: "other_3", displayName: "Other 3", rating: 1200 },
        result: "1/2-1/2",
        winner: "draw",
        termination: "draw",
        timeControl: { initialSeconds: 600, incrementSeconds: 0, name: "10 min" },
        moves: ["c4", "c5"],
        finalFen: "",
        pgn: "",
        rated: true,
        mode: "pvp",
        startedAt: 500,
        endedAt: 600,
        participants: ["test_user", "other_3"],
        idempotencyKey: "k3",
        processed: true,
      },
      {
        id: "m4",
        white: { uid: "other_4", displayName: "Other 4", rating: 1200 },
        black: { uid: "test_user", displayName: "Tester", rating: 1200 },
        result: "0-1",
        winner: "black",
        termination: "timeout",
        timeControl: { initialSeconds: 180, incrementSeconds: 2, name: "3|2" },
        moves: ["e4", "c5"],
        finalFen: "",
        pgn: "",
        rated: true,
        mode: "pvp",
        startedAt: 700,
        endedAt: 800,
        participants: ["other_4", "test_user"],
        idempotencyKey: "k4",
        processed: true,
      },
    ];

    const derivedStats = calculatePlayerStatsFromMatches("test_user", sampleMatches);
    expect(derivedStats.gamesPlayed).toBe(4);
    expect(derivedStats.wins).toBe(2);
    expect(derivedStats.losses).toBe(1);
    expect(derivedStats.draws).toBe(1);
    expect(derivedStats.winRate).toBe(50);
    expect(derivedStats.whiteStats.games).toBe(2);
    expect(derivedStats.whiteStats.wins).toBe(1);
    expect(derivedStats.blackStats.games).toBe(2);
    expect(derivedStats.blackStats.wins).toBe(1);
  });

  it("6. paginates, filters, and computes head-to-head & rating progression", async () => {
    const emptyRes = await ChessMatchService.getMatchHistory("non_existent_user");
    expect(emptyRes.totalCount).toBe(0);
    expect(emptyRes.matches).toHaveLength(0);
    expect(emptyRes.page).toBe(1);
    expect(emptyRes.totalPages).toBe(1);
    expect(emptyRes.hasNextPage).toBe(false);
    expect(emptyRes.hasPrevPage).toBe(false);

    const bulkMatches: ChessMatchRecord[] = [];
    const baseTime = 1700000000000;
    for (let i = 1; i <= 35; i++) {
      const isWin = i % 2 === 0;
      const isDraw = i % 5 === 0;
      const result = isDraw ? "1/2-1/2" : isWin ? "1-0" : "0-1";
      bulkMatches.push({
        id: `bulk_match_${i}`,
        white: { uid: "bulk_user", displayName: "Bulk Tester", rating: 1200 + i },
        black: { uid: `opp_${i % 4}`, displayName: `Opponent ${i % 4}`, rating: 1200 },
        result,
        winner: isDraw ? "draw" : isWin ? "white" : "black",
        termination: isDraw ? "draw" : isWin ? "checkmate" : "resignation",
        timeControl: {
          initialSeconds: i % 3 === 0 ? 180 : i % 3 === 1 ? 600 : 60,
          incrementSeconds: 0,
          name: i % 3 === 0 ? "3 min | Blitz" : i % 3 === 1 ? "10 min | Rapid" : "1 min | Bullet",
        },
        moves: ["e4", "e5", "Nf3", "Nc6"],
        finalFen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
        pgn: "",
        rated: true,
        mode: "pvp",
        startedAt: baseTime + i * 3600000,
        endedAt: baseTime + i * 3600000 + 300000,
        participants: ["bulk_user", `opp_${i % 4}`],
        idempotencyKey: `bulk_idemp_${i}`,
        processed: true,
      });
    }

    mockStorage["monix_chess_matches_archive_v1"] = JSON.stringify(bulkMatches);

    const page1 = await ChessMatchService.getMatchHistory("bulk_user", { page: 1, pageSize: 10 });
    expect(page1.totalCount).toBe(35);
    expect(page1.matches).toHaveLength(10);
    expect(page1.totalPages).toBe(4);
    expect(page1.hasNextPage).toBe(true);
    expect(page1.hasPrevPage).toBe(false);

    const page4 = await ChessMatchService.getMatchHistory("bulk_user", { page: 4, pageSize: 10 });
    expect(page4.matches).toHaveLength(5);
    expect(page4.hasNextPage).toBe(false);
    expect(page4.hasPrevPage).toBe(true);

    const winFilter = await ChessMatchService.getMatchHistory("bulk_user", {
      filters: { result: "win" },
    });
    expect(winFilter.matches.every((m) => m.result === "1-0")).toBe(true);

    const bulletFilter = await ChessMatchService.getMatchHistory("bulk_user", {
      filters: { timeControl: "bullet" },
    });
    expect(bulletFilter.matches.every((m) => m.timeControl.initialSeconds <= 120)).toBe(true);

    const oppFilter = await ChessMatchService.getMatchHistory("bulk_user", {
      filters: { opponent: "Opponent 1" },
    });
    expect(oppFilter.matches.every((m) => m.black.displayName.includes("Opponent 1"))).toBe(true);

    const h2h = await ChessMatchService.getOpponentHeadToHead("bulk_user", "opp_1");
    expect(h2h.totalGames).toBeGreaterThan(0);
    expect(h2h.playerWins + h2h.opponentWins + h2h.draws).toBe(h2h.totalGames);

    const progression = await ChessMatchService.getRatingProgression("bulk_user");
    expect(progression).toHaveLength(35);
    expect(progression[0].timestamp).toBeLessThanOrEqual(progression[1].timestamp);
  });

  it("7. computes points, current & best winning streaks, and leaderboard ordering", async () => {
    const base = 1700000000000;
    const makeMatch = (id: string, offset: number, result: "1-0" | "0-1" | "1/2-1/2") => ({
      id,
      white: { uid: "streak_user", displayName: "Streaker", rating: 1200 },
      black: { uid: "rival_user", displayName: "Rival", rating: 1200 },
      result,
      winner: (result === "1-0" ? "white" : result === "0-1" ? "black" : "draw") as "white" | "black" | "draw",
      termination: "checkmate" as const,
      timeControl: { initialSeconds: 300, incrementSeconds: 0, name: "5 min | Blitz" },
      moves: ["e4", "e5", "Qh5", "Nc6"],
      finalFen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3",
      rated: true,
      mode: "online" as const,
      startedAt: base + offset,
      endedAt: base + offset + 1000,
      participants: ["streak_user", "rival_user"],
      idempotencyKey: `idemp_${id}`,
    });

    await ChessMatchService.recordCompletedMatch(makeMatch("s_1", 1000, "1-0")); // streak 1 (25 pts)
    await ChessMatchService.recordCompletedMatch(makeMatch("s_2", 2000, "1-0")); // streak 2 (30 pts)
    await ChessMatchService.recordCompletedMatch(makeMatch("s_3", 3000, "1-0")); // streak 3 (35 pts)
    await ChessMatchService.recordCompletedMatch(makeMatch("s_4", 4000, "1/2-1/2")); // streak 0 (10 pts)
    await ChessMatchService.recordCompletedMatch(makeMatch("s_5", 5000, "1-0")); // streak 1 (25 pts)

    const profile = await ChessMatchService.getPlayerProfile("streak_user", "Streaker");
    expect(profile.wins).toBe(4);
    expect(profile.draws).toBe(1);
    expect(profile.losses).toBe(0);
    expect(profile.winRate).toBe(80);
    expect(profile.currentStreak).toBe(1);
    expect(profile.bestStreak).toBe(3);
    expect(profile.points).toBe(125);

    const leaderboard = await ChessMatchService.getLeaderboard(10);
    expect(leaderboard.length).toBeGreaterThanOrEqual(2);
    expect(leaderboard[0].uid).toBe("streak_user");
    expect(leaderboard[0].rating).toBeGreaterThan(leaderboard[1].rating);
  });
});
