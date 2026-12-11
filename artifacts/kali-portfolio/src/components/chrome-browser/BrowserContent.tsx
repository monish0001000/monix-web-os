import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  Sparkles,
  Plus,
  Settings,
  ExternalLink,
  Globe,
  RotateCw,
  Clock,
  Star,
  Trash2,
  Copy,
  Check,
  ArrowRight,
  Download,
  FolderOpen,
  FileText,
  Sun,
  Moon,
  AlertTriangle,
  Square,
  RefreshCw,
  Pencil,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  Tab,
  HistoryEntry,
  Bookmark,
  Download as DownloadType,
  BrowserPreferences,
  SearchEngine,
} from './types';
import {
  checkApiServerAvailable,
  resetApiServerCache,
  formatBytes,
  formatSpeed,
  parseOmniboxInput,
} from './browserUtils';
import { cn } from '@/lib/utils';
import { queryAuraEngine } from '@/lib/AuraModelEngine';
import ReactMarkdown from 'react-markdown';
import { SearchResultsPage } from './SearchResultsPage';

interface Message {
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
  latencyMs?: number;
}

interface BrowserContentProps {
  tab: Tab;
  onLoadComplete: (tabId: string) => void;
  onNavigate: (url: string) => void;
  onOpenNewTab?: (url: string) => void;
  onAskAI: (query: string) => void;
  onUpdateTitle?: (tabId: string, title: string, favicon?: string) => void;
  historyEntries?: HistoryEntry[];
  onRemoveHistoryItem?: (id: string) => void;
  onClearHistory?: () => void;
  bookmarks?: Bookmark[];
  onAddBookmark?: (title: string, url: string) => void;
  onUpdateBookmark?: (id: string, title: string, url: string) => void;
  onRemoveBookmark?: (id: string) => void;
  preferences: BrowserPreferences;
  onUpdatePreferences: (patch: Partial<BrowserPreferences>) => void;
  downloads?: DownloadType[];
  onDownload?: (url: string, filename?: string, opts?: { useSavePicker?: boolean }) => void;
  onCancelDownload?: (id: string) => void;
  onRetryDownload?: (dl: DownloadType) => void;
  onDownloadSample?: (type?: 'pdf' | 'report' | 'image' | 'script') => void;
  onRemoveDownload?: (id: string) => void;
  onClearCompletedDownloads?: () => void;
  isIncognito?: boolean;
}

