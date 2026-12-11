import React from "react";
import { Zap, Flame, Clock, BookOpen } from "lucide-react";
import type { TimeControl } from "@/lib/chess/types";
import { ALL_SEVEN_TIME_CONTROLS, useChessTheme, type TimeControlMeta } from "./chessTheme";

interface TimeControlSelectorProps {
  selected: TimeControl;
  onSelect: (tc: TimeControl) => void;
  disabled?: boolean;
  compact?: boolean;
}

function getCategoryIcon(category: TimeControlMeta["category"]) {
  switch (category) {
    case "Bullet":
      return <Zap className="w-3.5 h-3.5 text-amber-500" />;
    case "Blitz":
      return <Flame className="w-3.5 h-3.5 text-orange-500" />;
    case "Rapid":
      return <Clock className="w-3.5 h-3.5 text-emerald-600" />;
    case "Classical":
      return <BookOpen className="w-3.5 h-3.5 text-blue-600" />;
  }
}

export default function TimeControlSelector({
  selected,
  onSelect,
  disabled = false,
  compact = false,
}: TimeControlSelectorProps) {
  const { palette } = useChessTheme();
  const isLight = palette.mode === "light";

  const categories: Array<TimeControlMeta["category"]> = ["Bullet", "Blitz", "Rapid", "Classical"];

  return (
    <div className="space-y-3">
      {categories.map((category) => {
        const items = ALL_SEVEN_TIME_CONTROLS.filter((t) => t.category === category);
        return (
          <div key={category} className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: palette.textMuted }}>
              {getCategoryIcon(category)}
              <span>{category}</span>
            </div>
            <div className={`grid gap-2 ${items.length === 1 ? "grid-cols-1" : items.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
              {items.map((tc) => {
                const isSelected = (selected as string) === tc.id;
                return (
                  <button
                    key={tc.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelect(tc.id as TimeControl)}
                    className={`rounded-lg border text-left transition-all disabled:opacity-50 ${
                      compact ? "px-2.5 py-2" : "px-3 py-2.5"
                    }`}
                    style={{
                      background: isSelected
                        ? palette.accentBg
                        : isLight
                        ? palette.surfaceAlt
                        : palette.surfaceAlt,
                      borderColor: isSelected ? palette.accent : palette.surfaceBorder,
                      boxShadow: isSelected
                        ? `0 0 0 1px ${palette.accent}`
                        : "none",
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`font-bold ${compact ? "text-xs" : "text-sm"}`}
                        style={{ color: isSelected ? palette.accentText : palette.textPrimary }}
                      >
                        {tc.label}
                      </span>
                    </div>
                    {!compact && (
                      <div className="text-[11px] mt-0.5 truncate" style={{ color: palette.textMuted }}>
                        {tc.description}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
