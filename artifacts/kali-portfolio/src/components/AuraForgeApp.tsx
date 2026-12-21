import { useState, useEffect, useCallback } from "react";
import { Wand2, Pin, Loader2, Sparkles, Trash2, Play } from "lucide-react";
import WindowChrome from "./WindowChrome";
import { useOSStore } from "@/lib/store";
import type { ForgeAppSpec } from "@/lib/osMemoryService";

interface AuraForgeAppProps {
  onClose: () => void;
  onMinimize: () => void;
  isActive: boolean;
  onFocus: () => void;
  initialX?: number;
  initialY?: number;
  zIndex?: number;
  forgeAppId?: string;
}

const STARTER_PROMPTS = [
  "Subnet CIDR Calculator",
  "Live Crypto Portfolio Tracker",
  "Pomodoro Focus Timer",
  "JSON Formatter & Validator",
];

function buildLocalTemplateHtml(prompt: string): { title: string; html: string } {
  const lower = prompt.toLowerCase();

  if (lower.includes("cidr") || lower.includes("subnet")) {
    return {
      title: "Subnet CIDR Calculator",
      html: `<!doctype html><html><body style="margin:0;font-family:system-ui;background:#0b111e;color:#e2e8f0;padding:20px">
      <h2 style="margin:0 0 12px;color:#38bdf8">Subnet CIDR Calculator</h2>
      <div style="display:flex;gap:8px;margin-bottom:14px">
        <input id="cidr" value="192.168.1.0/24" style="flex:1;padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff" />
        <button onclick="calc()" style="padding:10px 16px;border-radius:8px;border:0;background:#0ea5e9;color:#fff;font-weight:700;cursor:pointer">Calculate</button>
      </div>
      <pre id="out" style="background:#0f172a;padding:14px;border-radius:10px;border:1px solid #1e293b;line-height:1.6"></pre>
      <script>
        function intToIp(n){return [(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255].join('.');}
        function calc(){
          const [ip,p]=document.getElementById('cidr').value.trim().split('/');
          const prefix=Math.max(0,Math.min(32,parseInt(p||'24',10)));
          const parts=ip.split('.').map(Number);
          if(parts.length!==4||parts.some(x=>isNaN(x)||x<0||x>255)){document.getElementById('out').textContent='Invalid IPv4 CIDR';return;}
          const ipInt=((parts[0]<<24)|(parts[1]<<16)|(parts[2]<<8)|parts[3])>>>0;
          const mask=prefix===0?0:(0xffffffff<<(32-prefix))>>>0;
          const net=(ipInt&mask)>>>0;
          const bcast=(net|(~mask>>>0))>>>0;
          const hosts=prefix>=31?(prefix===32?1:2):Math.pow(2,32-prefix)-2;
          document.getElementById('out').textContent=
            'Network:   '+intToIp(net)+'/'+prefix+'\\n'+
            'Netmask:   '+intToIp(mask)+'\\n'+
            'Broadcast: '+intToIp(bcast)+'\\n'+
            'First IP:  '+intToIp(prefix>=31?net:net+1)+'\\n'+
            'Last IP:   '+intToIp(prefix>=31?bcast:bcast-1)+'\\n'+
            'Usable:    '+hosts.toLocaleString()+' hosts';
        }
        calc();
      </script></body></html>`,
    };
  }

  if (lower.includes("crypto") || lower.includes("portfolio")) {
    return {
      title: "Crypto Portfolio Tracker",
      html: `<!doctype html><html><body style="margin:0;font-family:system-ui;background:#0b111e;color:#e2e8f0;padding:20px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <h2 style="margin:0;color:#34d399">Live Crypto Tracker</h2>
        <button onclick="load()" style="padding:6px 12px;border-radius:8px;border:0;background:#10b981;color:#052e16;font-weight:700;cursor:pointer">Refresh</button>
      </div>
      <div id="grid" style="display:grid;gap:10px"></div>
      <script>
        async function load(){
          const g=document.getElementById('grid');
          g.innerHTML='<div>Fetching live CoinGecko prices...</div>';
          try{
            const r=await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true');
            const d=await r.json();
            g.innerHTML=Object.entries(d).map(([k,v])=>'<div style="display:flex;justify-content:space-between;padding:12px;border-radius:10px;background:#111827;border:1px solid #1f2937"><strong style="text-transform:uppercase">'+k+'</strong><span>$'+v.usd.toLocaleString()+' <small style="color:'+(v.usd_24h_change>=0?'#34d399':'#f87171')+'">('+v.usd_24h_change.toFixed(2)+'%)</small></span></div>').join('');
          }catch(e){g.innerHTML='<div>Offline or rate-limited. Click Refresh to retry.</div>';}
        }
        load();
      </script></body></html>`,
    };
  }

  if (lower.includes("pomodoro") || lower.includes("timer")) {
    return {
      title: "Pomodoro Focus Timer",
      html: `<!doctype html><html><body style="margin:0;font-family:system-ui;background:#0b111e;color:#f8fafc;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh">
      <div style="font-size:12px;letter-spacing:0.2em;color:#38bdf8;margin-bottom:8px">FOCUS SESSION</div>
      <div id="t" style="font-size:56px;font-weight:800;font-variant-numeric:tabular-nums">25:00</div>
      <div style="display:flex;gap:10px;margin-top:16px">
        <button onclick="toggle()" id="btn" style="padding:10px 20px;border-radius:10px;border:0;background:#0ea5e9;color:#fff;font-weight:700;cursor:pointer">Start</button>
        <button onclick="reset()" style="padding:10px 16px;border-radius:10px;border:1px solid #334155;background:transparent;color:#cbd5e1;cursor:pointer">Reset</button>
      </div>
      <script>
        let sec=1500,iv=null;
        function draw(){const m=String(Math.floor(sec/60)).padStart(2,'0'),s=String(sec%60).padStart(2,'0');document.getElementById('t').textContent=m+':'+s;}
        function toggle(){if(iv){clearInterval(iv);iv=null;document.getElementById('btn').textContent='Start';}else{document.getElementById('btn').textContent='Pause';iv=setInterval(()=>{if(sec>0){sec--;draw();}else{clearInterval(iv);iv=null;}},1000);}}
        function reset(){clearInterval(iv);iv=null;sec=1500;document.getElementById('btn').textContent='Start';draw();}
      </script></body></html>`,
    };
  }

  const safeTitle = prompt.slice(0, 32) || "AURA Mini-App";
  return {
    title: safeTitle,
    html: `<!doctype html><html><body style="margin:0;font-family:system-ui;background:#0b111e;color:#e2e8f0;padding:20px">
      <h2 style="margin:0 0 10px;color:#a78bfa">${safeTitle}</h2>
      <p style="font-size:13px;color:#94a3b8;margin-bottom:14px">Interactive JSON & Text Utility generated by AURA Forge</p>
      <textarea id="in" rows="6" placeholder="Paste JSON or text here..." style="width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff"></textarea>
      <div style="display:flex;gap:8px;margin:10px 0">
        <button onclick="fmt()" style="padding:8px 14px;border-radius:8px;border:0;background:#8b5cf6;color:#fff;font-weight:700;cursor:pointer">Format JSON</button>
        <button onclick="b64()" style="padding:8px 14px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer">Base64 Encode</button>
      </div>
      <pre id="out" style="background:#0f172a;padding:12px;border-radius:10px;border:1px solid #1e293b;overflow:auto"></pre>
      <script>
        function fmt(){try{document.getElementById('out').textContent=JSON.stringify(JSON.parse(document.getElementById('in').value),null,2);}catch(e){document.getElementById('out').textContent='Error: '+e.message;}}
        function b64(){document.getElementById('out').textContent=btoa(unescape(encodeURIComponent(document.getElementById('in').value)));}
      </script></body></html>`,
  };
}

