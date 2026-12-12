/**
 * MONIX GRANDMASTER CHESS — WORKSTREAM B: FRIEND & SOCIAL SERVICE
 * Provides secure friend discovery, request lifecycle, durable relationship storage in Firestore,
 * and real-time live status updates without manual refresh.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  startAfter,
  limit as firestoreLimit,
  onSnapshot,
  runTransaction,
  type Firestore,
  type QueryDocumentSnapshot,
  type DocumentData,
} from "firebase/firestore";
import { getChessFirebase } from "./firebase";
import {
  DiscoverablePlayer,
  FriendRelationship,
  FriendRelationshipLabel,
  FriendRelationshipStatus,
  FriendRequestItem,
  FriendWithPresence,
  PlayerDirectoryOptions,
  PlayerDirectoryPage,
  PlayerPublicProfile,
  UserPresenceSummary,
  getRelationshipId,
} from "./friendTypes";
import { ChessPresenceEngine, getChessPresenceEngine } from "./realtimePresence";
import { computePlayerRank } from "./auth/types";

function mapFirestoreDocToPublicProfile(uid: string, data: Record<string, any>): PlayerPublicProfile {
  const rapidRating =
    typeof data.ratings?.rapid === "number"
      ? data.ratings.rapid
      : typeof data.rating === "number"
      ? data.rating
      : 1200;
  const epa = typeof data.epa === "number" ? data.epa : 0;
  const overall = data.stats?.overall;
  const wins = overall?.totalWins ?? data.stats?.wins ?? 0;
  const losses = overall?.totalLosses ?? data.stats?.losses ?? 0;
  const draws = overall?.totalDraws ?? data.stats?.draws ?? 0;
  const totalGames = overall?.totalGames ?? data.stats?.totalGames ?? wins + losses + draws;
  const winRate =
    overall?.winRate ??
    data.stats?.winRate ??
    (totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0);

  return {
    uid,
    username: data.username || "operative",
    displayName: data.displayName || data.username || "Chess Operative",
    photoURL: data.customAvatarUrl || data.photoURL || null,
    rating: rapidRating,
    epa,
    rank: data.rank || computePlayerRank(rapidRating).rank,
    title: data.title ?? null,
    bio: data.bio,
    createdAt: data.createdAt || Date.now(),
    updatedAt: data.updatedAt || Date.now(),
    stats: {
      wins,
      losses,
      draws,
      totalGames,
      winRate,
      currentWinStreak: overall?.currentWinStreak ?? 0,
      bestWinStreak: overall?.bestWinStreak ?? 0,
    },
  };
}

export class FriendSocialError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "FriendSocialError";
  }
}

export interface ChessFriendService {
  searchPlayers(searchTerm: string, currentUid?: string, limitCount?: number): Promise<PlayerPublicProfile[]>;
  discoverPlayers(options?: PlayerDirectoryOptions): Promise<PlayerDirectoryPage>;
  getPlayerProfile(uid: string): Promise<PlayerPublicProfile | null>;
  sendFriendRequest(requesterUid: string, addresseeUid: string): Promise<FriendRelationship>;
  acceptFriendRequest(currentUid: string, relationshipId: string): Promise<FriendRelationship>;
  rejectFriendRequest(currentUid: string, relationshipId: string): Promise<FriendRelationship>;
  cancelFriendRequest(currentUid: string, relationshipId: string): Promise<FriendRelationship>;
  removeFriend(currentUid: string, targetUid: string): Promise<void>;
  subscribeFriends(currentUid: string, callback: (friends: FriendWithPresence[]) => void): () => void;
  subscribeRequests(
    currentUid: string,
    callback: (requests: { incoming: FriendRequestItem[]; outgoing: FriendRequestItem[] }) => void
  ): () => void;
}

/**
 * Cloud Firestore-backed Friend & Social Service
 */
export class FirestoreFriendService implements ChessFriendService {
  private db: Firestore;
  private presenceEngine: ChessPresenceEngine;

  constructor(db?: Firestore, presenceEngine?: ChessPresenceEngine) {
    this.db = db || getChessFirebase().db!;
    this.presenceEngine = presenceEngine || getChessPresenceEngine();
  }

  /**
   * Search players by unique username or display name using an indexed, bounded query.
   * When searchTerm is empty, returns the paginated directory of registered players.
   * Strips out any private fields (e.g., email) to protect player privacy.
   */
  async searchPlayers(
    searchTerm: string,
    currentUid?: string,
    limitCount: number = 25
  ): Promise<PlayerPublicProfile[]> {
    const page = await this.discoverPlayers({
      currentUid,
      searchTerm,
      pageSize: limitCount,
    });
    return page.players;
  }

