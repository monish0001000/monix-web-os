import { useState } from "react";
import WindowChrome from "./WindowChrome";
import { ExternalLink, RefreshCw, ShieldCheck, ShoppingBag } from "lucide-react";

interface FruitShopAppProps {
  onClose: () => void;
  onMinimize: () => void;
  isActive: boolean;
  onFocus: () => void;
  initialX?: number;
  initialY?: number;
  zIndex?: number;
}

type FruitShopTarget = {
  id: "hub" | "lab" | "secure";
  label: string;
  url: string;
  embeddable: boolean;
  note: string;
};

const TARGETS: FruitShopTarget[] = [
  {
    id: "hub",
    label: "Project Hub",
    url: "https://monix-fruit-shop-portal.vercel.app",
    embeddable: true,
    note: "Portal hub for Storefront A & Storefront B",
  },
  {
    id: "lab",
    label: "Storefront B (Lab)",
    url: "https://monix-vulnerable-lab.vercel.app",
    embeddable: true,
    note: "Educational API lab deployment",
  },
  {
    id: "secure",
    label: "Storefront A (Secure)",
    url: "https://monix-secure-store.vercel.app",
    embeddable: false,
    note: "Protected by X-Frame-Options: DENY & frame-ancestors 'none'",
  },
];

export default function FruitShopApp({
  onClose,
  onMinimize,
  isActive,
  onFocus,
  initialX,
  initialY,
  zIndex,
}: FruitShopAppProps) {
  const [selectedId, setSelectedId] = useState<FruitShopTarget["id"]>("hub");
  const [loaded, setLoaded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const activeTarget = TARGETS.find((t) => t.id === selectedId) || TARGETS[0];
  const isSmallViewport = typeof window !== "undefined" && window.innerWidth < 768;

  const handleSelectTarget = (id: FruitShopTarget["id"]) => {
    if (id === selectedId) return;
    setSelectedId(id);
    setLoaded(false);
  };

  return (
    <WindowChrome
      title="MONIX Market — Fruit Shop"
      onClose={onClose}
      onMinimize={onMinimize}
      isActive={isActive}
      onFocus={onFocus}
      initialX={initialX}
      initialY={initialY}
      width={1040}
      height={660}
      zIndex={zIndex}
      defaultMaximized={isSmallViewport}
    >
      <div className="w-full h-full flex flex-col overflow-hidden bg-[#0f1419] text-slate-100">
        {/* Compact Responsive Top Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 sm:px-3 py-1.5 border-b border-white/10 bg-[#141a22] shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-bold text-orange-400 shrink-0 mr-1">
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">MONIX Market</span>
            </div>

            {TARGETS.map((t) => {
              const active = t.id === selectedId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectTarget(t.id)}
                  className="px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap"
                  style={{
                    background: active ? "rgba(251, 146, 60, 0.2)" : "rgba(255, 255, 255, 0.05)",
                    color: active ? "#fb923c" : "#cbd5e1",
                    border: active
                      ? "1px solid rgba(251, 146, 60, 0.5)"
                      : "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeTarget.embeddable && (
              <button
                type="button"
                onClick={() => {
                  setLoaded(false);
                  setReloadKey((k) => k + 1);
                }}
                className="p-1.5 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 transition-colors"
                title="Reload current view"
                aria-label="Reload Fruit Shop"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
            <a
              href={activeTarget.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 transition-colors whitespace-nowrap"
              title={`Open ${activeTarget.label} in new browser tab`}
            >
              <ExternalLink className="w-3 h-3" />
              <span className="hidden sm:inline">Open Tab</span>
            </a>
          </div>
        </div>

        {/* Content Viewport */}
        <div className="relative flex-1 w-full h-full bg-white overflow-hidden">
          {!activeTarget.embeddable ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#0f1419] text-slate-200 gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="max-w-md space-y-1.5">
                <h3 className="text-base font-bold text-white">Storefront A — Hardened Security Mode</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {activeTarget.url} enforces <code className="text-emerald-400">X-Frame-Options: DENY</code> and{" "}
                  <code className="text-emerald-400">Content-Security-Policy: frame-ancestors 'none'</code>, so browsers block iframe embedding by design.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <a
                  href={activeTarget.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Storefront A in New Tab
                </a>
                <button
                  type="button"
                  onClick={() => handleSelectTarget("hub")}
                  className="px-4 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 transition-colors"
                >
                  Back to Project Hub
                </button>
              </div>
            </div>
          ) : (
            <>
              {!loaded && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "#0f1419",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 14,
                    zIndex: 2,
                  }}
                >
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      border: "3px solid rgba(251,146,60,0.22)",
                      borderTop: "3px solid #fb923c",
                      borderRadius: "50%",
                      animation: "spin 0.8s linear infinite",
                    }}
                  />
                  <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                  <span style={{ color: "rgba(255,255,255,0.65)", fontSize: 12, fontFamily: "'Ubuntu', sans-serif" }}>
                    Loading {activeTarget.label}…
                  </span>
                </div>
              )}
              <iframe
                key={`${activeTarget.id}_${reloadKey}`}
                src={activeTarget.url}
                title={`MONIX Market — ${activeTarget.label}`}
                onLoad={() => setLoaded(true)}
                className="w-full h-full border-0 block"
                style={{
                  opacity: loaded ? 1 : 0,
                  transition: "opacity 0.25s ease",
                }}
              />
            </>
          )}
        </div>
      </div>
    </WindowChrome>
  );
}
