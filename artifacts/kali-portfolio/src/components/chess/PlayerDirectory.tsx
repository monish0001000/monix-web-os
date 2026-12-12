import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Search,
  UserPlus,
  UserCheck,
  Clock,
  Check,
  X,
  Swords,
  RefreshCw,
  Users,
  AlertCircle,
} from "lucide-react";
import {
  getChessFriendService,
  getChessPresenceService,
  type FriendPresence,
  type FriendRequestItem,
  type PlayerPublicProfile,
} from "@/lib/chess";
import { useChessAuth } from "@/lib/chess/auth/useChessAuth";
import { computePlayerRank } from "@/lib/chess/auth/types";
import { useChessTheme } from "./chessTheme";

interface PlayerDirectoryProps {
  myUserId: string;
  onChallengePlayer?: (friend: FriendPresence) => void;
  compact?: boolean;
}

type RelationshipLabel =
  | "Already Friends"
  | "Request Sent"
  | "Request Received"
  | "Add Friend";

export default function PlayerDirectory({
  myUserId,
  onChallengePlayer,
  compact = false,
}: PlayerDirectoryProps) {
  const { palette } = useChessTheme();
  const { authState, error: authError, signIn } = useChessAuth();
  const friendService = useMemo(() => getChessFriendService(), [authState]);
  const presenceService = useMemo(() => getChessPresenceService(), []);

  const [players, setPlayers] = useState<
    Array<PlayerPublicProfile & { onlineStatus?: string; statusLabel?: string }>
  >([]);
  const [friends, setFriends] = useState<FriendPresence[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const showFeedback = useCallback((text: string, type: "success" | "error" = "success") => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 3500);
  }, []);

  // Load all registered players from Firestore `chess_profiles` collection (or fallback to searchPlayers)
  const loadAllPlayers = useCallback(async () => {
    if (authState !== "authenticated") {
      setPlayers([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const anyService = friendService as unknown as {
        discoverPlayers?: (opts: {
          currentUid?: string;
          searchTerm?: string;
          pageSize?: number;
          friends?: FriendPresence[];
          incomingRequests?: FriendRequestItem[];
          outgoingRequests?: FriendRequestItem[];
        }) => Promise<{ players: PlayerPublicProfile[] }>;
      };

      if (typeof anyService.discoverPlayers === "function") {
        const res = await anyService.discoverPlayers({
          currentUid: myUserId,
          searchTerm: "",
          pageSize: 50,
          friends,
          incomingRequests,
          outgoingRequests,
        });
        setPlayers(res.players.filter((p) => p.uid !== myUserId));
      } else {
        const fallback = await friendService.searchPlayers("", myUserId, 50);
        setPlayers(fallback.filter((p) => p.uid !== myUserId));
      }
    } catch (err) {
      console.error("[PlayerDirectory] Failed to load players:", err);
    } finally {
      setIsLoading(false);
    }
  }, [friendService, myUserId, authState]);

  useEffect(() => {
    loadAllPlayers();
  }, [loadAllPlayers]);

  // Subscribe to friends & presence
  useEffect(() => {
    if (authState !== "authenticated") {
      setFriends([]);
      return;
    }
    presenceService.setActiveUser?.(myUserId);
    const unsub = presenceService.subscribeFriends((updated) => {
      setFriends(updated);
    });
    return unsub;
  }, [presenceService, myUserId, authState]);

  // Subscribe to friend requests
  useEffect(() => {
    if (authState !== "authenticated" || !myUserId) {
      setIncomingRequests([]);
      setOutgoingRequests([]);
      return;
    }
    const unsub = friendService.subscribeRequests(myUserId, (reqs) => {
      setIncomingRequests(reqs.incoming);
      setOutgoingRequests(reqs.outgoing);
    });
    return unsub;
  }, [friendService, myUserId, authState]);

  const getRelationshipStatus = useCallback(
    (uid: string): { label: RelationshipLabel; reqItem?: FriendRequestItem } => {
      if (friends.some((f) => f.id === uid)) {
        return { label: "Already Friends" };
      }
      const outReq = outgoingRequests.find((r) => r.otherUser.uid === uid);
      if (outReq) {
        return { label: "Request Sent", reqItem: outReq };
      }
      const inReq = incomingRequests.find((r) => r.otherUser.uid === uid);
      if (inReq) {
        return { label: "Request Received", reqItem: inReq };
      }
      return { label: "Add Friend" };
    },
    [friends, outgoingRequests, incomingRequests]
  );

  const isPlayerOnline = useCallback(
    (player: PlayerPublicProfile & { onlineStatus?: string; statusLabel?: string }): boolean => {
      if (player.onlineStatus === "online" || player.onlineStatus === "in_game") {
        return true;
      }
      if (player.statusLabel === "Online") return true;
      const f = friends.find((fr) => fr.id === player.uid);
      return f ? f.status === "online" || f.status === "in-game" : false;
    },
    [friends]
  );

  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) =>
        p.username.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q) ||
        (p.rank || "").toLowerCase().includes(q)
    );
  }, [players, searchQuery]);

  const handleSendRequest = async (target: PlayerPublicProfile) => {
    setBusyUid(target.uid);
    try {
      await friendService.sendFriendRequest(myUserId, target.uid);
      showFeedback(`Friend request sent to @${target.username}`);
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : "Could not send request", "error");
    } finally {
      setBusyUid(null);
    }
  };

  const handleAcceptRequest = async (reqItem: FriendRequestItem) => {
    setBusyUid(reqItem.otherUser.uid);
    try {
      await friendService.acceptFriendRequest(myUserId, reqItem.relationshipId);
      showFeedback(`You are now friends with @${reqItem.otherUser.username}`);
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : "Could not accept request", "error");
    } finally {
      setBusyUid(null);
    }
  };

  const handleCancelRequest = async (reqItem: FriendRequestItem) => {
    setBusyUid(reqItem.otherUser.uid);
    try {
      await friendService.cancelFriendRequest(myUserId, reqItem.relationshipId);
      showFeedback(`Cancelled request to @${reqItem.otherUser.username}`);
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : "Could not cancel request", "error");
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Search + Refresh Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: palette.textMuted }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search registered players by name, @username, or rank..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs focus:outline-none transition-colors"
            style={{
              background: palette.surfaceAlt,
              borderColor: palette.surfaceBorder,
              color: palette.textPrimary,
            }}
          />
        </div>
        <button
          onClick={loadAllPlayers}
          disabled={isLoading}
          className="p-2 rounded-xl border transition-colors hover:opacity-80 disabled:opacity-50"
          style={{
            background: palette.surfaceAlt,
            borderColor: palette.surfaceBorder,
            color: palette.textSecondary,
          }}
          title="Refresh player directory"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {feedback && (
        <div
          className="px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2"
          style={{
            background: feedback.type === "success" ? palette.accentBg : palette.dangerBg,
            borderColor: feedback.type === "success" ? palette.accentBorder : `${palette.danger}40`,
            color: feedback.type === "success" ? palette.accentText : palette.danger,
          }}
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Directory List */}
      {authState !== "authenticated" ? (
        <div
          className="py-8 px-4 text-center rounded-xl border text-xs space-y-3"
          style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textMuted }}
        >
          <Users className="w-7 h-7 mx-auto opacity-50" />
          <div className="font-semibold" style={{ color: palette.textPrimary }}>
            Sign in with Google to view registered players
          </div>
          <p className="max-w-md mx-auto">
            Player profiles and online discovery require an active Google session.
          </p>
          {authState === "error" && authError && (
            <p className="text-[11px] font-medium" style={{ color: palette.danger }}>
              {authError.code === "auth/operation-not-allowed"
                ? "Google Sign-In is disabled in Firebase Console (Authentication → Sign-in method → Google)."
                : authError.message}
            </p>
          )}
          <button
            onClick={signIn}
            disabled={authState === "authenticating"}
            className="px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-60"
            style={{ background: palette.accent }}
          >
            {authState === "authenticating" ? "Signing in..." : "Sign in with Google"}
          </button>
        </div>
      ) : isLoading ? (
        <div className="py-10 text-center text-xs" style={{ color: palette.textMuted }}>
          Loading registered players...
        </div>
      ) : filteredPlayers.length === 0 ? (
        <div
          className="py-10 text-center rounded-xl border text-xs space-y-2"
          style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textMuted }}
        >
          <Users className="w-7 h-7 mx-auto opacity-40" />
          <div>
            {searchQuery
              ? `No registered players matching "${searchQuery}"`
              : "No other registered players found yet."}
          </div>
        </div>
      ) : (
        <div className={`grid gap-2.5 ${compact ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"}`}>
          {filteredPlayers.map((player) => {
            const rel = getRelationshipStatus(player.uid);
            const online = isPlayerOnline(player);
            const rankInfo = computePlayerRank(player.rating);
            const isBusy = busyUid === player.uid;

            return (
              <div
                key={player.uid}
                className="p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all"
                style={{
                  background: palette.surface,
                  borderColor: palette.surfaceBorder,
                }}
              >
                {/* Avatar & Identity */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <img
                      src={player.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${player.uid}`}
                      alt={player.displayName}
                      className="w-10 h-10 rounded-full border object-cover"
                      style={{ borderColor: palette.surfaceBorder }}
                    />
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 ${
                        online ? "bg-emerald-500" : "bg-slate-400"
                      }`}
                      style={{ borderColor: palette.surface }}
                      title={online ? "Online" : "Offline"}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-bold truncate" style={{ color: palette.textPrimary }}>
                        {player.displayName}
                      </span>
                      <span className="text-xs truncate" style={{ color: palette.textMuted }}>
                        @{player.username}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 mt-0.5 flex-wrap text-[11px]">
                      <span className="font-bold tabular-nums" style={{ color: palette.accentText }}>
                        {player.epa ?? 0} EPA · {player.rating} Elo
                      </span>
                      <span style={{ color: rankInfo.tierColor }} className="font-semibold">
                        {player.rank || rankInfo.rank}
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold ${
                          online
                            ? "bg-emerald-500/15 text-emerald-600"
                            : "bg-slate-500/15 text-slate-500"
                        }`}
                      >
                        {online ? "Online" : "Offline"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Relationship / Action */}
                <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto justify-end flex-wrap">
                  {rel.label === "Already Friends" && (
                    <span
                      className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold"
                      style={{ background: palette.accentBg, color: palette.accentText }}
                    >
                      <UserCheck className="w-3 h-3" />
                      Already Friends
                    </span>
                  )}

                  {rel.label === "Request Sent" && rel.reqItem && (
                    <button
                      onClick={() => handleCancelRequest(rel.reqItem!)}
                      disabled={isBusy}
                      className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 hover:opacity-80 disabled:opacity-50"
                      style={{
                        background: palette.warningBg,
                        borderColor: `${palette.warning}40`,
                        color: palette.warning,
                      }}
                      title="Click to cancel outgoing request"
                    >
                      <Clock className="w-3 h-3" />
                      <span>Request Sent</span>
                      <X className="w-3 h-3 ml-0.5" />
                    </button>
                  )}

                  {rel.label === "Request Received" && rel.reqItem && (
                    <button
                      onClick={() => handleAcceptRequest(rel.reqItem!)}
                      disabled={isBusy}
                      className="px-2.5 py-1.5 rounded-lg text-white text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                      style={{ background: palette.accent }}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Request Received • Accept</span>
                    </button>
                  )}

                  {rel.label === "Add Friend" && (
                    <button
                      onClick={() => handleSendRequest(player)}
                      disabled={isBusy}
                      className="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors hover:opacity-90 disabled:opacity-50"
                      style={{
                        background: palette.accentBg,
                        borderColor: palette.accentBorder,
                        color: palette.accentText,
                      }}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{isBusy ? "Sending..." : "Add Friend"}</span>
                    </button>
                  )}

                  {onChallengePlayer && (
                    <button
                      onClick={() =>
                        onChallengePlayer({
                          id: player.uid,
                          name: player.displayName,
                          avatar: player.photoURL || undefined,
                          rating: player.rating,
                          status: online ? "online" : "offline",
                          lastSeen: Date.now(),
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg text-white text-xs font-bold flex items-center gap-1 shadow-xs"
                      style={{ background: palette.accent }}
                      title={`Challenge ${player.displayName} to a match`}
                    >
                      <Swords className="w-3.5 h-3.5" />
                      <span>Challenge</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
