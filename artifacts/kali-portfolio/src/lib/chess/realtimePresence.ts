/**
 * MONIX GRANDMASTER CHESS — WORKSTREAM B: REALTIME PRESENCE ENGINE
 * Multi-tab & multi-device presence engine using Firebase Realtime Database
 * with server-side onDisconnect cleanup, connection independence, and fallback adapter.
 */

import {
  ref,
  onValue,
  set,
  remove,
  onDisconnect,
  serverTimestamp,
  type Database,
} from "firebase/database";
import {
  doc,
  getDoc,
  setDoc,
  onSnapshot as firestoreOnSnapshot,
  type Firestore,
} from "firebase/firestore";
import { getChessFirebase } from "./firebase";
import {
  RealtimePresenceState,
  TabConnectionData,
  UserPresenceSummary,
} from "./friendTypes";

export interface ChessPresenceEngine {
  start(uid: string, activeMatchId?: string | null): Promise<() => void>;
  setInGame(matchId: string | null): Promise<void>;
  subscribeUserPresence(uid: string, callback: (presence: UserPresenceSummary) => void): () => void;
  getUserPresence(uid: string): Promise<UserPresenceSummary>;
  disconnect(): Promise<void>;
}

/** Generates a tab-unique connection ID */
function generateTabConnectionId(): string {
  const rand = Math.random().toString(36).substring(2, 8);
  const time = Date.now().toString(36);
  return `tab_${time}_${rand}`;
}

/**
 * Production Firebase Realtime Database Presence Engine.
 * Conforms strictly to Workstream B architecture rules:
 * - Registers onDisconnect cleanup BEFORE publishing the connection as online.
 * - Represents each active browser tab/device connection independently.
 * - Closing one of several tabs does NOT falsely mark the user offline.
 * - Presence never triggers match resignation or timer forfeit.
 */
export class FirebaseRealtimePresenceEngine implements ChessPresenceEngine {
  private rtdb: Database;
  private currentUid: string | null = null;
  private connectionId: string;
  private activeMatchId: string | null = null;
  private connectedListenerUnsub: (() => void) | null = null;
  private presenceUnsubs = new Map<string, () => void>();

  constructor(rtdb?: Database) {
    this.rtdb = rtdb || getChessFirebase().rtdb!;
    this.connectionId = generateTabConnectionId();
  }

  async start(uid: string, activeMatchId: string | null = null): Promise<() => void> {
    if (this.currentUid === uid && this.connectedListenerUnsub) {
      return () => this.disconnect();
    }

    await this.disconnect();
    this.currentUid = uid;
    this.activeMatchId = activeMatchId;

    const connectedRef = ref(this.rtdb, ".info/connected");
    const userStatusRef = ref(this.rtdb, `status/${uid}`);
    const myConnectionRef = ref(this.rtdb, `status/${uid}/connections/${this.connectionId}`);
    const lastSeenRef = ref(this.rtdb, `status/${uid}/lastSeen`);
    const stateRef = ref(this.rtdb, `status/${uid}/state`);

    // Listen to Firebase RTDB client connection state
    const unsubscribeConnected = onValue(connectedRef, async (snapshot) => {
      const isConnected = snapshot.val() === true;
      if (!isConnected || !this.currentUid) return;

      try {
        // 1. CRITICAL: Register server-side onDisconnect hooks BEFORE setting online
        const conDisconnect = onDisconnect(myConnectionRef);
        await conDisconnect.remove();

        const lastSeenDisconnect = onDisconnect(lastSeenRef);
        await lastSeenDisconnect.set(serverTimestamp());

        // 2. Publish this specific tab's connection as active
        const tabData: TabConnectionData = {
          state: this.activeMatchId ? "in_game" : "online",
          updatedAt: serverTimestamp(),
          tabId: this.connectionId,
          platform: "web_desktop",
          activeMatchId: this.activeMatchId,
        };

        await set(myConnectionRef, tabData);
        await set(stateRef, this.activeMatchId ? "in_game" : "online");
      } catch (err) {
        console.warn("[ChessPresence] Failed to configure connection presence:", err);
      }
    });

    this.connectedListenerUnsub = () => {
      unsubscribeConnected();
    };

    return () => this.disconnect();
  }

  async setInGame(matchId: string | null): Promise<void> {
    this.activeMatchId = matchId;
    if (!this.currentUid) return;

    try {
      const myConnectionRef = ref(this.rtdb, `status/${this.currentUid}/connections/${this.connectionId}`);
      const stateRef = ref(this.rtdb, `status/${this.currentUid}/state`);

      const tabData: TabConnectionData = {
        state: matchId ? "in_game" : "online",
        updatedAt: serverTimestamp(),
        tabId: this.connectionId,
        platform: "web_desktop",
        activeMatchId: matchId,
      };

      await set(myConnectionRef, tabData);
      await set(stateRef, matchId ? "in_game" : "online");
    } catch (err) {
      console.warn("[ChessPresence] Failed to update in-game presence:", err);
    }
  }

