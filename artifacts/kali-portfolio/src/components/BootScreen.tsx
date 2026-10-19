import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import bootVideo from "@assets/boot_1775198015682.mp4";
import { Volume2, VolumeX } from "lucide-react";

interface BootScreenProps {
  onComplete: () => void;
}

export default function BootScreen({ onComplete }: BootScreenProps) {
  const [hasInteracted, setHasInteracted] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const startBootWithAudio = () => {
    setHasInteracted(true);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.muted = false;
      videoRef.current.volume = 1.0;
      const promise = videoRef.current.play();
      if (promise !== undefined) {
        promise.catch((err) => {
          console.warn("[BootScreen] Autoplay with sound restricted, attempting unmuted retry:", err);
          // If browser policy blocked unmuted, retry muted then prompt user
          if (videoRef.current) {
            videoRef.current.muted = true;
            setIsMuted(true);
            videoRef.current.play().catch(() => onComplete());
          }
        });
      }
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (videoRef.current) {
      const nextMuted = !videoRef.current.muted;
      videoRef.current.muted = nextMuted;
      videoRef.current.volume = 1.0;
      setIsMuted(nextMuted);
    }
  };

  // Keyboard support: Enter or Space starts boot immediately
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!hasInteracted && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        startBootWithAudio();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasInteracted]);

  return (
    <motion.div
      className="fixed inset-0 select-none bg-black overflow-hidden"
      style={{ zIndex: 9999 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
    >
      {/* Video is always mounted so browser prepares hardware decoder & audio pipeline */}
      <video
        ref={videoRef}
        src={bootVideo}
        playsInline
        preload="auto"
        onEnded={() => onComplete()}
        onError={() => onComplete()}
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
          hasInteracted ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Grub Loader Overlay (visible before interaction) */}
      <AnimatePresence>
        {!hasInteracted && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="absolute inset-0 w-full h-full bg-black bg-cover bg-center bg-no-repeat cursor-pointer flex flex-col justify-end p-8"
            style={{ backgroundImage: "url('/grub_loader.svg')" }}
            onClick={startBootWithAudio}
          >
            <div className="mx-auto mb-6 px-4 py-2 rounded-full bg-black/60 border border-cyan-500/40 backdrop-blur-md flex items-center gap-2 text-cyan-300 text-xs font-mono tracking-widest shadow-[0_0_20px_rgba(0,240,255,0.3)] animate-pulse">
              <Volume2 size={14} className="text-cyan-400" />
              <span>CLICK ANYWHERE OR PRESS ENTER TO BOOT MONIX OS (AUDIO ENABLED)</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Audio toggle overlay during playback */}
      {hasInteracted && (
        <button
          onClick={toggleMute}
          className="absolute top-6 right-6 p-2.5 rounded-full bg-black/50 hover:bg-black/80 border border-white/20 text-white/80 hover:text-white transition-all backdrop-blur-md z-10"
          title={isMuted ? "Unmute Audio" : "Mute Audio"}
        >
          {isMuted ? <VolumeX size={16} className="text-red-400" /> : <Volume2 size={16} className="text-cyan-400" />}
        </button>
      )}
    </motion.div>
  );
}