const DEFAULT_SHORTCUTS = [
  { title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Operating_system', icon: 'https://en.wikipedia.org/favicon.ico' },
  { title: 'GitHub', url: 'https://github.com', icon: 'https://github.com/favicon.ico' },
  { title: 'MDN Docs', url: 'https://developer.mozilla.org', icon: 'https://developer.mozilla.org/favicon.ico' },
  { title: 'Hacker News', url: 'https://news.ycombinator.com', icon: 'https://news.ycombinator.com/favicon.ico' },
  { title: 'Archive.org', url: 'https://archive.org', icon: 'https://archive.org/favicon.ico' },
  { title: 'Google', url: 'https://www.google.com/?igu=1&hl=en', icon: 'https://www.google.com/favicon.ico' },
  { title: 'Bookmarks', url: 'chrome://bookmarks', icon: '' },
  { title: 'Downloads', url: 'chrome://downloads', icon: '' },
];

export function BrowserContent({
  tab,
  onLoadComplete,
  onNavigate,
  onOpenNewTab,
  onAskAI,
  onUpdateTitle,
  historyEntries = [],
  onRemoveHistoryItem,
  onClearHistory,
  bookmarks = [],
  onAddBookmark,
  onUpdateBookmark,
  onRemoveBookmark,
  preferences,
  onUpdatePreferences,
  downloads = [],
  onDownload,
  onCancelDownload,
  onRetryDownload,
  onDownloadSample,
  onRemoveDownload,
  onClearCompletedDownloads,
  isIncognito,
}: BrowserContentProps) {
  const effectiveTheme = isIncognito ? 'dark' : preferences.theme;
  const isDark = effectiveTheme === 'dark';

  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [isAiChatLoading, setIsAiChatLoading] = useState(false);

  // History filter
  const [historyFilter, setHistoryFilter] = useState('');

  // Bookmarks form state
  const [bmFilter, setBmFilter] = useState('');
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [editingBmId, setEditingBmId] = useState<string | null>(null);
  const [editingBmTitle, setEditingBmTitle] = useState('');

  // Downloads page state
  const [downloadSearch, setDownloadSearch] = useState('');
  const [downloadUrlInput, setDownloadUrlInput] = useState('');

  // Settings local input state
  const [homePageDraft, setHomePageDraft] = useState(preferences.homePage);
  const [searchProbeStatus, setSearchProbeStatus] = useState<'idle' | 'checking' | 'connected' | 'missing' | 'offline'>('idle');
  const [searchProbeMsg, setSearchProbeMsg] = useState<string>('');
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Iframe state
  const [iframeError, setIframeError] = useState(false);
  const [frameBlockedReason, setFrameBlockedReason] = useState<string | null>(null);
  const [forceDirectIframe, setForceDirectIframe] = useState(false);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [apiAvailable, setApiAvailable] = useState<boolean | null>(null);
  const [dismissedFrameBanner, setDismissedFrameBanner] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // New tab shortcuts
  const [showAddShortcut, setShowAddShortcut] = useState(false);
  const [newShortcutTitle, setNewShortcutTitle] = useState('');
  const [newShortcutUrl, setNewShortcutUrl] = useState('');
  const [shortcuts, setShortcuts] = useState<Array<{ title: string; url: string; icon?: string }>>(() => {
    try {
      const saved = localStorage.getItem('monix_browser_shortcuts');
      return saved ? JSON.parse(saved) : DEFAULT_SHORTCUTS;
    } catch {
      return DEFAULT_SHORTCUTS;
    }
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const isAIMode = tab.url === 'chrome://ai';
  const isNewTab = !tab.url || tab.url === 'chrome://newtab';
  const isHistoryMode = tab.url === 'chrome://history';
  const isBookmarksMode = tab.url === 'chrome://bookmarks';
  const isSettingsMode = tab.url === 'chrome://settings';
  const isDownloadsMode = tab.url === 'chrome://downloads';
  const isSearchResults = tab.url?.startsWith('chrome://search');

  useEffect(() => {
    setHomePageDraft(preferences.homePage);
  }, [preferences.homePage]);

  // Check whether api-server proxy is actually running (false on static Firebase Hosting)
  useEffect(() => {
    let active = true;
    checkApiServerAvailable().then((avail) => {
      if (active) setApiAvailable(avail);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleAddShortcut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShortcutTitle.trim() || !newShortcutUrl.trim()) return;
    let url = newShortcutUrl.trim();
    if (!/^https?:\/\//i.test(url) && !url.startsWith('chrome://')) {
      url = `https://${url}`;
    }
    const updated = [...shortcuts, { title: newShortcutTitle.trim(), url, icon: '' }];
    setShortcuts(updated);
    try {
      localStorage.setItem('monix_browser_shortcuts', JSON.stringify(updated));
    } catch {}
    setNewShortcutTitle('');
    setNewShortcutUrl('');
    setShowAddShortcut(false);
  };

  const handleRemoveShortcut = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = shortcuts.filter((_, i) => i !== idx);
    setShortcuts(updated);
    try {
      localStorage.setItem('monix_browser_shortcuts', JSON.stringify(updated));
    } catch {}
  };

  useEffect(() => {
    if (isAIMode) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isAiChatLoading, isAIMode]);

  const onLoadCompleteRef = useRef(onLoadComplete);
  useEffect(() => {
    onLoadCompleteRef.current = onLoadComplete;
  }, [onLoadComplete]);

  useEffect(() => {
    let active = true;
    setIframeError(false);
    setFrameBlockedReason(null);
    setForceDirectIframe(false);
    setDismissedFrameBanner(false);
    if (!tab.url || tab.url.startsWith('chrome://')) {
      setIframeLoading(false);
      onLoadCompleteRef.current?.(tab.id);
      return;
    }

    setIframeLoading(true);

    // Known X-Frame-Options / CSP frame-ancestors hosts when proxy bridge isn't active
    if (apiAvailable !== true && /^https?:\/\//i.test(tab.url)) {
      try {
        const parsed = new URL(tab.url);
        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        const knownBlockedHosts = [
          'github.com',
          'x.com',
          'twitter.com',
          'facebook.com',
          'instagram.com',
          'linkedin.com',
          'reddit.com',
          'stackoverflow.com',
          'news.ycombinator.com',
        ];
        const isGoogleWithoutIgu =
          (host === 'google.com' || host.endsWith('.google.com')) && !parsed.searchParams.has('igu');
        const isKnownBlocked =
          isGoogleWithoutIgu ||
          knownBlockedHosts.some((h) => host === h || host.endsWith(`.${h}`));
        if (isKnownBlocked) {
          setFrameBlockedReason(
            `${parsed.hostname} sends X-Frame-Options / CSP frame-ancestors headers that block embedded iframes.`
          );
          setIframeError(true);
          setIframeLoading(false);
          onLoadCompleteRef.current?.(tab.id);
          return;
        }
      } catch {
        // ignore URL parse errors
      }
    }

    if (apiAvailable === true && /^https?:\/\//i.test(tab.url)) {
      fetch(`/api/frame-check?url=${encodeURIComponent(tab.url)}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      })
        .then(async (res) => {
          if (!active || !res.ok) return;
          const ct = res.headers.get('content-type') || '';
          if (!ct.includes('application/json')) return;
          const data = await res.json();
          if (active && data && data.embeddable === false) {
            setFrameBlockedReason(
              data.reason || 'This website restricts iframe embedding via security headers.'
            );
            setIframeError(true);
            setIframeLoading(false);
            onLoadCompleteRef.current?.(tab.id);
          }
        })
        .catch(() => {
          // ignore inconclusive frame checks
        });
    }

    const timer = window.setTimeout(() => {
      if (active) {
        setIframeLoading(false);
        onLoadCompleteRef.current?.(tab.id);
      }
    }, 3000);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [tab.id, tab.url, tab.reloadKey, apiAvailable]);

  // Scoped postMessage listener: only respond to messages from THIS tab's iframe
  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (!event.data || !iframeRef.current?.contentWindow) return;
      if (event.source !== iframeRef.current.contentWindow) return;

      if (event.data.type === 'monix-browser-ready') {
        setIframeLoading(false);
        onLoadCompleteRef.current?.(tab.id);
      }
      if (event.data.type === 'monix-browser-title' && event.data.title) {
        onUpdateTitle?.(tab.id, event.data.title);
      }
      if (event.data.type === 'monix-browser-navigate' && event.data.url) {
        onNavigate(event.data.url);
      }
      if (event.data.type === 'monix-browser-download' && event.data.url) {
        onDownload?.(event.data.url, event.data.filename);
      }
    }
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [tab.id, onNavigate, onUpdateTitle, onDownload]);

  const handleAskAIInternal = async (text: string) => {
    if (!text.trim() || isAiChatLoading) return;
    const newMessages: Message[] = [...messages, { role: 'user', text }];
    setMessages(newMessages);
    setQuery('');
    setIsAiChatLoading(true);

    try {
      const history = messages.map((m) => ({
        role: (m.role === 'model' ? 'assistant' : 'user') as 'user' | 'assistant',
        content: m.text,
      }));
      const res = await queryAuraEngine(text, history, {
        model: 'auto',
        systemPrompt:
          'You are the Monix Web-OS browser assistant. Help the user with research, code, and summarization using clear Markdown.',
      });
      setMessages([
        ...newMessages,
        { role: 'model', text: res.content, modelUsed: res.modelUsed, latencyMs: res.latencyMs },
      ]);
    } catch (error: any) {
      setMessages([
        ...newMessages,
        { role: 'model', text: `Error: ${error?.message || 'Network connection unavailable.'}` },
      ]);
    } finally {
      setIsAiChatLoading(false);
    }
  };

  // ── 1. New Tab Page ──────────────────────────────────────────────────────
  if (isNewTab) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-between h-full relative select-none overflow-y-auto px-4 py-6 sm:py-8',
          isIncognito
            ? 'bg-[#202124] text-gray-100'
            : isDark
              ? 'bg-[#202124] text-gray-100'
              : 'bg-gradient-to-b from-[#f8faff] via-white to-[#f4f6fb] text-[#202124]'
        )}
      >
        {/* Top Bar */}
        <div className="w-full flex items-center justify-between max-w-4xl px-2">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'text-[11px] font-medium px-2.5 py-1 rounded-full border',
                isDark
                  ? 'bg-white/5 border-white/10 text-gray-300'
                  : 'bg-blue-50 border-blue-200/70 text-blue-700'
              )}
            >
              {isIncognito ? 'Incognito Tab' : 'Monix Browser'}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('chrome://bookmarks')}
              className={cn(
                'px-2.5 py-1.5 rounded-full transition-colors font-medium',
                isDark ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-gray-100 text-gray-600'
              )}
            >
              Bookmarks
            </button>
            <button
              type="button"
              onClick={() => onNavigate('chrome://downloads')}
              className={cn(
                'px-2.5 py-1.5 rounded-full transition-colors font-medium',
                isDark ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-gray-100 text-gray-600'
              )}
            >
              Downloads
            </button>
            <button
              type="button"
              onClick={() => onNavigate('chrome://ai')}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full border transition-colors font-medium',
                isDark
                  ? 'bg-blue-500/15 border-blue-500/30 text-blue-300 hover:bg-blue-500/25'
                  : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
              )}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Mode</span>
            </button>
            {!isIncognito && (
              <button
                type="button"
                onClick={() =>
                  onUpdatePreferences({ theme: preferences.theme === 'dark' ? 'light' : 'dark' })
                }
                className={cn(
                  'p-1.5 rounded-full transition-colors',
                  isDark ? 'hover:bg-white/10 text-amber-300' : 'hover:bg-gray-100 text-gray-600'
                )}
                title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('chrome://settings')}
              className={cn(
                'p-1.5 rounded-full transition-colors',
                isDark ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-gray-100 text-gray-600'
              )}
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Center Logo & Search Box */}
        <div className="w-full max-w-2xl flex flex-col items-center my-auto py-8">
          <div className="mb-7 flex flex-col items-center">
            <div className="text-5xl sm:text-6xl font-semibold tracking-tight mb-2 select-none">
              <span className="text-[#4285F4]">G</span>
              <span className="text-[#EA4335]">o</span>
              <span className="text-[#FBBC05]">o</span>
              <span className="text-[#4285F4]">g</span>
              <span className="text-[#34A853]">l</span>
              <span className="text-[#EA4335]">e</span>
            </div>
            <p className={cn('text-xs tracking-wide', isDark ? 'text-gray-400' : 'text-gray-500')}>
              Default Engine:{' '}
              <span className="font-medium capitalize">{preferences.searchEngine}</span> &bull;{' '}
              {isDark ? 'Dark Theme' : 'Light Theme'}
            </p>
          </div>

          {/* Search Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!query.trim()) return;
              onNavigate(parseOmniboxInput(query, preferences.searchEngine));
            }}
            className={cn(
              'w-full flex items-center rounded-full px-4 py-2 border transition-all',
              isDark
                ? 'bg-[#303134] border-[#5f6368] focus-within:border-[#8ab4f8] shadow-lg'
                : 'bg-white border-gray-200 hover:shadow-md focus-within:shadow-md focus-within:border-blue-400 shadow-sm'
            )}
          >
            <Search className={cn('h-5 w-5 mr-3 shrink-0', isDark ? 'text-gray-400' : 'text-gray-400')} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={cn(
                'flex-1 bg-transparent outline-none text-sm sm:text-base min-w-0',
                isDark ? 'text-white placeholder-gray-400' : 'text-[#202124] placeholder-gray-500'
              )}
              placeholder={`Search ${preferences.searchEngine.charAt(0).toUpperCase() + preferences.searchEngine.slice(1)} or type a URL...`}
              autoFocus
            />
            <button
              type="submit"
              className="ml-2 px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs transition-colors flex items-center gap-1.5 shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>
          </form>

          {/* Quick Shortcuts */}
          <div className="mt-8 w-full">
            <div className="flex items-center justify-between mb-3 px-1">
              <span
                className={cn(
                  'text-xs font-semibold uppercase tracking-wider',
                  isDark ? 'text-gray-400' : 'text-gray-500'
                )}
              >
                Shortcuts
              </span>
              <button
                type="button"
                onClick={() => setShowAddShortcut(true)}
                className="text-xs text-blue-600 hover:underline flex items-center gap-1 font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Add shortcut
              </button>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5">
              {shortcuts.map((sc, idx) => {
                let domain = '';
                try {
                  domain = new URL(sc.url).hostname;
                } catch {
                  domain = '';
                }
                const iconSrc =
                  sc.icon ||
                  (domain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64` : '');

                return (
                  <div
                    key={idx}
                    onClick={() => onNavigate(sc.url)}
                    className={cn(
                      'relative flex flex-col items-center gap-2 p-2.5 rounded-xl border transition-all cursor-pointer group',
                      isDark
                        ? 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.06]'
                        : 'bg-white hover:bg-blue-50/50 border-gray-200/80 hover:border-blue-200 shadow-2xs'
                    )}
                  >
                    <button
                      type="button"
                      onClick={(e) => handleRemoveShortcut(idx, e)}
                      className={cn(
                        'absolute top-1 right-1 p-0.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity',
                        isDark ? 'hover:bg-white/15 text-gray-400' : 'hover:bg-gray-200 text-gray-500'
                      )}
                      title="Remove shortcut"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    <div
                      className={cn(
                        'w-10 h-10 rounded-full flex items-center justify-center overflow-hidden',
                        isDark ? 'bg-[#303134]' : 'bg-gray-100'
                      )}
                    >
                      {sc.url === 'chrome://bookmarks' ? (
                        <Star className="w-4 h-4 text-amber-500" />
                      ) : sc.url === 'chrome://downloads' ? (
                        <Download className="w-4 h-4 text-blue-500" />
                      ) : sc.url === 'chrome://ai' ? (
                        <Sparkles className="w-4 h-4 text-blue-500" />
                      ) : iconSrc ? (
                        <img
                          src={iconSrc}
                          alt=""
                          className="w-5 h-5"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <Globe className="w-4 h-4 text-gray-500" />
                      )}
                    </div>
                    <span className="text-[11px] font-medium truncate w-full text-center">
                      {sc.title}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div
          className={cn(
            'w-full max-w-4xl text-center text-[11px] pt-4 border-t',
            isDark ? 'text-gray-500 border-white/10' : 'text-gray-500 border-gray-200/80'
          )}
        >
          Monix Web-OS Browser &bull; Light &amp; Dark Themes &bull; Real Local Downloads
        </div>

        {showAddShortcut && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={handleAddShortcut}
              className={cn(
                'border rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-2xl',
                isDark ? 'bg-[#292a2d] border-[#3c4043] text-gray-100' : 'bg-white border-gray-200 text-gray-900'
              )}
            >
              <h3 className="text-sm font-semibold">Add Shortcut</h3>
              <div className="space-y-2.5">
                <input
                  type="text"
                  placeholder="Name (e.g. MDN)"
                  value={newShortcutTitle}
                  onChange={(e) => setNewShortcutTitle(e.target.value)}
                  className={cn(
                    'w-full px-3 py-2 border rounded-lg text-xs outline-none focus:border-blue-500',
                    isDark ? 'bg-[#202124] border-white/10 text-white' : 'bg-gray-50 border-gray-200'
                  )}
                  required
                />
                <input
                  type="text"
                  placeholder="URL (e.g. developer.mozilla.org)"
                  value={newShortcutUrl}
                  onChange={(e) => setNewShortcutUrl(e.target.value)}
                  className={cn(
                    'w-full px-3 py-2 border rounded-lg text-xs outline-none focus:border-blue-500',
                    isDark ? 'bg-[#202124] border-white/10 text-white' : 'bg-gray-50 border-gray-200'
                  )}
                  required
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddShortcut(false)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs',
                    isDark ? 'text-gray-300 hover:bg-white/10' : 'text-gray-600 hover:bg-gray-100'
                  )}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ── 2. AI Mode (chrome://ai) ─────────────────────────────────────────────
  if (isAIMode) {
    return (
      <div
        className={cn(
          'flex h-full font-sans select-text',
          isDark ? 'bg-[#202124] text-gray-100' : 'bg-gray-50 text-gray-900'
        )}
      >
        <div className="flex-1 flex flex-col relative overflow-hidden">
          <div
            className={cn(
              'flex items-center justify-between px-6 py-3 border-b shrink-0',
              isDark ? 'border-white/10 bg-[#292a2d]' : 'border-gray-200 bg-white'
            )}
          >
            <div className="flex items-center gap-3">
              <div className="p-1.5 bg-blue-600 rounded-lg shadow-xs">
                <Sparkles className="w-5 h-5 text-white" />
              </div>
              <div>
                <h2 className="text-sm font-bold">Monix AI Assistant</h2>
                <p className={cn('text-[11px]', isDark ? 'text-gray-400' : 'text-gray-500')}>
                  Research, code explanation, and web synthesis
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('chrome://newtab')}
              className={cn(
                'text-xs px-3 py-1.5 rounded-lg border transition-colors',
                isDark
                  ? 'border-white/10 text-gray-300 hover:bg-white/10'
                  : 'border-gray-200 text-gray-700 hover:bg-gray-100'
              )}
            >
              Exit AI Mode
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center max-w-xl mx-auto text-center space-y-4">
                <div
                  className={cn(
                    'w-14 h-14 rounded-2xl border flex items-center justify-center',
                    isDark ? 'bg-blue-500/15 border-blue-500/30' : 'bg-blue-50 border-blue-200'
                  )}
                >
                  <Sparkles className="w-7 h-7 text-blue-500" />
                </div>
                <h2 className="text-xl font-semibold">How can I help with your browsing?</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full mt-2 text-left">
                  {[
                    'Compare HTTP/2 and HTTP/3 transport performance',
                    'Explain how X-Frame-Options and CSP frame-ancestors work',
                    'Write a clean TypeScript ReadableStream download helper',
                    'Summarize best practices for browser local storage',
                  ].map((prompt, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleAskAIInternal(prompt)}
                      className={cn(
                        'p-3 rounded-xl border text-xs transition-colors text-left',
                        isDark
                          ? 'bg-[#292a2d] border-white/10 hover:border-blue-400/50 text-gray-200'
                          : 'bg-white border-gray-200 hover:border-blue-300 text-gray-700 shadow-2xs'
                      )}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={cn(
                    'flex flex-col max-w-3xl',
                    msg.role === 'user' ? 'ml-auto items-end' : 'mr-auto items-start'
                  )}
                >
                  <div
                    className={cn(
                      'p-4 rounded-2xl text-sm leading-relaxed',
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : isDark
                          ? 'bg-[#292a2d] border border-white/10 text-gray-100 w-full'
                          : 'bg-white border border-gray-200 text-gray-800 w-full shadow-2xs'
                    )}
                  >
                    {msg.role === 'model' ? (
                      <div className={cn('prose max-w-none text-xs sm:text-sm', isDark && 'prose-invert')}>
                        <ReactMarkdown>{msg.text}</ReactMarkdown>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    )}
                  </div>
                </div>
              ))
            )}
            {isAiChatLoading && (
              <div
                className={cn(
                  'flex items-center gap-2 p-3 rounded-xl text-xs max-w-xs border',
                  isDark ? 'bg-[#292a2d] border-white/10 text-blue-300' : 'bg-white border-gray-200 text-blue-700'
                )}
              >
                <Sparkles className="w-4 h-4 animate-spin" />
                <span>Generating response...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div
            className={cn(
              'p-4 border-t',
              isDark ? 'bg-[#292a2d] border-white/10' : 'bg-white border-gray-200'
            )}
          >
            <div
              className={cn(
                'max-w-3xl mx-auto flex items-center border rounded-full px-4 py-1.5',
                isDark ? 'bg-[#202124] border-white/15' : 'bg-gray-50 border-gray-200 focus-within:border-blue-400'
              )}
            >
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAskAIInternal(query);
                }}
                placeholder="Ask AI anything..."
                className="flex-1 bg-transparent outline-none text-xs sm:text-sm"
              />
              <button
                type="button"
                onClick={() => handleAskAIInternal(query)}
                disabled={isAiChatLoading || !query.trim()}
                className="ml-2 p-2 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white transition-colors"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── 3. History Manager (chrome://history) ────────────────────────────────
  if (isHistoryMode) {
    const filteredHistory = historyEntries.filter(
      (h) =>
        !historyFilter ||
        h.title.toLowerCase().includes(historyFilter.toLowerCase()) ||
        h.url.toLowerCase().includes(historyFilter.toLowerCase())
    );

    return (
      <div
        className={cn(
          'flex flex-col h-full select-none p-6 overflow-y-auto',
          isDark ? 'bg-[#202124] text-gray-100' : 'bg-[#f8f9fa] text-[#202124]'
        )}
      >
        <div className="max-w-4xl w-full mx-auto space-y-5">
          <div className={cn('flex flex-wrap items-center justify-between gap-3 pb-4 border-b', isDark ? 'border-white/10' : 'border-gray-200')}>
            <div className="flex items-center gap-3">
              <Clock className="w-6 h-6 text-blue-500" />
              <div>
                <h1 className="text-xl font-semibold">Browsing History</h1>
                <p className={cn('text-xs', isDark ? 'text-gray-400' : 'text-gray-500')}>
                  {historyEntries.length} items recorded
                </p>
              </div>
            </div>
            {onClearHistory && historyEntries.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 hover:bg-rose-500/20 text-xs font-medium flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear All History
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
              placeholder="Search browsing history..."
              className={cn(
                'w-full border rounded-full pl-10 pr-4 py-2 text-xs outline-none focus:border-blue-500',
                isDark ? 'bg-[#292a2d] border-white/10 text-white' : 'bg-white border-gray-200'
              )}
            />
          </div>

          {filteredHistory.length === 0 ? (
            <div className={cn('text-center py-16 text-sm', isDark ? 'text-gray-400' : 'text-gray-500')}>
              {historyEntries.length === 0 ? 'Your browsing history is empty.' : 'No matching history entries.'}
            </div>
          ) : (
            <div
              className={cn(
                'divide-y border rounded-2xl overflow-hidden',
                isDark ? 'divide-white/5 bg-[#292a2d] border-white/10' : 'divide-gray-100 bg-white border-gray-200 shadow-xs'
              )}
            >
              {filteredHistory.map((item) => (
                <div
                  key={item.id}
                  onClick={() => onNavigate(item.url)}
                  className={cn(
                    'p-3.5 cursor-pointer flex items-center justify-between gap-3 transition-colors group',
                    isDark ? 'hover:bg-white/5' : 'hover:bg-gray-50'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium group-hover:text-blue-500 truncate">
                      {item.title}
                    </div>
                    <div className={cn('text-xs truncate font-mono', isDark ? 'text-gray-400' : 'text-gray-500')}>
                      {item.url}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={cn('text-xs', isDark ? 'text-gray-400' : 'text-gray-500')}>
                      {new Date(item.timestamp).toLocaleString()}
                    </span>
                    {onRemoveHistoryItem && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveHistoryItem(item.id);
                        }}
                        className={cn(
                          'p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity',
                          isDark ? 'hover:bg-white/10 text-gray-400 hover:text-rose-400' : 'hover:bg-gray-200 text-gray-500 hover:text-rose-600'
                        )}
                        title="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── 4. Bookmarks Manager (chrome://bookmarks) ────────────────────────────
  if (isBookmarksMode) {
    const filteredBookmarks = bookmarks.filter(
      (b) =>
        !bmFilter ||
        b.title.toLowerCase().includes(bmFilter.toLowerCase()) ||
        b.url.toLowerCase().includes(bmFilter.toLowerCase())
    );

    const handleAddNewBookmark = (e: React.FormEvent) => {
      e.preventDefault();
      if (!newBmTitle.trim() || !newBmUrl.trim()) return;
      let target = newBmUrl.trim();
      if (!/^https?:\/\//i.test(target) && !target.startsWith('chrome://')) {
        target = `https://${target}`;
      }
      onAddBookmark?.(newBmTitle.trim(), target);
      setNewBmTitle('');
      setNewBmUrl('');
    };

    return (
      <div
        className={cn(
          'flex flex-col h-full select-none p-6 overflow-y-auto',
          isDark ? 'bg-[#202124] text-gray-100' : 'bg-[#f8f9fa] text-[#202124]'
        )}
      >
        <div className="max-w-4xl w-full mx-auto space-y-5">
          <div className={cn('flex items-center justify-between pb-4 border-b', isDark ? 'border-white/10' : 'border-gray-200')}>
            <div className="flex items-center gap-3">
              <Star className="w-6 h-6 text-amber-500 fill-amber-400" />
              <div>
                <h1 className="text-xl font-semibold">Bookmarks Manager</h1>
                <p className={cn('text-xs', isDark ? 'text-gray-400' : 'text-gray-500')}>
                  {bookmarks.length} saved bookmarks
                </p>
              </div>
            </div>
          </div>

          {/* Add Bookmark Form */}
          <form
            onSubmit={handleAddNewBookmark}
            className={cn(
              'p-4 border rounded-2xl grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2.5',
              isDark ? 'bg-[#292a2d] border-white/10' : 'bg-white border-gray-200 shadow-2xs'
            )}
          >
            <input
              type="text"
              value={newBmTitle}
              onChange={(e) => setNewBmTitle(e.target.value)}
              placeholder="Bookmark title"
              className={cn(
                'px-3 py-2 rounded-lg border text-xs outline-none focus:border-blue-500',
                isDark ? 'bg-[#202124] border-white/10 text-white' : 'bg-gray-50 border-gray-200'
              )}
              required
            />
            <input
              type="text"
              value={newBmUrl}
              onChange={(e) => setNewBmUrl(e.target.value)}
              placeholder="https://example.com"
              className={cn(
                'px-3 py-2 rounded-lg border text-xs outline-none focus:border-blue-500',
                isDark ? 'bg-[#202124] border-white/10 text-white' : 'bg-gray-50 border-gray-200'
              )}
              required
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Add Bookmark
            </button>
          </form>

          {/* Search Bookmarks */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={bmFilter}
              onChange={(e) => setBmFilter(e.target.value)}
              placeholder="Search bookmarks..."
              className={cn(
                'w-full border rounded-full pl-10 pr-4 py-2 text-xs outline-none focus:border-blue-500',
                isDark ? 'bg-[#292a2d] border-white/10 text-white' : 'bg-white border-gray-200'
              )}
            />
          </div>

          {filteredBookmarks.length === 0 ? (
            <div className={cn('text-center py-12 text-sm', isDark ? 'text-gray-400' : 'text-gray-500')}>
              No bookmarks found.
            </div>
          ) : (
            <div
              className={cn(
                'divide-y border rounded-2xl overflow-hidden',
                isDark ? 'divide-white/5 bg-[#292a2d] border-white/10' : 'divide-gray-100 bg-white border-gray-200 shadow-xs'
              )}
            >
              {filteredBookmarks.map((bm) => {
                let domain = '';
                try {
                  domain = new URL(bm.url).hostname;
                } catch {}
                const favicon =
                  bm.icon ||
                  (domain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32` : '');

                return (
                  <div
                    key={bm.id}
                    className={cn(
                      'p-3.5 flex items-center justify-between gap-3 transition-colors',
                      isDark ? 'hover:bg-white/5' : 'hover:bg-gray-50'
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={cn(
                          'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                          isDark ? 'bg-[#202124]' : 'bg-gray-100'
                        )}
                      >
                        {favicon ? (
                          <img
                            src={favicon}
                            alt=""
                            className="w-4 h-4"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : (
                          <Globe className="w-4 h-4 text-gray-500" />
                        )}
                      </div>

                      {editingBmId === bm.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (editingBmTitle.trim()) {
                              onUpdateBookmark?.(bm.id, editingBmTitle.trim(), bm.url);
                            }
                            setEditingBmId(null);
                          }}
                          className="flex items-center gap-2 flex-1"
                        >
                          <input
                            type="text"
                            value={editingBmTitle}
                            onChange={(e) => setEditingBmTitle(e.target.value)}
                            className={cn(
                              'px-2.5 py-1 rounded border text-xs flex-1 outline-none focus:border-blue-500',
                              isDark ? 'bg-[#202124] border-white/15' : 'bg-white border-gray-300'
                            )}
                            autoFocus
                          />
                          <button
                            type="submit"
                            className="px-2.5 py-1 rounded bg-blue-600 text-white text-xs"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        <div
                          onClick={() => onNavigate(bm.url)}
                          className="min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="text-sm font-medium hover:text-blue-500 truncate">
                            {bm.title}
                          </div>
                          <div className={cn('text-xs truncate font-mono', isDark ? 'text-gray-400' : 'text-gray-500')}>
                            {bm.url}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenNewTab && (
                        <button
                          type="button"
                          onClick={() => onOpenNewTab(bm.url)}
                          className={cn(
                            'p-1.5 rounded-lg transition-colors',
                            isDark ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-gray-200 text-gray-600'
                          )}
                          title="Open in new tab"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBmId(bm.id);
                          setEditingBmTitle(bm.title);
                        }}
                        className={cn(
                          'p-1.5 rounded-lg transition-colors',
                          isDark ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-gray-200 text-gray-600'
                        )}
                        title="Rename bookmark"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {onRemoveBookmark && (
                        <button
                          type="button"
                          onClick={() => onRemoveBookmark(bm.id)}
                          className={cn(
                            'p-1.5 rounded-lg transition-colors text-rose-500',
                            isDark ? 'hover:bg-rose-500/15' : 'hover:bg-rose-50'
                          )}
                          title="Delete bookmark"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── 5. Settings (chrome://settings) ──────────────────────────────────────
  if (isSettingsMode) {
    return (
      <div
        className={cn(
          'flex flex-col h-full select-none p-6 overflow-y-auto',
          isDark ? 'bg-[#202124] text-gray-100' : 'bg-[#f8f9fa] text-[#202124]'
        )}
      >
        <div className="max-w-3xl w-full mx-auto space-y-5">
          <div className={cn('flex items-center gap-3 pb-4 border-b', isDark ? 'border-white/10' : 'border-gray-200')}>
            <Settings className="w-6 h-6 text-blue-500" />
            <div>
              <h1 className="text-xl font-semibold">Browser Settings</h1>
              <p className={cn('text-xs', isDark ? 'text-gray-400' : 'text-gray-500')}>
                Theme, default search engine, downloads, and privacy preferences
              </p>
            </div>
          </div>

          {/* Appearance */}
          <div
            className={cn(
              'border rounded-2xl p-5 space-y-3',
              isDark ? 'bg-[#292a2d] border-white/10' : 'bg-white border-gray-200 shadow-2xs'
            )}
          >
            <h2 className="text-sm font-semibold">Appearance</h2>
            <p className={cn('text-xs', isDark ? 'text-gray-400' : 'text-gray-500')}>
              Light Mode is the default theme. Preferences are saved automatically in localStorage.
            </p>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  { id: 'light', label: 'Light Mode (Default)', Icon: Sun },
                  { id: 'dark', label: 'Dark Mode', Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdatePreferences({ theme: id })}
                  className={cn(
                    'flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold transition-colors',
                    preferences.theme === id
                      ? isDark
                        ? 'bg-blue-500/20 border-blue-400 text-blue-300'
                        : 'bg-blue-50 border-blue-500 text-blue-700'
                      : isDark
                        ? 'border-white/10 text-gray-300 hover:bg-white/5'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                  )}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Search Engine */}
          <div
            className={cn(
              'border rounded-2xl p-5 space-y-3',
              isDark ? 'bg-[#292a2d] border-white/10' : 'bg-white border-gray-200 shadow-2xs'
            )}
          >
            <h2 className="text-sm font-semibold">Default Search Engine</h2>
            <div className="grid grid-cols-3 gap-3">
              {(['google', 'duckduckgo', 'bing'] as SearchEngine[]).map((eng) => (
                <button
                  key={eng}
                  type="button"
                  onClick={() => onUpdatePreferences({ searchEngine: eng })}
                  className={cn(
                    'p-3 rounded-xl border text-center capitalize text-xs font-semibold transition-colors',
                    preferences.searchEngine === eng
                      ? isDark
                        ? 'bg-blue-500/20 border-blue-400 text-blue-300'
                        : 'bg-blue-50 border-blue-500 text-blue-700'
                      : isDark
                        ? 'border-white/10 text-gray-300 hover:bg-white/5'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                  )}
                >
                  {eng === 'google' ? 'Google (Default)' : eng}
                </button>
              ))}
            </div>
          </div>

          {/* Startup, Home & Bookmarks Bar */}
          <div
            className={cn(
              'border rounded-2xl p-5 space-y-4',
              isDark ? 'bg-[#292a2d] border-white/10' : 'bg-white border-gray-200 shadow-2xs'
            )}
          >
            <h2 className="text-sm font-semibold">Navigation &amp; Downloads</h2>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium">Show Bookmarks Bar</div>
                <div className={cn('text-[11px]', isDark ? 'text-gray-400' : 'text-gray-500')}>
                  Display quick-access bookmarks below the address bar
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdatePreferences({ showBookmarksBar: !preferences.showBookmarksBar })
                }
                className={cn(
                  'w-10 h-5 rounded-full transition-colors relative shrink-0',
                  preferences.showBookmarksBar ? 'bg-blue-600' : isDark ? 'bg-gray-600' : 'bg-gray-300'
                )}
              >
                <div
                  className={cn(
                    'w-4 h-4 rounded-full bg-white absolute top-0.5 transition-transform',
                    preferences.showBookmarksBar ? 'right-0.5' : 'left-0.5'
                  )}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium">Prompt Save Location (File System Access API)</div>
                <div className={cn('text-[11px]', isDark ? 'text-gray-400' : 'text-gray-500')}>
                  When supported by your browser, open a native folder picker; otherwise downloads save straight to your OS Downloads folder.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdatePreferences({ askSaveLocation: !preferences.askSaveLocation })
                }
                className={cn(
                  'w-10 h-5 rounded-full transition-colors relative shrink-0',
                  preferences.askSaveLocation ? 'bg-blue-600' : isDark ? 'bg-gray-600' : 'bg-gray-300'
                )}
              >
                <div
                  className={cn(
                    'w-4 h-4 rounded-full bg-white absolute top-0.5 transition-transform',
                    preferences.askSaveLocation ? 'right-0.5' : 'left-0.5'
                  )}
                />
              </button>
            </div>

            <div className="space-y-1.5 pt-2">
              <label className="text-xs font-medium block">Home Page URL</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={homePageDraft}
                  onChange={(e) => setHomePageDraft(e.target.value)}
                  className={cn(
                    'flex-1 px-3 py-2 rounded-lg border text-xs outline-none focus:border-blue-500',
                    isDark ? 'bg-[#202124] border-white/10 text-white' : 'bg-gray-50 border-gray-200'
                  )}
                />
                <button
                  type="button"
                  onClick={() => {
                    onUpdatePreferences({
                      homePage: homePageDraft.trim() || 'chrome://newtab',
                    });
                    setSettingsSaved(true);
                    setTimeout(() => setSettingsSaved(false), 2000);
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                >
                  {settingsSaved ? 'Saved' : 'Save'}
                </button>
              </div>
            </div>
          </div>

          {/* Server-Side Google Search Configuration */}
          <div
            className={cn(
              'border rounded-2xl p-5 space-y-3',
              isDark ? 'bg-[#292a2d] border-white/10' : 'bg-white border-gray-200 shadow-2xs'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Google Search Server Connection</h2>
              {searchProbeStatus !== 'idle' && (
                <span
                  className={cn(
                    'text-[11px] font-medium px-2.5 py-0.5 rounded-full',
                    searchProbeStatus === 'connected'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : searchProbeStatus === 'checking'
                        ? 'bg-blue-500/15 text-blue-600'
                        : 'bg-amber-500/15 text-amber-700'
                  )}
                >
                  {searchProbeStatus === 'connected'
                    ? 'Connected'
                    : searchProbeStatus === 'checking'
                      ? 'Checking...'
                      : searchProbeStatus === 'missing'
                        ? 'Needs Server Keys'
                        : 'Server Unreachable'}
                </span>
              )}
            </div>
            <p className={cn('text-xs leading-relaxed', isDark ? 'text-gray-400' : 'text-gray-500')}>
              API credentials remain strictly on the Express API server and are never exposed in frontend bundles. Configure{' '}
              <code className="font-mono">GOOGLE_CSE_API_KEY</code> and <code className="font-mono">GOOGLE_CSE_CX</code> in{' '}
              <code className="font-mono">artifacts/api-server/.env</code>.
            </p>
            {searchProbeMsg && (
              <p className={cn('text-xs', isDark ? 'text-gray-300' : 'text-gray-700')}>
                {searchProbeMsg}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={searchProbeStatus === 'checking'}
                onClick={async () => {
                  setSearchProbeStatus('checking');
                  setSearchProbeMsg('');
                  resetApiServerCache();
                  const hasApi = await checkApiServerAvailable();
                  if (!hasApi) {
                    setSearchProbeStatus('offline');
                    setSearchProbeMsg('Express /api/search server is not running on this host.');
                    return;
                  }
                  try {
                    const res = await fetch('/api/search?q=google&page=1&type=all');
                    const data = await res.json();
                    if (data.configured && !data.errorCode) {
                      setSearchProbeStatus('connected');
                      setSearchProbeMsg('Google Custom Search JSON API responded cleanly.');
                    } else {
                      setSearchProbeStatus('missing');
                      setSearchProbeMsg(data.errorMessage || 'Server reachable, credentials missing or restricted.');
                    }
                  } catch {
                    setSearchProbeStatus('offline');
                    setSearchProbeMsg('Unable to reach /api/search endpoint.');
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium"
              >
                {searchProbeStatus === 'checking' ? 'Checking...' : 'Check Server Connection'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── 6. Downloads Manager (chrome://downloads) ────────────────────────────
  if (isDownloadsMode) {
    const filteredDownloads = downloads.filter((d) =>
      downloadSearch ? d.filename.toLowerCase().includes(downloadSearch.toLowerCase()) : true
    );

    const handleDownloadUrlSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const raw = downloadUrlInput.trim();
      if (!raw) return;
      const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      onDownload?.(url, undefined, { useSavePicker: preferences.askSaveLocation });
      setDownloadUrlInput('');
    };

    return (
      <div
        className={cn(
          'flex flex-col h-full select-none p-6 overflow-y-auto',
          isDark ? 'bg-[#202124] text-gray-100' : 'bg-[#f8f9fa] text-[#202124]'
        )}
      >
        <div className="max-w-4xl w-full mx-auto space-y-5">
          {/* Header */}
          <div className={cn('flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b', isDark ? 'border-white/10' : 'border-gray-200')}>
            <div className="flex items-center gap-3">
              <Download className="w-6 h-6 text-blue-500" />
              <div>
                <h1 className="text-xl font-semibold">Downloads</h1>
                <p className={cn('text-xs flex items-center gap-1.5 mt-0.5', isDark ? 'text-gray-400' : 'text-gray-500')}>
                  <FolderOpen className="w-3.5 h-3.5 text-blue-500" />
                  <span>Files download directly to your local machine&apos;s Downloads folder</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {downloads.some((d) => d.status !== 'downloading') && onClearCompletedDownloads && (
                <button
                  type="button"
                  onClick={onClearCompletedDownloads}
                  className={cn(
                    'px-3 py-1.5 rounded-lg border text-xs font-medium',
                    isDark ? 'border-white/10 hover:bg-white/10 text-gray-300' : 'border-gray-200 bg-white hover:bg-gray-100 text-gray-700'
                  )}
                >
                  Clear finished
                </button>
              )}
              <button
                type="button"
                onClick={() => onDownloadSample?.('pdf')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Sample PDF</span>
              </button>
              <button
                type="button"
                onClick={() => onDownloadSample?.('report')}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium',
                  isDark ? 'bg-white/5 hover:bg-white/10 border-white/10' : 'bg-white hover:bg-gray-100 border-gray-200'
                )}
              >
                <span>Sample JSON</span>
              </button>
              <button
                type="button"
                onClick={() => onDownloadSample?.('image')}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium',
                  isDark ? 'bg-white/5 hover:bg-white/10 border-white/10' : 'bg-white hover:bg-gray-100 border-gray-200'
                )}
              >
                <span>Sample SVG</span>
              </button>
            </div>
          </div>

          {/* Download from URL bar */}
          <form
            onSubmit={handleDownloadUrlSubmit}
            className={cn(
              'p-4 border rounded-2xl space-y-3',
              isDark ? 'bg-[#292a2d] border-white/10' : 'bg-white border-gray-200 shadow-2xs'
            )}
          >
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={downloadUrlInput}
                onChange={(e) => setDownloadUrlInput(e.target.value)}
                placeholder="Paste a direct file URL (PDF, PNG, ZIP, JSON) to download to your computer..."
                className={cn(
                  'flex-1 px-3.5 py-2 rounded-xl border text-xs outline-none focus:border-blue-500',
                  isDark ? 'bg-[#202124] border-white/10 text-white' : 'bg-gray-50 border-gray-200'
                )}
              />
              <button
                type="submit"
                disabled={!downloadUrlInput.trim()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-medium flex items-center justify-center gap-1.5 shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download to PC</span>
              </button>
            </div>
            <div className={cn('flex flex-wrap items-center justify-between gap-2 text-[11px]', isDark ? 'text-gray-400' : 'text-gray-500')}>
              <span>
                Uses <code className="font-mono">fetch</code> + <code className="font-mono">ReadableStream</code> byte tracking -&gt; <code className="font-mono">Blob</code> -&gt; native browser download. Cross-origin URLs blocked by CORS fall back to browser-native <code className="font-mono">&lt;a download&gt;</code>.
              </span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={preferences.askSaveLocation}
                  onChange={(e) => onUpdatePreferences({ askSaveLocation: e.target.checked })}
                />
                <span>Use Save As picker</span>
              </label>
            </div>
          </form>

          {/* Search Downloads */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={downloadSearch}
              onChange={(e) => setDownloadSearch(e.target.value)}
              placeholder="Filter downloads..."
              className={cn(
                'w-full border rounded-full pl-10 pr-4 py-2 text-xs outline-none focus:border-blue-500',
                isDark ? 'bg-[#292a2d] border-white/10 text-white' : 'bg-white border-gray-200'
              )}
            />
          </div>

          {/* Downloads List */}
          {filteredDownloads.length === 0 ? (
            <div
              className={cn(
                'flex flex-col items-center justify-center p-12 border rounded-2xl text-center',
                isDark ? 'bg-[#292a2d]/60 border-white/10' : 'bg-white border-gray-200'
              )}
            >
              <Download className={cn('w-10 h-10 mb-3 opacity-40', isDark ? 'text-gray-400' : 'text-gray-500')} />
              <h3 className="text-sm font-semibold mb-1">No downloads yet</h3>
              <p className={cn('text-xs max-w-md mb-4', isDark ? 'text-gray-400' : 'text-gray-500')}>
                Click any downloadable link while browsing, paste a file URL above, or download a sample PDF/JSON/SVG to verify real local file saving.
              </p>
              <button
                type="button"
                onClick={() => onDownloadSample?.('pdf')}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
              >
                Download Verification PDF
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDownloads.map((dl) => (
                <div
                  key={dl.id}
                  className={cn(
                    'p-4 border rounded-2xl transition-all',
                    isDark ? 'bg-[#292a2d] border-white/10' : 'bg-white border-gray-200 shadow-2xs'
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={cn(
                          'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border',
                          isDark ? 'bg-blue-500/10 border-blue-500/20' : 'bg-blue-50 border-blue-100'
                        )}
                      >
                        <FileText className="w-5 h-5 text-blue-500" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs sm:text-sm font-semibold truncate">{dl.filename}</h4>
                        <div className={cn('flex flex-wrap items-center gap-2 mt-0.5 text-[11px]', isDark ? 'text-gray-400' : 'text-gray-500')}>
                          <span
                            className={cn(
                              'font-semibold capitalize',
                              dl.status === 'completed'
                                ? 'text-emerald-500'
                                : dl.status === 'failed'
                                  ? 'text-rose-500'
                                  : dl.status === 'cancelled'
                                    ? 'text-amber-500'
                                    : 'text-blue-500'
                            )}
                          >
                            {dl.status}
                          </span>
                          {dl.size && <span>&bull; {dl.size}</span>}
                          {dl.status === 'downloading' && dl.progress >= 0 && (
                            <span>&bull; {dl.progress}%</span>
                          )}
                          {dl.status === 'downloading' && dl.speedBps ? (
                            <span>&bull; {formatSpeed(dl.speedBps)}</span>
                          ) : null}
                          {dl.timestamp && (
                            <span>
                              &bull;{' '}
                              {new Date(dl.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                        </div>
                        {dl.note && (
                          <div className={cn('text-[11px] mt-1', isDark ? 'text-gray-400' : 'text-gray-600')}>
                            {dl.note}
                          </div>
                        )}
                        {dl.error && (
                          <div className="text-[11px] mt-1 text-rose-500">{dl.error}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {dl.status === 'downloading' && onCancelDownload && (
                        <button
                          type="button"
                          onClick={() => onCancelDownload(dl.id)}
                          className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-medium flex items-center gap-1"
                        >
                          <Square className="w-3 h-3 fill-current" /> Cancel
                        </button>
                      )}
                      {(dl.status === 'failed' || dl.status === 'cancelled') && onRetryDownload && (
                        <button
                          type="button"
                          onClick={() => onRetryDownload(dl)}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" /> Retry
                        </button>
                      )}
                      {dl.status === 'completed' && dl.url && (
                        <a
                          href={dl.url}
                          download={dl.filename}
                          target={dl.method === 'browser-direct' ? '_blank' : undefined}
                          rel={dl.method === 'browser-direct' ? 'noopener noreferrer' : undefined}
                          className={cn(
                            'px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1',
                            isDark ? 'border-white/10 hover:bg-white/10' : 'border-gray-200 hover:bg-gray-100'
                          )}
                          title="Save another copy to host Downloads"
                        >
                          <Download className="w-3.5 h-3.5" /> Save again
                        </a>
                      )}
                      {onRemoveDownload && (
                        <button
                          type="button"
                          onClick={() => onRemoveDownload(dl.id)}
                          className={cn(
                            'p-2 rounded-lg transition-colors',
                            isDark ? 'hover:bg-white/10 text-gray-400 hover:text-rose-400' : 'hover:bg-gray-100 text-gray-500 hover:text-rose-600'
                          )}
                          title="Remove from list"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {dl.status === 'downloading' && (
                    <div className={cn('w-full h-1.5 rounded-full overflow-hidden mt-3', isDark ? 'bg-white/10' : 'bg-gray-200')}>
                      <div
                        className={cn(
                          'h-full rounded-full transition-all bg-blue-500',
                          dl.progress < 0 && 'animate-pulse w-2/3'
                        )}
                        style={dl.progress >= 0 ? { width: `${dl.progress}%` } : undefined}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── 7. Google Search Results Page (chrome://search?q=...) ─────────────────
  if (isSearchResults) {
    let initialQuery = '';
    try {
      const urlObj = new URL(tab.url.replace('chrome://', 'http://'));
      initialQuery = urlObj.searchParams.get('q') || '';
    } catch {
      initialQuery = tab.url.replace(/^chrome:\/\/search\??(q=)?/, '');
    }

    return (
      <SearchResultsPage
        initialQuery={initialQuery}
        onNavigate={onNavigate}
        onAskAI={onAskAI}
        theme={effectiveTheme}
        onToggleTheme={
          isIncognito
            ? undefined
            : () =>
                onUpdatePreferences({
                  theme: preferences.theme === 'dark' ? 'light' : 'dark',
                })
        }
        googleCseKey={preferences.googleCseKey}
        googleCseCx={preferences.googleCseCx}
      />
    );
  }

  // ── 8. Real Web Page Iframe (Proxy when api-server active, else Direct) ──
  const useProxyBridge = tab.mode !== 'direct' && apiAvailable === true;
  const effectiveSrc = useProxyBridge
    ? `/api/proxy?url=${encodeURIComponent(tab.url)}`
    : tab.url;

  if (iframeError && !forceDirectIframe) {
    return (
      <div
        className={cn(
          'w-full h-full flex items-center justify-center p-6',
          isDark ? 'bg-[#202124] text-gray-100' : 'bg-gray-50 text-gray-900'
        )}
      >
        <div
          className={cn(
            'max-w-md w-full rounded-2xl border p-6 text-center space-y-4 shadow-lg',
            isDark ? 'bg-[#292a2d] border-white/10' : 'bg-white border-gray-200'
          )}
        >
          <div className="w-12 h-12 rounded-full bg-blue-500/15 text-blue-600 flex items-center justify-center mx-auto">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold">Open Site Directly</h2>
            <p className={cn('text-xs mt-1 leading-relaxed', isDark ? 'text-gray-400' : 'text-gray-600')}>
              {frameBlockedReason ? (
                <span>{frameBlockedReason}</span>
              ) : (
                <>
                  This website sends <code className="font-mono">X-Frame-Options</code> or{' '}
                  <code className="font-mono">CSP frame-ancestors</code> headers that prevent iframe embedding.
                </>
              )}
            </p>
            <p className={cn('text-[11px] font-mono truncate mt-2 px-2 py-1 rounded', isDark ? 'bg-black/25 text-gray-300' : 'bg-gray-100 text-gray-700')}>
              {tab.url}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => window.open(tab.url, '_blank', 'noopener,noreferrer')}
              className="w-full py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open in New Tab
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setForceDirectIframe(true);
                  setIframeError(false);
                }}
                className={cn(
                  'py-2 px-4 rounded-xl border text-xs font-medium cursor-pointer',
                  isDark ? 'border-white/10 hover:bg-white/10' : 'border-gray-200 hover:bg-gray-100'
                )}
              >
                Try Iframe Anyway
              </button>
              <button
                type="button"
                onClick={() => onNavigate('chrome://newtab')}
                className={cn(
                  'py-2 px-4 rounded-xl border text-xs font-medium cursor-pointer',
                  isDark ? 'border-white/10 hover:bg-white/10' : 'border-gray-200 hover:bg-gray-100'
                )}
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full relative bg-white flex flex-col overflow-hidden">
      {iframeLoading && (
        <div className="absolute top-0 left-0 right-0 h-[3px] z-30 overflow-hidden bg-blue-100 pointer-events-none">
          <div className="h-full bg-blue-600 animate-pulse w-full" />
        </div>
      )}

      {/* Honest X-Frame-Options / CSP fallback notice bar when in direct mode */}
      {!useProxyBridge && !dismissedFrameBanner && (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b text-[11px] shrink-0',
            isDark
              ? 'bg-[#292a2d] border-[#3c4043] text-gray-200'
              : 'bg-amber-50/90 border-amber-200 text-amber-950'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="truncate">
              If this page appears blank or refused to connect (due to{' '}
              <code className="font-mono">X-Frame-Options</code> /{' '}
              <code className="font-mono">CSP</code>), open it directly in a new tab.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIframeError(true)}
              className={cn(
                'px-2.5 py-1 rounded-md border font-medium cursor-pointer',
                isDark ? 'border-white/15 hover:bg-white/10' : 'border-amber-300 hover:bg-amber-100'
              )}
            >
              Page Blank?
            </button>
            <button
              type="button"
              onClick={() => window.open(tab.url, '_blank', 'noopener,noreferrer')}
              className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" /> Open in New Tab
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(tab.url);
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 1500);
              }}
              className={cn(
                'px-2 py-1 rounded-md border',
                isDark ? 'border-white/15 hover:bg-white/10' : 'border-amber-300 hover:bg-amber-100'
              )}
              title="Copy URL"
            >
              {copiedUrl ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => setDismissedFrameBanner(true)}
              className="p-1 rounded-md opacity-70 hover:opacity-100"
              title="Dismiss notice"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      <iframe
        key={`${tab.url}_${tab.reloadKey || 0}_${useProxyBridge ? 'proxy' : 'direct'}`}
        ref={iframeRef}
        src={effectiveSrc}
        className="w-full flex-1 border-none bg-white"
        onLoad={() => {
          setIframeLoading(false);
          onLoadCompleteRef.current?.(tab.id);
        }}
        onError={() => {
          setIframeLoading(false);
          setIframeError(true);
        }}
        sandbox="allow-same-origin allow-scripts allow-popups allow-forms allow-downloads allow-modals"
        title={tab.title || 'Web Page'}
      />
    </div>
  );
}
