import React, { useState } from "react";
import {
  User,
  Shield,
  Copy,
  Check,
  Lock,
  LogOut,
  X,
  AlertCircle,
  CheckCircle,
} from "lucide-react";
import { format } from "date-fns";
import { useChessAuth } from "@/lib/chess/auth/useChessAuth";
import { computePlayerRank } from "@/lib/chess/auth/types";
import { validateUsernameFormat } from "@/lib/chess/auth/usernameService";
import { useChessTheme } from "./chessTheme";

interface PlayerProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type TabType = "card" | "edit" | "account";

export default function PlayerProfileModal({ isOpen, onClose }: PlayerProfileModalProps) {
  const { palette } = useChessTheme();
  const { user, profile, signOut, updateProfile, changeUsername } = useChessAuth();

  const [activeTab, setActiveTab] = useState<TabType>("card");
  const [copiedUid, setCopiedUid] = useState(false);

  const [newUsername, setNewUsername] = useState(profile?.username || "");
  const [newDisplayName, setNewDisplayName] = useState(profile?.displayName || "");
  const [newBio, setNewBio] = useState(profile?.bio || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  if (!isOpen || !profile || !user) return null;

  const handleCopyUid = () => {
    navigator.clipboard.writeText(user.uid);
    setCopiedUid(true);
    setTimeout(() => setCopiedUid(false), 2000);
  };

  const usernameCheck =
    newUsername.toLowerCase() === profile.username.toLowerCase()
      ? { valid: true }
      : validateUsernameFormat(newUsername);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFormFeedback(null);

    try {
      if (newUsername.trim().toLowerCase() !== profile.username.toLowerCase()) {
        const uResult = await changeUsername(newUsername.trim().toLowerCase());
        if (!uResult.success) {
          setFormFeedback({ type: "error", text: uResult.error || "Failed to update username." });
          setIsSubmitting(false);
          return;
        }
      }

      await updateProfile({
        displayName: newDisplayName.trim(),
        bio: newBio.trim(),
      });

      setFormFeedback({ type: "success", text: "Profile updated successfully." });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormFeedback({ type: "error", text: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    if (window.confirm("Are you sure you want to sign out? Your games and stats are saved.")) {
      await signOut();
      onClose();
    }
  };

  const avatarUrl = profile.customAvatarUrl || profile.photoURL;
  const rapidElo = profile.ratings?.rapid ?? profile.rating ?? 1500;
  const rankInfo = computePlayerRank(rapidElo);
  const stats = profile.stats?.overall || {
    totalGames: 0,
    totalWins: 0,
    totalLosses: 0,
    totalDraws: 0,
    winRate: 0,
    currentWinStreak: 0,
    bestWinStreak: 0,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl rounded-2xl border overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
        style={{
          background: palette.surface,
          borderColor: palette.surfaceBorder,
          color: palette.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4 border-b"
          style={{ borderColor: palette.surfaceBorder, background: palette.surfaceAlt }}
        >
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4" style={{ color: palette.accent }} />
            <span className="text-sm font-bold">Player Profile & Account</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors hover:opacity-75"
            style={{ color: palette.textMuted }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div
          className="flex border-b text-xs font-semibold"
          style={{ borderColor: palette.surfaceBorder, background: palette.surfaceAlt }}
        >
          {(
            [
              { id: "card", label: "Overview" },
              { id: "edit", label: "Edit Profile" },
              { id: "account", label: "Security & Account" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className="flex-1 py-2.5 px-3 border-b-2 text-center transition-all"
              style={{
                borderColor: activeTab === t.id ? palette.accent : "transparent",
                color: activeTab === t.id ? palette.accentText : palette.textMuted,
                background: activeTab === t.id ? palette.surface : "transparent",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {activeTab === "card" && (
            <div className="space-y-4">
              <div
                className="flex flex-col sm:flex-row items-center sm:items-start gap-4 p-4 rounded-xl border"
                style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
              >
                <div
                  className="w-16 h-16 rounded-full border-2 overflow-hidden flex items-center justify-center shrink-0"
                  style={{ borderColor: palette.accent, background: palette.surface }}
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-8 h-8" style={{ color: palette.accent }} />
                  )}
                </div>

                <div className="flex-1 text-center sm:text-left space-y-1">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <span className="text-base font-bold">{profile.displayName}</span>
                    <span className="text-xs font-semibold" style={{ color: palette.accentText }}>
                      @{profile.username}
                    </span>
                    {profile.title && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-amber-500/15 text-amber-600 border border-amber-500/30">
                        {profile.title}
                      </span>
                    )}
                  </div>

                  <p className="text-xs italic" style={{ color: palette.textMuted }}>
                    "{profile.bio || "Monix Chess Player"}"
                  </p>

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 text-xs pt-1" style={{ color: palette.textMuted }}>
                    <span className="flex items-center gap-1 text-emerald-600 font-medium">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Online
                    </span>
                    <span>•</span>
                    <span style={{ color: rankInfo.tierColor }} className="font-bold">
                      {profile.rank || rankInfo.rank}
                    </span>
                    <span>•</span>
                    <span>Joined {format(profile.createdAt || Date.now(), "MMM yyyy")}</span>
                  </div>
                </div>
              </div>

              {/* Ratings */}
              <div>
                <div className="text-xs font-semibold mb-2" style={{ color: palette.textSecondary }}>
                  Ratings (ELO)
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { label: "Rapid", value: profile.ratings?.rapid ?? 1500 },
                    { label: "Blitz", value: profile.ratings?.blitz ?? 1500 },
                    { label: "Bullet", value: profile.ratings?.bullet ?? 1500 },
                  ].map((r) => (
                    <div
                      key={r.label}
                      className="p-3 rounded-xl border text-center"
                      style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                    >
                      <div className="text-[11px] uppercase font-medium" style={{ color: palette.textMuted }}>
                        {r.label}
                      </div>
                      <div className="text-lg font-extrabold tabular-nums mt-0.5" style={{ color: palette.accentText }}>
                        {r.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Career Stats */}
              <div>
                <div className="text-xs font-semibold mb-2" style={{ color: palette.textSecondary }}>
                  Career Record
                </div>
                <div
                  className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border"
                  style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
                >
                  <div>
                    <div className="text-[11px]" style={{ color: palette.textMuted }}>Total Matches</div>
                    <div className="text-base font-bold tabular-nums mt-0.5">{stats.totalGames}</div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: palette.textMuted }}>Wins / Draws</div>
                    <div className="text-base font-bold tabular-nums mt-0.5 text-emerald-600">
                      {stats.totalWins} <span className="text-xs font-normal" style={{ color: palette.textMuted }}>/ {stats.totalDraws}D</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: palette.textMuted }}>Losses</div>
                    <div className="text-base font-bold tabular-nums mt-0.5" style={{ color: palette.danger }}>
                      {stats.totalLosses}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: palette.textMuted }}>Win Rate</div>
                    <div className="text-base font-bold tabular-nums mt-0.5">{stats.winRate}%</div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: palette.textMuted }}>Current Streak</div>
                    <div className="text-base font-bold tabular-nums mt-0.5" style={{ color: palette.accentText }}>
                      {stats.currentWinStreak}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: palette.textMuted }}>Best Streak</div>
                    <div className="text-base font-bold tabular-nums mt-0.5">{stats.bestWinStreak}</div>
                  </div>
                </div>
              </div>

              {/* UID */}
              <div
                className="flex items-center justify-between p-3 rounded-xl border text-xs"
                style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
              >
                <div className="flex items-center gap-2 truncate">
                  <span style={{ color: palette.textMuted }}>Player ID:</span>
                  <span className="font-mono truncate">{user.uid}</span>
                </div>
                <button
                  onClick={handleCopyUid}
                  className="flex items-center gap-1 font-semibold ml-2 shrink-0"
                  style={{ color: palette.accentText }}
                >
                  {copiedUid ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUid ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === "edit" && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="text-xs font-semibold block mb-1.5" style={{ color: palette.textSecondary }}>
                  Username
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs" style={{ color: palette.textMuted }}>@</span>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value.toLowerCase().trim())}
                    className="w-full border rounded-xl pl-7 pr-3 py-2 text-xs focus:outline-none"
                    style={{
                      background: palette.surfaceAlt,
                      color: palette.textPrimary,
                      borderColor: !usernameCheck.valid ? palette.danger : palette.surfaceBorder,
                    }}
                    placeholder="username"
                    maxLength={20}
                  />
                </div>
                {usernameCheck.error && (
                  <p className="text-xs mt-1" style={{ color: palette.danger }}>{usernameCheck.error}</p>
                )}
                <p className="text-[11px] mt-1" style={{ color: palette.textMuted }}>
                  3–20 lowercase letters, numbers, or underscores.
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1.5" style={{ color: palette.textSecondary }}>
                  Display Name
                </label>
                <input
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  className="w-full border rounded-xl px-3 py-2 text-xs focus:outline-none"
                  style={{
                    background: palette.surfaceAlt,
                    color: palette.textPrimary,
                    borderColor: palette.surfaceBorder,
                  }}
                  placeholder="Display Name"
                  maxLength={40}
                />
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1.5" style={{ color: palette.textSecondary }}>
                  Bio
                </label>
                <textarea
                  value={newBio}
                  onChange={(e) => setNewBio(e.target.value)}
                  className="w-full border rounded-xl px-3 py-2 text-xs focus:outline-none resize-none h-20"
                  style={{
                    background: palette.surfaceAlt,
                    color: palette.textPrimary,
                    borderColor: palette.surfaceBorder,
                  }}
                  placeholder="Tell others about your playstyle..."
                  maxLength={200}
                />
              </div>

              {formFeedback && (
                <div
                  className="p-3 rounded-xl border text-xs flex items-center gap-2"
                  style={{
                    background: formFeedback.type === "success" ? palette.accentBg : palette.dangerBg,
                    borderColor: formFeedback.type === "success" ? palette.accentBorder : `${palette.danger}40`,
                    color: formFeedback.type === "success" ? palette.accentText : palette.danger,
                  }}
                >
                  {formFeedback.type === "success" ? (
                    <CheckCircle className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{formFeedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || !usernameCheck.valid}
                className="w-full py-2.5 rounded-xl text-white text-xs font-bold transition-all disabled:opacity-50"
                style={{ background: palette.accent }}
              >
                {isSubmitting ? "Saving..." : "Save Changes"}
              </button>
            </form>
          )}

          {activeTab === "account" && (
            <div className="space-y-4">
              <div
                className="p-4 rounded-xl border space-y-2 text-xs"
                style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
              >
                <div className="flex items-center gap-2 font-bold" style={{ color: palette.accentText }}>
                  <Lock className="w-4 h-4" />
                  <span>Privacy & Security</span>
                </div>
                <p className="leading-relaxed" style={{ color: palette.textSecondary }}>
                  Your email address is stored in a private account document and is never exposed to other players or public leaderboards.
                </p>
              </div>

              <div
                className="space-y-2 p-4 rounded-xl border text-xs"
                style={{ background: palette.surfaceAlt, borderColor: palette.surfaceBorder }}
              >
                <div className="flex justify-between py-1.5 border-b" style={{ borderColor: palette.surfaceBorder }}>
                  <span style={{ color: palette.textMuted }}>Email</span>
                  <span className="font-semibold">{user.email || "Private"}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b" style={{ borderColor: palette.surfaceBorder }}>
                  <span style={{ color: palette.textMuted }}>Provider</span>
                  <span className="font-semibold" style={{ color: palette.accentText }}>Google Sign-In</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span style={{ color: palette.textMuted }}>Session</span>
                  <span className="font-semibold text-emerald-600">Persistent</span>
                </div>
              </div>

              <button
                onClick={handleSignOut}
                className="w-full py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                style={{
                  background: palette.dangerBg,
                  borderColor: `${palette.danger}40`,
                  color: palette.danger,
                }}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
