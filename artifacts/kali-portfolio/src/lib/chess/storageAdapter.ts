/**
 * MONIX GRANDMASTER CHESS — STORAGE & TRANSACTION ADAPTER
 * Provides concurrency-safe transactional document persistence for Challenges & Matches.
 * Works with Cloud Firestore (`runTransaction` + `onSnapshot`) or an in-memory ACID transaction engine.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction as firestoreRunTransaction,
  updateDoc,
  where,
  limit as firestoreLimit,
  type Firestore,
} from "firebase/firestore";
import { ChessChallenge, ChessMatch } from "./types";
import { getChessFirebase } from "./firebase";

export interface TransactionContext {
  getChallenge(id: string): Promise<ChessChallenge | null>;
  setChallenge(challenge: ChessChallenge): Promise<void>;
  updateChallenge(id: string, partial: Partial<ChessChallenge>): Promise<void>;
  getMatch(id: string): Promise<ChessMatch | null>;
  setMatch(match: ChessMatch): Promise<void>;
  updateMatch(id: string, partial: Partial<ChessMatch>): Promise<void>;
}

export interface ChessStorageAdapter {
  runTransaction<T>(updateFunction: (tx: TransactionContext) => Promise<T>): Promise<T>;
  getChallenge(id: string): Promise<ChessChallenge | null>;
  getMatch(id: string): Promise<ChessMatch | null>;
  findActiveMatchForUser?(userId: string): Promise<ChessMatch | null>;
  findPendingChallengeBetween?(userA: string, userB: string): Promise<ChessChallenge | null>;
  checkAndRecordChallengeRateLimit?(
    uid: string,
    maxRequests?: number,
    windowMs?: number
  ): Promise<{ allowed: boolean; retryAfterSeconds: number }>;
  updateMatchFields?(id: string, partial: Partial<ChessMatch>): Promise<void>;
  commitMoveDirect?(match: ChessMatch): Promise<void>;
  subscribeChallenge(id: string, callback: (challenge: ChessChallenge | null) => void): () => void;
  subscribeMatch(id: string, callback: (match: ChessMatch | null) => void): () => void;
  subscribeUserChallenges(userId: string, callback: (challenges: ChessChallenge[]) => void): () => void;
  cleanUp(): void;
}

/** Recursively strips `undefined` properties so Firestore writes never reject undefined fields. */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

