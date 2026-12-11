import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Users,
  UserPlus,
  UserCheck,
  Search,
  Swords,
  Trash2,
  Check,
  X,
  Clock,
  Circle,
  AlertCircle,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import {
  FriendWithPresence,
  FriendRequestItem,
  PlayerPublicProfile,
  ChallengeNotification,
} from "../../lib/chess/friendTypes";
import {
  ChessFriendService,
  getChessFriendService,
} from "../../lib/chess/friendService";
import {
  ChessPresenceEngine,
  getChessPresenceEngine,
} from "../../lib/chess/realtimePresence";

interface SocialFriendsPanelProps {
  currentUid: string;
  currentUsername: string;
  onInitiateChallenge?: (targetUid: string, targetName: string, timeControl: "10m" | "15m" | "30m") => void;
  onClose?: () => void;
  isOpen: boolean;
}

type TabType = "friends" | "incoming" | "outgoing" | "search";

export default function SocialFriendsPanel({
  currentUid,
  currentUsername,
  onInitiateChallenge,
  onClose,
  isOpen,
}: SocialFriendsPanelProps) {
  const [tab, setTab] = useState<TabType>("friends");
  const [friends, setFriends] = useState<FriendWithPresence[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PlayerPublicProfile[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Selected friend for Challenge modal
  const [selectedFriendForChallenge, setSelectedFriendForChallenge] = useState<FriendWithPresence | null>(null);
  const [challengeTimeControl, setChallengeTimeControl] = useState<"10m" | "15m" | "30m">("10m");

  const friendService: ChessFriendService = useMemo(() => getChessFriendService(), []);
  const presenceEngine: ChessPresenceEngine = useMemo(() => getChessPresenceEngine(), []);

  // Show temporary feedback toast
  const showFeedback = useCallback((text: string, type: "success" | "error" = "success") => {
    setFeedbackMsg({ text, type });
    const timer = setTimeout(() => setFeedbackMsg(null), 3000);
    return () => clearTimeout(timer);
  }, []);

  // Subscribe to live Friends and Requests
  useEffect(() => {
    if (!currentUid || !isOpen) return;

    // 1. Start personal connection presence
    void presenceEngine.start(currentUid);

    // 2. Subscribe to accepted friends & real-time presence
    const unsubFriends = friendService.subscribeFriends(currentUid, (updatedFriends) => {
      setFriends(updatedFriends);
    });

    // 3. Subscribe to incoming/outgoing friend requests
    const unsubRequests = friendService.subscribeRequests(currentUid, (reqs) => {
      setIncomingRequests(reqs.incoming);
      setOutgoingRequests(reqs.outgoing);
    });

    return () => {
      unsubFriends();
      unsubRequests();
    };
  }, [currentUid, isOpen, friendService, presenceEngine]);

  // Debounced search for players
  useEffect(() => {
    if (tab !== "search" || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    const delayTimer = setTimeout(async () => {
      try {
        const results = await friendService.searchPlayers(searchQuery, currentUid, 10);
        setSearchResults(results);
      } catch (err) {
        console.warn("[SocialFriends] Search failed:", err);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(delayTimer);
  }, [searchQuery, tab, currentUid, friendService]);

  // Handle Send Friend Request
  const handleSendRequest = async (targetUid: string) => {
    try {
      await friendService.sendFriendRequest(currentUid, targetUid);
      showFeedback("Friend request dispatched successfully!", "success");
      // Clear search query
      setSearchQuery("");
      setTab("outgoing");
    } catch (err: any) {
      showFeedback(err.message || "Failed to send request", "error");
    }
  };

  // Handle Accept Friend Request
  const handleAcceptRequest = async (relId: string) => {
    try {
      await friendService.acceptFriendRequest(currentUid, relId);
      showFeedback("Friend request accepted! Live status active.", "success");
    } catch (err: any) {
      showFeedback(err.message || "Failed to accept request", "error");
    }
  };

  // Handle Reject Friend Request
  const handleRejectRequest = async (relId: string) => {
    try {
      await friendService.rejectFriendRequest(currentUid, relId);
      showFeedback("Friend request declined.", "success");
    } catch (err: any) {
      showFeedback(err.message || "Failed to decline request", "error");
    }
  };

  // Handle Cancel Outgoing Friend Request
  const handleCancelRequest = async (relId: string) => {
    try {
      await friendService.cancelFriendRequest(currentUid, relId);
      showFeedback("Friend request cancelled.", "success");
    } catch (err: any) {
      showFeedback(err.message || "Failed to cancel request", "error");
    }
  };

  // Handle Remove Friend
  const handleRemoveFriend = async (targetUid: string, name: string) => {
    if (!window.confirm(`Are you sure you want to remove ${name} from your friends?`)) return;
    try {
      await friendService.removeFriend(currentUid, targetUid);
      showFeedback(`${name} removed from friends.`, "success");
    } catch (err: any) {
      showFeedback(err.message || "Failed to remove friend", "error");
    }
  };

  // Confirm and dispatch challenge
  const handleDispatchChallenge = () => {
    if (!selectedFriendForChallenge) return;
    if (onInitiateChallenge) {
      onInitiateChallenge(
        selectedFriendForChallenge.uid,
        selectedFriendForChallenge.displayName || selectedFriendForChallenge.username,
        challengeTimeControl
      );
    }
    showFeedback(`Challenge invitation sent to ${selectedFriendForChallenge.displayName}!`, "success");
    setSelectedFriendForChallenge(null);
  };

  // Format "last seen" helper
  const formatLastSeen = (timestamp: number) => {
    if (!timestamp) return "Never";
    const diff = Math.floor((Date.now() - timestamp) / 1000);
    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  const onlineFriendsCount = friends.filter((f) => f.presence.state === "online" || f.presence.state === "in_game").length;

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 backdrop-blur-sm select-none"
      style={{ background: "rgba(0, 0, 0, 0.75)" }}
    >
      <div
        className="w-full max-w-xl rounded-sm flex flex-col shadow-2xl overflow-hidden font-mono"
        style={{
          background: "#080b12",
          border: "1px solid #00e5ff44",
          boxShadow: "0 0 24px rgba(0, 229, 255, 0.15)",
          maxHeight: "85vh",
        }}
      >
        {/* Header */}
        <div
          className="px-4 py-3 flex items-center justify-between border-b"
          style={{ borderColor: "#1e293b", background: "#0c1322" }}
        >
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-[#00e5ff]" />
            <span className="text-xs font-bold tracking-widest text-[#00e5ff] uppercase">
              // SOCIAL NEXUS — MONIX GRANDMASTER
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#00e5ff18] text-[#00e5ff] border border-[#00e5ff33]">
              LIVE
            </span>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white transition-colors p-1"
              title="Close Social Panel"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Feedback Banner */}
        {feedbackMsg && (
          <div
            className={`px-4 py-2 text-xs flex items-center gap-2 border-b transition-all ${
              feedbackMsg.type === "success"
                ? "bg-emerald-950/60 text-emerald-400 border-emerald-800"
                : "bg-rose-950/60 text-rose-400 border-rose-800"
            }`}
          >
            {feedbackMsg.type === "success" ? (
              <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
            )}
            <span>{feedbackMsg.text}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="grid grid-cols-4 text-center border-b border-[#1e293b] text-xs">
          <button
            onClick={() => setTab("friends")}
            className={`py-2.5 px-1 flex items-center justify-center gap-1.5 transition-colors border-b-2 ${
              tab === "friends"
                ? "border-[#00e5ff] text-[#00e5ff] bg-[#00e5ff0a]"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Friends ({friends.length})</span>
            {onlineFriendsCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>

          <button
            onClick={() => setTab("incoming")}
            className={`py-2.5 px-1 flex items-center justify-center gap-1.5 transition-colors border-b-2 relative ${
              tab === "incoming"
                ? "border-[#00e5ff] text-[#00e5ff] bg-[#00e5ff0a]"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Incoming</span>
            {incomingRequests.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-rose-500 text-white font-bold">
                {incomingRequests.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setTab("outgoing")}
            className={`py-2.5 px-1 flex items-center justify-center gap-1.5 transition-colors border-b-2 ${
              tab === "outgoing"
                ? "border-[#00e5ff] text-[#00e5ff] bg-[#00e5ff0a]"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Outgoing ({outgoingRequests.length})</span>
          </button>

          <button
            onClick={() => setTab("search")}
            className={`py-2.5 px-1 flex items-center justify-center gap-1.5 transition-colors border-b-2 ${
              tab === "search"
                ? "border-[#00e5ff] text-[#00e5ff] bg-[#00e5ff0a]"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Find</span>
          </button>
        </div>

        {/* Tab Content Body */}
        <div className="p-4 flex-1 overflow-y-auto space-y-3 min-h-[300px] max-h-[500px]">
          {/* 1. FRIENDS LIST */}
          {tab === "friends" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1 border-b border-slate-800">
                <span>ACTIVE OPERATIVES</span>
                <span>{onlineFriendsCount} ONLINE / {friends.length} TOTAL</span>
              </div>

              {friends.length === 0 ? (
                <div className="text-center py-12 text-slate-500 space-y-2">
                  <Users className="w-8 h-8 mx-auto text-slate-600 opacity-60" />
                  <p className="text-xs">No friends added yet.</p>
                  <button
                    onClick={() => setTab("search")}
                    className="text-xs text-[#00e5ff] hover:underline inline-block mt-2"
                  >
                    + Search and add players
                  </button>
                </div>
              ) : (
                friends.map((friend) => {
                  const isOnline = friend.presence.state === "online";
                  const isInGame = friend.presence.state === "in_game";

                  return (
                    <div
                      key={friend.uid}
                      className="p-2.5 rounded-sm flex items-center justify-between border transition-all"
                      style={{
                        background: "#0c121e",
                        borderColor: isOnline ? "#00e5ff33" : isInGame ? "#f59e0b33" : "#1e293b",
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <div className="relative">
                          <img
                            src={
                              friend.photoURL ||
                              `https://api.dicebear.com/7.x/bottts/svg?seed=${friend.uid}`
                            }
                            alt={friend.username}
                            className="w-9 h-9 rounded bg-slate-900 border border-slate-700 object-cover"
                          />
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-black ${
                              isOnline
                                ? "bg-emerald-400"
                                : isInGame
                                ? "bg-amber-400"
                                : "bg-slate-600"
                            }`}
                          />
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-100">
                              {friend.displayName || friend.username}
                            </span>
                            <span className="text-[10px] px-1 py-0.2 rounded bg-slate-800 text-slate-300 font-mono">
                              {friend.rating} ELO
                            </span>
                          </div>

                          <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                            {isOnline ? (
                              <span className="text-emerald-400 font-bold flex items-center gap-1">
                                <Circle className="w-2 h-2 fill-emerald-400" /> ONLINE
                              </span>
                            ) : isInGame ? (
                              <span className="text-amber-400 font-bold flex items-center gap-1">
                                <Swords className="w-2.5 h-2.5" /> IN ACTIVE MATCH
                              </span>
                            ) : (
                              <span className="text-slate-500">
                                Last seen {formatLastSeen(friend.presence.lastSeen)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedFriendForChallenge(friend)}
                          className="px-2.5 py-1 text-[11px] rounded flex items-center gap-1 bg-[#00e5ff18] text-[#00e5ff] border border-[#00e5ff44] hover:bg-[#00e5ff33] transition-colors"
                          title="Challenge friend to a chess match"
                        >
                          <Swords className="w-3 h-3" />
                          <span>Challenge</span>
                        </button>

                        <button
                          onClick={() => handleRemoveFriend(friend.uid, friend.displayName)}
                          className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors"
                          title="Remove Friend"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* 2. INCOMING REQUESTS */}
          {tab === "incoming" && (
            <div className="space-y-2">
              <div className="text-[11px] text-slate-400 pb-1 border-b border-slate-800">
                PENDING INVITATIONS ({incomingRequests.length})
              </div>

              {incomingRequests.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-xs">
                  No incoming friend requests.
                </div>
              ) : (
                incomingRequests.map((req) => (
                  <div
                    key={req.relationshipId}
                    className="p-2.5 rounded-sm flex items-center justify-between border border-[#1e293b] bg-[#0c121e]"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={
                          req.otherUser.photoURL ||
                          `https://api.dicebear.com/7.x/bottts/svg?seed=${req.otherUser.uid}`
                        }
                        alt={req.otherUser.username}
                        className="w-8 h-8 rounded bg-slate-900 border border-slate-700"
                      />
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          {req.otherUser.displayName || req.otherUser.username}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Rating: {req.otherUser.rating} ELO • Received {formatLastSeen(req.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleAcceptRequest(req.relationshipId)}
                        className="px-2.5 py-1 text-[11px] rounded bg-emerald-950/80 text-emerald-400 border border-emerald-700 hover:bg-emerald-900 transition-colors flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        <span>Accept</span>
                      </button>
                      <button
                        onClick={() => handleRejectRequest(req.relationshipId)}
                        className="px-2.5 py-1 text-[11px] rounded bg-rose-950/80 text-rose-400 border border-rose-700 hover:bg-rose-900 transition-colors flex items-center gap-1"
                      >
                        <X className="w-3 h-3" />
                        <span>Decline</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 3. OUTGOING REQUESTS */}
          {tab === "outgoing" && (
            <div className="space-y-2">
              <div className="text-[11px] text-slate-400 pb-1 border-b border-slate-800">
                AWAITING CONFIRMATION ({outgoingRequests.length})
              </div>

              {outgoingRequests.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-xs">
                  No pending outgoing friend requests.
                </div>
              ) : (
                outgoingRequests.map((req) => (
                  <div
                    key={req.relationshipId}
                    className="p-2.5 rounded-sm flex items-center justify-between border border-[#1e293b] bg-[#0c121e]"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={
                          req.otherUser.photoURL ||
                          `https://api.dicebear.com/7.x/bottts/svg?seed=${req.otherUser.uid}`
                        }
                        alt={req.otherUser.username}
                        className="w-8 h-8 rounded bg-slate-900 border border-slate-700"
                      />
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          {req.otherUser.displayName || req.otherUser.username}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Dispatched {formatLastSeen(req.createdAt)}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleCancelRequest(req.relationshipId)}
                      className="px-2 py-1 text-[11px] rounded bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 transition-colors flex items-center gap-1"
                    >
                      <X className="w-3 h-3" />
                      <span>Cancel</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 4. DISCOVER / SEARCH PLAYERS */}
          {tab === "search" && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Enter unique username to discover players..."
                  className="w-full pl-9 pr-8 py-2 text-xs bg-[#0c121e] border border-slate-700 rounded text-slate-200 placeholder-slate-500 focus:outline-none focus:border-[#00e5ff]"
                />
                {isSearching && (
                  <RefreshCw className="w-3.5 h-3.5 text-[#00e5ff] animate-spin absolute right-3 top-2.5" />
                )}
              </div>

              <div className="text-[10px] text-slate-500">
                Privacy protected: Private Google emails and OAuth credentials are never queried or displayed.
              </div>

              <div className="space-y-2 pt-1">
                {searchResults.length === 0 && searchQuery.trim().length >= 2 && !isSearching && (
                  <div className="text-center py-8 text-slate-500 text-xs">
                    No registered players matched "{searchQuery}".
                  </div>
                )}

                {searchResults.map((player) => {
                  const isAlreadyFriend = friends.some((f) => f.uid === player.uid);
                  const isPendingIncoming = incomingRequests.some((r) => r.otherUser.uid === player.uid);
                  const isPendingOutgoing = outgoingRequests.some((r) => r.otherUser.uid === player.uid);

                  return (
                    <div
                      key={player.uid}
                      className="p-2.5 rounded-sm flex items-center justify-between border border-[#1e293b] bg-[#0c121e]"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={
                            player.photoURL ||
                            `https://api.dicebear.com/7.x/bottts/svg?seed=${player.uid}`
                          }
                          alt={player.username}
                          className="w-8 h-8 rounded bg-slate-900 border border-slate-700"
                        />
                        <div>
                          <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                            <span>{player.displayName || player.username}</span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              @{player.username}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Rating: {player.rating} ELO • {player.stats?.totalGames || 0} Games
                          </div>
                        </div>
                      </div>

                      <div>
                        {isAlreadyFriend ? (
                          <span className="text-[10px] px-2 py-1 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800">
                            Friend
                          </span>
                        ) : isPendingOutgoing ? (
                          <span className="text-[10px] px-2 py-1 rounded bg-slate-800 text-slate-400 border border-slate-700">
                            Pending
                          </span>
                        ) : isPendingIncoming ? (
                          <span className="text-[10px] px-2 py-1 rounded bg-amber-950/60 text-amber-400 border border-amber-800">
                            Incoming
                          </span>
                        ) : (
                          <button
                            onClick={() => handleSendRequest(player.uid)}
                            className="px-2.5 py-1 text-[11px] rounded bg-[#00e5ff18] text-[#00e5ff] border border-[#00e5ff44] hover:bg-[#00e5ff33] transition-colors flex items-center gap-1"
                          >
                            <UserPlus className="w-3 h-3" />
                            <span>Add</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Modal Dialog: Challenge Configuration */}
        {selectedFriendForChallenge && (
          <div className="p-4 border-t border-[#1e293b] bg-[#0c1424] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#00e5ff]">
                <Swords className="w-4 h-4" />
                <span>CHALLENGE: {selectedFriendForChallenge.displayName}</span>
              </div>
              <button
                onClick={() => setSelectedFriendForChallenge(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              {(["10m", "15m", "30m"] as const).map((tc) => (
                <button
                  key={tc}
                  onClick={() => setChallengeTimeControl(tc)}
                  className={`py-2 px-1 rounded border transition-colors ${
                    challengeTimeControl === tc
                      ? "border-[#00e5ff] bg-[#00e5ff22] text-[#00e5ff] font-bold"
                      : "border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  <div>{tc}</div>
                  <div className="text-[9px] text-slate-500 font-mono">
                    {tc === "10m" ? "Rapid" : tc === "15m" ? "Rapid" : "Classical"}
                  </div>
                </button>
              ))}
            </div>

            <button
              onClick={handleDispatchChallenge}
              className="w-full py-2 bg-[#00e5ff] text-black font-bold text-xs uppercase tracking-wider rounded hover:bg-[#33ebff] transition-colors flex items-center justify-center gap-2"
            >
              <Swords className="w-4 h-4" />
              <span>SEND CHALLENGE INVITATION</span>
            </button>
          </div>
        )}

        {/* Footer info */}
        <div
          className="px-4 py-2 border-t text-[10px] text-slate-500 flex items-center justify-between"
          style={{ borderColor: "#1e293b", background: "#070b14" }}
        >
          <span>CONNECTED AS: @{currentUsername || "Operative"}</span>
          <span className="text-emerald-400 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            RTDB Presence Sync Active
          </span>
        </div>
      </div>
    </div>
  );
}