  /**
   * Discovers ALL registered MONIX Chess players in `chess_profiles` with cursor pagination,
   * prefix search on usernameLower & displayNameLower, live online/offline status,
   * and exact friend relationship status.
   */
  async discoverPlayers(options: PlayerDirectoryOptions = {}): Promise<PlayerDirectoryPage> {
    if (!getChessFirebase().auth?.currentUser) {
      return { players: [], nextCursor: null, hasMore: false };
    }
    const currentUid = options.currentUid;
    const cleaned = (options.searchTerm ?? "").trim().toLowerCase();
    const pageSize = Math.min(Math.max(options.pageSize ?? 25, 1), 50);
    const sortBy = options.sortBy === "updatedAt" ? "updatedAt" : "rating";
    const profilesRef = collection(this.db, "chess_profiles");

    let docSnaps: QueryDocumentSnapshot<DocumentData>[] = [];
    let nextCursor: QueryDocumentSnapshot<DocumentData> | null = null;
    let hasMore = false;

    if (!cleaned) {
      const constraints = [
        orderBy(sortBy, "desc"),
        ...(options.cursor ? [startAfter(options.cursor)] : []),
        firestoreLimit(pageSize + 1),
      ];
      const snapshot = await getDocs(query(profilesRef, ...constraints));
      hasMore = snapshot.docs.length > pageSize;
      docSnaps = hasMore ? snapshot.docs.slice(0, pageSize) : snapshot.docs;
      nextCursor = hasMore && docSnaps.length > 0 ? docSnaps[docSnaps.length - 1] : null;
    } else {
      const usernameQ = query(
        profilesRef,
        where("usernameLower", ">=", cleaned),
        where("usernameLower", "<=", cleaned + "\uf8ff"),
        firestoreLimit(pageSize)
      );
      const displayQ = query(
        profilesRef,
        where("displayNameLower", ">=", cleaned),
        where("displayNameLower", "<=", cleaned + "\uf8ff"),
        firestoreLimit(pageSize)
      );
      const [uSnap, dSnap] = await Promise.all([getDocs(usernameQ), getDocs(displayQ)]);
      const seen = new Set<string>();
      for (const d of [...uSnap.docs, ...dSnap.docs]) {
        if (!seen.has(d.id)) {
          seen.add(d.id);
          docSnaps.push(d);
        }
      }
      docSnaps = docSnaps.slice(0, pageSize);
    }

    const filteredDocs = docSnaps.filter((d) => !currentUid || d.id !== currentUid);

    // Resolve friend relationship map for currentUid
    const relMap = new Map<string, { friendStatus: FriendRelationshipLabel; relationshipId?: string }>();
    if (options.friends || options.incomingRequests || options.outgoingRequests) {
      for (const f of options.friends ?? []) {
        relMap.set(f.uid, { friendStatus: "Already Friends", relationshipId: f.relationshipId });
      }
      for (const req of options.outgoingRequests ?? []) {
        if (!relMap.has(req.otherUser.uid)) {
          relMap.set(req.otherUser.uid, { friendStatus: "Request Sent", relationshipId: req.relationshipId });
        }
      }
      for (const req of options.incomingRequests ?? []) {
        if (!relMap.has(req.otherUser.uid)) {
          relMap.set(req.otherUser.uid, { friendStatus: "Request Received", relationshipId: req.relationshipId });
        }
      }
    } else if (currentUid && filteredDocs.length > 0) {
      const friendsRef = collection(this.db, "friends");
      const [snapA, snapB] = await Promise.all([
        getDocs(query(friendsRef, where("userAId", "==", currentUid), firestoreLimit(100))),
        getDocs(query(friendsRef, where("userBId", "==", currentUid), firestoreLimit(100))),
      ]);
      for (const rDoc of [...snapA.docs, ...snapB.docs]) {
        const rel = rDoc.data() as FriendRelationship;
        const otherUid = rel.userAId === currentUid ? rel.userBId : rel.userAId;
        if (rel.status === "accepted") {
          relMap.set(otherUid, { friendStatus: "Already Friends", relationshipId: rel.id });
        } else if (rel.status === "pending") {
          relMap.set(otherUid, {
            friendStatus: rel.requesterId === currentUid ? "Request Sent" : "Request Received",
            relationshipId: rel.id,
          });
        }
      }
    }

    // Resolve presence in parallel with graceful fallback to profile status
    const presenceResults = await Promise.allSettled(
      filteredDocs.map((d) => this.presenceEngine.getUserPresence(d.id))
    );

    const players: DiscoverablePlayer[] = filteredDocs.map((docSnap, idx) => {
      const data = docSnap.data();
      const base = mapFirestoreDocToPublicProfile(docSnap.id, data);
      const presOutcome = presenceResults[idx];
      const rtdbPres = presOutcome.status === "fulfilled" ? presOutcome.value : null;

      const docStatus = data.status as "online" | "offline" | "in_game" | "idle" | undefined;
      const recentlyActive = typeof data.updatedAt === "number" && Date.now() - data.updatedAt < 3 * 60 * 1000;
      const effectiveStatus: "online" | "offline" | "in_game" | "idle" =
        rtdbPres && rtdbPres.state !== "offline"
          ? rtdbPres.state
          : docStatus && docStatus !== "offline" && recentlyActive
          ? docStatus
          : "offline";

      const statusLabel: "Online" | "Offline" =
        effectiveStatus === "online" || effectiveStatus === "in_game" ? "Online" : "Offline";

      const relInfo = relMap.get(docSnap.id);

      return {
        ...base,
        onlineStatus: effectiveStatus,
        statusLabel,
        friendStatus: relInfo?.friendStatus ?? "Add Friend",
        relationshipId: relInfo?.relationshipId,
      };
    });

    if (cleaned) {
      players.sort((a, b) => b.rating - a.rating);
    }

    return {
      players,
      nextCursor,
      hasMore,
    };
  }

