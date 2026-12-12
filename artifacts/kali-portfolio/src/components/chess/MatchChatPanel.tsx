import React, { useEffect, useRef, useState } from "react";
import {
  addDoc,
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { MessageSquare, Send, ChevronDown, ChevronUp } from "lucide-react";
import { getChessFirebase } from "@/lib/chess/firebase";
import { useChessTheme } from "./chessTheme";

export interface MatchChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
}

interface MatchChatPanelProps {
  matchId: string;
  myUserId: string;
  myDisplayName: string;
  compact?: boolean;
  isMatchEnded?: boolean;
  onChatCommand?: (cmd: string) => string | void;
  onNewOpponentMessage?: (msg: MatchChatMessage) => void;
}

const QUICK_PHRASES = ["Good luck!", "Nice move!", "GG!", "Well played!"];
const MAX_MESSAGES_PER_WINDOW = 5;
const RATE_WINDOW_MS = 10_000;

export function sanitizeChatText(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 500);
}

export default function MatchChatPanel({
  matchId,
  myUserId,
  myDisplayName,
  compact = false,
  isMatchEnded = false,
  onChatCommand,
  onNewOpponentMessage,
}: MatchChatPanelProps) {
  const { palette } = useChessTheme();
  const [messages, setMessages] = useState<MatchChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(!compact);
  const [unreadCount, setUnreadCount] = useState(0);
  const lastSeenCountRef = useRef(0);
  const sentTimestampsRef = useRef<number[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const { db, auth, isConfigured } = getChessFirebase();
    if (!matchId || !db || !isConfigured || !auth?.currentUser) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, "matches", matchId, "messages"),
      orderBy("createdAt", "asc"),
      limit(100)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const dedup = new Map<string, MatchChatMessage>();
        for (const d of snap.docs) {
          const data = d.data();
          dedup.set(d.id, {
            id: d.id,
            senderId: String(data.senderId || ""),
            senderName: String(data.senderName || "Player"),
            text: sanitizeChatText(String(data.text || "")),
            createdAt: Number(data.createdAt || Date.now()),
          });
        }
        setMessages(Array.from(dedup.values()));
      },
      (err) => {
        console.warn("[MatchChatPanel] Listener warning:", err.message);
      }
    );

    return unsub;
  }, [matchId]);

  useEffect(() => {
    if (messages.length > lastSeenCountRef.current) {
      const newlyArrived = messages
        .slice(lastSeenCountRef.current)
        .filter((m) => m.senderId !== myUserId);
      if (newlyArrived.length > 0 && onNewOpponentMessage) {
        onNewOpponentMessage(newlyArrived[newlyArrived.length - 1]);
      }
      if (!isOpen && newlyArrived.length > 0) {
        setUnreadCount((c) => c + newlyArrived.length);
      }
      lastSeenCountRef.current = messages.length;
    } else if (isOpen) {
      lastSeenCountRef.current = messages.length;
      setUnreadCount(0);
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    }
  }, [messages, isOpen, myUserId, onNewOpponentMessage]);

  const sendMessage = async (rawText: string) => {
    const text = sanitizeChatText(rawText);
    if (!text || isSending || !matchId) return;

    if (text.startsWith("/") && onChatCommand) {
      const cmdReply = onChatCommand(text);
      setInputText("");
      if (cmdReply) {
        setChatError(cmdReply);
        setTimeout(() => setChatError(null), 4000);
      }
      return;
    }

    if (isMatchEnded) {
      setChatError("Match has ended — chat is read-only.");
      return;
    }

    const now = Date.now();
    sentTimestampsRef.current = sentTimestampsRef.current.filter((t) => now - t < RATE_WINDOW_MS);
    if (sentTimestampsRef.current.length >= MAX_MESSAGES_PER_WINDOW) {
      setChatError("Slow down — max 5 messages every 10 seconds.");
      return;
    }

    const { db, auth, isConfigured } = getChessFirebase();
    if (!db || !isConfigured || !auth?.currentUser) {
      setChatError("Sign in with Google to chat.");
      return;
    }

    setIsSending(true);
    setChatError(null);
    sentTimestampsRef.current.push(now);
    if (rawText === inputText) setInputText("");

    try {
      await addDoc(collection(db, "matches", matchId, "messages"), {
        senderId: myUserId,
        senderName: myDisplayName,
        text,
        createdAt: now,
      });
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setIsSending(false);
    }
  };

  const formatMsgTime = (ts: number) => {
    try {
      const d = new Date(ts);
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    } catch {
      return "";
    }
  };

  return (
    <div
      className="rounded-xl border flex flex-col overflow-hidden"
      style={{
        background: palette.surface,
        borderColor: palette.surfaceBorder,
        ...(isOpen ? { minHeight: compact ? "190px" : "230px", maxHeight: compact ? "250px" : "290px" } : {}),
      }}
    >
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="px-3 py-2 border-b flex items-center justify-between text-[11px] font-bold w-full text-left"
        style={{ borderColor: isOpen ? palette.surfaceBorder : "transparent", color: palette.textPrimary }}
      >
        <div className="flex items-center gap-1.5">
          <MessageSquare className="w-3.5 h-3.5" style={{ color: palette.accent }} />
          <span>Match Chat</span>
          {unreadCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold text-white" style={{ background: "#ef4444" }}>
              {unreadCount}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-[10px] font-normal" style={{ color: palette.textMuted }}>
          <span>Live</span>
          {compact && (isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />)}
        </div>
      </button>

      {isOpen && (
        <>
          <div ref={listRef} className="flex-1 overflow-y-auto p-2.5 space-y-1.5 text-xs">
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[11px] text-center py-4" style={{ color: palette.textMuted }}>
                Say hello or send a quick message to your opponent.
              </div>
            ) : (
              messages.map((m) => {
                const isMe = m.senderId === myUserId;
                return (
                  <div key={m.id} className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                    <div
                      className="max-w-[85%] px-2.5 py-1.5 rounded-xl text-[11px] leading-snug break-words"
                      style={{
                        background: isMe ? palette.accent : palette.surfaceAlt,
                        color: isMe ? "#ffffff" : palette.textPrimary,
                        border: isMe ? "none" : `1px solid ${palette.surfaceBorder}`,
                      }}
                    >
                      {!isMe && (
                        <span className="font-bold mr-1" style={{ color: palette.accentText }}>
                          {m.senderName.split(" ")[0]}:
                        </span>
                      )}
                      <span>{m.text}</span>
                      <span className="ml-1.5 text-[9px] opacity-65">{formatMsgTime(m.createdAt)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {!isMatchEnded && (
            <div className="px-2 py-1 border-t flex items-center gap-1 overflow-x-auto" style={{ borderColor: palette.surfaceBorder }}>
              {QUICK_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => void sendMessage(phrase)}
                  className="px-2 py-0.5 rounded-full text-[10px] font-medium border whitespace-nowrap hover:opacity-80 shrink-0"
                  style={{
                    background: palette.surfaceAlt,
                    borderColor: palette.surfaceBorder,
                    color: palette.textSecondary,
                  }}
                >
                  {phrase}
                </button>
              ))}
            </div>
          )}

          {chatError && (
            <div className="px-2.5 py-1 text-[10px]" style={{ color: palette.danger }}>
              {chatError}
            </div>
          )}

          {isMatchEnded ? (
            <div className="px-3 py-2 border-t text-[10px] text-center font-medium" style={{ borderColor: palette.surfaceBorder, color: palette.textMuted }}>
              Match ended — chat is read-only.
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(inputText);
              }}
              className="p-2 border-t flex items-center gap-1.5"
              style={{ borderColor: palette.surfaceBorder }}
            >
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Type message or /help..."
                maxLength={500}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs outline-none"
                style={{
                  background: palette.surfaceAlt,
                  borderColor: palette.surfaceBorder,
                  color: palette.textPrimary,
                }}
              />
              <button
                type="submit"
                disabled={!inputText.trim() || isSending}
                className="p-1.5 rounded-lg text-white disabled:opacity-40 shrink-0"
                style={{ background: palette.accent }}
                title="Send message"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
