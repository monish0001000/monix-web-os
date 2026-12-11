import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Users,
  Swords,
  Search,
  X,
  Trash2,
  Check,
  AlertCircle,
  Clock,
  UserPlus,
} from "lucide-react";
import type { FriendPresence } from "@/lib/chess/types";
import type { FriendRequestItem } from "@/lib/chess/friendTypes";
import { getChessFriendService } from "@/lib/chess/friendService";
import { getChessPresenceService } from "@/lib/chess/presenceService";
import { useChessTheme } from "./chessTheme";
import PlayerDirectory from "./PlayerDirectory";

interface ChessFriendsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectFriendToChallenge: (friend: FriendPresence) => void;
  myUserId: string;
}

type PanelTab = "friends" | "requests" | "find";

export default function ChessFriendsPanel({
  isOpen,
  onClose,
  onSelectFriendToChallenge,
  myUserId,
}: ChessFriendsPanelProps) {
  const { palette } = useChessTheme();
  const [panelTab, setPanelTab] = useState<PanelTab>("friends");
  const [friends, setFriends] = useState<FriendPresence[]>([]);
  const [filter, setFilter] = useState("");
  const [activeStatusFilter, setActiveStatusFilter] = useState<"all" | "online">("all");
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const friendService = useMemo(() => getChessFriendService(), []);

  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3000);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const presenceService = getChessPresenceService();
    presenceService.setActiveUser?.(myUserId);
    const unsubscribe = presenceService.subscribeFriends((updated) => {
      setFriends(updated);
    });
    return unsubscribe;
  }, [isOpen, myUserId]);

  useEffect(() => {
    if (!isOpen || !myUserId) return;
    const unsubscribe = friendService.subscribeRequests(myUserId, (reqs) => {
      setIncomingRequests(reqs.incoming);
      setOutgoingRequests(reqs.outgoing);
    });
    return unsubscribe;
  }, [isOpen, myUserId, friendService]);

  const filteredFriends = useMemo(() => {
    return friends.filter((f) => {
      const matchesName = f.name.toLowerCase().includes(filter.toLowerCase());
      const matchesStatus =
        activeStatusFilter === "all" || f.status === "online" || f.status === "in-game";
      return matchesName && matchesStatus;
    });
  }, [friends, filter, activeStatusFilter]);

  const handleAcceptRequest = async (req: FriendRequestItem) => {
    try {
      await friendService.acceptFriendRequest(myUserId, req.relationshipId);
      showToast(`Accepted friend request from ${req.otherUser.displayName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to accept request", "error");
    }
  };

  const handleRejectRequest = async (req: FriendRequestItem) => {
    try {
      await friendService.rejectFriendRequest(myUserId, req.relationshipId);
      showToast(`Declined request from ${req.otherUser.displayName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to decline request", "error");
    }
  };

  const handleCancelRequest = async (req: FriendRequestItem) => {
    try {
      await friendService.cancelFriendRequest(myUserId, req.relationshipId);
      showToast("Cancelled outgoing request");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to cancel request", "error");
    }
  };

  const handleRemoveFriend = async (friend: FriendPresence) => {
    if (!window.confirm(`Remove ${friend.name} from your friends list?`)) return;
    try {
      await friendService.removeFriend(myUserId, friend.id);
      showToast(`Removed ${friend.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to remove friend", "error");
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-black/45 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full border-l shadow-2xl flex flex-col"
        style={{
          background: palette.surface,
          borderColor: palette.surfaceBorder,
          color: palette.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between"
          style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="p-2 rounded-xl"
              style={{ background: palette.accentBg, color: palette.accentText }}
            >
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Friends & Players</h3>
              <p className="text-xs" style={{ color: palette.textMuted }}>
                Challenge friends or find registered players
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:opacity-75"
            style={{ color: palette.textMuted }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div
          className="grid grid-cols-3 border-b text-xs font-semibold"
          style={{ borderColor: palette.surfaceBorder, background: palette.surfaceAlt }}
        >
          <button
            onClick={() => setPanelTab("friends")}
            className="py-2.5 px-2 border-b-2 transition-colors"
            style={{
              borderColor: panelTab === "friends" ? palette.accent : "transparent",
              color: panelTab === "friends" ? palette.accentText : palette.textMuted,
              background: panelTab === "friends" ? palette.surface : "transparent",
            }}
          >
            Friends ({friends.length})
          </button>
          <button
            onClick={() => setPanelTab("requests")}
            className="py-2.5 px-2 border-b-2 transition-colors flex items-center justify-center gap-1"
            style={{
              borderColor: panelTab === "requests" ? palette.accent : "transparent",
              color: panelTab === "requests" ? palette.accentText : palette.textMuted,
              background: panelTab === "requests" ? palette.surface : "transparent",
            }}
          >
            <span>Requests</span>
            {incomingRequests.length > 0 && (
              <span
                className="px-1.5 py-0.2 rounded-full text-[10px] font-bold text-white"
                style={{ background: palette.accent }}
              >
                {incomingRequests.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setPanelTab("find")}
            className="py-2.5 px-2 border-b-2 transition-colors flex items-center justify-center gap-1"
            style={{
              borderColor: panelTab === "find" ? palette.accent : "transparent",
              color: panelTab === "find" ? palette.accentText : palette.textMuted,
              background: panelTab === "find" ? palette.surface : "transparent",
            }}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Find Players</span>
          </button>
        </div>

        {/* Toast */}
        {toastMsg && (
          <div
            className="mx-4 mt-3 px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2"
            style={{
              background: toastMsg.type === "success" ? palette.accentBg : palette.dangerBg,
              borderColor: toastMsg.type === "success" ? palette.accentBorder : `${palette.danger}40`,
              color: toastMsg.type === "success" ? palette.accentText : palette.danger,
            }}
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{toastMsg.text}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {panelTab === "friends" && (
            <>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search
                    className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: palette.textMuted }}
                  />
                  <input
                    type="text"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Filter friends..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                    style={{
                      background: palette.surfaceAlt,
                      borderColor: palette.surfaceBorder,
                      color: palette.textPrimary,
                    }}
                  />
                </div>
                <div
                  className="flex rounded-xl border p-0.5 text-[11px] font-semibold"
                  style={{ borderColor: palette.surfaceBorder, background: palette.surfaceAlt }}
                >
                  {(["all", "online"] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setActiveStatusFilter(s)}
                      className="px-2.5 py-1 rounded-lg capitalize transition-colors"
                      style={{
                        background: activeStatusFilter === s ? palette.surface : "transparent",
                        color: activeStatusFilter === s ? palette.textPrimary : palette.textMuted,
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {filteredFriends.length === 0 ? (
                <div
                  className="py-10 text-center rounded-xl border text-xs space-y-2"
                  style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textMuted }}
                >
                  <Users className="w-7 h-7 mx-auto opacity-40" />
                  <div>No friends match this filter.</div>
                  <button
                    onClick={() => setPanelTab("find")}
                    className="font-semibold underline"
                    style={{ color: palette.accentText }}
                  >
                    Browse Player Directory
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredFriends.map((friend) => {
                    const isOnline = friend.status === "online" || friend.status === "in-game";
                    return (
                      <div
                        key={friend.id}
                        className="p-3 rounded-xl border flex items-center justify-between gap-2"
                        style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <img
                              src={friend.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${friend.id}`}
                              alt={friend.name}
                              className="w-9 h-9 rounded-full border object-cover"
                              style={{ borderColor: palette.surfaceBorder }}
                            />
                            <span
                              className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 ${
                                isOnline ? "bg-emerald-500" : "bg-slate-400"
                              }`}
                              style={{ borderColor: palette.surfaceAlt }}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">{friend.name}</div>
                            <div className="text-[11px] flex items-center gap-2" style={{ color: palette.textMuted }}>
                              <span>{friend.rating || 1500} ELO</span>
                              <span>•</span>
                              <span className={isOnline ? "text-emerald-600 font-medium" : ""}>
                                {friend.status === "in-game" ? "In Game" : isOnline ? "Online" : "Offline"}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => onSelectFriendToChallenge(friend)}
                            className="px-2.5 py-1.5 rounded-lg text-white text-xs font-bold flex items-center gap-1"
                            style={{ background: palette.accent }}
                          >
                            <Swords className="w-3.5 h-3.5" />
                            <span>Play</span>
                          </button>
                          <button
                            onClick={() => handleRemoveFriend(friend)}
                            className="p-1.5 rounded-lg border hover:opacity-80"
                            style={{ borderColor: palette.surfaceBorder, color: palette.textMuted }}
                            title="Remove friend"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {panelTab === "requests" && (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: palette.textMuted }}>
                  Incoming Requests ({incomingRequests.length})
                </div>
                {incomingRequests.length === 0 ? (
                  <div
                    className="p-4 rounded-xl border text-xs text-center"
                    style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textMuted }}
                  >
                    No incoming friend requests.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {incomingRequests.map((req) => (
                      <div
                        key={req.relationshipId}
                        className="p-3 rounded-xl border flex items-center justify-between gap-2"
                        style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={req.otherUser.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${req.otherUser.uid}`}
                            alt={req.otherUser.displayName}
                            className="w-9 h-9 rounded-full border object-cover"
                            style={{ borderColor: palette.surfaceBorder }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{req.otherUser.displayName}</div>
                            <div className="text-[11px] truncate" style={{ color: palette.textMuted }}>
                              @{req.otherUser.username} • {req.otherUser.rating} ELO
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => handleAcceptRequest(req)}
                            className="p-1.5 rounded-lg text-white"
                            style={{ background: palette.accent }}
                            title="Accept"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleRejectRequest(req)}
                            className="p-1.5 rounded-lg border"
                            style={{
                              background: palette.dangerBg,
                              borderColor: `${palette.danger}40`,
                              color: palette.danger,
                            }}
                            title="Decline"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: palette.textMuted }}>
                  Outgoing Requests ({outgoingRequests.length})
                </div>
                {outgoingRequests.length === 0 ? (
                  <div
                    className="p-4 rounded-xl border text-xs text-center"
                    style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder, color: palette.textMuted }}
                  >
                    No outgoing friend requests.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {outgoingRequests.map((req) => (
                      <div
                        key={req.relationshipId}
                        className="p-3 rounded-xl border flex items-center justify-between gap-2"
                        style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={req.otherUser.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${req.otherUser.uid}`}
                            alt={req.otherUser.displayName}
                            className="w-9 h-9 rounded-full border object-cover"
                            style={{ borderColor: palette.surfaceBorder }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{req.otherUser.displayName}</div>
                            <div className="text-[11px] flex items-center gap-1" style={{ color: palette.textMuted }}>
                              <Clock className="w-3 h-3" /> Pending
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => handleCancelRequest(req)}
                          className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold"
                          style={{
                            borderColor: palette.surfaceBorder,
                            color: palette.textSecondary,
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {panelTab === "find" && (
            <PlayerDirectory
              myUserId={myUserId}
              onChallengePlayer={(friend) => onSelectFriendToChallenge(friend)}
              compact
            />
          )}
        </div>
      </div>
    </div>
  );
}