  /**
   * Retrieves a player's public profile safely without exposing email.
   */
  async getPlayerProfile(uid: string): Promise<PlayerPublicProfile | null> {
    const docRef = doc(this.db, "chess_profiles", uid);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;

    return mapFirestoreDocToPublicProfile(uid, snap.data());
  }

  /**
   * Sends a friend request.
   * Atomically validates that users are distinct and that no existing pending or accepted relationship exists.
   */
  async sendFriendRequest(requesterUid: string, addresseeUid: string): Promise<FriendRelationship> {
    if (!requesterUid || !addresseeUid) {
      throw new FriendSocialError("INVALID_PARAMETERS", "Both requester and addressee UIDs are required.");
    }

    if (requesterUid === addresseeUid) {
      throw new FriendSocialError("SELF_REQUEST_FORBIDDEN", "You cannot send a friend request to yourself.");
    }

    const relId = getRelationshipId(requesterUid, addresseeUid);
    const [userAId, userBId] = [requesterUid, addresseeUid].sort();
    const relDocRef = doc(this.db, "friends", relId);

    return await runTransaction(this.db, async (tx) => {
      const existingSnap = await tx.get(relDocRef);
      const now = Date.now();

      if (existingSnap.exists()) {
        const data = existingSnap.data() as FriendRelationship;
        if (data.status === "accepted") {
          throw new FriendSocialError("ALREADY_FRIENDS", "You are already friends with this player.");
        }
        if (data.status === "pending") {
          if (data.requesterId === requesterUid) {
            throw new FriendSocialError("DUPLICATE_REQUEST", "You already have a pending friend request to this player.");
          } else {
            // Mutual request: automatically accept!
            const accepted: FriendRelationship = {
              ...data,
              status: "accepted",
              updatedAt: now,
            };
            tx.set(relDocRef, accepted);
            return accepted;
          }
        }
      }

      const relationship: FriendRelationship = {
        id: relId,
        userAId,
        userBId,
        requesterId: requesterUid,
        addresseeId: addresseeUid,
        status: "pending",
        createdAt: now,
        updatedAt: now,
      };

      tx.set(relDocRef, relationship);
      return relationship;
    });
  }

