/**
 * MONIX GRANDMASTER CHESS — UNIFIED MATCH & SOCIAL NOTIFICATION CENTRE SERVICE
 * Persists deduplicated notifications in Firestore (`match_notifications`) with
 * real-time scoped `onSnapshot` subscriptions (`recipientId == uid`), surviving
 * page refreshes and never leaking events across unrelated matches.
 * Falls back cleanly to an in-memory/BroadcastChannel bus when offline or in tests.
 */

import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { getChessFirebase } from "./firebase";

export type ChessNotificationType =
  | "challenge_received"
  | "challenge_accepted"
  | "challenge_declined"
  | "opponent_move"
  | "draw_offered"
  | "draw_accepted"
  | "draw_declined"
  | "opponent_resigned"
  | "opponent_disconnected"
  | "opponent_reconnected"
  | "recovery_countdown"
  | "connection_unstable"
  | "match_timeout"
  | "match_abandonment"
  | "match_completed"
  | "rematch_requested"
  | "rematch_accepted"
  | "rematch_declined"
  | "chat_message";

export interface ChessNotification {
  id: string;
  recipientId: string;
  senderId: string;
  senderName?: string;
  type: ChessNotificationType;
  text: string;
  matchId?: string;
  challengeId?: string;
  read: boolean;
  readAt?: number;
  createdAt: number;
}

export interface SendNotificationParams {
  dedupKey?: string;
  recipientId: string;
  senderId: string;
  senderName?: string;
  type: ChessNotificationType;
  text: string;
  matchId?: string;
  challengeId?: string;
}

export class ChessNotificationService {
  private memoryStore = new Map<string, ChessNotification>();
  private listeners = new Map<string, Set<(items: ChessNotification[]) => void>>();
  private channel: BroadcastChannel | null = null;

  constructor(private dbOverride?: Firestore | null) {
    if (typeof BroadcastChannel !== "undefined") {
      try {
        this.channel = new BroadcastChannel("monix_chess_notifications_v1");
        this.channel.onmessage = (e) => {
          if (e.data?.type === "UPSERT" && e.data.item) {
            const item = e.data.item as ChessNotification;
            this.memoryStore.set(item.id, item);
            this.emitLocal(item.recipientId);
          }
        };
      } catch {
        // BroadcastChannel optional
      }
    }
  }

  private getDb(): Firestore | null {
    if (this.dbOverride !== undefined) return this.dbOverride;
    const { db, isConfigured, auth } = getChessFirebase();
    return isConfigured && db && auth?.currentUser ? db : null;
  }