async function generateForgeHtml(prompt: string): Promise<{ title: string; html: string }> {
  const groqKey = (import.meta.env.VITE_GROQ_API_KEY as string | undefined)?.trim();
  if (groqKey) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          temperature: 0.25,
          max_tokens: 1800,
          messages: [
            {
              role: "system",
              content:
                "Generate a self-contained, single-file HTML5/CSS/JS interactive dark-mode mini-app for the user's request. Return ONLY raw HTML starting with <!doctype html> and no markdown fences.",
            },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const raw = String(data?.choices?.[0]?.message?.content || "")
          .replace(/^```html\s*/i, "")
          .replace(/```$/i, "")
          .trim();
        if (raw.toLowerCase().includes("<html") && raw.toLowerCase().includes("</html>")) {
          return {
            title: prompt.trim().slice(0, 34),
            html: raw,
          };
        }
      }
    } catch (err) {
      console.warn("[AuraForge] LLM generation fallback:", err);
    }
  }
  return buildLocalTemplateHtml(prompt);
}

export default function AuraForgeApp({
  onClose,
  onMinimize,
  isActive,
  onFocus,
  initialX,
  initialY,
  zIndex,
  forgeAppId,
}: AuraForgeAppProps) {
  const forgeApps = useOSStore((s) => s.forgeApps);
  const addForgeApp = useOSStore((s) => s.addForgeApp);
  const removeForgeApp = useOSStore((s) => s.removeForgeApp);

  const existingSpec = forgeAppId
    ? forgeApps.find((a) => a.id === forgeAppId) || null
    : null;

  const [prompt, setPrompt] = useState(existingSpec?.prompt || "");
  const [activeSpec, setActiveSpec] = useState<ForgeAppSpec | null>(existingSpec);
  const [isGenerating, setIsGenerating] = useState(false);

  const handleGenerate = useCallback(async (targetPrompt: string) => {
    const clean = targetPrompt.trim();
    if (!clean) return;
    setIsGenerating(true);
    try {
      const { title, html } = await generateForgeHtml(clean);
      const spec: ForgeAppSpec = {
        id: `forge_${Date.now().toString(36)}`,
        title,
        prompt: clean,
        html,
        pinnedToDesktop: false,
        createdAt: Date.now(),
      };
      setActiveSpec(spec);
    } finally {
      setIsGenerating(false);
    }
  }, []);

  useEffect(() => {
    const onGen = (e: Event) => {
      const p = (e as CustomEvent<{ prompt?: string }>).detail?.prompt;
      if (p) {
        setPrompt(p);
        void handleGenerate(p);
      }
    };
    window.addEventListener("monix-forge-generate", onGen);
    return () => window.removeEventListener("monix-forge-generate", onGen);
  }, [handleGenerate]);

  return (
    <WindowChrome
      title={activeSpec ? `AURA Forge — ${activeSpec.title}` : "AURA Forge — Generative App Canvas"}
      onClose={onClose}
      onMinimize={onMinimize}
      isActive={isActive}
      onFocus={onFocus}
      initialX={initialX}
      initialY={initialY}
      width={860}
      height={600}
      zIndex={zIndex}
    >
      <div className="w-full h-full flex flex-col bg-[#080d18] text-white overflow-hidden">
        {/* Top Generator Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleGenerate(prompt);
          }}
          className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2.5 border-b border-white/10 bg-[#0d1526]"
        >
          <Wand2 className="w-4 h-4 text-purple-400 shrink-0" />
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder='Describe any mini-app (e.g. "Subnet CIDR Calculator" or "Crypto Tracker")'
            className="flex-1 min-w-[180px] bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder-white/40 focus:outline-none focus:border-purple-400/60"
          />
          <button
            type="submit"
            disabled={!prompt.trim() || isGenerating}
            className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{isGenerating ? "Forging..." : "Forge App"}</span>
          </button>
          {activeSpec && (
            <button
              type="button"
              onClick={() => addForgeApp({ ...activeSpec, pinnedToDesktop: true })}
              className="px-3 py-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Pin className="w-3.5 h-3.5" />
              <span>Pin to OS</span>
            </button>
          )}
        </form>

        {/* Main Canvas */}
        {activeSpec ? (
          <iframe
            title={activeSpec.title}
            srcDoc={activeSpec.html}
            sandbox="allow-scripts"
            className="w-full flex-1 border-none bg-[#0b111e]"
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-5 overflow-y-auto">
            <div className="w-14 h-14 rounded-2xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center">
              <Wand2 className="w-7 h-7 text-purple-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Zero-Install Generative Apps</h2>
              <p className="text-xs text-white/55 mt-1 max-w-md">
                Describe any utility, dashboard, or calculator and AURA Forge builds a sandboxed interactive mini-app right inside MONIX WebOS.
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-2 max-w-lg">
              {STARTER_PROMPTS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    setPrompt(sp);
                    void handleGenerate(sp);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-purple-500/15 hover:border-purple-400/40 text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3 h-3 text-purple-400" />
                  <span>{sp}</span>
                </button>
              ))}
            </div>

            {forgeApps.length > 0 && (
              <div className="w-full max-w-md pt-3 border-t border-white/10 space-y-2 text-left">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                  Pinned Mini-Apps
                </div>
                {forgeApps.map((fa) => (
                  <div
                    key={fa.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl border border-white/10 bg-white/5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPrompt(fa.prompt);
                        setActiveSpec(fa);
                      }}
                      className="text-xs font-semibold text-white hover:text-purple-300 truncate cursor-pointer"
                    >
                      {fa.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeForgeApp(fa.id)}
                      className="p-1 text-white/40 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </WindowChrome>
  );
}