  /**
   * Accepts a pending friend request.
   * Only the addressee can accept.
   */
  async acceptFriendRequest(currentUid: string, relationshipId: string): Promise<FriendRelationship> {
    const relDocRef = doc(this.db, "friends", relationshipId);

    return await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(relDocRef);
      if (!snap.exists()) {
        throw new FriendSocialError("RELATIONSHIP_NOT_FOUND", "Friend request not found.");
      }

      const data = snap.data() as FriendRelationship;
      if (data.addresseeId !== currentUid) {
        throw new FriendSocialError("UNAUTHORIZED_ACTION", "Only the recipient of a friend request can accept it.");
      }

      if (data.status !== "pending") {
        throw new FriendSocialError("INVALID_STATE", `Cannot accept request with status: ${data.status}`);
      }

      const updated: FriendRelationship = {
        ...data,
        status: "accepted",
        updatedAt: Date.now(),
      };

      tx.set(relDocRef, updated);
      return updated;
    });
  }

  /**
   * Rejects a pending friend request.
   * Only the addressee can reject.
   */
  async rejectFriendRequest(currentUid: string, relationshipId: string): Promise<FriendRelationship> {
    const relDocRef = doc(this.db, "friends", relationshipId);

    return await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(relDocRef);
      if (!snap.exists()) {
        throw new FriendSocialError("RELATIONSHIP_NOT_FOUND", "Friend request not found.");
      }

      const data = snap.data() as FriendRelationship;
      if (data.addresseeId !== currentUid) {
        throw new FriendSocialError("UNAUTHORIZED_ACTION", "Only the recipient of a friend request can reject it.");
      }

      if (data.status !== "pending") {
        throw new FriendSocialError("INVALID_STATE", `Cannot reject request with status: ${data.status}`);
      }

      const updated: FriendRelationship = {
        ...data,
        status: "declined",
        updatedAt: Date.now(),
      };

      tx.set(relDocRef, updated);
      return updated;
    });
  }

  /**
   * Cancels a pending friend request sent by the current user.
   * Only the requester can cancel.
   */
  async cancelFriendRequest(currentUid: string, relationshipId: string): Promise<FriendRelationship> {
    const relDocRef = doc(this.db, "friends", relationshipId);

    return await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(relDocRef);
      if (!snap.exists()) {
        throw new FriendSocialError("RELATIONSHIP_NOT_FOUND", "Friend request not found.");
      }

      const data = snap.data() as FriendRelationship;
      if (data.requesterId !== currentUid) {
        throw new FriendSocialError("UNAUTHORIZED_ACTION", "Only the sender of a friend request can cancel it.");
      }

      if (data.status !== "pending") {
        throw new FriendSocialError("INVALID_STATE", `Cannot cancel request with status: ${data.status}`);
      }

      const updated: FriendRelationship = {
        ...data,
        status: "cancelled",
        updatedAt: Date.now(),
      };

      tx.set(relDocRef, updated);
      return updated;
    });
  }

  /**
   * Removes an existing friendship.
   * Either participant can remove the friendship.
   */
  async removeFriend(currentUid: string, targetUid: string): Promise<void> {
    const relId = getRelationshipId(currentUid, targetUid);
    const relDocRef = doc(this.db, "friends", relId);

    await runTransaction(this.db, async (tx) => {
      const snap = await tx.get(relDocRef);
      if (!snap.exists()) return;

      const data = snap.data() as FriendRelationship;
      if (data.userAId !== currentUid && data.userBId !== currentUid) {
        throw new FriendSocialError("UNAUTHORIZED_ACTION", "You are not a participant in this friendship.");
      }

      tx.delete(relDocRef);
    });
  }

  /**
   * Realtime subscription for accepted friends with live RTDB presence.
   */
  subscribeFriends(currentUid: string, callback: (friends: FriendWithPresence[]) => void): () => void {
    if (!currentUid || !getChessFirebase().auth?.currentUser) {
      callback([]);
      return () => {};
    }
    const friendsRef = collection(this.db, "friends");

    // Bounded queries checking participation as either userA or userB
    const qA = query(
      friendsRef,
      where("userAId", "==", currentUid),
      where("status", "==", "accepted"),
      firestoreLimit(50)
    );
    const qB = query(
      friendsRef,
      where("userBId", "==", currentUid),
      where("status", "==", "accepted"),
      firestoreLimit(50)
    );

    const friendProfiles = new Map<string, { relId: string; profile: PlayerPublicProfile }>();
    const presenceUnsubs = new Map<string, () => void>();
    const presenceMap = new Map<string, UserPresenceSummary>();

    const emit = () => {
      const list: FriendWithPresence[] = [];
      for (const [uid, item] of friendProfiles.entries()) {
        const pres = presenceMap.get(uid) || {
          uid,
          state: "offline",
          lastSeen: Date.now(),
          activeMatchId: null,
          activeConnectionsCount: 0,
        };
        list.push({
          uid,
          relationshipId: item.relId,
          username: item.profile.username,
          displayName: item.profile.displayName,
          photoURL: item.profile.photoURL,
          rating: item.profile.rating,
          rank: item.profile.rank,
          presence: pres,
        });
      }
      callback(list);
    };

    const updateRelationships = async (rels: FriendRelationship[]) => {
      const activeFriendUids = new Set<string>();

      for (const rel of rels) {
        const otherUid = rel.userAId === currentUid ? rel.userBId : rel.userAId;
        activeFriendUids.add(otherUid);

        if (!friendProfiles.has(otherUid)) {
          const profile = await this.getPlayerProfile(otherUid);
          if (profile) {
            friendProfiles.set(otherUid, { relId: rel.id, profile });

            // Subscribe to RTDB presence for this friend
            if (!presenceUnsubs.has(otherUid)) {
              const un = this.presenceEngine.subscribeUserPresence(otherUid, (pres) => {
                presenceMap.set(otherUid, pres);
                emit();
              });
              presenceUnsubs.set(otherUid, un);
            }
          }
        }
      }

      // Cleanup removed friends
      for (const uid of Array.from(friendProfiles.keys())) {
        if (!activeFriendUids.has(uid)) {
          friendProfiles.delete(uid);
          presenceMap.delete(uid);
          const un = presenceUnsubs.get(uid);
          if (un) {
            un();
            presenceUnsubs.delete(uid);
          }
        }
      }

      emit();
    };

    let relsA: FriendRelationship[] = [];
    let relsB: FriendRelationship[] = [];

    const unsubA = onSnapshot(
      qA,
      (snap) => {
        relsA = snap.docs.map((d) => d.data() as FriendRelationship);
        void updateRelationships([...relsA, ...relsB]);
      },
      (err) => {
        console.warn("[FriendService] subscribeFriends(A) warning:", err.message);
      }
    );

    const unsubB = onSnapshot(
      qB,
      (snap) => {
        relsB = snap.docs.map((d) => d.data() as FriendRelationship);
        void updateRelationships([...relsA, ...relsB]);
      },
      (err) => {
        console.warn("[FriendService] subscribeFriends(B) warning:", err.message);
      }
    );

    return () => {
      unsubA();
      unsubB();
      for (const un of presenceUnsubs.values()) {
        un();
      }
      presenceUnsubs.clear();
      friendProfiles.clear();
      presenceMap.clear();
    };
  }

  /**
   * Realtime subscription for incoming and outgoing pending friend requests.
   */
  subscribeRequests(
    currentUid: string,
    callback: (requests: { incoming: FriendRequestItem[]; outgoing: FriendRequestItem[] }) => void
  ): () => void {
    if (!currentUid || !getChessFirebase().auth?.currentUser) {
      callback({ incoming: [], outgoing: [] });
      return () => {};
    }
    const friendsRef = collection(this.db, "friends");

    const incomingQ = query(
      friendsRef,
      where("addresseeId", "==", currentUid),
      where("status", "==", "pending"),
      firestoreLimit(25)
    );
    const outgoingQ = query(
      friendsRef,
      where("requesterId", "==", currentUid),
      where("status", "==", "pending"),
      firestoreLimit(25)
    );

    let incomingRels: FriendRelationship[] = [];
    let outgoingRels: FriendRelationship[] = [];

    const emit = async () => {
      const incoming: FriendRequestItem[] = [];
      const outgoing: FriendRequestItem[] = [];

      for (const rel of incomingRels) {
        const otherUser = await this.getPlayerProfile(rel.requesterId);
        if (otherUser) {
          incoming.push({
            relationshipId: rel.id,
            otherUser,
            direction: "incoming",
            createdAt: rel.createdAt,
          });
        }
      }

      for (const rel of outgoingRels) {
        const otherUser = await this.getPlayerProfile(rel.addresseeId);
        if (otherUser) {
          outgoing.push({
            relationshipId: rel.id,
            otherUser,
            direction: "outgoing",
            createdAt: rel.createdAt,
          });
        }
      }

      callback({ incoming, outgoing });
    };

    const unsubIn = onSnapshot(
      incomingQ,
      (snap) => {
        incomingRels = snap.docs.map((d) => d.data() as FriendRelationship);
        void emit();
      },
      (err) => {
        console.warn("[FriendService] subscribeRequests(in) warning:", err.message);
      }
    );

    const unsubOut = onSnapshot(
      outgoingQ,
      (snap) => {
        outgoingRels = snap.docs.map((d) => d.data() as FriendRelationship);
        void emit();
      },
      (err) => {
        console.warn("[FriendService] subscribeRequests(out) warning:", err.message);
      }
    );

    return () => {
      unsubIn();
      unsubOut();
    };
  }
}