  private emitLocal(uid: string) {
    const subs = this.listeners.get(uid);
    if (!subs || subs.size === 0) return;
    const list = Array.from(this.memoryStore.values())
      .filter((n) => n.recipientId === uid)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30);
    for (const cb of subs) cb(list);
  }

  async sendNotification(params: SendNotificationParams): Promise<ChessNotification> {
    const now = Date.now();
    const safeText = params.text.replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 300);
    const id =
      params.dedupKey ||
      `${params.type}_${params.matchId || params.challengeId || "global"}_${params.recipientId}_${now}`;

    const item: ChessNotification = {
      id,
      recipientId: params.recipientId,
      senderId: params.senderId,
      ...(params.senderName ? { senderName: params.senderName } : {}),
      type: params.type,
      text: safeText,
      ...(params.matchId ? { matchId: params.matchId } : {}),
      ...(params.challengeId ? { challengeId: params.challengeId } : {}),
      read: false,
      createdAt: now,
    };

    const db = this.getDb();
    if (db) {
      try {
        await setDoc(doc(db, "match_notifications", id), item);
        return item;
      } catch (err) {
        console.warn("[NotificationService] Firestore send warning:", err);
      }
    }

    this.memoryStore.set(id, item);
    try {
      this.channel?.postMessage({ type: "UPSERT", item });
    } catch {}
    this.emitLocal(params.recipientId);
    return item;
  }

  /**
   * Emits a transient local-only notification into the unified centre without
   * writing to Firestore (zero extra writes for high-frequency events like opponent moves).
   */
  pushLocalNotification(params: SendNotificationParams): ChessNotification {
    const now = Date.now();
    const safeText = params.text.replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 300);
    const id =
      params.dedupKey ||
      `${params.type}_${params.matchId || params.challengeId || "global"}_${params.recipientId}_${now}`;
    const item: ChessNotification = {
      id,
      recipientId: params.recipientId,
      senderId: params.senderId,
      ...(params.senderName ? { senderName: params.senderName } : {}),
      type: params.type,
      text: safeText,
      ...(params.matchId ? { matchId: params.matchId } : {}),
      ...(params.challengeId ? { challengeId: params.challengeId } : {}),
      read: false,
      createdAt: now,
    };
    this.memoryStore.set(id, item);
    this.emitLocal(params.recipientId);
    return item;
  }

  subscribeUserNotifications(
    uid: string,
    callback: (notifications: ChessNotification[]) => void
  ): () => void {
    const db = this.getDb();
    if (db) {
      const q = query(
        collection(db, "match_notifications"),
        where("recipientId", "==", uid),
        limit(30)
      );
      let remoteItems: ChessNotification[] = [];
      const emitCombined = () => {
        const merged = new Map<string, ChessNotification>();
        for (const [id, n] of this.memoryStore.entries()) {
          if (n.recipientId === uid) merged.set(id, n);
        }
        for (const n of remoteItems) {
          merged.set(n.id, n);
        }
        callback(
          Array.from(merged.values())
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
            .slice(0, 30)
        );
      };

      const unsubRemote = onSnapshot(
        q,
        (snap) => {
          remoteItems = snap.docs.map((d) => d.data() as ChessNotification);
          emitCombined();
        },
        (err) => {
          console.warn("[NotificationService] Subscription warning:", err.message);
        }
      );

      if (!this.listeners.has(uid)) {
        this.listeners.set(uid, new Set());
      }
      const set = this.listeners.get(uid)!;
      const localProxy = () => emitCombined();
      set.add(localProxy);

      return () => {
        unsubRemote();
        set.delete(localProxy);
        if (set.size === 0) this.listeners.delete(uid);
      };
    }

    if (!this.listeners.has(uid)) {
      this.listeners.set(uid, new Set());
    }
    const set = this.listeners.get(uid)!;
    set.add(callback);
    this.emitLocal(uid);
    return () => {
      set.delete(callback);
      if (set.size === 0) this.listeners.delete(uid);
    };
  }

  async markAsRead(uid: string, notifId: string): Promise<void> {
    const now = Date.now();
    const db = this.getDb();
    if (db) {
      try {
        await updateDoc(doc(db, "match_notifications", notifId), {
          read: true,
          readAt: now,
        });
        return;
      } catch {
        // ignore if already removed
      }
    }
    const existing = this.memoryStore.get(notifId);
    if (existing && existing.recipientId === uid) {
      this.memoryStore.set(notifId, { ...existing, read: true, readAt: now });
      this.emitLocal(uid);
    }
  }

  async markAllAsRead(uid: string, notifications: ChessNotification[]): Promise<void> {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    const now = Date.now();
    const db = this.getDb();
    if (db) {
      try {
        const batch = writeBatch(db);
        for (const n of unread) {
          batch.update(doc(db, "match_notifications", n.id), { read: true, readAt: now });
        }
        await batch.commit();
        return;
      } catch {
        // Fallback silently
      }
    }
    for (const n of unread) {
      const existing = this.memoryStore.get(n.id);
      if (existing) {
        this.memoryStore.set(n.id, { ...existing, read: true, readAt: now });
      }
    }
    this.emitLocal(uid);
  }

  async clearNotification(uid: string, notifId: string): Promise<void> {
    const db = this.getDb();
    if (db) {
      try {
        await deleteDoc(doc(db, "match_notifications", notifId));
        return;
      } catch {}
    }
    this.memoryStore.delete(notifId);
    this.emitLocal(uid);
  }
}

let defaultNotificationService: ChessNotificationService | null = null;

export function getChessNotificationService(): ChessNotificationService {
  if (!defaultNotificationService) {
    defaultNotificationService = new ChessNotificationService();
  }
  return defaultNotificationService;
}
