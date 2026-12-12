import { useState } from "react";
import WindowChrome from "./WindowChrome";
import { Check, Copy, ExternalLink, Globe, RefreshCw, ShieldCheck, ShoppingBag } from "lucide-react";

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
  badge: string;
  note: string;
};

const TARGETS: FruitShopTarget[] = [
  {
    id: "hub",
    label: "Project Hub",
    url: "https://monix-fruit-shop-portal.vercel.app",
    embeddable: true,
    badge: "LIVE",
    note: "Portal hub for Storefront A & Storefront B",
  },
  {
    id: "lab",
    label: "Storefront B (Lab)",
    url: "https://monix-vulnerable-lab.vercel.app",
    embeddable: true,
    badge: "LAB",
    note: "Educational API lab deployment",
  },
  {
    id: "secure",
    label: "Storefront A (Secure)",
    url: "https://monix-secure-store.vercel.app",
    embeddable: false,
    badge: "HARDENED",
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
  const [copiedUrl, setCopiedUrl] = useState(false);

  const activeTarget = TARGETS.find((t) => t.id === selectedId) || TARGETS[0];
  const isSmallViewport = typeof window !== "undefined" && window.innerWidth < 768;

  const handleSelectTarget = (id: FruitShopTarget["id"]) => {
    if (id === selectedId) return;
    setSelectedId(id);
    setLoaded(false);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(activeTarget.url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard optional
    }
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
      width={1060}
      height={680}
      zIndex={zIndex}
      defaultMaximized={isSmallViewport}
    >
      <div className="w-full h-full flex flex-col overflow-hidden bg-[#0b1016] text-slate-100">
        {/* Sleek Glassmorphic App Header & Environment Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-white/10 bg-gradient-to-r from-[#131a24] via-[#101620] to-[#131a24] shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-400 shrink-0">
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="text-[11px] font-bold tracking-wide">MONIX Market</span>
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/35 border border-white/10">
              {TARGETS.map((t) => {
                const active = t.id === selectedId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTarget(t.id)}
                    className="px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap flex items-center gap-1.5"
                    style={{
                      background: active
                        ? "linear-gradient(135deg, rgba(251,146,60,0.28), rgba(234,88,12,0.22))"
                        : "transparent",
                      color: active ? "#fdba74" : "#94a3b8",
                      border: active
                        ? "1px solid rgba(251, 146, 60, 0.45)"
                        : "1px solid transparent",
                    }}
                  >
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/40 border border-white/10 text-[11px] font-mono text-slate-300">
              <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="truncate max-w-[230px]">{activeTarget.url.replace("https://", "")}</span>
              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {activeTarget.badge}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="p-0.5 text-slate-400 hover:text-white transition-colors"
                title="Copy URL"
                aria-label="Copy Fruit Shop URL"
              >
                {copiedUrl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>

            {activeTarget.embeddable && (
              <button
                type="button"
                onClick={() => {
                  setLoaded(false);
                  setReloadKey((k) => k + 1);
                }}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 transition-colors"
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
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/35 text-[11px] font-semibold text-orange-300 transition-colors whitespace-nowrap"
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
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-[#0b1016] to-[#111822] text-slate-200 gap-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-500/10">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <div className="max-w-md space-y-2">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  SECURITY POLICY ENFORCED
                </div>
                <h3 className="text-base font-bold text-white">Storefront A — Hardened Security Mode</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {activeTarget.url} enforces <code className="text-emerald-400">X-Frame-Options: DENY</code> and{" "}
                  <code className="text-emerald-400">Content-Security-Policy: frame-ancestors 'none'</code>, so browsers block iframe embedding by design.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <a
                  href={activeTarget.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 hover:opacity-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-orange-500/20 transition-all"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Storefront A in New Tab
                </a>
                <button
                  type="button"
                  onClick={() => handleSelectTarget("hub")}
                  className="px-4 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 transition-colors"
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
                    background: "#0b1016",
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
                      border: "3px solid rgba(251,146,60,0.2)",
                      borderTop: "3px solid #fb923c",
                      borderRadius: "50%",
                      animation: "spin 0.8s linear infinite",
                    }}
                  />
                  <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                  <span style={{ color: "rgba(255,255,255,0.7)", fontSize: 12, fontFamily: "'Ubuntu', sans-serif" }}>
                    Connecting to {activeTarget.label}…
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