  subscribeUserPresence(uid: string, callback: (presence: UserPresenceSummary) => void): () => void {
    const userStatusRef = ref(this.rtdb, `status/${uid}`);

    const unsub = onValue(userStatusRef, (snapshot) => {
      const val = snapshot.val() || {};
      const connectionsObj = val.connections || {};
      const connectionKeys = Object.keys(connectionsObj);
      const activeCount = connectionKeys.length;

      let state: RealtimePresenceState = "offline";
      let activeMatchId: string | null = null;

      if (activeCount > 0) {
        state = "online";
        for (const k of connectionKeys) {
          const conn = connectionsObj[k];
          if (conn && conn.state === "in_game") {
            state = "in_game";
            activeMatchId = conn.activeMatchId || null;
            break;
          }
        }
      }

      const summary: UserPresenceSummary = {
        uid,
        state,
        lastSeen: typeof val.lastSeen === "number" ? val.lastSeen : Date.now(),
        activeMatchId,
        activeConnectionsCount: activeCount,
      };

      callback(summary);
    });

    const key = `${uid}_${Math.random()}`;
    const cleanup = () => {
      unsub();
      this.presenceUnsubs.delete(key);
    };
    this.presenceUnsubs.set(key, cleanup);
    return cleanup;
  }

  async getUserPresence(uid: string): Promise<UserPresenceSummary> {
    return new Promise((resolve) => {
      const userStatusRef = ref(this.rtdb, `status/${uid}`);
      const unsub = onValue(
        userStatusRef,
        (snapshot) => {
          unsub();
          const val = snapshot.val() || {};
          const connectionsObj = val.connections || {};
          const connectionKeys = Object.keys(connectionsObj);
          const activeCount = connectionKeys.length;

          let state: RealtimePresenceState = "offline";
          let activeMatchId: string | null = null;

          if (activeCount > 0) {
            state = "online";
            for (const k of connectionKeys) {
              const conn = connectionsObj[k];
              if (conn && conn.state === "in_game") {
                state = "in_game";
                activeMatchId = conn.activeMatchId || null;
                break;
              }
            }
          }

          resolve({
            uid,
            state,
            lastSeen: typeof val.lastSeen === "number" ? val.lastSeen : Date.now(),
            activeMatchId,
            activeConnectionsCount: activeCount,
          });
        },
        { onlyOnce: true }
      );
    });
  }

  async disconnect(): Promise<void> {
    if (this.connectedListenerUnsub) {
      this.connectedListenerUnsub();
      this.connectedListenerUnsub = null;
    }

    if (this.currentUid) {
      try {
        const myConnectionRef = ref(this.rtdb, `status/${this.currentUid}/connections/${this.connectionId}`);
        const lastSeenRef = ref(this.rtdb, `status/${this.currentUid}/lastSeen`);

        // Cancel onDisconnect hooks before explicit clean shutdown
        await onDisconnect(myConnectionRef).cancel();
        await onDisconnect(lastSeenRef).cancel();

        await remove(myConnectionRef);
        await set(lastSeenRef, serverTimestamp());
      } catch (err) {
        // Ignored on window close/teardown
      }
    }

    this.currentUid = null;
    this.activeMatchId = null;
  }
}

/**
 * In-Memory Realtime Presence Engine
 * High-performance, zero-external-dependency engine for test suites and offline operation.
 * Accurately models multi-tab connections, disconnect cleanup, and event emission.
 */
export class InMemoryRealtimePresenceEngine implements ChessPresenceEngine {
  private userConnections = new Map<string, Map<string, TabConnectionData>>();
  private userLastSeen = new Map<string, number>();
  private subscribers = new Map<string, Set<(presence: UserPresenceSummary) => void>>();
  private myTabId = generateTabConnectionId();
  private currentUid: string | null = null;
  private currentInGameMatchId: string | null = null;

  async start(uid: string, activeMatchId: string | null = null): Promise<() => void> {
    this.currentUid = uid;
    this.currentInGameMatchId = activeMatchId;

    this.addConnection(uid, this.myTabId, {
      state: activeMatchId ? "in_game" : "online",
      updatedAt: Date.now(),
      tabId: this.myTabId,
      activeMatchId,
    });

    return () => this.disconnect();
  }

