import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { clampMenuPosition } from "@/lib/desktopLayout";

export type ContextMenuEntry =
  | {
      type?: "item";
      id: string;
      label: string;
      icon: React.ReactNode;
      shortcut?: string;
      danger?: boolean;
      disabled?: boolean;
      action: () => void;
    }
  | {
      type: "separator";
      id: string;
    };

interface ContextMenuSurfaceProps {
  x: number;
  y: number;
  items: ContextMenuEntry[];
  onClose: () => void;
  zIndex?: number;
  minWidth?: number;
  bottomReserve?: number;
  variant?: "desktop" | "cyber";
  ariaLabel?: string;
}

export default function ContextMenuSurface({
  x,
  y,
  items,
  onClose,
  zIndex = 500,
  minWidth = 216,
  bottomReserve = 56,
  variant = "desktop",
  ariaLabel = "Context menu",
}: ContextMenuSurfaceProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const selectableIndices = useMemo(() => {
    const indices: number[] = [];
    items.forEach((entry, idx) => {
      if (entry.type !== "separator" && !entry.disabled) {
        indices.push(idx);
      }
    });
    return indices;
  }, [items]);

  // Compute initial clamped estimate immediately so first paint is never wildly offscreen
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number }>(() => {
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 720;
    const estHeight = items.reduce(
      (acc, entry) => acc + (entry.type === "separator" ? 9 : 34),
      12
    );
    return clampMenuPosition({
      x,
      y,
      menuWidth: minWidth,
      menuHeight: estHeight,
      viewportWidth: vw,
      viewportHeight: vh,
      bottomReserve,
    });
  });

  // Refine position using actual rendered dimensions before browser paint
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const clamped = clampMenuPosition({
      x,
      y,
      menuWidth: rect.width || minWidth,
      menuHeight: rect.height || 240,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      bottomReserve,
    });
    setPos(clamped);
  }, [x, y, items, minWidth, bottomReserve]);

  // Outside click / right-click / blur / resize / keyboard navigation & Escape dismissal
  useEffect(() => {
    const handlePointerOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (selectableIndices.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => {
          const curPos = selectableIndices.indexOf(prev);
          const nextPos = curPos === -1 || curPos === selectableIndices.length - 1 ? 0 : curPos + 1;
          return selectableIndices[nextPos];
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => {
          const curPos = selectableIndices.indexOf(prev);
          const nextPos = curPos <= 0 ? selectableIndices.length - 1 : curPos - 1;
          return selectableIndices[nextPos];
        });
      } else if (e.key === "Home") {
        e.preventDefault();
        setActiveIndex(selectableIndices[0]);
      } else if (e.key === "End") {
        e.preventDefault();
        setActiveIndex(selectableIndices[selectableIndices.length - 1]);
      } else if ((e.key === "Enter" || e.key === " ") && activeIndex >= 0) {
        const entry = items[activeIndex];
        if (entry && entry.type !== "separator" && !entry.disabled) {
          e.preventDefault();
          entry.action();
          onClose();
        }
      }
    };

    const handleDismiss = () => onClose();

    document.addEventListener("mousedown", handlePointerOutside, true);
    document.addEventListener("touchstart", handlePointerOutside, true);
    document.addEventListener("contextmenu", handlePointerOutside, true);
    document.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("blur", handleDismiss);
    window.addEventListener("resize", handleDismiss);

    return () => {
      document.removeEventListener("mousedown", handlePointerOutside, true);
      document.removeEventListener("touchstart", handlePointerOutside, true);
      document.removeEventListener("contextmenu", handlePointerOutside, true);
      document.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("blur", handleDismiss);
      window.removeEventListener("resize", handleDismiss);
    };
  }, [onClose, items, selectableIndices, activeIndex]);

  const isCyber = variant === "cyber";

  return (
    <motion.div
      ref={menuRef}
      role="menu"
      aria-label={ariaLabel}
      initial={{ opacity: 0, y: -4, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -2, scale: 0.97 }}
      transition={{ duration: 0.11, ease: "easeOut" }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed font-sans select-none overflow-y-auto"
      style={{
        left: pos.left,
        top: pos.top,
        minWidth,
        maxWidth: "calc(100vw - 16px)",
        maxHeight: pos.maxHeight,
        zIndex,
        padding: "6px",
        borderRadius: 10,
        background: isCyber
          ? "rgba(9, 12, 18, 0.96)"
          : "rgba(18, 20, 28, 0.96)",
        backdropFilter: "blur(20px) saturate(160%)",
        WebkitBackdropFilter: "blur(20px) saturate(160%)",
        border: isCyber
          ? "1px solid rgba(0, 240, 255, 0.22)"
          : "1px solid rgba(255, 255, 255, 0.12)",
        boxShadow: isCyber
          ? "0 16px 44px rgba(0, 0, 0, 0.85), 0 0 24px rgba(0, 240, 255, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.06)"
          : "0 16px 44px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.07)",
      }}
    >
      <div className="flex flex-col gap-0.5">
        {items.map((entry, idx) => {
          if (entry.type === "separator") {
            return (
              <div
                key={entry.id}
                role="separator"
                className="h-px my-1 mx-1.5"
                style={{
                  background: isCyber
                    ? "rgba(0, 240, 255, 0.14)"
                    : "rgba(255, 255, 255, 0.09)",
                }}
              />
            );
          }

          const isHighlighted = activeIndex === idx;
          const isDanger = Boolean(entry.danger);
          const isDisabled = Boolean(entry.disabled);

          return (
            <button
              key={entry.id}
              type="button"
              role="menuitem"
              disabled={isDisabled}
              onMouseEnter={() => {
                if (!isDisabled) setActiveIndex(idx);
              }}
              onMouseLeave={() => {
                if (activeIndex === idx) setActiveIndex(-1);
              }}
              onClick={() => {
                if (isDisabled) return;
                entry.action();
                onClose();
              }}
              className="group w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-left transition-all duration-100 outline-none"
              style={{
                cursor: isDisabled ? "not-allowed" : "pointer",
                opacity: isDisabled ? 0.45 : 1,
                background: isHighlighted
                  ? isDanger
                    ? "rgba(239, 68, 68, 0.16)"
                    : isCyber
                    ? "rgba(0, 240, 255, 0.12)"
                    : "rgba(56, 189, 248, 0.16)"
                  : "transparent",
                color: isDanger
                  ? isHighlighted
                    ? "#fca5a5"
                    : "#f87171"
                  : isHighlighted
                  ? "#ffffff"
                  : "rgba(229, 231, 235, 0.9)",
              }}
            >
              <span
                className="shrink-0 flex items-center justify-center w-4 h-4 transition-colors"
                style={{
                  color: isDanger
                    ? "#f87171"
                    : isHighlighted
                    ? isCyber
                      ? "#00f0ff"
                      : "#38bdf8"
                    : isCyber
                    ? "rgba(0, 240, 255, 0.75)"
                    : "rgba(156, 163, 175, 0.9)",
                }}
              >
                {entry.icon}
              </span>

              <span className="flex-1 text-[12.5px] font-medium tracking-[0.01em] truncate leading-tight">
                {entry.label}
              </span>

              {entry.shortcut && (
                <span className="shrink-0 text-[10px] font-mono tracking-tight text-white/35 pl-3">
                  {entry.shortcut}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}