/**
 * In-Memory Friend & Social Service
 * Provides full ACID transactional test environment and offline fallback.
 */
export class InMemoryFriendService implements ChessFriendService {
  private users = new Map<string, PlayerPublicProfile>();
  private relationships = new Map<string, FriendRelationship>();
  private friendSubscribers = new Map<string, Set<(friends: FriendWithPresence[]) => void>>();
  private requestSubscribers = new Map<
    string,
    Set<(reqs: { incoming: FriendRequestItem[]; outgoing: FriendRequestItem[] }) => void>
  >();

  constructor(private presenceEngine: ChessPresenceEngine = getChessPresenceEngine()) {}

  addUser(profile: PlayerPublicProfile): void {
    this.users.set(profile.uid, profile);
  }

  async searchPlayers(
    searchTerm: string,
    currentUid?: string,
    limitCount: number = 25
  ): Promise<PlayerPublicProfile[]> {
    const page = await this.discoverPlayers({
      currentUid,
      searchTerm,
      pageSize: limitCount,
    });
    return page.players;
  }

  async discoverPlayers(options: PlayerDirectoryOptions = {}): Promise<PlayerDirectoryPage> {
    const currentUid = options.currentUid;
    const cleaned = (options.searchTerm ?? "").trim().toLowerCase();
    const pageSize = Math.min(Math.max(options.pageSize ?? 25, 1), 50);
    const sortBy = options.sortBy === "updatedAt" ? "updatedAt" : "rating";
    const offset = typeof options.cursor === "number" ? options.cursor : 0;

    let candidates = Array.from(this.users.values()).filter(
      (u) => !currentUid || u.uid !== currentUid
    );

    if (cleaned) {
      candidates = candidates.filter(
        (u) =>
          u.username.toLowerCase().includes(cleaned) ||
          u.displayName.toLowerCase().includes(cleaned)
      );
    }

    candidates.sort((a, b) =>
      sortBy === "updatedAt" ? b.updatedAt - a.updatedAt : b.rating - a.rating
    );

    const sliced = candidates.slice(offset, offset + pageSize);
    const hasMore = offset + pageSize < candidates.length;
    const nextCursor = hasMore ? offset + pageSize : null;

    const players: DiscoverablePlayer[] = await Promise.all(
      sliced.map(async (u) => {
        const pres = await this.presenceEngine.getUserPresence(u.uid);
        const statusLabel: "Online" | "Offline" =
          pres.state === "online" || pres.state === "in_game" ? "Online" : "Offline";

        let friendStatus: FriendRelationshipLabel = "Add Friend";
        let relationshipId: string | undefined;

        if (currentUid) {
          const relId = getRelationshipId(currentUid, u.uid);
          const rel = this.relationships.get(relId);
          if (rel) {
            if (rel.status === "accepted") {
              friendStatus = "Already Friends";
              relationshipId = rel.id;
            } else if (rel.status === "pending") {
              friendStatus = rel.requesterId === currentUid ? "Request Sent" : "Request Received";
              relationshipId = rel.id;
            }
          }
        }

        return {
          ...u,
          onlineStatus: pres.state,
          statusLabel,
          friendStatus,
          relationshipId,
        };
      })
    );

    return {
      players,
      nextCursor,
      hasMore,
    };
  }

