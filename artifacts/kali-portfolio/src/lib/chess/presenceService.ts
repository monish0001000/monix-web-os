/**
 * MONIX GRANDMASTER CHESS — WORKSTREAM B: SOCIAL & PRESENCE ADAPTER
 * Connects the desktop chess UI directly to the authoritative Firebase RTDB Presence Engine
 * and Cloud Firestore Friend Service.
 */

import { FriendPresence } from "./types";
import {
  ChessFriendService,
  getChessFriendService,
} from "./friendService";
import {
  ChessPresenceEngine,
  getChessPresenceEngine,
} from "./realtimePresence";
import { FriendWithPresence } from "./friendTypes";

export interface ChessPresenceService {
  getOnlineFriends(): Promise<FriendPresence[]>;
  subscribeFriends(callback: (friends: FriendPresence[]) => void): () => void;
  setMyPresence(status: "online" | "in-game" | "offline"): Promise<void>;
  setActiveUser?(uid: string | null): void;
  addVirtualFriend?(friend: FriendPresence): void;
}

export class SocialBridgePresenceService implements ChessPresenceService {
  private friendServiceOverride?: ChessFriendService;
  private presenceEngineOverride?: ChessPresenceEngine;
  private myUserId: string;
  private virtualFriends: FriendPresence[] = [];

  constructor(
    myUserId?: string,
    friendService?: ChessFriendService,
    presenceEngine?: ChessPresenceEngine
  ) {
    this.myUserId =
      myUserId ||
      (typeof localStorage !== "undefined"
        ? localStorage.getItem("monix_id") || "local_player"
        : "local_player");
    this.friendServiceOverride = friendService;
    this.presenceEngineOverride = presenceEngine;

    // Start personal presence if real user
    if (this.myUserId && this.myUserId !== "local_player") {
      void this.presenceEngine.start(this.myUserId);
    }
  }

  private get friendService(): ChessFriendService {
    return this.friendServiceOverride ?? getChessFriendService();
  }

  private get presenceEngine(): ChessPresenceEngine {
    return this.presenceEngineOverride ?? getChessPresenceEngine();
  }

  setActiveUser(uid: string | null): void {
    const nextUid = uid || "local_player";
    if (this.myUserId === nextUid) return;
    this.myUserId = nextUid;
    if (nextUid !== "local_player") {
      void this.presenceEngine.start(nextUid);
    } else {
      void this.presenceEngine.disconnect();
    }
  }

  async getOnlineFriends(): Promise<FriendPresence[]> {
    return new Promise((resolve) => {
      const unsub = this.subscribeFriends((friends) => {
        unsub();
        resolve(friends.filter((f) => f.status === "online" || f.status === "in-game"));
      });
    });
  }

  subscribeFriends(callback: (friends: FriendPresence[]) => void): () => void {
    // 1. Subscribe to durable friends & live RTDB presence
    const unsubReal = this.friendService.subscribeFriends(this.myUserId, (realFriends) => {
      const mapped = realFriends.map((rf) => this.mapFriendWithPresence(rf));
      // Combine with virtual friends (if any)
      const combined = [...mapped, ...this.virtualFriends];
      callback(combined);
    });

    return () => {
      unsubReal();
    };
  }

  async setMyPresence(status: "online" | "in-game" | "offline"): Promise<void> {
    if (!this.myUserId) return;
    if (status === "in-game") {
      await this.presenceEngine.setInGame("active_match");
    } else if (status === "online") {
      await this.presenceEngine.setInGame(null);
    } else {
      await this.presenceEngine.disconnect();
    }
  }

  addVirtualFriend(friend: FriendPresence) {
    const existingIdx = this.virtualFriends.findIndex((f) => f.id === friend.id);
    if (existingIdx >= 0) {
      this.virtualFriends[existingIdx] = friend;
    } else {
      this.virtualFriends.push(friend);
    }
  }

  private mapFriendWithPresence(rf: FriendWithPresence): FriendPresence {
    const isOnline = rf.presence.state === "online";
    const isInGame = rf.presence.state === "in_game";

    return {
      id: rf.uid,
      name: rf.displayName || rf.username,
      avatar: rf.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${rf.uid}`,
      status: isInGame ? "in-game" : isOnline ? "online" : "offline",
      lastSeen: rf.presence.lastSeen,
      rating: rf.rating,
      customStatus: isInGame
        ? "In active match"
        : isOnline
        ? "Online • Ready for match"
        : "Offline",
    };
  }
}

let defaultPresenceService: ChessPresenceService = new SocialBridgePresenceService();

export function getChessPresenceService(): ChessPresenceService {
  return defaultPresenceService;
}

export function setChessPresenceService(service: ChessPresenceService) {
  defaultPresenceService = service;
}
