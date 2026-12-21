import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Heart, Sparkles } from "lucide-react";
import { doc, increment, onSnapshot, setDoc } from "firebase/firestore";
import WindowChrome from "./WindowChrome";
import { getChessFirebase } from "@/lib/chess/firebase";

interface HeartLikeAppProps {
  onClose: () => void;
  onMinimize: () => void;
  isActive: boolean;
  onFocus: () => void;
  initialX?: number;
  initialY?: number;
  zIndex?: number;
}

interface HeartParticle {
  id: number;
  kind: "blast" | "rain";
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  rotate: number;
  color: string;
  duration: number;
  delay: number;
}

const HEART_COLORS = [
  "#ff2e63",
  "#ff4d79",
  "#fb7185",
  "#f43f5e",
  "#ec4899",
  "#ff6b9d",
];

const LOCAL_LIKES_KEY = "monix_os_total_likes_v1";

export default function HeartLikeApp({
  onClose,
  onMinimize,
  isActive,
  onFocus,
  initialX,
  initialY,
  zIndex,
}: HeartLikeAppProps) {
  const [totalLikes, setTotalLikes] = useState<number>(() => {
    if (typeof localStorage === "undefined") return 0;
    const saved = Number(localStorage.getItem(LOCAL_LIKES_KEY) || "0");
    return Number.isFinite(saved) && saved >= 0 ? saved : 0;
  });
  const [particles, setParticles] = useState<HeartParticle[]>([]);
  const [pulseCount, setPulseCount] = useState(0);
  const [burstKey, setBurstKey] = useState(0);
  const particleIdRef = useRef(0);
  const pendingWritesRef = useRef(0);

  // Real-time Firestore counter subscription
  useEffect(() => {
    const { db, auth, isConfigured } = getChessFirebase();
    if (!db || !isConfigured || !auth?.currentUser) return undefined;

    const likesRef = doc(db, "os_stats", "likes");
    const unsub = onSnapshot(
      likesRef,
      (snap) => {
        if (!snap.exists()) return;
        const remoteCount = Number(snap.data()?.totalLikes ?? 0);
        if (Number.isFinite(remoteCount) && pendingWritesRef.current === 0) {
          setTotalLikes((prev) => Math.max(prev, remoteCount));
          try {
            localStorage.setItem(LOCAL_LIKES_KEY, String(remoteCount));
          } catch {}
        }
      },
      (err) => {
        console.warn("[HeartLikeApp] Like counter sync warning:", err.message);
      }
    );

    return unsub;
  }, []);

  const spawnHeartAnimation = useCallback(() => {
    const batch: HeartParticle[] = [];

    // 1. Radial Heart Blast from center button
    for (let i = 0; i < 14; i++) {
      const angle = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.35;
      const dist = 65 + Math.random() * 95;
      batch.push({
        id: ++particleIdRef.current,
        kind: "blast",
        x: 0,
        y: 0,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist - 20,
        size: 12 + Math.random() * 14,
        rotate: (Math.random() - 0.5) * 70,
        color: HEART_COLORS[i % HEART_COLORS.length],
        duration: 0.7 + Math.random() * 0.35,
        delay: Math.random() * 0.05,
      });
    }

    // 2. Heart Rain falling from the top of the popup
    for (let i = 0; i < 12; i++) {
      batch.push({
        id: ++particleIdRef.current,
        kind: "rain",
        x: 5 + Math.random() * 90, // percentage across width
        y: -12,
        dx: (Math.random() - 0.5) * 40,
        dy: 430 + Math.random() * 90,
        size: 10 + Math.random() * 14,
        rotate: (Math.random() - 0.5) * 90,
        color: HEART_COLORS[(i + 2) % HEART_COLORS.length],
        duration: 1.3 + Math.random() * 0.8,
        delay: Math.random() * 0.28,
      });
    }

    setParticles((prev) => [...prev.slice(-70), ...batch]);

    const batchIds = new Set(batch.map((p) => p.id));
    setTimeout(() => {
      setParticles((prev) => prev.filter((p) => !batchIds.has(p.id)));
    }, 2300);
  }, []);

  const handleLike = useCallback(() => {
    setPulseCount((c) => c + 1);
    setBurstKey((k) => k + 1);
    spawnHeartAnimation();

    setTotalLikes((prev) => {
      const next = prev + 1;
      try {
        localStorage.setItem(LOCAL_LIKES_KEY, String(next));
      } catch {}
      return next;
    });

    const { db, auth, isConfigured } = getChessFirebase();
    if (db && isConfigured && auth?.currentUser) {
      pendingWritesRef.current += 1;
      const likesRef = doc(db, "os_stats", "likes");
      void setDoc(
        likesRef,
        {
          totalLikes: increment(1),
          updatedAt: Date.now(),
        },
        { merge: true }
      )
        .catch((err) => {
          console.warn("[HeartLikeApp] Failed to increment remote likes:", err);
        })
        .finally(() => {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
        });
    }
  }, [spawnHeartAnimation]);

  return (
    <WindowChrome
      title="Like MONIX OS"
      onClose={onClose}
      onMinimize={onMinimize}
      isActive={isActive}
      onFocus={onFocus}
      initialX={initialX}
      initialY={initialY}
      width={380}
      height={460}
      zIndex={zIndex}
      defaultMaximized={false}
    >
      <div
        className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden select-none px-6 py-8 text-center"
        style={{
          background:
            "radial-gradient(circle at 50% 35%, rgba(244,63,94,0.18) 0%, rgba(15,23,42,0.96) 55%, #070b14 100%)",
        }}
      >
        {/* Heart Rain Layer */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
          {particles
            .filter((p) => p.kind === "rain")
            .map((p) => (
              <motion.div
                key={p.id}
                initial={{
                  left: `${p.x}%`,
                  top: "-24px",
                  opacity: 0.95,
                  scale: 0.7,
                  rotate: 0,
                }}
                animate={{
                  top: `${p.dy}px`,
                  x: p.dx,
                  opacity: [0.95, 1, 0],
                  scale: [0.8, 1.15, 0.85],
                  rotate: p.rotate,
                }}
                transition={{
                  duration: p.duration,
                  delay: p.delay,
                  ease: "easeIn",
                }}
                className="absolute"
                style={{ color: p.color }}
              >
                <Heart
                  style={{ width: p.size, height: p.size }}
                  fill="currentColor"
                />
              </motion.div>
            ))}
        </div>

        {/* Subtle ambient glow */}
        <div
          className="pointer-events-none absolute w-56 h-56 rounded-full blur-3xl opacity-30"
          style={{
            background: "radial-gradient(circle, #f43f5e 0%, transparent 70%)",
          }}
        />

        {/* Copy */}
        <div className="relative z-10 space-y-2 mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/12 border border-rose-400/25 text-rose-300 text-[11px] font-semibold tracking-wide">
            <Sparkles className="w-3 h-3" />
            <span>MONIX WebOS</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            If you like this OS
          </h2>
          <p className="text-xs sm:text-sm text-rose-100/70">
            Keep supporting us with your love!
          </p>
        </div>

        {/* Center Heart Blast + Interactive Button */}
        <div className="relative z-30 flex items-center justify-center my-2">
          {/* Expanding Blast Ring */}
          <AnimatePresence>
            {burstKey > 0 && (
              <motion.div
                key={`ring-${burstKey}`}
                initial={{ scale: 0.7, opacity: 0.85 }}
                animate={{ scale: 2.3, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.65, ease: "easeOut" }}
                className="pointer-events-none absolute w-24 h-24 rounded-full border-2 border-rose-400/70"
              />
            )}
          </AnimatePresence>

          {/* Radial Blast Particles */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {particles
              .filter((p) => p.kind === "blast")
              .map((p) => (
                <motion.div
                  key={p.id}
                  initial={{ x: 0, y: 0, scale: 0.3, opacity: 1, rotate: 0 }}
                  animate={{
                    x: p.dx,
                    y: p.dy,
                    scale: [0.5, 1.25, 0.4],
                    opacity: [1, 1, 0],
                    rotate: p.rotate,
                  }}
                  transition={{
                    duration: p.duration,
                    delay: p.delay,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="absolute"
                  style={{ color: p.color }}
                >
                  <Heart
                    style={{ width: p.size, height: p.size }}
                    fill="currentColor"
                  />
                </motion.div>
              ))}
          </div>

          <motion.button
            type="button"
            onClick={handleLike}
            whileHover={{ scale: 1.07 }}
            whileTap={{ scale: 0.86 }}
            animate={
              pulseCount > 0
                ? { scale: [1, 1.18, 1] }
                : undefined
            }
            transition={{ type: "spring", stiffness: 520, damping: 16 }}
            aria-label="Like MONIX WebOS"
            className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center cursor-pointer focus:outline-none"
            style={{
              background:
                "linear-gradient(135deg, #ff2e63 0%, #f43f5e 50%, #ec4899 100%)",
              boxShadow:
                "0 0 36px rgba(244,63,94,0.55), inset 0 2px 10px rgba(255,255,255,0.35)",
            }}
          >
            <Heart className="w-12 h-12 sm:w-14 sm:h-14 text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.35)]" fill="currentColor" />
          </motion.button>
        </div>

        {/* Live Like Counter */}
        <div className="relative z-10 mt-6 space-y-1.5">
          <motion.div
            key={totalLikes}
            initial={{ scale: 1.14, color: "#fda4af" }}
            animate={{ scale: 1, color: "#ffffff" }}
            transition={{ duration: 0.22 }}
            className="text-3xl sm:text-4xl font-black tabular-nums tracking-tight"
          >
            {totalLikes.toLocaleString()}
          </motion.div>
          <div className="text-[11px] uppercase tracking-[0.2em] text-rose-200/60 font-semibold">
            Total Likes
          </div>
          <p className="text-[11px] text-white/45 pt-1">
            Tap the heart to send love
          </p>
        </div>
      </div>
    </WindowChrome>
  );
}
