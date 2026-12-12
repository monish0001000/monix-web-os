/**
 * MONIX GRANDMASTER CHESS — WORKSTREAM B: FRIENDS & SOCIAL TYPES
 * Authoritative types for Friend Relationships, Presence, Player Discovery, and Social Notifications.
 */

export type FriendRelationshipStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export interface FriendRelationship {
  /** Composite key: `${min(userAId, userBId)}_${max(userAId, userBId)}` */
  id: string;
  userAId: string;
  userBId: string;
  requesterId: string;
  addresseeId: string;
  status: FriendRelationshipStatus;
  createdAt: number;
  updatedAt: number;
}

export interface PlayerPublicProfile {
  uid: string;
  username: string;
  displayName: string;
  photoURL: string | null;
  rating: number;
  epa?: number;
  rank?: string;
  title?: string | null;
  bio?: string;
  createdAt: number;
  updatedAt: number;
  stats?: {
    wins: number;
    losses: number;
    draws: number;
    totalGames: number;
    winRate: number;
    currentWinStreak?: number;
    bestWinStreak?: number;
  };
}

export type RealtimePresenceState = 'online' | 'in_game' | 'offline';

export interface TabConnectionData {
  state: 'online' | 'in_game';
  updatedAt: number | object;
  platform?: string;
  tabId: string;
  activeMatchId?: string | null;
}

export interface UserPresenceSummary {
  uid: string;
  state: RealtimePresenceState;
  lastSeen: number;
  activeMatchId: string | null;
  activeConnectionsCount: number;
}

export interface FriendWithPresence {
  uid: string;
  relationshipId: string;
  username: string;
  displayName: string;
  photoURL: string | null;
  rating: number;
  epa?: number;
  rank?: string;
  presence: UserPresenceSummary;
}

export interface FriendRequestItem {
  relationshipId: string;
  otherUser: PlayerPublicProfile;
  direction: 'incoming' | 'outgoing';
  createdAt: number;
}

export type FriendRelationshipLabel =
  | 'Already Friends'
  | 'Request Sent'
  | 'Request Received'
  | 'Add Friend';

export interface DiscoverablePlayer extends PlayerPublicProfile {
  onlineStatus: 'online' | 'offline' | 'in_game' | 'idle';
  statusLabel: 'Online' | 'Offline';
  friendStatus: FriendRelationshipLabel;
  relationshipId?: string;
}

export interface PlayerDirectoryOptions {
  currentUid?: string;
  searchTerm?: string;
  pageSize?: number;
  cursor?: unknown;
  sortBy?: 'rating' | 'updatedAt';
  friends?: Array<{ uid: string; relationshipId?: string }>;
  incomingRequests?: Array<{ relationshipId: string; otherUser: { uid: string } }>;
  outgoingRequests?: Array<{ relationshipId: string; otherUser: { uid: string } }>;
}

export interface PlayerDirectoryPage {
  players: DiscoverablePlayer[];
  nextCursor: unknown | null;
  hasMore: boolean;
}

export interface ChallengeNotification {
  id: string;
  challengerUid: string;
  challengerName: string;
  challengerRating: number;
  challengerAvatar?: string;
  timeControl: '30s' | '1m' | '3m' | '5m' | '10m' | '15m' | '30m';
  createdAt: number;
  expiresAt: number;
}

export type ChallengeNotificationEventType =
  | 'challenge_received'
  | 'challenge_accepted'
  | 'challenge_declined'
  | 'challenge_cancelled'
  | 'challenge_expired';

export interface ChallengeNotificationEvent {
  type: ChallengeNotificationEventType;
  challenge: ChallengeNotification;
}

/** Helper to generate authoritative composite ID for two UIDs */
export function getRelationshipId(uid1: string, uid2: string): string {
  const [a, b] = [uid1, uid2].sort();
  return `${a}_${b}`;
}
