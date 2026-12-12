/**
 * MONIX GRANDMASTER CHESS — ATOMIC MATCHMAKING QUEUE SERVICE
 * Pairs two authenticated players requesting the same time control using a single
 * Firestore transaction (preventing double-pairing) and a single onSnapshot listener.
 * Includes an in-memory/localStorage fallback for offline/emulator-less tests.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  where,
  limit as firestoreLimit,
  type Firestore,
} from "firebase/firestore";
import { getChessFirebase } from "./firebase";
import { getChessStorageAdapter } from "./storageAdapter";
import {
  ALLOWED_TIME_CONTROLS,
  ChallengeLifecycleError,
  ChessMatch,
  ChessPlayer,
  ChessUserIdentity,
  TimeControl,
  TIME_CONTROL_SECONDS,
} from "./types";

export interface MatchmakingTicket {
  uid: string;
  name: string;
  avatar?: string;
  rating: number;
  timeControl: TimeControl;
  status: "WAITING" | "MATCHED";
  matchId?: string;
  createdAt: number;
  expiresAt: number;
}

export interface MatchmakingJoinResult {
  matched: boolean;
  match?: ChessMatch;
  ticket: MatchmakingTicket;
}

const LOCAL_QUEUE_KEY = "monix_chess_matchmaking_queue_v1";

export class ChessMatchmakingService {
  private dbOverride?: Firestore | null;

  constructor(dbOverride?: Firestore | null) {
    this.dbOverride = dbOverride;
  }

  private getDb(): Firestore | null {
    if (this.dbOverride !== undefined) return this.dbOverride;
    const { db, auth, isConfigured } = getChessFirebase();
    return isConfigured && db && auth?.currentUser ? db : null;
  }

  /**
   * Attempts to pair the player with an existing waiting opponent in the same time control.
   * If none is available, enqueues a WAITING ticket keyed by `player.id`.
   */
  async joinQueue(
    player: ChessUserIdentity,
    timeControl: TimeControl,
    ttlMs = 120_000
  ): Promise<MatchmakingJoinResult> {
    if (!ALLOWED_TIME_CONTROLS.includes(timeControl)) {
      throw new ChallengeLifecycleError(
        "INVALID_TIME_CONTROL",
        `Time control "${timeControl}" is not permitted. Allowed: ${ALLOWED_TIME_CONTROLS.join(", ")}`
      );
    }

    // Recover existing active match before pairing a duplicate match
    const existingActive = await getChessStorageAdapter().findActiveMatchForUser?.(player.id);
    if (existingActive) {
      return {
        matched: true,
        match: existingActive,
        ticket: {
          uid: player.id,
          name: player.name,
          avatar: player.avatar,
          rating: player.rating || 1200,
          timeControl: existingActive.timeControl,
          status: "MATCHED",
          matchId: existingActive.id,
          createdAt: existingActive.createdAt,
          expiresAt: Date.now() + ttlMs,
        },
      };
    }

    const db = this.getDb();
    const now = Date.now();
    const durationSeconds = TIME_CONTROL_SECONDS[timeControl];

    if (db) {
      const queueRef = collection(db, "matchmaking");
      const q = query(
        queueRef,
        where("status", "==", "WAITING"),
        firestoreLimit(25)
      );

      const candidatesSnap = await getDocs(q);
      const validOpponent = candidatesSnap.docs.find((d) => {
        const data = d.data() as MatchmakingTicket;
        return (
          data.uid !== player.id &&
          data.timeControl === timeControl &&
          data.status === "WAITING" &&
          data.expiresAt > now
        );
      });

      if (validOpponent) {
        const oppRef = doc(db, "matchmaking", validOpponent.id);
        const myRef = doc(db, "matchmaking", player.id);

        try {
          const pairedMatch = await runTransaction(db, async (tx) => {
            const oppSnap = await tx.get(oppRef);
            if (!oppSnap.exists()) return null;
            const oppData = oppSnap.data() as MatchmakingTicket;
            if (oppData.status !== "WAITING" || oppData.expiresAt <= Date.now()) {
              return null;
            }

            const challengerIsWhite = Math.random() < 0.5;
            const whiteSource = challengerIsWhite
              ? { id: oppData.uid, name: oppData.name, avatar: oppData.avatar, rating: oppData.rating }
              : { id: player.id, name: player.name, avatar: player.avatar, rating: player.rating || 1500 };
            const blackSource = challengerIsWhite
              ? { id: player.id, name: player.name, avatar: player.avatar, rating: player.rating || 1500 }
              : { id: oppData.uid, name: oppData.name, avatar: oppData.avatar, rating: oppData.rating };

            const whitePlayer: ChessPlayer = {
              id: whiteSource.id,
              name: whiteSource.name,
              avatar: whiteSource.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${whiteSource.id}`,
              rating: whiteSource.rating || 1500,
              color: "w",
              confirmed: false,
            };

            const blackPlayer: ChessPlayer = {
              id: blackSource.id,
              name: blackSource.name,
              avatar: blackSource.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${blackSource.id}`,
              rating: blackSource.rating || 1500,
              color: "b",
              confirmed: false,
            };

            const matchId = `match_${now}_${Math.random().toString(36).substring(2, 9)}`;
            const newMatch: ChessMatch = {
              id: matchId,
              challengeId: `queue_${now}`,
              participants: [whitePlayer.id, blackPlayer.id],
              timeControl,
              timeControlSeconds: durationSeconds,
              whitePlayer,
              blackPlayer,
              status: "WAITING_FOR_PLAYERS",
              createdAt: now,
              currentTurn: "w",
              fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
              moves: [],
              lastMoveAt: now,
              lastTurnTimestamp: now,
              whiteTimeRemainingMs: durationSeconds * 1000,
              blackTimeRemainingMs: durationSeconds * 1000,
            };

            tx.set(doc(db, "matches", matchId), newMatch);
            tx.update(oppRef, { status: "MATCHED", matchId });
            tx.set(myRef, {
              uid: player.id,
              name: player.name,
              avatar: player.avatar || null,
              rating: player.rating || 1500,
              timeControl,
              status: "MATCHED",
              matchId,
              createdAt: now,
              expiresAt: now + ttlMs,
            });

            return newMatch;
          });

          if (pairedMatch) {
            return {
              matched: true,
              match: pairedMatch,
              ticket: {
                uid: player.id,
                name: player.name,
                avatar: player.avatar,
                rating: player.rating || 1500,
                timeControl,
                status: "MATCHED",
                matchId: pairedMatch.id,
                createdAt: now,
                expiresAt: now + ttlMs,
              },
            };
          }
        } catch {
          // Contention: fall through to enqueue self
        }
      }

      const ticket: MatchmakingTicket = {
        uid: player.id,
        name: player.name,
        avatar: player.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${player.id}`,
        rating: player.rating || 1500,
        timeControl,
        status: "WAITING",
        createdAt: now,
        expiresAt: now + ttlMs,
      };
      await setDoc(doc(db, "matchmaking", player.id), ticket);
      return { matched: false, ticket };
    }

    // ── Local / Offline Fallback Queue ──────────────────────────────────────
    const queue = this.readLocalQueue().filter((t) => t.expiresAt > now && t.uid !== player.id);
    const opp = queue.find((t) => t.timeControl === timeControl && t.status === "WAITING");

    if (opp) {
      const storage = getChessStorageAdapter();
      const matchId = `match_${now}_${Math.random().toString(36).substring(2, 9)}`;
      const challengerIsWhite = Math.random() < 0.5;
      const whiteSource = challengerIsWhite ? opp : { ...player, uid: player.id, rating: player.rating || 1500 };
      const blackSource = challengerIsWhite ? { ...player, uid: player.id, rating: player.rating || 1500 } : opp;

      const newMatch: ChessMatch = {
        id: matchId,
        challengeId: `queue_${now}`,
        participants: [whiteSource.uid, blackSource.uid],
        timeControl,
        timeControlSeconds: durationSeconds,
        whitePlayer: {
          id: whiteSource.uid,
          name: whiteSource.name,
          avatar: whiteSource.avatar,
          rating: whiteSource.rating || 1500,
          color: "w",
          confirmed: false,
        },
        blackPlayer: {
          id: blackSource.uid,
          name: blackSource.name,
          avatar: blackSource.avatar,
          rating: blackSource.rating || 1500,
          color: "b",
          confirmed: false,
        },
        status: "WAITING_FOR_PLAYERS",
        createdAt: now,
        currentTurn: "w",
        fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        moves: [],
        lastMoveAt: now,
        lastTurnTimestamp: now,
        whiteTimeRemainingMs: durationSeconds * 1000,
        blackTimeRemainingMs: durationSeconds * 1000,
      };

      await storage.runTransaction(async (tx) => {
        await tx.setMatch(newMatch);
      });

      const updatedQueue = queue.map((t) =>
        t.uid === opp.uid ? { ...t, status: "MATCHED" as const, matchId } : t
      );
      this.writeLocalQueue(updatedQueue);

      return {
        matched: true,
        match: newMatch,
        ticket: {
          uid: player.id,
          name: player.name,
          avatar: player.avatar,
          rating: player.rating || 1500,
          timeControl,
          status: "MATCHED",
          matchId,
          createdAt: now,
          expiresAt: now + ttlMs,
        },
      };
    }

    const ticket: MatchmakingTicket = {
      uid: player.id,
      name: player.name,
      avatar: player.avatar,
      rating: player.rating || 1500,
      timeControl,
      status: "WAITING",
      createdAt: now,
      expiresAt: now + ttlMs,
    };
    this.writeLocalQueue([...queue, ticket]);
    return { matched: false, ticket };
  }

  async cancelQueue(uid: string): Promise<void> {
    const db = this.getDb();
    if (db) {
      try {
        await deleteDoc(doc(db, "matchmaking", uid));
      } catch {}
      return;
    }
    const queue = this.readLocalQueue().filter((t) => t.uid !== uid);
    this.writeLocalQueue(queue);
  }

  subscribeTicket(
    uid: string,
    callback: (ticket: MatchmakingTicket | null) => void
  ): () => void {
    const db = this.getDb();
    if (db) {
      return onSnapshot(
        doc(db, "matchmaking", uid),
        (snap) => {
          callback(snap.exists() ? (snap.data() as MatchmakingTicket) : null);
        },
        (err) => {
          console.warn("[Matchmaking] subscribeTicket warning:", err.message);
        }
      );
    }

    const interval = setInterval(() => {
      const ticket = this.readLocalQueue().find((t) => t.uid === uid) || null;
      callback(ticket);
    }, 800);
    return () => clearInterval(interval);
  }

  /**
   * Subscribes to open WAITING matchmaking tickets so players can see active lobby seats.
   */
  subscribeOpenQueue(
    callback: (tickets: MatchmakingTicket[]) => void,
    excludeUid?: string
  ): () => void {
    const db = this.getDb();
    if (db) {
      const q = query(
        collection(db, "matchmaking"),
        where("status", "==", "WAITING"),
        firestoreLimit(25)
      );
      return onSnapshot(
        q,
        (snap) => {
          const now = Date.now();
          const tickets = snap.docs
            .map((d) => d.data() as MatchmakingTicket)
            .filter((t) => t.expiresAt > now && (!excludeUid || t.uid !== excludeUid));
          callback(tickets);
        },
        (err) => {
          console.warn("[Matchmaking] subscribeOpenQueue warning:", err.message);
        }
      );
    }

    const emitLocal = () => {
      const now = Date.now();
      const tickets = this.readLocalQueue().filter(
        (t) => t.status === "WAITING" && t.expiresAt > now && (!excludeUid || t.uid !== excludeUid)
      );
      callback(tickets);
    };
    emitLocal();
    const interval = setInterval(emitLocal, 1000);
    return () => clearInterval(interval);
  }

  private readLocalQueue(): MatchmakingTicket[] {
    if (typeof localStorage === "undefined") return [];
    try {
      const raw = localStorage.getItem(LOCAL_QUEUE_KEY);
      return raw ? (JSON.parse(raw) as MatchmakingTicket[]) : [];
    } catch {
      return [];
    }
  }

  private writeLocalQueue(tickets: MatchmakingTicket[]): void {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(LOCAL_QUEUE_KEY, JSON.stringify(tickets));
    } catch {}
  }
}

let defaultMatchmakingService: ChessMatchmakingService | null = null;

export function getChessMatchmakingService(): ChessMatchmakingService {
  if (!defaultMatchmakingService) {
    defaultMatchmakingService = new ChessMatchmakingService();
  }
  return defaultMatchmakingService;
}