/** Recursively converts Firestore Timestamp objects (`toMillis()`) into epoch ms numbers. */
function normalizeTimestamps<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeTimestamps(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const maybeTs = value as { toMillis?: () => number };
    if (typeof maybeTs.toMillis === "function") {
      return maybeTs.toMillis() as unknown as T;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = normalizeTimestamps(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Production Cloud Firestore ACID Transactional Storage Adapter.
 * Uses Firestore `runTransaction` for atomic writes and `onSnapshot` ONLY on the active match doc
 * plus bounded queries for user challenges.
 */
export class FirestoreChessStorageAdapter implements ChessStorageAdapter {
  constructor(private db: Firestore) {}

  async runTransaction<T>(updateFunction: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return await firestoreRunTransaction(this.db, async (firestoreTx) => {
      const stagedChallenges = new Map<string, ChessChallenge>();
      const stagedMatches = new Map<string, ChessMatch>();

      const tx: TransactionContext = {
        getChallenge: async (id: string) => {
          if (stagedChallenges.has(id)) {
            return JSON.parse(JSON.stringify(stagedChallenges.get(id)!));
          }
          const snap = await firestoreTx.get(doc(this.db, "challenges", id));
          return snap.exists() ? normalizeTimestamps(snap.data() as ChessChallenge) : null;
        },
        setChallenge: async (challenge: ChessChallenge) => {
          const clean = stripUndefined(challenge);
          stagedChallenges.set(challenge.id, clean);
          firestoreTx.set(doc(this.db, "challenges", challenge.id), clean);
        },
        updateChallenge: async (id: string, partial: Partial<ChessChallenge>) => {
          const clean = stripUndefined(partial);
          const existing = stagedChallenges.get(id);
          if (existing) {
            stagedChallenges.set(id, { ...existing, ...clean });
          }
          firestoreTx.update(doc(this.db, "challenges", id), clean);
        },
        getMatch: async (id: string) => {
          if (stagedMatches.has(id)) {
            return JSON.parse(JSON.stringify(stagedMatches.get(id)!));
          }
          const snap = await firestoreTx.get(doc(this.db, "matches", id));
          return snap.exists() ? normalizeTimestamps(snap.data() as ChessMatch) : null;
        },
        setMatch: async (match: ChessMatch) => {
          const clean = stripUndefined({
            ...match,
            participants: match.participants || [match.whitePlayer.id, match.blackPlayer.id],
          });
          stagedMatches.set(match.id, clean);
          firestoreTx.set(doc(this.db, "matches", match.id), clean);
        },
        updateMatch: async (id: string, partial: Partial<ChessMatch>) => {
          const clean = stripUndefined(partial);
          const existing = stagedMatches.get(id);
          if (existing) {
            stagedMatches.set(id, { ...existing, ...clean });
          }
          firestoreTx.update(doc(this.db, "matches", id), clean);
        },
      };

      return await updateFunction(tx);
    });
  }

  async getChallenge(id: string): Promise<ChessChallenge | null> {
    const snap = await getDoc(doc(this.db, "challenges", id));
    return snap.exists() ? normalizeTimestamps(snap.data() as ChessChallenge) : null;
  }

  async getMatch(id: string): Promise<ChessMatch | null> {
    const snap = await getDoc(doc(this.db, "matches", id));
    return snap.exists() ? normalizeTimestamps(snap.data() as ChessMatch) : null;
  }

  async findActiveMatchForUser(userId: string): Promise<ChessMatch | null> {
    try {
      const q = query(
        collection(this.db, "matches"),
        where("participants", "array-contains", userId),
        firestoreLimit(15)
      );
      const snap = await getDocs(q);
      if (snap.empty) return null;
      const activeStatuses = new Set(["WAITING_FOR_PLAYERS", "READY", "IN_PROGRESS"]);
      const matches = snap.docs
        .map((d) => normalizeTimestamps(d.data() as ChessMatch))
        .filter((m) => activeStatuses.has(m.status))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return matches[0] ?? null;
    } catch (err) {
      console.warn("[FirestoreChessStorage] findActiveMatchForUser warning:", err);
      return null;
    }
  }

  async updateMatchFields(id: string, partial: Partial<ChessMatch>): Promise<void> {
    await updateDoc(doc(this.db, "matches", id), stripUndefined(partial));
  }

  /**
   * Single-RTT atomic move commit.
   * Security rules enforce `moves.size() == resource.data.moves.size() + 1` and turn ownership,
   * so stale/concurrent moves are atomically rejected by Firestore without a 2-RTT transaction read.
   */
  async commitMoveDirect(match: ChessMatch): Promise<void> {
    const payload = stripUndefined({
      fen: match.fen,
      moves: match.moves,
      moveRecords: match.moveRecords,
      currentPly: match.currentPly,
      currentTurn: match.currentTurn,
      lastMove: match.lastMove,
      lastMoveAt: match.lastMoveAt,
      lastTurnTimestamp: match.lastTurnTimestamp,
      whiteTimeRemainingMs: match.whiteTimeRemainingMs,
      blackTimeRemainingMs: match.blackTimeRemainingMs,
      status: match.status,
      winner: match.winner,
      endReason: match.endReason,
      drawOffer: match.drawOffer,
      processedMoveIds: match.processedMoveIds,
      matchVersion: match.matchVersion,
      completedAt: match.completedAt ?? null,
    });
    await updateDoc(doc(this.db, "matches", match.id), payload);
  }

  async findPendingChallengeBetween(userA: string, userB: string): Promise<ChessChallenge | null> {
    try {
      const challengesRef = collection(this.db, "challenges");
      const [outSnap, inSnap] = await Promise.all([
        getDocs(query(challengesRef, where("challengerId", "==", userA), where("status", "==", "PENDING"), firestoreLimit(15))),
        getDocs(query(challengesRef, where("challengerId", "==", userB), where("status", "==", "PENDING"), firestoreLimit(15))),
      ]);
      const now = Date.now();
      for (const d of [...outSnap.docs, ...inSnap.docs]) {
        const c = normalizeTimestamps(d.data() as ChessChallenge);
        if (
          c.status === "PENDING" &&
          c.expiresAt > now &&
          ((c.challengerId === userA && c.recipientId === userB) ||
           (c.challengerId === userB && c.recipientId === userA))
        ) {
          return c;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  async checkAndRecordChallengeRateLimit(
    uid: string,
    maxRequests = 5,
    windowMs = 60_000
  ): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
    const rateRef = doc(this.db, "chess_private", uid);
    try {
      return await firestoreRunTransaction(this.db, async (tx) => {
        const snap = await tx.get(rateRef);
        const now = Date.now();
        const raw = snap.exists() ? (snap.data()?.challengeTimestamps as number[] | undefined) : undefined;
        const recent = Array.isArray(raw) ? raw.filter((t) => typeof t === "number" && now - t < windowMs) : [];
        if (recent.length >= maxRequests) {
          const oldest = Math.min(...recent);
          const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
          return { allowed: false, retryAfterSeconds };
        }
        recent.push(now);
        tx.set(rateRef, { uid, challengeTimestamps: recent, updatedAt: now }, { merge: true });
        return { allowed: true, retryAfterSeconds: 0 };
      });
    } catch {
      return { allowed: true, retryAfterSeconds: 0 };
    }
  }

  subscribeChallenge(id: string, callback: (challenge: ChessChallenge | null) => void): () => void {
    return onSnapshot(
      doc(this.db, "challenges", id),
      (snap) => {
        callback(snap.exists() ? normalizeTimestamps(snap.data() as ChessChallenge) : null);
      },
      (err) => {
        console.warn("[FirestoreChessStorage] subscribeChallenge error:", err);
      }
    );
  }

  subscribeMatch(id: string, callback: (match: ChessMatch | null) => void): () => void {
    return onSnapshot(
      doc(this.db, "matches", id),
      (snap) => {
        callback(snap.exists() ? normalizeTimestamps(snap.data() as ChessMatch) : null);
      },
      (err) => {
        console.warn("[FirestoreChessStorage] subscribeMatch error:", err);
      }
    );
  }

  subscribeUserChallenges(userId: string, callback: (challenges: ChessChallenge[]) => void): () => void {
    const challengesRef = collection(this.db, "challenges");
    const incomingQ = query(
      challengesRef,
      where("recipientId", "==", userId),
      firestoreLimit(25)
    );
    const outgoingQ = query(
      challengesRef,
      where("challengerId", "==", userId),
      firestoreLimit(25)
    );

    let incoming: ChessChallenge[] = [];
    let outgoing: ChessChallenge[] = [];

    const emit = () => {
      const byId = new Map<string, ChessChallenge>();
      for (const c of incoming) byId.set(c.id, c);
      for (const c of outgoing) byId.set(c.id, c);
      callback(Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt));
    };

    const unsubIn = onSnapshot(
      incomingQ,
      (snap) => {
        incoming = snap.docs.map((d) => normalizeTimestamps(d.data() as ChessChallenge));
        emit();
      },
      (err) => console.warn("[FirestoreChessStorage] incoming challenges listener error:", err)
    );

    const unsubOut = onSnapshot(
      outgoingQ,
      (snap) => {
        outgoing = snap.docs.map((d) => normalizeTimestamps(d.data() as ChessChallenge));
        emit();
      },
      (err) => console.warn("[FirestoreChessStorage] outgoing challenges listener error:", err)
    );

    return () => {
      unsubIn();
      unsubOut();
    };
  }

  cleanUp(): void {
    // Individual listeners manage their own unsubscription
  }
}

/**
 * In-Memory ACID Transactional Engine
 * Enforces serializable transactions and atomic compare-and-swap semantics.
 */
export class InMemoryChessStorageAdapter implements ChessStorageAdapter {
  private challenges = new Map<string, ChessChallenge>();
  private matches = new Map<string, ChessMatch>();
  private challengeVersions = new Map<string, number>();
  private matchVersions = new Map<string, number>();

  private challengeListeners = new Map<string, Set<(c: ChessChallenge | null) => void>>();
  private matchListeners = new Map<string, Set<(m: ChessMatch | null) => void>>();
  private userListeners = new Map<string, Set<(cs: ChessChallenge[]) => void>>();

  // Mutex for serializing transactional access
  private lockPromise: Promise<void> = Promise.resolve();
  private broadcastChannel: BroadcastChannel | null = null;

  constructor() {
    this.hydrateFromStorage();
    if (typeof BroadcastChannel !== "undefined") {
      try {
        this.broadcastChannel = new BroadcastChannel("monix_chess_storage_sync");
        this.broadcastChannel.onmessage = (event) => {
          if (event.data?.type === "SYNC_MATCH" && event.data.match) {
            const m = event.data.match as ChessMatch;
            this.matches.set(m.id, m);
            this.persistToStorage();
            this.notifyMatchListeners(m, false);
          } else if (event.data?.type === "SYNC_CHALLENGE" && event.data.challenge) {
            const c = event.data.challenge as ChessChallenge;
            this.challenges.set(c.id, c);
            this.persistToStorage();
            this.notifyChallengeListeners(c, false);
          }
        };
      } catch (err) {
        console.warn("[ChessStorage] BroadcastChannel not supported in this context:", err);
      }
    }
  }

  private hydrateFromStorage() {
    if (typeof localStorage === "undefined") return;
    try {
      const rawMatches = localStorage.getItem("monix_chess_online_matches");
      if (rawMatches) {
        const parsed = JSON.parse(rawMatches) as ChessMatch[];
        parsed.forEach((m) => this.matches.set(m.id, m));
      }
      const rawChallenges = localStorage.getItem("monix_chess_online_challenges");
      if (rawChallenges) {
        const parsed = JSON.parse(rawChallenges) as ChessChallenge[];
        parsed.forEach((c) => this.challenges.set(c.id, c));
      }
    } catch (err) {
      console.warn("[ChessStorage] Failed to hydrate local cache:", err);
    }
  }

  private persistToStorage() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(
        "monix_chess_online_matches",
        JSON.stringify(Array.from(this.matches.values()))
      );
      localStorage.setItem(
        "monix_chess_online_challenges",
        JSON.stringify(Array.from(this.challenges.values()))
      );
    } catch {}
  }

  private async acquireLock(): Promise<() => void> {
    let releaseLock: () => void = () => {};
    const nextLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const currentLock = this.lockPromise;
    this.lockPromise = this.lockPromise.then(() => nextLock);
    await currentLock;
    return releaseLock;
  }

  async runTransaction<T>(updateFunction: (tx: TransactionContext) => Promise<T>): Promise<T> {
    const release = await this.acquireLock();
    try {
      const pendingChallengePuts = new Map<string, ChessChallenge>();
      const pendingMatchPuts = new Map<string, ChessMatch>();
      const initialChallengeVersions = new Map<string, number>();
      const initialMatchVersions = new Map<string, number>();

      const tx: TransactionContext = {
        getChallenge: async (id: string) => {
          if (pendingChallengePuts.has(id)) {
            return JSON.parse(JSON.stringify(pendingChallengePuts.get(id)!));
          }
          const c = this.challenges.get(id);
          initialChallengeVersions.set(id, this.challengeVersions.get(id) || 0);
          return c ? JSON.parse(JSON.stringify(c)) : null;
        },
        setChallenge: async (challenge: ChessChallenge) => {
          pendingChallengePuts.set(challenge.id, JSON.parse(JSON.stringify(challenge)));
        },
        updateChallenge: async (id: string, partial: Partial<ChessChallenge>) => {
          const current = pendingChallengePuts.get(id) || this.challenges.get(id);
          if (!current) throw new Error(`Challenge ${id} not found for update`);
          const updated = { ...current, ...partial };
          pendingChallengePuts.set(id, JSON.parse(JSON.stringify(updated)));
        },
        getMatch: async (id: string) => {
          if (pendingMatchPuts.has(id)) {
            return JSON.parse(JSON.stringify(pendingMatchPuts.get(id)!));
          }
          const m = this.matches.get(id);
          initialMatchVersions.set(id, this.matchVersions.get(id) || 0);
          return m ? JSON.parse(JSON.stringify(m)) : null;
        },
        setMatch: async (match: ChessMatch) => {
          pendingMatchPuts.set(match.id, JSON.parse(JSON.stringify(match)));
        },
        updateMatch: async (id: string, partial: Partial<ChessMatch>) => {
          const current = pendingMatchPuts.get(id) || this.matches.get(id);
          if (!current) throw new Error(`Match ${id} not found for update`);
          const updated = { ...current, ...partial };
          pendingMatchPuts.set(id, JSON.parse(JSON.stringify(updated)));
        },
      };

      const result = await updateFunction(tx);

      // Verify versions haven't changed (OCC check)
      for (const [id, ver] of initialChallengeVersions.entries()) {
        const curVer = this.challengeVersions.get(id) || 0;
        if (curVer !== ver) {
          throw new Error(`Concurrency conflict on challenge ${id}`);
        }
      }
      for (const [id, ver] of initialMatchVersions.entries()) {
        const curVer = this.matchVersions.get(id) || 0;
        if (curVer !== ver) {
          throw new Error(`Concurrency conflict on match ${id}`);
        }
      }

      // Commit changes
      const affectedChallenges: ChessChallenge[] = [];
      const affectedMatches: ChessMatch[] = [];

      for (const [id, c] of pendingChallengePuts.entries()) {
        this.challenges.set(id, c);
        this.challengeVersions.set(id, (this.challengeVersions.get(id) || 0) + 1);
        affectedChallenges.push(c);
      }

      for (const [id, m] of pendingMatchPuts.entries()) {
        this.matches.set(id, m);
        this.matchVersions.set(id, (this.matchVersions.get(id) || 0) + 1);
        affectedMatches.push(m);
      }

      this.persistToStorage();

      // Trigger listeners
      for (const c of affectedChallenges) {
        this.notifyChallengeListeners(c, true);
      }
      for (const m of affectedMatches) {
        this.notifyMatchListeners(m, true);
      }

      return result;
    } finally {
      release();
    }
  }

  async getChallenge(id: string): Promise<ChessChallenge | null> {
    const c = this.challenges.get(id);
    return c ? JSON.parse(JSON.stringify(c)) : null;
  }

  async getMatch(id: string): Promise<ChessMatch | null> {
    const m = this.matches.get(id);
    return m ? JSON.parse(JSON.stringify(m)) : null;
  }

  private challengeRateLimits = new Map<string, number[]>();

  async findPendingChallengeBetween(userA: string, userB: string): Promise<ChessChallenge | null> {
    const now = Date.now();
    for (const c of this.challenges.values()) {
      if (
        c.status === "PENDING" &&
        c.expiresAt > now &&
        ((c.challengerId === userA && c.recipientId === userB) ||
         (c.challengerId === userB && c.recipientId === userA))
      ) {
        return JSON.parse(JSON.stringify(c));
      }
    }
    return null;
  }

  async checkAndRecordChallengeRateLimit(
    uid: string,
    maxRequests = 5,
    windowMs = 60_000
  ): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
    const now = Date.now();
    const recent = (this.challengeRateLimits.get(uid) || []).filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      this.challengeRateLimits.set(uid, recent);
      const oldest = Math.min(...recent);
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    recent.push(now);
    this.challengeRateLimits.set(uid, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  async findActiveMatchForUser(userId: string): Promise<ChessMatch | null> {
    for (const m of this.matches.values()) {
      if (
        (m.status === "WAITING_FOR_PLAYERS" || m.status === "READY" || m.status === "IN_PROGRESS") &&
        (m.whitePlayer.id === userId || m.blackPlayer.id === userId)
      ) {
        return JSON.parse(JSON.stringify(m));
      }
    }
    return null;
  }

  async updateMatchFields(id: string, partial: Partial<ChessMatch>): Promise<void> {
    const existing = this.matches.get(id);
    if (!existing) return;
    const updated = { ...existing, ...partial };
    this.matches.set(id, updated);
    this.persistToStorage();
    this.notifyMatchListeners(updated, true);
  }

  subscribeChallenge(id: string, callback: (challenge: ChessChallenge | null) => void): () => void {
    if (!this.challengeListeners.has(id)) {
      this.challengeListeners.set(id, new Set());
    }
    const set = this.challengeListeners.get(id)!;
    set.add(callback);

    const initial = this.challenges.get(id) || null;
    callback(initial ? JSON.parse(JSON.stringify(initial)) : null);

    return () => {
      set.delete(callback);
      if (set.size === 0) this.challengeListeners.delete(id);
    };
  }

  subscribeMatch(id: string, callback: (match: ChessMatch | null) => void): () => void {
    if (!this.matchListeners.has(id)) {
      this.matchListeners.set(id, new Set());
    }
    const set = this.matchListeners.get(id)!;
    set.add(callback);

    const initial = this.matches.get(id) || null;
    callback(initial ? JSON.parse(JSON.stringify(initial)) : null);

    return () => {
      set.delete(callback);
      if (set.size === 0) this.matchListeners.delete(id);
    };
  }

  subscribeUserChallenges(userId: string, callback: (challenges: ChessChallenge[]) => void): () => void {
    if (!this.userListeners.has(userId)) {
      this.userListeners.set(userId, new Set());
    }
    const set = this.userListeners.get(userId)!;
    set.add(callback);

    const initial = Array.from(this.challenges.values()).filter(
      (c) => c.challengerId === userId || c.recipientId === userId
    );
    callback(JSON.parse(JSON.stringify(initial)));

    return () => {
      set.delete(callback);
      if (set.size === 0) this.userListeners.delete(userId);
    };
  }

  private notifyChallengeListeners(challenge: ChessChallenge, broadcast = false) {
    if (broadcast && this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({ type: "SYNC_CHALLENGE", challenge });
      } catch {}
    }

    const specificListeners = this.challengeListeners.get(challenge.id);
    if (specificListeners) {
      for (const cb of specificListeners) {
        cb(JSON.parse(JSON.stringify(challenge)));
      }
    }

    const notifyUser = (uid: string) => {
      const userSubs = this.userListeners.get(uid);
      if (userSubs) {
        const userChallenges = Array.from(this.challenges.values()).filter(
          (c) => c.challengerId === uid || c.recipientId === uid
        );
        for (const cb of userSubs) {
          cb(JSON.parse(JSON.stringify(userChallenges)));
        }
      }
    };

    notifyUser(challenge.challengerId);
    notifyUser(challenge.recipientId);
  }

  private notifyMatchListeners(match: ChessMatch, broadcast = false) {
    if (broadcast && this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({ type: "SYNC_MATCH", match });
      } catch {}
    }

    const specificListeners = this.matchListeners.get(match.id);
    if (specificListeners) {
      for (const cb of specificListeners) {
        cb(JSON.parse(JSON.stringify(match)));
      }
    }
  }

  cleanUp() {
    this.challenges.clear();
    this.matches.clear();
    this.challengeVersions.clear();
    this.matchVersions.clear();
    this.challengeListeners.clear();
    this.matchListeners.clear();
    this.userListeners.clear();
  }
}

// Global active storage instance
let customStorageAdapter: ChessStorageAdapter | null = null;
let cachedFirestoreAdapter: FirestoreChessStorageAdapter | null = null;
let cachedMemoryAdapter: InMemoryChessStorageAdapter | null = null;

export function getChessStorageAdapter(): ChessStorageAdapter {
  if (customStorageAdapter) return customStorageAdapter;
  const fb = getChessFirebase();
  if (fb.isConfigured && fb.db && fb.auth?.currentUser) {
    if (!cachedFirestoreAdapter) {
      cachedFirestoreAdapter = new FirestoreChessStorageAdapter(fb.db);
    }
    return cachedFirestoreAdapter;
  }
  if (!cachedMemoryAdapter) {
    cachedMemoryAdapter = new InMemoryChessStorageAdapter();
  }
  return cachedMemoryAdapter;
}

export function setChessStorageAdapter(adapter: ChessStorageAdapter) {
  customStorageAdapter = adapter;
}