  /** Simulates opening a new browser tab for a user */
  connectTab(uid: string, tabId: string, state: "online" | "in_game" = "online", matchId?: string): void {
    this.addConnection(uid, tabId, {
      state,
      updatedAt: Date.now(),
      tabId,
      activeMatchId: matchId || null,
    });
  }

  /** Simulates closing a specific browser tab for a user */
  disconnectTab(uid: string, tabId: string): void {
    const userConns = this.userConnections.get(uid);
    if (!userConns) return;

    userConns.delete(tabId);
    this.userLastSeen.set(uid, Date.now());
    this.notifySubscribers(uid);
  }

  /** Simulates temporary network interruption */
  simulateNetworkDisconnect(uid: string): void {
    const userConns = this.userConnections.get(uid);
    if (userConns) {
      userConns.clear();
      this.userLastSeen.set(uid, Date.now());
      this.notifySubscribers(uid);
    }
  }

  /** Simulates network recovery */
  simulateNetworkReconnect(uid: string, tabId: string): void {
    this.connectTab(uid, tabId, "online");
  }

  private addConnection(uid: string, tabId: string, data: TabConnectionData): void {
    if (!this.userConnections.has(uid)) {
      this.userConnections.set(uid, new Map());
    }
    this.userConnections.get(uid)!.set(tabId, data);
    this.userLastSeen.set(uid, Date.now());
    this.notifySubscribers(uid);
  }

  async setInGame(matchId: string | null): Promise<void> {
    this.currentInGameMatchId = matchId;
    if (!this.currentUid) return;

    const userConns = this.userConnections.get(this.currentUid);
    if (userConns && userConns.has(this.myTabId)) {
      const conn = userConns.get(this.myTabId)!;
      conn.state = matchId ? "in_game" : "online";
      conn.activeMatchId = matchId;
      conn.updatedAt = Date.now();
      this.notifySubscribers(this.currentUid);
    }
  }

  subscribeUserPresence(uid: string, callback: (presence: UserPresenceSummary) => void): () => void {
    if (!this.subscribers.has(uid)) {
      this.subscribers.set(uid, new Set());
    }
    this.subscribers.get(uid)!.add(callback);

    // Initial delivery
    const summary = this.computeSummary(uid);
    callback(summary);

    return () => {
      const subs = this.subscribers.get(uid);
      if (subs) {
        subs.delete(callback);
        if (subs.size === 0) this.subscribers.delete(uid);
      }
    };
  }

  async getUserPresence(uid: string): Promise<UserPresenceSummary> {
    return this.computeSummary(uid);
  }

  async disconnect(): Promise<void> {
    if (this.currentUid) {
      this.disconnectTab(this.currentUid, this.myTabId);
    }
    this.currentUid = null;
    this.currentInGameMatchId = null;
  }

  private computeSummary(uid: string): UserPresenceSummary {
    const userConns = this.userConnections.get(uid);
    const count = userConns ? userConns.size : 0;

    let state: RealtimePresenceState = "offline";
    let activeMatchId: string | null = null;

    if (count > 0 && userConns) {
      state = "online";
      for (const conn of userConns.values()) {
        if (conn.state === "in_game") {
          state = "in_game";
          activeMatchId = conn.activeMatchId || null;
          break;
        }
      }
    }

    return {
      uid,
      state,
      lastSeen: this.userLastSeen.get(uid) || Date.now(),
      activeMatchId,
      activeConnectionsCount: count,
    };
  }

  private notifySubscribers(uid: string): void {
    const subs = this.subscribers.get(uid);
    if (!subs) return;
    const summary = this.computeSummary(uid);
    for (const cb of subs) {
      try {
        cb(summary);
      } catch (err) {
        console.warn("[ChessPresence] Subscriber error:", err);
      }
    }
  }
}

// ─── Firestore Cross-Device Presence Engine (when RTDB is absent) ────────────
const FIRESTORE_PRESENCE_STALE_MS = 90_000;

export class FirestoreRealtimePresenceEngine implements ChessPresenceEngine {
  private currentUid: string | null = null;
  private activeMatchId: string | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pageHideHandler: (() => void) | null = null;
  private presenceUnsubs = new Map<string, () => void>();

  constructor(private db: Firestore) {}