  async getPlayerProfile(uid: string): Promise<PlayerPublicProfile | null> {
    const u = this.users.get(uid);
    return u ? { ...u } : null;
  }

  async sendFriendRequest(requesterUid: string, addresseeUid: string): Promise<FriendRelationship> {
    if (!requesterUid || !addresseeUid) {
      throw new FriendSocialError("INVALID_PARAMETERS", "Both requester and addressee UIDs are required.");
    }

    if (requesterUid === addresseeUid) {
      throw new FriendSocialError("SELF_REQUEST_FORBIDDEN", "You cannot send a friend request to yourself.");
    }

    const relId = getRelationshipId(requesterUid, addresseeUid);
    const [userAId, userBId] = [requesterUid, addresseeUid].sort();
    const existing = this.relationships.get(relId);
    const now = Date.now();

    if (existing) {
      if (existing.status === "accepted") {
        throw new FriendSocialError("ALREADY_FRIENDS", "You are already friends with this player.");
      }
      if (existing.status === "pending") {
        if (existing.requesterId === requesterUid) {
          throw new FriendSocialError("DUPLICATE_REQUEST", "You already have a pending friend request to this player.");
        } else {
          // Mutual: auto-accept
          existing.status = "accepted";
          existing.updatedAt = now;
          this.notifySubscribers(userAId);
          this.notifySubscribers(userBId);
          return { ...existing };
        }
      }
    }

    const relationship: FriendRelationship = {
      id: relId,
      userAId,
      userBId,
      requesterId: requesterUid,
      addresseeId: addresseeUid,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };

    this.relationships.set(relId, relationship);
    this.notifySubscribers(userAId);
    this.notifySubscribers(userBId);
    return { ...relationship };
  }

