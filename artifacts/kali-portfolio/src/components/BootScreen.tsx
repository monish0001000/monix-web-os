import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import bootVideo from "@assets/boot_1775198015682.mp4";

interface BootScreenProps {
  onComplete: () => void;
}

export default function BootScreen({ onComplete }: BootScreenProps) {
  const [hasInteracted, setHasInteracted] = useState(false);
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
          if (videoRef.current) {
            videoRef.current.muted = true;
            videoRef.current.play().catch(() => onComplete());
          }
        });
      }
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

      {/* Grub Loader Overlay (Clean image only — no text overlays) */}
      <AnimatePresence>
        {!hasInteracted && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="absolute inset-0 w-full h-full bg-black bg-cover bg-center bg-no-repeat cursor-pointer"
            style={{ backgroundImage: "url('/grub_loader.svg')" }}
            onClick={startBootWithAudio}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