  private async publishState(state: RealtimePresenceState, matchId: string | null) {
    if (!this.currentUid) return;
    try {
      await setDoc(
        doc(this.db, "user_presence", this.currentUid),
        {
          uid: this.currentUid,
          state,
          activeMatchId: matchId,
          lastSeen: Date.now(),
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    } catch {
      // Non-critical presence write
    }
  }

  async start(uid: string, activeMatchId: string | null = null): Promise<() => void> {
    if (this.currentUid === uid && this.heartbeatTimer) {
      this.activeMatchId = activeMatchId;
      await this.publishState(activeMatchId ? "in_game" : "online", activeMatchId);
      return () => this.disconnect();
    }

    await this.disconnect();
    this.currentUid = uid;
    this.activeMatchId = activeMatchId;

    await this.publishState(activeMatchId ? "in_game" : "online", activeMatchId);

    this.heartbeatTimer = setInterval(() => {
      if (this.currentUid) {
        void this.publishState(this.activeMatchId ? "in_game" : "online", this.activeMatchId);
      }
    }, 30_000);

    if (typeof window !== "undefined") {
      this.pageHideHandler = () => {
        if (this.currentUid) {
          void this.publishState("offline", null);
        }
      };
      window.addEventListener("pagehide", this.pageHideHandler);
      window.addEventListener("beforeunload", this.pageHideHandler);
    }

    return () => this.disconnect();
  }

  async setInGame(matchId: string | null): Promise<void> {
    this.activeMatchId = matchId;
    await this.publishState(matchId ? "in_game" : "online", matchId);
  }

  private parseDoc(uid: string, data: Record<string, any> | undefined): UserPresenceSummary {
    if (!data) {
      return { uid, state: "offline", lastSeen: 0, activeMatchId: null, activeConnectionsCount: 0 };
    }
    const lastSeen = typeof data.lastSeen === "number" ? data.lastSeen : 0;
    const isFresh = lastSeen > 0 && Date.now() - lastSeen <= FIRESTORE_PRESENCE_STALE_MS;
    const rawState = (data.state as RealtimePresenceState) || "offline";
    const state: RealtimePresenceState = isFresh && rawState !== "offline" ? rawState : "offline";
    return {
      uid,
      state,
      lastSeen,
      activeMatchId: state === "in_game" ? data.activeMatchId || null : null,
      activeConnectionsCount: state === "offline" ? 0 : 1,
    };
  }

  subscribeUserPresence(uid: string, callback: (presence: UserPresenceSummary) => void): () => void {
    const unsub = firestoreOnSnapshot(
      doc(this.db, "user_presence", uid),
      (snap) => {
        callback(this.parseDoc(uid, snap.exists() ? (snap.data() as Record<string, any>) : undefined));
      },
      () => {
        callback({ uid, state: "offline", lastSeen: 0, activeMatchId: null, activeConnectionsCount: 0 });
      }
    );
    const key = `${uid}_${Math.random()}`;
    const cleanup = () => {
      unsub();
      this.presenceUnsubs.delete(key);
    };
    this.presenceUnsubs.set(key, cleanup);
    return cleanup;
  }

  async getUserPresence(uid: string): Promise<UserPresenceSummary> {
    try {
      const snap = await getDoc(doc(this.db, "user_presence", uid));
      return this.parseDoc(uid, snap.exists() ? (snap.data() as Record<string, any>) : undefined);
    } catch {
      return { uid, state: "offline", lastSeen: 0, activeMatchId: null, activeConnectionsCount: 0 };
    }
  }

  async disconnect(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (typeof window !== "undefined" && this.pageHideHandler) {
      window.removeEventListener("pagehide", this.pageHideHandler);
      window.removeEventListener("beforeunload", this.pageHideHandler);
      this.pageHideHandler = null;
    }
    if (this.currentUid) {
      await this.publishState("offline", null);
    }
    this.currentUid = null;
    this.activeMatchId = null;
  }
}

// Global default instance
let defaultPresenceEngine: ChessPresenceEngine | null = null;
let defaultPresenceMode: "rtdb" | "firestore" | "memory" | null = null;

export function getChessPresenceEngine(): ChessPresenceEngine {
  const fb = getChessFirebase();
  const desiredMode = fb.isConfigured && fb.rtdb
    ? "rtdb"
    : fb.isConfigured && fb.db && fb.auth?.currentUser
      ? "firestore"
      : "memory";

  if (defaultPresenceEngine && defaultPresenceMode === desiredMode) {
    return defaultPresenceEngine;
  }

  if (desiredMode === "rtdb" && fb.rtdb) {
    defaultPresenceEngine = new FirebaseRealtimePresenceEngine(fb.rtdb);
  } else if (desiredMode === "firestore" && fb.db) {
    defaultPresenceEngine = new FirestoreRealtimePresenceEngine(fb.db);
  } else {
    defaultPresenceEngine = new InMemoryRealtimePresenceEngine();
  }
  defaultPresenceMode = desiredMode;
  return defaultPresenceEngine;
}

export function setChessPresenceEngine(engine: ChessPresenceEngine): void {
  defaultPresenceEngine = engine;
  defaultPresenceMode = "memory";
}