  async acceptFriendRequest(currentUid: string, relationshipId: string): Promise<FriendRelationship> {
    const rel = this.relationships.get(relationshipId);
    if (!rel) {
      throw new FriendSocialError("RELATIONSHIP_NOT_FOUND", "Friend request not found.");
    }

    if (rel.addresseeId !== currentUid) {
      throw new FriendSocialError("UNAUTHORIZED_ACTION", "Only the recipient of a friend request can accept it.");
    }

    if (rel.status !== "pending") {
      throw new FriendSocialError("INVALID_STATE", `Cannot accept request with status: ${rel.status}`);
    }

    rel.status = "accepted";
    rel.updatedAt = Date.now();

    this.notifySubscribers(rel.userAId);
    this.notifySubscribers(rel.userBId);
    return { ...rel };
  }

  async rejectFriendRequest(currentUid: string, relationshipId: string): Promise<FriendRelationship> {
    const rel = this.relationships.get(relationshipId);
    if (!rel) {
      throw new FriendSocialError("RELATIONSHIP_NOT_FOUND", "Friend request not found.");
    }

    if (rel.addresseeId !== currentUid) {
      throw new FriendSocialError("UNAUTHORIZED_ACTION", "Only the recipient of a friend request can reject it.");
    }

    rel.status = "declined";
    rel.updatedAt = Date.now();

    this.notifySubscribers(rel.userAId);
    this.notifySubscribers(rel.userBId);
    return { ...rel };
  }

  async cancelFriendRequest(currentUid: string, relationshipId: string): Promise<FriendRelationship> {
    const rel = this.relationships.get(relationshipId);
    if (!rel) {
      throw new FriendSocialError("RELATIONSHIP_NOT_FOUND", "Friend request not found.");
    }

    if (rel.requesterId !== currentUid) {
      throw new FriendSocialError("UNAUTHORIZED_ACTION", "Only the sender of a friend request can cancel it.");
    }

    rel.status = "cancelled";
    rel.updatedAt = Date.now();

    this.notifySubscribers(rel.userAId);
    this.notifySubscribers(rel.userBId);
    return { ...rel };
  }

  async removeFriend(currentUid: string, targetUid: string): Promise<void> {
    const relId = getRelationshipId(currentUid, targetUid);
    const rel = this.relationships.get(relId);
    if (!rel) return;

    if (rel.userAId !== currentUid && rel.userBId !== currentUid) {
      throw new FriendSocialError("UNAUTHORIZED_ACTION", "You are not a participant in this friendship.");
    }

    this.relationships.delete(relId);
    this.notifySubscribers(rel.userAId);
    this.notifySubscribers(rel.userBId);
  }

  subscribeFriends(currentUid: string, callback: (friends: FriendWithPresence[]) => void): () => void {
    if (!this.friendSubscribers.has(currentUid)) {
      this.friendSubscribers.set(currentUid, new Set());
    }
    this.friendSubscribers.get(currentUid)!.add(callback);

    const presenceUnsubs = new Map<string, () => void>();

    const runEmit = async () => {
      const friends: FriendWithPresence[] = [];

      for (const rel of this.relationships.values()) {
        if (rel.status === "accepted" && (rel.userAId === currentUid || rel.userBId === currentUid)) {
          const otherUid = rel.userAId === currentUid ? rel.userBId : rel.userAId;
          const otherUser = this.users.get(otherUid);
          if (otherUser) {
            const pres = await this.presenceEngine.getUserPresence(otherUid);
            friends.push({
              uid: otherUid,
              relationshipId: rel.id,
              username: otherUser.username,
              displayName: otherUser.displayName,
              photoURL: otherUser.photoURL,
              rating: otherUser.rating,
              presence: pres,
            });

            // Listen to presence updates
            if (!presenceUnsubs.has(otherUid)) {
              const un = this.presenceEngine.subscribeUserPresence(otherUid, () => {
                void runEmit();
              });
              presenceUnsubs.set(otherUid, un);
            }
          }
        }
      }

      callback(friends);
    };

    void runEmit();

    return () => {
      const subs = this.friendSubscribers.get(currentUid);
      if (subs) {
        subs.delete(callback);
        if (subs.size === 0) this.friendSubscribers.delete(currentUid);
      }
      for (const un of presenceUnsubs.values()) {
        un();
      }
      presenceUnsubs.clear();
    };
  }

