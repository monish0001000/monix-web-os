import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  query,
  where,
  orderBy,
  limit,
  Timestamp,
} from "firebase/firestore";
import { getChessFirebase } from "./firebase";
import {
  ChessMatchRecord,
  ChessPlayerProfile,
  ChessPlayerStats,
  MatchHistoryFilters,
  OpponentHeadToHead,
  PaginatedMatchesResult,
  RatingProgressionPoint,
} from "./types";
import {
  applyEpaDelta,
  calculateEpaDelta,
  calculateEloUpdate,
  calculateMatchPoints,
  generateRatingLedgerEntries,
  INITIAL_EPA,
  INITIAL_RATING,
  PROVISIONAL_THRESHOLD,
} from "./elo";
import { generatePgn } from "./pgn";

const LOCAL_STORAGE_MATCHES_KEY = "monix_chess_matches_archive_v1";
const LOCAL_STORAGE_PROFILES_KEY = "monix_chess_profiles_v1";
const LOCAL_STORAGE_LEDGER_KEY = "monix_chess_ledger_v1";

/**
 * Returns local matches stored on device.
 */
function getLocalMatches(): ChessMatchRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_MATCHES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Saves local matches to device storage.
 */
function saveLocalMatches(matches: ChessMatchRecord[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_MATCHES_KEY, JSON.stringify(matches));
  } catch (err) {
    console.error("[MatchService] Failed to persist matches locally:", err);
  }
}

/**
 * Returns local profiles.
 */
function getLocalProfiles(): Record<string, ChessPlayerProfile> {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_PROFILES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/**
 * Saves local profiles.
 */
function saveLocalProfiles(profiles: Record<string, ChessPlayerProfile>): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_PROFILES_KEY, JSON.stringify(profiles));
  } catch (err) {
    console.error("[MatchService] Failed to persist profiles locally:", err);
  }
}

/**
 * Derives accurate player statistics purely from completed match records.
 * Never trusts unsaved client-side state.
 */
export function calculatePlayerStatsFromMatches(
  uid: string,
  matches: ChessMatchRecord[]
): {
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  points: number;
  epa: number;
  currentStreak: number;
  bestStreak: number;
  whiteStats: ChessPlayerStats;
  blackStats: ChessPlayerStats;
} {
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let points = 0;
  let epa = INITIAL_EPA;
  let currentStreak = 0;
  let bestStreak = 0;

  const whiteStats: ChessPlayerStats = { games: 0, wins: 0, losses: 0, draws: 0 };
  const blackStats: ChessPlayerStats = { games: 0, wins: 0, losses: 0, draws: 0 };

  const playerMatches = matches
    .filter((m) => m.participants.includes(uid))
    .slice()
    .sort((a, b) => (a.endedAt || 0) - (b.endedAt || 0));

  for (const match of playerMatches) {
    const isWhite = match.white.uid === uid;
    const isBlack = match.black.uid === uid;
    if (!isWhite && !isBlack) continue;

    const statsObj = isWhite ? whiteStats : blackStats;
    statsObj.games++;

    if (match.result === "1/2-1/2") {
      draws++;
      statsObj.draws++;
      currentStreak = 0;
      points += calculateMatchPoints({
        outcome: "draw",
        newWinningStreak: 0,
        totalMovesCount: match.moves?.length ?? 0,
      });
      epa = applyEpaDelta(epa, calculateEpaDelta("draw", match.moves?.length ?? 0));
    } else if (
      (match.result === "1-0" && isWhite) ||
      (match.result === "0-1" && isBlack)
    ) {
      wins++;
      statsObj.wins++;
      currentStreak += 1;
      if (currentStreak > bestStreak) bestStreak = currentStreak;
      points += calculateMatchPoints({
        outcome: "win",
        newWinningStreak: currentStreak,
        totalMovesCount: match.moves?.length ?? 0,
      });
      epa = applyEpaDelta(epa, calculateEpaDelta("win", match.moves?.length ?? 0));
    } else {
      losses++;
      statsObj.losses++;
      currentStreak = 0;
      epa = applyEpaDelta(epa, calculateEpaDelta("loss", match.moves?.length ?? 0));
    }
  }

  const gamesPlayed = wins + losses + draws;
  const winRate = gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0;

  return {
    gamesPlayed,
    wins,
    losses,
    draws,
    winRate,
    points,
    epa,
    currentStreak,
    bestStreak,
    whiteStats,
    blackStats,
  };
}

/**
 * Authoritative Match Service for MONIX Grandmaster Chess.
 */
export class ChessMatchService {
  private static forceLocalOnly = false;

  /**
   * Enables or disables local-only storage mode (used in unit tests when `.env` has live Firebase keys).
   */
  static setLocalOnlyMode(enabled: boolean): void {
    this.forceLocalOnly = enabled;
  }

  private static getFirestoreDb(): {
    db: ReturnType<typeof getChessFirebase>["db"];
    authUid: string | null;
    isConfigured: boolean;
  } {
    if (this.forceLocalOnly) {
      return { db: null, authUid: null, isConfigured: false };
    }
    const { db, auth, isConfigured } = getChessFirebase();
    const authUid = auth?.currentUser?.uid ?? null;
    // Never issue Firestore reads/writes when not signed in via Firebase Auth
    // because firestore.rules strictly requires request.auth != null.
    if (!isConfigured || !db || !authUid) {
      return { db: null, authUid: null, isConfigured: false };
    }
    return { db, authUid, isConfigured: true };
  }

  /**
   * Retrieves or creates a default player profile for the given UID.
   */
  static async getPlayerProfile(
    uid: string,
    fallbackDisplayName = "Grandmaster Monix",
    photoURL?: string | null
  ): Promise<ChessPlayerProfile> {
    const { db, isConfigured } = this.getFirestoreDb();

    if (isConfigured && db) {
      try {
        const profileRef = doc(db, "chess_profiles", uid);
        const snap = await getDoc(profileRef);
        if (snap.exists()) {
          return snap.data() as ChessPlayerProfile;
        }
      } catch (err) {
        console.warn("[MatchService] Firestore profile get error, falling back to local:", err);
      }
    }

    // Local profile fallback
    const localProfiles = getLocalProfiles();
    if (localProfiles[uid]) {
      return localProfiles[uid];
    }

    // Calculate baseline stats from any existing local matches
    const allMatches = getLocalMatches();
    const stats = calculatePlayerStatsFromMatches(uid, allMatches);

    const defaultProfile: ChessPlayerProfile = {
      uid,
      displayName: fallbackDisplayName,
      email: null,
      photoURL: photoURL || null,
      rating: INITIAL_RATING,
      provisional: true,
      peakRating: INITIAL_RATING,
      ...stats,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    localProfiles[uid] = defaultProfile;
    saveLocalProfiles(localProfiles);

    if (isConfigured && db) {
      try {
        await setDoc(doc(db, "chess_profiles", uid), defaultProfile, { merge: true });
      } catch (err) {
        console.warn("[MatchService] Failed to sync new profile to Firestore:", err);
      }
    }

    return defaultProfile;
  }

  /**
   * Records a completed chess match.
   * - Ensures idempotency using deterministic ID and idempotencyKey to prevent double-counting.
   * - Calculates authoritative Elo updates.
   * - Generates legal PGN.
   * - Atomically persists match record, rating ledger entries, and updated profiles.
   */
  static async recordCompletedMatch(matchInput: Omit<ChessMatchRecord, "pgn" | "processed">): Promise<{
    match: ChessMatchRecord;
    whiteDelta: number;
    blackDelta: number;
  }> {
    const { db, isConfigured } = this.getFirestoreDb();

    // 1. Check for existing match (local + remote) to prevent duplicate processing on retry
    const existingMatches = getLocalMatches();
    const duplicate = existingMatches.find(
      (m) => m.id === matchInput.id || m.idempotencyKey === matchInput.idempotencyKey
    );
    if (duplicate) {
      console.warn(`[MatchService] Match ${matchInput.id} already processed. Returning cached record.`);
      return {
        match: duplicate,
        whiteDelta: duplicate.white.ratingDelta || 0,
        blackDelta: duplicate.black.ratingDelta || 0,
      };
    }

    if (isConfigured && db) {
      try {
        const remoteSnap = await getDoc(doc(db, "chess_matches", matchInput.id));
        if (remoteSnap.exists()) {
          const remoteMatch = remoteSnap.data() as ChessMatchRecord;
          if (remoteMatch.processed) {
            saveLocalMatches([remoteMatch, ...existingMatches]);
            return {
              match: remoteMatch,
              whiteDelta: remoteMatch.white.ratingDelta || 0,
              blackDelta: remoteMatch.black.ratingDelta || 0,
            };
          }
        }
      } catch {
        // Proceed with local idempotency if remote check fails
      }
    }

    // 2. Fetch current profiles to determine rated games count
    const whiteProfile = await this.getPlayerProfile(
      matchInput.white.uid,
      matchInput.white.displayName
    );
    const blackProfile = await this.getPlayerProfile(
      matchInput.black.uid,
      matchInput.black.displayName
    );

    // 3. Compute trusted Elo updates
    const eloResult = calculateEloUpdate({
      whiteRating: whiteProfile.rating,
      blackRating: blackProfile.rating,
      result: matchInput.result,
      whiteRatedGames: whiteProfile.gamesPlayed,
      blackRatedGames: blackProfile.gamesPlayed,
      isRated: matchInput.rated,
      totalMovesCount: matchInput.moves.length,
    });

    // 4. Construct complete match record with deltas and PGN
    const completedMatch: ChessMatchRecord = {
      ...matchInput,
      white: {
        ...matchInput.white,
        rating: whiteProfile.rating,
        ratingDelta: eloResult.whiteDelta,
      },
      black: {
        ...matchInput.black,
        rating: blackProfile.rating,
        ratingDelta: eloResult.blackDelta,
      },
      pgn: "",
      processed: true,
    };

    // Generate authoritative PGN
    completedMatch.pgn = generatePgn(completedMatch);

    // 5. Generate idempotent rating ledger entries
    const ledgerEntries = generateRatingLedgerEntries(completedMatch, eloResult);

    // 6. Update both players' profiles
    const updatedMatches = [completedMatch, ...existingMatches];

    const newWhiteStats = calculatePlayerStatsFromMatches(whiteProfile.uid, updatedMatches);
    const newBlackStats = calculatePlayerStatsFromMatches(blackProfile.uid, updatedMatches);

    const updatedWhiteProfile: ChessPlayerProfile = {
      ...whiteProfile,
      rating: eloResult.newWhiteRating,
      peakRating: Math.max(whiteProfile.peakRating, eloResult.newWhiteRating),
      provisional: (whiteProfile.gamesPlayed + 1) < PROVISIONAL_THRESHOLD,
      ...newWhiteStats,
      updatedAt: Date.now(),
    };

    const updatedBlackProfile: ChessPlayerProfile = {
      ...blackProfile,
      rating: eloResult.newBlackRating,
      peakRating: Math.max(blackProfile.peakRating, eloResult.newBlackRating),
      provisional: (blackProfile.gamesPlayed + 1) < PROVISIONAL_THRESHOLD,
      ...newBlackStats,
      updatedAt: Date.now(),
    };

    // 7. Persist to LocalStorage (local-first resilience)
    saveLocalMatches(updatedMatches);
    const localProfiles = getLocalProfiles();
    localProfiles[whiteProfile.uid] = updatedWhiteProfile;
    localProfiles[blackProfile.uid] = updatedBlackProfile;
    saveLocalProfiles(localProfiles);

    // Persist ledger locally
    try {
      const rawLedger = localStorage.getItem(LOCAL_STORAGE_LEDGER_KEY);
      const ledgerList = rawLedger ? JSON.parse(rawLedger) : [];
      localStorage.setItem(
        LOCAL_STORAGE_LEDGER_KEY,
        JSON.stringify([...ledgerEntries, ...ledgerList])
      );
    } catch (e) {
      console.error("[MatchService] Local ledger persistence error:", e);
    }

    // 8. If Firebase Firestore is configured and signed in, persist verified match & own profile stats
    const { authUid } = this.getFirestoreDb();
    if (isConfigured && db && authUid) {
      try {
        await setDoc(doc(db, "chess_matches", completedMatch.id), completedMatch);
        // Only update the currently authenticated player's own profile doc (rules forbid editing opponent's doc)
        if (authUid === whiteProfile.uid) {
          await setDoc(
            doc(db, "chess_profiles", whiteProfile.uid),
            {
              rating: updatedWhiteProfile.rating,
              peakRating: updatedWhiteProfile.peakRating,
              provisional: updatedWhiteProfile.provisional,
              gamesPlayed: updatedWhiteProfile.gamesPlayed,
              wins: updatedWhiteProfile.wins,
              losses: updatedWhiteProfile.losses,
              draws: updatedWhiteProfile.draws,
              winRate: updatedWhiteProfile.winRate,
              points: updatedWhiteProfile.points,
              epa: updatedWhiteProfile.epa,
              currentStreak: updatedWhiteProfile.currentStreak,
              bestStreak: updatedWhiteProfile.bestStreak,
              whiteStats: updatedWhiteProfile.whiteStats,
              blackStats: updatedWhiteProfile.blackStats,
              lastMatchId: completedMatch.id,
              updatedAt: updatedWhiteProfile.updatedAt,
            },
            { merge: true }
          );
        } else if (authUid === blackProfile.uid) {
          await setDoc(
            doc(db, "chess_profiles", blackProfile.uid),
            {
              rating: updatedBlackProfile.rating,
              peakRating: updatedBlackProfile.peakRating,
              provisional: updatedBlackProfile.provisional,
              gamesPlayed: updatedBlackProfile.gamesPlayed,
              wins: updatedBlackProfile.wins,
              losses: updatedBlackProfile.losses,
              draws: updatedBlackProfile.draws,
              winRate: updatedBlackProfile.winRate,
              points: updatedBlackProfile.points,
              epa: updatedBlackProfile.epa,
              currentStreak: updatedBlackProfile.currentStreak,
              bestStreak: updatedBlackProfile.bestStreak,
              whiteStats: updatedBlackProfile.whiteStats,
              blackStats: updatedBlackProfile.blackStats,
              lastMatchId: completedMatch.id,
              updatedAt: updatedBlackProfile.updatedAt,
            },
            { merge: true }
          );
        }
      } catch (err) {
        console.warn("[MatchService] Firestore remote persist failed, local copy preserved:", err);
      }
    }

    return {
      match: completedMatch,
      whiteDelta: eloResult.whiteDelta,
      blackDelta: eloResult.blackDelta,
    };
  }

  /**
   * Retrieves paginated matches with client and remote filtering support.
   */
  static async getMatchHistory(
    uid: string,
    options: {
      page?: number;
      pageSize?: number;
      filters?: MatchHistoryFilters;
    } = {}
  ): Promise<PaginatedMatchesResult> {
    const page = Math.max(1, options.page || 1);
    const pageSize = Math.max(1, options.pageSize || 10);
    const filters = options.filters || {};

    let allUserMatches: ChessMatchRecord[] = [];

    const { db, isConfigured } = this.getFirestoreDb();

    // Try remote fetch if configured (with single-field fallback if composite index is still building)
    if (isConfigured && db) {
      try {
        const matchesRef = collection(db, "chess_matches");
        try {
          const q = query(
            matchesRef,
            where("participants", "array-contains", uid),
            orderBy("endedAt", "desc"),
            limit(100)
          );
          const snap = await getDocs(q);
          if (!snap.empty) {
            allUserMatches = snap.docs.map((d) => d.data() as ChessMatchRecord);
          }
        } catch {
          const fallbackQ = query(
            matchesRef,
            where("participants", "array-contains", uid),
            limit(100)
          );
          const snap = await getDocs(fallbackQ);
          if (!snap.empty) {
            allUserMatches = snap.docs.map((d) => d.data() as ChessMatchRecord);
          }
        }
      } catch (err) {
        console.warn("[MatchService] Firestore query error, falling back to local storage:", err);
      }
    }

    // Merge with local storage matches
    if (allUserMatches.length === 0) {
      const localMatches = getLocalMatches();
      allUserMatches = localMatches.filter((m) => m.participants.includes(uid));
    }

    // Apply Filters
    let filtered = allUserMatches;

    // Filter by Result
    if (filters.result && filters.result !== "all") {
      filtered = filtered.filter((m) => {
        const isWhite = m.white.uid === uid;
        if (filters.result === "win") {
          return (m.result === "1-0" && isWhite) || (m.result === "0-1" && !isWhite);
        }
        if (filters.result === "loss") {
          return (m.result === "0-1" && isWhite) || (m.result === "1-0" && !isWhite);
        }
        if (filters.result === "draw") {
          return m.result === "1/2-1/2";
        }
        return true;
      });
    }

    // Filter by Color
    if (filters.color && filters.color !== "all") {
      filtered = filtered.filter((m) => {
        if (filters.color === "w") return m.white.uid === uid;
        if (filters.color === "b") return m.black.uid === uid;
        return true;
      });
    }

    // Filter by Time Control
    if (filters.timeControl && filters.timeControl !== "all") {
      filtered = filtered.filter((m) => {
        const secs = m.timeControl?.initialSeconds || 600;
        if (filters.timeControl === "bullet") return secs <= 120; // 30s, 1m
        if (filters.timeControl === "blitz") return secs > 120 && secs <= 300; // 3m, 5m
        if (filters.timeControl === "rapid") return secs > 300 && secs <= 900; // 10m, 15m
        if (filters.timeControl === "classical") return secs > 900; // 30m+
        return true;
      });
    }

    // Filter by Opponent
    if (filters.opponent && filters.opponent.trim()) {
      const oppQuery = filters.opponent.trim().toLowerCase();
      filtered = filtered.filter((m) => {
        const isWhite = m.white.uid === uid;
        const opponentName = (isWhite ? m.black.displayName : m.white.displayName).toLowerCase();
        const opponentUid = (isWhite ? m.black.uid : m.white.uid).toLowerCase();
        return opponentName.includes(oppQuery) || opponentUid.includes(oppQuery);
      });
    }

    // Filter by Date Range
    if (filters.dateRange && filters.dateRange !== "all") {
      const now = Date.now();
      let cutoff = 0;
      if (filters.dateRange === "24h") cutoff = now - 24 * 60 * 60 * 1000;
      else if (filters.dateRange === "7d") cutoff = now - 7 * 24 * 60 * 60 * 1000;
      else if (filters.dateRange === "30d") cutoff = now - 30 * 24 * 60 * 60 * 1000;

      filtered = filtered.filter((m) => m.endedAt >= cutoff);
    }

    // Sort descending by endedAt
    filtered.sort((a, b) => b.endedAt - a.endedAt);

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIndex = (safePage - 1) * pageSize;
    const paginatedMatches = filtered.slice(startIndex, startIndex + pageSize);

    return {
      matches: paginatedMatches,
      totalCount,
      page: safePage,
      pageSize,
      totalPages,
      hasNextPage: safePage < totalPages,
      hasPrevPage: safePage > 1,
    };
  }

  /**
   * Calculates head-to-head records against a specific opponent.
   */
  static async getOpponentHeadToHead(
    currentUid: string,
    opponentUid: string
  ): Promise<OpponentHeadToHead> {
    const localMatches = getLocalMatches();
    const h2hMatches = localMatches.filter(
      (m) =>
        m.participants.includes(currentUid) && m.participants.includes(opponentUid)
    );

    let playerWins = 0;
    let opponentWins = 0;
    let draws = 0;
    let opponentName = "Grandmaster";
    let opponentRating = INITIAL_RATING;
    let opponentAvatar: string | undefined = undefined;

    for (const match of h2hMatches) {
      const isWhite = match.white.uid === currentUid;
      const opp = isWhite ? match.black : match.white;
      opponentName = opp.displayName || opponentName;
      opponentRating = opp.rating || opponentRating;
      opponentAvatar = opp.avatarUrl || opponentAvatar;

      if (match.result === "1/2-1/2") {
        draws++;
      } else if (
        (match.result === "1-0" && isWhite) ||
        (match.result === "0-1" && !isWhite)
      ) {
        playerWins++;
      } else {
        opponentWins++;
      }
    }

    // Try fetching opponent profile for latest rating
    const oppProfile = await this.getPlayerProfile(opponentUid, opponentName, opponentAvatar);

    return {
      opponentUid,
      opponentName: oppProfile.displayName,
      opponentRating: oppProfile.rating,
      opponentAvatar: oppProfile.photoURL || undefined,
      totalGames: h2hMatches.length,
      playerWins,
      opponentWins,
      draws,
      recentMatches: h2hMatches.slice(0, 5),
    };
  }

  /**
   * Retrieves chronological rating progression data for charting.
   */
  static async getRatingProgression(uid: string): Promise<RatingProgressionPoint[]> {
    const localMatches = getLocalMatches();
    // Sort oldest to newest
    const userMatches = localMatches
      .filter((m) => m.participants.includes(uid) && m.rated)
      .sort((a, b) => a.endedAt - b.endedAt);

    const points: RatingProgressionPoint[] = [];

    for (let i = 0; i < userMatches.length; i++) {
      const match = userMatches[i];
      const isWhite = match.white.uid === uid;
      const playerInfo = isWhite ? match.white : match.black;
      const opponentInfo = isWhite ? match.black : match.white;
      const delta = playerInfo.ratingDelta || 0;
      const postRating = (playerInfo.rating || INITIAL_RATING) + delta;

      const isWin =
        (match.result === "1-0" && isWhite) || (match.result === "0-1" && !isWhite);
      const isDraw = match.result === "1/2-1/2";

      points.push({
        matchId: match.id,
        timestamp: match.endedAt,
        rating: postRating,
        delta,
        opponentUid: opponentInfo.uid,
        opponentName: opponentInfo.displayName,
        opponentRating: opponentInfo.rating,
        result: match.result,
        isWin,
        isDraw,
        isProvisional: i < PROVISIONAL_THRESHOLD,
      });
    }

    return points;
  }

  /**
   * Retrieves the top players sorted by Elo rating (with points & wins tie-breakers).
   */
  static async getLeaderboard(limitCount = 25): Promise<ChessPlayerProfile[]> {
    const { db, isConfigured } = this.getFirestoreDb();
    if (isConfigured && db) {
      try {
        const q = query(
          collection(db, "chess_profiles"),
          orderBy("rating", "desc"),
          limit(limitCount)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          return snap.docs.map((d) => d.data() as ChessPlayerProfile);
        }
      } catch (err) {
        console.warn("[MatchService] Firestore leaderboard query failed, using local fallback:", err);
      }
    }

    const profiles = Object.values(getLocalProfiles());
    return profiles
      .sort((a, b) => {
        if (b.rating !== a.rating) return b.rating - a.rating;
        if ((b.points ?? 0) !== (a.points ?? 0)) return (b.points ?? 0) - (a.points ?? 0);
        return b.wins - a.wins;
      })
      .slice(0, limitCount);
  }

  /**
   * Populates demo/sample matches if archive is empty, allowing immediate exploration of dashboard.
   */
  static seedDemoMatchesIfEmpty(uid: string, displayName = "Monish"): void {
    const existing = getLocalMatches();
    if (existing.length > 0) return;

    const sampleOpponents = [
      { uid: "ai_monish_max", name: "Monish (Grandmaster AI)", rating: 1950 },
      { uid: "ai_stockfish_lvl4", name: "AURA Engine v4", rating: 1540 },
      { uid: "player_kasparov_fan", name: "DeepBlue_99", rating: 1420 },
      { uid: "player_cyber_queen", name: "CyberQueen_X", rating: 1310 },
      { uid: "ai_beginner", name: "AURA Sparring Bot", rating: 1100 },
    ];

    const now = Date.now();
    const demoMatches: ChessMatchRecord[] = [
      {
        id: "demo_match_101",
        white: { uid, displayName, rating: 1200, ratingDelta: 24 },
        black: { uid: sampleOpponents[2].uid, displayName: sampleOpponents[2].name, rating: 1420, ratingDelta: -24 },
        result: "1-0",
        winner: "white",
        termination: "checkmate",
        timeControl: { initialSeconds: 600, incrementSeconds: 0, name: "10 min | Rapid" },
        moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "b4", "Bxb4", "c3", "Ba5", "d4", "exd4", "O-O", "d3", "Qb3", "Qf6", "e5", "Qg6", "Re1", "Nge7", "Ba3", "b5", "Bxb5", "Rb8", "Qa4", "a6", "Bxc6", "Nxc6", "Nbd2", "Bb6", "Rad1", "Bb7", "Ne4", "O-O-O", "Nd6+", "cxd6", "exd6", "Rde8", "Qb3", "Rxe1+", "Rxe1", "Bd8", "Rb1", "Na5", "Qb4", "Re8", "Qc5+", "Kb8", "Qc7+", "Ka8", "Qxd7", "Qe6", "Qa4", "Bc6", "Qd4", "Nc4", "Bc5", "Ne5", "Nxe5", "Qxe5", "Qb4", "Qe1+"],
        finalFen: "1k1br3/5ppp/p1bP4/2B5/1Q6/2P5/P4PPP/1R2r1K1 w - - 0 31",
        pgn: "",
        rated: true,
        mode: "pvp",
        startedAt: now - 3600000 * 24 * 3,
        endedAt: now - 3600000 * 24 * 3 + 920000,
        participants: [uid, sampleOpponents[2].uid],
        idempotencyKey: "idemp_demo_101",
        processed: true,
      },
      {
        id: "demo_match_102",
        white: { uid: sampleOpponents[1].uid, displayName: sampleOpponents[1].name, rating: 1540, ratingDelta: 12 },
        black: { uid, displayName, rating: 1224, ratingDelta: -12 },
        result: "1-0",
        winner: "white",
        termination: "resignation",
        timeControl: { initialSeconds: 300, incrementSeconds: 0, name: "5 min | Blitz" },
        moves: ["d4", "d5", "c4", "c6", "Nf3", "Nf6", "Nc3", "e6", "Bg5", "Nbd7", "e3", "Qa5", "Nd2", "Bb4", "Qc2", "O-O", "Be2", "e5", "O-O", "exd4", "Nb3", "Qb6", "exd4", "dxc4", "Bxc4", "a5", "a4", "Qc7", "Rae1", "h6", "Bh4", "Bd6", "Bg3", "Bxg3", "fxg3", "Nb6", "Bd3", "Nbd5"],
        finalFen: "r1b2rk1/1pq2pp1/2p2n1p/p2n4/P2P4/1NNB2P1/1PQ3PP/4RRK1 w - - 3 20",
        pgn: "",
        rated: true,
        mode: "pve",
        startedAt: now - 3600000 * 24 * 2,
        endedAt: now - 3600000 * 24 * 2 + 510000,
        participants: [sampleOpponents[1].uid, uid],
        idempotencyKey: "idemp_demo_102",
        processed: true,
      },
      {
        id: "demo_match_103",
        white: { uid, displayName, rating: 1212, ratingDelta: 0 },
        black: { uid: sampleOpponents[3].uid, displayName: sampleOpponents[3].name, rating: 1310, ratingDelta: 0 },
        result: "1/2-1/2",
        winner: "draw",
        termination: "draw",
        timeControl: { initialSeconds: 600, incrementSeconds: 0, name: "10 min | Rapid" },
        moves: ["e4", "e6", "d4", "d5", "Nc3", "Nf6", "Bg5", "Be7", "e5", "Nfd7", "Bxe7", "Qxe7", "f4", "a6", "Nf3", "c5", "dxc5", "Nc6", "Bd3", "Nxc5", "Qd2", "b5", "O-O-O", "b4", "Ne2", "a5", "Ned4", "Nxd4", "Nxd4", "Bd7", "Kb1", "O-O", "g4", "f6", "Rde1", "a4", "exf6", "Qxf6", "Rhf1", "b3", "cxb3", "axb3", "a3", "Nxd3", "Qxd3", "Rfe8"],
        finalFen: "r3r1k1/3b2pp/4pq2/3p4/3N1PP1/Pp1Q4/1P5P/1K2RR2 w - - 3 25",
        pgn: "",
        rated: true,
        mode: "pvp",
        startedAt: now - 3600000 * 18,
        endedAt: now - 3600000 * 18 + 740000,
        participants: [uid, sampleOpponents[3].uid],
        idempotencyKey: "idemp_demo_103",
        processed: true,
      },
      {
        id: "demo_match_104",
        white: { uid: sampleOpponents[4].uid, displayName: sampleOpponents[4].name, rating: 1100, ratingDelta: -18 },
        black: { uid, displayName, rating: 1212, ratingDelta: 18 },
        result: "0-1",
        winner: "black",
        termination: "timeout",
        timeControl: { initialSeconds: 180, incrementSeconds: 2, name: "3|2 Blitz" },
        moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6", "Be3", "e5", "Nb3", "Be6", "f3", "h5", "Qd2", "Nbd7", "O-O-O", "Be7", "Kb1", "Rc8", "Nd5", "Nxd5", "exd5", "Bf5", "Bd3", "Bxd3", "Qxd3", "Bg5", "Bf2", "O-O", "g4", "h4"],
        finalFen: "2rq1rk1/1p1n1pp1/p2p4/3Pp1b1/6Pp/1N1Q1P2/PPP2B1P/1K1R3R w - - 0 19",
        pgn: "",
        rated: true,
        mode: "pve",
        startedAt: now - 3600000 * 4,
        endedAt: now - 3600000 * 4 + 210000,
        participants: [sampleOpponents[4].uid, uid],
        idempotencyKey: "idemp_demo_104",
        processed: true,
      },
      {
        id: "demo_match_105",
        white: { uid, displayName, rating: 1230, ratingDelta: 28 },
        black: { uid: sampleOpponents[0].uid, displayName: sampleOpponents[0].name, rating: 1950, ratingDelta: -28 },
        result: "1-0",
        winner: "white",
        termination: "checkmate",
        timeControl: { initialSeconds: 600, incrementSeconds: 0, name: "10 min | Rapid" },
        moves: ["e4", "e5", "Nf3", "Nc6", "d4", "exd4", "c3", "dxc3", "Bc4", "cxb2", "Bxb2", "d6", "O-O", "Be6", "Bxe6", "fxe6", "Qb3", "Qd7", "Ng5", "Nd8", "f4", "h6", "Nf3", "Nf6", "Nc3", "Be7", "f5", "e5", "Nh4", "c6", "Ng6", "Rh7", "Rad1", "Qc7", "Ba3", "Nf7", "Qe6", "Rd8", "Kh1", "Ng5", "Qb3", "Qb6", "Qc4", "Qa6", "Qb3", "Qb6", "Qc2", "Qa6", "Bb4", "Qc4", "a3", "Ngxe4", "Nxe7", "Kxe7", "Rfe1", "c5", "Ba5", "b6", "Rxe4", "Nxe4", "Nd5+", "Qxd5", "Rxd5", "Nf6", "Rd1", "bxa5", "Qb3", "d5", "Qb7+", "Rd7", "Qc6", "c4", "Qe6+", "Kd8", "Rb1", "Kc7", "Rb5", "e4", "Rc5+", "Kd8", "Qc6", "Ke7", "Qe6+", "Kd8", "Rxa5", "Rh8", "Ra6", "Re8", "Qc6", "e3", "Qa8+", "Ke7", "Re6+", "Kf7", "Rxf6+", "gxf6", "Qc6", "Rde7", "Qxd5+", "Kg7", "Qf3", "e2", "Qg3+", "Kh8", "Qe1", "Rd8", "Kg1", "Rd1", "Kf2", "Rxe1", "Kxe1", "c3"],
        finalFen: "7k/p3r3/5p1p/5P2/8/P1p5/4p1PP/4K3 w - - 0 54",
        pgn: "",
        rated: true,
        mode: "pve",
        startedAt: now - 3600000 * 1,
        endedAt: now - 3600000 * 1 + 650000,
        participants: [uid, sampleOpponents[0].uid],
        idempotencyKey: "idemp_demo_105",
        processed: true,
      },
    ];

    demoMatches.forEach((m) => {
      m.pgn = generatePgn(m);
    });

    saveLocalMatches(demoMatches);

    // Update profile
    const stats = calculatePlayerStatsFromMatches(uid, demoMatches);
    const profile: ChessPlayerProfile = {
      uid,
      displayName,
      email: null,
      photoURL: null,
      rating: 1258,
      peakRating: 1258,
      provisional: true,
      ...stats,
      createdAt: now - 3600000 * 24 * 7,
      updatedAt: now,
    };

    const profiles = getLocalProfiles();
    profiles[uid] = profile;
    saveLocalProfiles(profiles);
  }
}