  subscribeRequests(
    currentUid: string,
    callback: (requests: { incoming: FriendRequestItem[]; outgoing: FriendRequestItem[] }) => void
  ): () => void {
    if (!this.requestSubscribers.has(currentUid)) {
      this.requestSubscribers.set(currentUid, new Set());
    }
    this.requestSubscribers.get(currentUid)!.add(callback);

    const runEmit = () => {
      const incoming: FriendRequestItem[] = [];
      const outgoing: FriendRequestItem[] = [];

      for (const rel of this.relationships.values()) {
        if (rel.status === "pending") {
          if (rel.addresseeId === currentUid) {
            const otherUser = this.users.get(rel.requesterId);
            if (otherUser) {
              incoming.push({
                relationshipId: rel.id,
                otherUser: { ...otherUser },
                direction: "incoming",
                createdAt: rel.createdAt,
              });
            }
          } else if (rel.requesterId === currentUid) {
            const otherUser = this.users.get(rel.addresseeId);
            if (otherUser) {
              outgoing.push({
                relationshipId: rel.id,
                otherUser: { ...otherUser },
                direction: "outgoing",
                createdAt: rel.createdAt,
              });
            }
          }
        }
      }

      callback({ incoming, outgoing });
    };

    runEmit();

    return () => {
      const subs = this.requestSubscribers.get(currentUid);
      if (subs) {
        subs.delete(callback);
        if (subs.size === 0) this.requestSubscribers.delete(currentUid);
      }
    };
  }

  private async buildFriendsSnapshot(currentUid: string): Promise<FriendWithPresence[]> {
    const friends: FriendWithPresence[] = [];
    for (const rel of this.relationships.values()) {
      if (rel.status === "accepted" && (rel.userAId === currentUid || rel.userBId === currentUid)) {
        const otherUid = rel.userAId === currentUid ? rel.userBId : rel.userAId;
        const otherUser = this.users.get(otherUid);
        if (otherUser) {
          const pres = await this.presenceEngine.getUserPresence(otherUid);
          friends.push({
            uid: otherUid,
            relationshipId: rel.id,
            username: otherUser.username,
            displayName: otherUser.displayName,
            photoURL: otherUser.photoURL,
            rating: otherUser.rating,
            rank: otherUser.rank,
            presence: pres,
          });
        }
      }
    }
    return friends;
  }

  private buildRequestsSnapshot(currentUid: string): {
    incoming: FriendRequestItem[];
    outgoing: FriendRequestItem[];
  } {
    const incoming: FriendRequestItem[] = [];
    const outgoing: FriendRequestItem[] = [];

    for (const rel of this.relationships.values()) {
      if (rel.status === "pending") {
        if (rel.addresseeId === currentUid) {
          const otherUser = this.users.get(rel.requesterId);
          if (otherUser) {
            incoming.push({
              relationshipId: rel.id,
              otherUser: { ...otherUser },
              direction: "incoming",
              createdAt: rel.createdAt,
            });
          }
        } else if (rel.requesterId === currentUid) {
          const otherUser = this.users.get(rel.addresseeId);
          if (otherUser) {
            outgoing.push({
              relationshipId: rel.id,
              otherUser: { ...otherUser },
              direction: "outgoing",
              createdAt: rel.createdAt,
            });
          }
        }
      }
    }

    return { incoming, outgoing };
  }

  private notifySubscribers(uid: string): void {
    const friendSubs = this.friendSubscribers.get(uid);
    if (friendSubs && friendSubs.size > 0) {
      void this.buildFriendsSnapshot(uid).then((friends) => {
        for (const cb of friendSubs) {
          cb(friends);
        }
      });
    }

    const reqSubs = this.requestSubscribers.get(uid);
    if (reqSubs && reqSubs.size > 0) {
      const snapshot = this.buildRequestsSnapshot(uid);
      for (const cb of reqSubs) {
        cb(snapshot);
      }
    }
  }
}

// Global default service
let defaultFirestoreFriendService: FirestoreFriendService | null = null;
let defaultInMemoryFriendService: InMemoryFriendService | null = null;
let friendServiceOverride: ChessFriendService | null = null;

export function getChessFriendService(): ChessFriendService {
  if (friendServiceOverride) return friendServiceOverride;

  const fb = getChessFirebase();
  const isAuthed = Boolean(fb.isConfigured && fb.db && fb.auth?.currentUser);
  if (isAuthed && fb.db) {
    if (!defaultFirestoreFriendService) {
      defaultFirestoreFriendService = new FirestoreFriendService(fb.db);
    }
    return defaultFirestoreFriendService;
  }

  if (!defaultInMemoryFriendService) {
    defaultInMemoryFriendService = new InMemoryFriendService();
  }
  return defaultInMemoryFriendService;
}

export function setChessFriendService(service: ChessFriendService): void {
  friendServiceOverride = service;
}
