import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Home,
  Star,
  MoreVertical,
  Sparkles,
  Download,
  Puzzle,
  EyeOff,
  X,
  History,
  Search,
  ExternalLink,
  ShieldCheck,
  Globe,
  Sun,
  Moon,
  Clock,
  Bookmark as BookmarkIcon,
  Square,
  FolderOpen,
  Settings,
} from 'lucide-react';
import {
  Tab,
  Download as DownloadType,
  Extension,
  HistoryEntry,
  Bookmark,
  BrowserTheme,
  SearchEngine,
  OmniboxSuggestion,
} from './types';
import { fetchLiveSuggestions, formatBytes, formatSpeed } from './browserUtils';
import { cn } from '@/lib/utils';

interface NavigationBarProps {
  activeTab: Tab;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onHome: () => void;
  onNavigate: (url: string) => void;
  isBookmarked: boolean;
  onToggleBookmark: () => void;
  currentMode: 'proxy' | 'direct' | 'reader';
  onChangeMode: (mode: 'proxy' | 'direct' | 'reader') => void;
  onToggleAI: () => void;
  isAIPanelOpen: boolean;
  isIncognito?: boolean;
  onToggleIncognito?: () => void;
  theme?: BrowserTheme;
  onToggleTheme?: () => void;
  searchEngine?: SearchEngine;
  showDownloads?: boolean;
  onToggleDownloads?: () => void;
  showExtensions?: boolean;
  onToggleExtensions?: () => void;
  showHistory?: boolean;
  onToggleHistory?: () => void;
  onClearHistory?: () => void;
  downloads?: DownloadType[];
  extensions?: Extension[];
  historyEntries?: HistoryEntry[];
  bookmarks?: Bookmark[];
  onToggleExtension?: (id: string) => void;
  onCancelDownload?: (id: string) => void;
  onDownloadSample?: (type?: 'pdf' | 'report' | 'image' | 'script') => void;
  omniboxInputRef?: React.RefObject<HTMLInputElement | null>;
}

export function NavigationBar({
  activeTab,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onReload,
  onHome,
  onNavigate,
  isBookmarked,
  onToggleBookmark,
  currentMode,
  onChangeMode,
  onToggleAI,
  isAIPanelOpen,
  isIncognito,
  onToggleIncognito,
  theme = 'light',
  onToggleTheme,
  searchEngine = 'google',
  showDownloads,
  onToggleDownloads,
  showExtensions,
  onToggleExtensions,
  showHistory,
  onToggleHistory,
  onClearHistory,
  downloads = [],
  extensions = [],
  historyEntries = [],
  bookmarks = [],
  onToggleExtension,
  onCancelDownload,
  onDownloadSample,
  omniboxInputRef,
}: NavigationBarProps) {
  const isDark = theme === 'dark' || isIncognito;
  const [inputUrl, setInputUrl] = useState(activeTab.url);
  const [isFocused, setIsFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<OmniboxSuggestion[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isFocused) {
      setInputUrl(activeTab.url);
    }
  }, [activeTab.url, isFocused]);

  // Close popovers on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setShowSecurityModal(false);
        setShowMoreMenu(false);
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Debounced live omnibox suggestions
  useEffect(() => {
    if (!isFocused) {
      setSuggestions([]);
      setSelectedIdx(-1);
      return;
    }
    const q = inputUrl.trim();
    if (!q || q === activeTab.url) {
      setSuggestions([]);
      setSelectedIdx(-1);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const items = await fetchLiveSuggestions(q, bookmarks, historyEntries, searchEngine);
      if (!cancelled) {
        setSuggestions(items);
        setSelectedIdx(-1);
      }
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [inputUrl, isFocused, activeTab.url, bookmarks, historyEntries, searchEngine]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIdx >= 0 && suggestions[selectedIdx]) {
      onNavigate(suggestions[selectedIdx].url);
    } else {
      onNavigate(inputUrl);
    }
    setIsFocused(false);
    setSuggestions([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      setSelectedIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
      e.preventDefault();
      setSelectedIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setIsFocused(false);
      setSuggestions([]);
    }
  };

  const handleOpenExternal = () => {
    if (activeTab.url && !activeTab.url.startsWith('chrome://')) {
      window.open(activeTab.url, '_blank', 'noopener,noreferrer');
    }
  };

  const activeDownloadsCount = downloads.filter((d) => d.status === 'downloading').length;

  const filteredHistory = historyEntries.filter(
    (h) =>
      h.title.toLowerCase().includes(historySearchQuery.toLowerCase()) ||
      h.url.toLowerCase().includes(historySearchQuery.toLowerCase())
  );

  return (
    <div
      ref={barRef}
      className={cn(
        'flex items-center gap-1 sm:gap-2 px-2.5 py-1.5 border-b relative select-none',
        isIncognito
          ? 'bg-[#2a2b30] border-[#383940]'
          : isDark
            ? 'bg-[#35363a] border-[#45474c]'
            : 'bg-white border-gray-200'
      )}
    >
      {/* Navigation Controls */}
      <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
        <button
          type="button"
          onClick={onBack}
          disabled={!canGoBack}
          className={cn(
            'p-1.5 rounded-full transition-colors',
            canGoBack
              ? isDark
                ? 'hover:bg-white/10 text-gray-200 cursor-pointer'
                : 'hover:bg-gray-100 text-gray-700 cursor-pointer'
              : isDark
                ? 'text-gray-600 cursor-not-allowed'
                : 'text-gray-300 cursor-not-allowed'
          )}
          title="Back (Alt+Left)"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onForward}
          disabled={!canGoForward}
          className={cn(
            'p-1.5 rounded-full transition-colors',
            canGoForward
              ? isDark
                ? 'hover:bg-white/10 text-gray-200 cursor-pointer'
                : 'hover:bg-gray-100 text-gray-700 cursor-pointer'
              : isDark
                ? 'text-gray-600 cursor-not-allowed'
                : 'text-gray-300 cursor-not-allowed'
          )}
          title="Forward (Alt+Right)"
        >
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onReload}
          className={cn(
            'p-1.5 rounded-full transition-colors',
            isDark ? 'hover:bg-white/10 text-gray-200' : 'hover:bg-gray-100 text-gray-700'
          )}
          title="Reload page (Ctrl+R)"
        >
          <RotateCw
            className={cn('w-4 h-4', activeTab.isLoading && 'animate-spin text-blue-500')}
          />
        </button>

        <button
          type="button"
          onClick={onHome}
          className={cn(
            'hidden sm:flex p-1.5 rounded-full transition-colors',
            isDark ? 'hover:bg-white/10 text-gray-200' : 'hover:bg-gray-100 text-gray-700'
          )}
          title="Home"
        >
          <Home className="w-4 h-4" />
        </button>
      </div>

      {/* Omnibox / Address Bar */}
      <div className="flex-1 relative min-w-0">
        <form onSubmit={handleSubmit} className="flex items-center">
          <div
            className={cn(
              'flex-1 flex items-center rounded-full px-2.5 py-1 transition-all h-[34px] border',
              isFocused
                ? isDark
                  ? 'bg-[#202124] border-blue-400 ring-2 ring-blue-500/25'
                  : 'bg-white border-blue-500 ring-2 ring-blue-500/20 shadow-sm'
                : isIncognito
                  ? 'bg-[#1e1f23] border-transparent hover:bg-[#24252a]'
                  : isDark
                    ? 'bg-[#202124] border-transparent hover:bg-[#292a2d]'
                    : 'bg-[#f1f3f4] border-transparent hover:bg-[#e8eaed]'
            )}
          >
            {/* Security / Search Indicator */}
            {activeTab.url?.startsWith('chrome://search') ? (
              <div
                className={cn(
                  'flex items-center gap-1 mr-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0',
                  isDark ? 'bg-blue-500/15 text-blue-300' : 'bg-blue-100/80 text-blue-700'
                )}
              >
                <Search className="w-3 h-3" />
                <span className="hidden md:inline">Google</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowSecurityModal(!showSecurityModal)}
                className={cn(
                  'flex items-center gap-1 mr-1.5 px-1.5 py-0.5 rounded-full text-[11px] shrink-0 transition-colors',
                  isDark
                    ? 'text-emerald-400 hover:bg-emerald-500/15'
                    : 'text-emerald-700 hover:bg-emerald-100/70'
                )}
                title="View connection & frame mode settings"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden md:inline font-medium">
                  {currentMode === 'proxy' ? 'Proxy' : 'Direct'}
                </span>
              </button>
            )}

            <input
              ref={omniboxInputRef}
              type="text"
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
              onFocus={(e) => {
                setIsFocused(true);
                e.target.select();
              }}
              onKeyDown={handleKeyDown}
              className={cn(
                'flex-1 bg-transparent outline-none text-xs sm:text-[13px] min-w-0 font-sans',
                isDark
                  ? 'text-gray-100 placeholder-gray-400'
                  : 'text-[#202124] placeholder-gray-500'
              )}
              placeholder={`Search ${searchEngine.charAt(0).toUpperCase() + searchEngine.slice(1)} or enter a URL`}
              aria-label="Address bar"
            />

            {activeTab.url && !activeTab.url.startsWith('chrome://') && (
              <button
                type="button"
                onClick={handleOpenExternal}
                className={cn(
                  'p-1 rounded-full transition-colors shrink-0',
                  isDark
                    ? 'hover:bg-white/10 text-gray-400 hover:text-blue-300'
                    : 'hover:bg-black/5 text-gray-500 hover:text-blue-600'
                )}
                title="Open in new browser tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleBookmark}
              disabled={!activeTab.url || activeTab.url === 'chrome://newtab'}
              className={cn(
                'p-1 rounded-full transition-colors shrink-0',
                isBookmarked
                  ? 'text-amber-500 hover:bg-amber-500/10'
                  : isDark
                    ? 'text-gray-400 hover:bg-white/10 hover:text-gray-200'
                    : 'text-gray-500 hover:bg-black/5 hover:text-gray-800'
              )}
              title={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            >
              <Star className={cn('w-4 h-4', isBookmarked && 'fill-amber-400')} />
            </button>
          </div>
        </form>

        {/* Live Omnibox Suggestions Dropdown */}
        {isFocused && suggestions.length > 0 && (
          <div
            className={cn(
              'absolute left-0 right-0 top-full mt-1.5 rounded-2xl border shadow-2xl overflow-hidden z-50 py-1.5',
              isDark
                ? 'bg-[#292a2d] border-[#3c4043] text-gray-100'
                : 'bg-white border-gray-200 text-gray-900'
            )}
          >
            {suggestions.map((item, idx) => {
              const isSelected = idx === selectedIdx;
              const Icon =
                item.kind === 'bookmark'
                  ? BookmarkIcon
                  : item.kind === 'history'
                    ? Clock
                    : item.kind === 'url'
                      ? Globe
                      : Search;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onNavigate(item.url);
                    setIsFocused(false);
                    setSuggestions([]);
                  }}
                  className={cn(
                    'w-full flex items-center gap-3 px-3.5 py-2 text-left text-xs transition-colors',
                    isSelected
                      ? isDark
                        ? 'bg-blue-500/20 text-blue-200'
                        : 'bg-blue-50 text-blue-900'
                      : isDark
                        ? 'hover:bg-white/10'
                        : 'hover:bg-gray-100'
                  )}
                >
                  <Icon
                    className={cn(
                      'w-3.5 h-3.5 shrink-0',
                      item.kind === 'bookmark'
                        ? 'text-amber-500'
                        : item.kind === 'url'
                          ? 'text-blue-500'
                          : isDark
                            ? 'text-gray-400'
                            : 'text-gray-500'
                    )}
                  />
                  <span className="font-medium truncate flex-1">{item.text}</span>
                  {item.subtitle && (
                    <span
                      className={cn(
                        'text-[11px] truncate max-w-[40%]',
                        isDark ? 'text-gray-400' : 'text-gray-500'
                      )}
                    >
                      {item.subtitle}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Action Tools */}
      <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            className={cn(
              'p-1.5 rounded-full transition-colors',
              isDark
                ? 'hover:bg-white/10 text-amber-300'
                : 'hover:bg-gray-100 text-gray-700'
            )}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleHistory}
          className={cn(
            'hidden sm:flex p-1.5 rounded-full transition-colors',
            showHistory
              ? isDark
                ? 'bg-white/15 text-white'
                : 'bg-gray-200 text-gray-900'
              : isDark
                ? 'hover:bg-white/10 text-gray-300'
                : 'hover:bg-gray-100 text-gray-600'
          )}
          title="History"
        >
          <History className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleDownloads}
          className={cn(
            'relative flex p-1.5 rounded-full transition-colors',
            showDownloads
              ? isDark
                ? 'bg-white/15 text-white'
                : 'bg-gray-200 text-gray-900'
              : isDark
                ? 'hover:bg-white/10 text-gray-300'
                : 'hover:bg-gray-100 text-gray-600'
          )}
          title="Downloads"
        >
          <Download className={cn('w-4 h-4', activeDownloadsCount > 0 && 'text-blue-500 animate-pulse')} />
          {activeDownloadsCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center">
              {activeDownloadsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleExtensions}
          className={cn(
            'hidden md:flex p-1.5 rounded-full transition-colors',
            showExtensions
              ? isDark
                ? 'bg-white/15 text-white'
                : 'bg-gray-200 text-gray-900'
              : isDark
                ? 'hover:bg-white/10 text-gray-300'
                : 'hover:bg-gray-100 text-gray-600'
          )}
          title="Extensions"
        >
          <Puzzle className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleIncognito}
          className={cn(
            'p-1.5 rounded-full transition-colors',
            isIncognito
              ? 'text-blue-400 bg-blue-500/15'
              : isDark
                ? 'hover:bg-white/10 text-gray-300'
                : 'hover:bg-gray-100 text-gray-600'
          )}
          title={isIncognito ? 'Exit Incognito' : 'Incognito Mode'}
        >
          <EyeOff className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleAI}
          className={cn(
            'hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full transition-colors border text-xs font-medium',
            isAIPanelOpen
              ? 'bg-blue-600 text-white border-blue-600'
              : isDark
                ? 'hover:bg-white/10 text-gray-200 border-white/10'
                : 'hover:bg-gray-100 text-gray-700 border-gray-200'
          )}
          title="Toggle AI Assistant"
        >
          <Sparkles className={cn('w-3.5 h-3.5', isAIPanelOpen ? 'text-white' : 'text-blue-500')} />
          <span>AI</span>
        </button>

        <button
          type="button"
          onClick={() => setShowMoreMenu(!showMoreMenu)}
          className={cn(
            'p-1.5 rounded-full transition-colors',
            isDark ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-gray-100 text-gray-700'
          )}
          title="Customize and control browser"
        >
          <MoreVertical className="w-4 h-4" />
        </button>

        {/* Profile Badge */}
        <div
          className={cn(
            'hidden sm:flex w-6 h-6 rounded-full items-center justify-center text-white text-[11px] font-bold ml-0.5 shrink-0',
            isIncognito ? 'bg-gray-700' : 'bg-blue-600'
          )}
          title={isIncognito ? 'Incognito Profile' : 'Monix Profile'}
        >
          {isIncognito ? <EyeOff className="w-3.5 h-3.5" /> : 'M'}
        </div>
      </div>

      {/* Security / Proxy Popover */}
      {showSecurityModal && (
        <div
          className={cn(
            'absolute top-full left-10 mt-1.5 w-80 border rounded-2xl shadow-2xl p-4 z-50 text-xs',
            isDark
              ? 'bg-[#292a2d] border-[#3c4043] text-gray-200'
              : 'bg-white border-gray-200 text-gray-800'
          )}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className={cn(
              'flex items-center justify-between pb-3 border-b',
              isDark ? 'border-white/10' : 'border-gray-100'
            )}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
              <div>
                <div className="font-semibold">Frame &amp; Connection Mode</div>
                <div className={cn('text-[11px]', isDark ? 'text-gray-400' : 'text-gray-500')}>
                  Monix Web-OS Browser
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSecurityModal(false)}
              className={cn('p-1 rounded-full', isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-3 space-y-2 text-[11px]">
            <p className={isDark ? 'text-gray-300' : 'text-gray-600'}>
              Local dev uses the Express proxy when available; static hosting uses direct iframe embedding with an Open in New Tab fallback if a site blocks frames.
            </p>
            <div
              className={cn(
                'p-2.5 rounded-xl border font-mono text-[10px] break-all',
                isDark ? 'bg-black/30 border-white/10' : 'bg-gray-50 border-gray-200'
              )}
            >
              <div>
                <strong>URL:</strong> {activeTab.url || 'chrome://newtab'}
              </div>
              <div>
                <strong>Mode:</strong> {currentMode === 'proxy' ? 'Proxy (when API server active)' : 'Direct Iframe'}
              </div>
            </div>
          </div>

          <div className={cn('mt-3 pt-3 border-t', isDark ? 'border-white/10' : 'border-gray-100')}>
            <span className="text-[11px] font-semibold block mb-2">Embed Mode:</span>
            <div className="grid grid-cols-2 gap-2">
              {(['proxy', 'direct'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onChangeMode(m);
                    setShowSecurityModal(false);
                  }}
                  className={cn(
                    'px-2.5 py-1.5 rounded-lg border text-center font-medium transition-colors capitalize',
                    currentMode === m
                      ? isDark
                        ? 'bg-blue-500/20 border-blue-400 text-blue-300'
                        : 'bg-blue-50 border-blue-500 text-blue-700'
                      : isDark
                        ? 'border-white/10 hover:bg-white/5 text-gray-400'
                        : 'border-gray-200 hover:bg-gray-50 text-gray-600'
                  )}
                >
                  {m === 'proxy' ? 'Auto Proxy' : 'Direct Frame'}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* More Menu */}
      {showMoreMenu && (
        <div
          className={cn(
            'absolute top-full right-2 mt-1.5 w-64 border rounded-2xl shadow-2xl py-2 z-50 text-xs',
            isDark
              ? 'bg-[#292a2d] border-[#3c4043] text-gray-200'
              : 'bg-white border-gray-200 text-gray-800'
          )}
          onClick={() => setShowMoreMenu(false)}
        >
          <button
            type="button"
            onClick={() => onNavigate('chrome://newtab')}
            className={cn(
              'w-full flex items-center gap-2.5 px-4 py-2 text-left',
              isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
            )}
          >
            <Home className="w-4 h-4 text-blue-500" /> New Tab
          </button>
          <button
            type="button"
            onClick={onToggleIncognito}
            className={cn(
              'w-full flex items-center gap-2.5 px-4 py-2 text-left',
              isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
            )}
          >
            <EyeOff className="w-4 h-4 text-purple-500" />{' '}
            {isIncognito ? 'Exit Incognito' : 'New Incognito Window'}
          </button>
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className={cn(
                'w-full flex items-center gap-2.5 px-4 py-2 text-left',
                isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
              )}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-500" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-500" />
              )}
              Switch to {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            </button>
          )}
          <div className={cn('my-1 border-t', isDark ? 'border-white/10' : 'border-gray-100')} />
          <button
            type="button"
            onClick={() => onNavigate('chrome://history')}
            className={cn(
              'w-full flex items-center gap-2.5 px-4 py-2 text-left',
              isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
            )}
          >
            <History className="w-4 h-4 text-emerald-500" /> History
          </button>
          <button
            type="button"
            onClick={() => onNavigate('chrome://bookmarks')}
            className={cn(
              'w-full flex items-center gap-2.5 px-4 py-2 text-left',
              isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
            )}
          >
            <Star className="w-4 h-4 text-amber-500" /> Bookmarks Manager
          </button>
          <button
            type="button"
            onClick={() => onNavigate('chrome://downloads')}
            className={cn(
              'w-full flex items-center gap-2.5 px-4 py-2 text-left',
              isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
            )}
          >
            <Download className="w-4 h-4 text-blue-500" /> Downloads
          </button>
          <div className={cn('my-1 border-t', isDark ? 'border-white/10' : 'border-gray-100')} />
          <button
            type="button"
            onClick={() => onNavigate('chrome://settings')}
            className={cn(
              'w-full flex items-center gap-2.5 px-4 py-2 text-left',
              isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
            )}
          >
            <Settings className="w-4 h-4 text-gray-500" /> Settings
          </button>
          {activeTab.url && !activeTab.url.startsWith('chrome://') && (
            <button
              type="button"
              onClick={handleOpenExternal}
              className={cn(
                'w-full flex items-center gap-2.5 px-4 py-2 text-left text-blue-500',
                isDark ? 'hover:bg-white/10' : 'hover:bg-blue-50'
              )}
            >
              <ExternalLink className="w-4 h-4" /> Open in New Tab
            </button>
          )}
        </div>
      )}

      {/* Downloads Popover */}
      {showDownloads && (
        <div
          className={cn(
            'absolute top-full right-12 mt-1.5 w-88 border rounded-2xl shadow-2xl z-50 overflow-hidden text-xs',
            isDark
              ? 'bg-[#292a2d] border-[#3c4043] text-gray-200'
              : 'bg-white border-gray-200 text-gray-800'
          )}
        >
          <div
            className={cn(
              'flex items-center justify-between px-4 py-3 border-b',
              isDark ? 'border-white/10 bg-[#202124]' : 'border-gray-100 bg-gray-50'
            )}
          >
            <div className="flex items-center gap-2">
              <Download className="w-4 h-4 text-blue-500" />
              <h3 className="font-semibold">Recent Downloads</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onNavigate('chrome://downloads');
                  onToggleDownloads?.();
                }}
                className="text-[11px] text-blue-500 hover:underline font-medium"
              >
                Open manager
              </button>
              <button
                type="button"
                onClick={onToggleDownloads}
                className={cn('p-0.5 rounded', isDark ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-900')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className={cn(
              'px-3.5 py-1.5 border-b text-[11px] flex items-center justify-between',
              isDark ? 'bg-[#25262a] border-white/5 text-gray-400' : 'bg-blue-50/50 border-gray-100 text-gray-600'
            )}
          >
            <span className="flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5 text-blue-500" />
              <span>Saves directly to your OS Downloads folder</span>
            </span>
          </div>

          <div className={cn('max-h-64 overflow-y-auto divide-y', isDark ? 'divide-white/5' : 'divide-gray-100')}>
            {downloads.length === 0 ? (
              <div className="p-6 text-center">
                <Download className={cn('w-8 h-8 mx-auto mb-2 opacity-40', isDark ? 'text-gray-400' : 'text-gray-500')} />
                <p className={isDark ? 'text-gray-400' : 'text-gray-500'}>No downloads yet</p>
                <button
                  type="button"
                  onClick={() => onDownloadSample?.('pdf')}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Sample PDF</span>
                </button>
              </div>
            ) : (
              downloads.slice(0, 6).map((dl) => (
                <div
                  key={dl.id}
                  className={cn('p-3 transition-colors', isDark ? 'hover:bg-white/5' : 'hover:bg-gray-50')}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-medium truncate">{dl.filename}</span>
                    <span
                      className={cn(
                        'text-[10px] capitalize font-semibold shrink-0',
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
                  </div>

                  {dl.status === 'downloading' && (
                    <div className={cn('w-full h-1.5 rounded-full overflow-hidden mb-1.5', isDark ? 'bg-white/10' : 'bg-gray-200')}>
                      <div
                        className={cn(
                          'h-full rounded-full transition-all bg-blue-500',
                          dl.progress < 0 && 'animate-pulse w-2/3'
                        )}
                        style={dl.progress >= 0 ? { width: `${dl.progress}%` } : undefined}
                      />
                    </div>
                  )}

                  <div className={cn('flex items-center justify-between text-[10px]', isDark ? 'text-gray-400' : 'text-gray-500')}>
                    <span>
                      {dl.size || (dl.receivedBytes ? formatBytes(dl.receivedBytes) : '—')}
                      {dl.status === 'downloading' && dl.progress >= 0 ? ` (${dl.progress}%)` : ''}
                      {dl.status === 'downloading' && dl.speedBps ? ` • ${formatSpeed(dl.speedBps)}` : ''}
                    </span>

                    {dl.status === 'downloading' ? (
                      <button
                        type="button"
                        onClick={() => onCancelDownload?.(dl.id)}
                        className="text-rose-500 hover:underline inline-flex items-center gap-1"
                      >
                        <Square className="w-2.5 h-2.5 fill-current" /> Cancel
                      </button>
                    ) : dl.url && dl.status === 'completed' ? (
                      <a
                        href={dl.url}
                        download={dl.filename}
                        target={dl.method === 'browser-direct' ? '_blank' : undefined}
                        rel={dl.method === 'browser-direct' ? 'noopener noreferrer' : undefined}
                        className="text-blue-500 hover:underline inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" /> Save again
                      </a>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>

          <div
            className={cn(
              'p-2.5 border-t flex items-center gap-2',
              isDark ? 'bg-[#202124] border-white/10' : 'bg-gray-50 border-gray-100'
            )}
          >
            <button
              type="button"
              onClick={() => {
                onNavigate('chrome://downloads');
                onToggleDownloads?.();
              }}
              className={cn(
                'flex-1 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors',
                isDark
                  ? 'bg-white/5 hover:bg-white/10 border-white/10'
                  : 'bg-white hover:bg-gray-100 border-gray-200'
              )}
            >
              All Downloads
            </button>
            <button
              type="button"
              onClick={() => onDownloadSample?.('pdf')}
              className="flex-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors"
            >
              Test PDF Download
            </button>
          </div>
        </div>
      )}

      {/* Extensions Popover */}
      {showExtensions && (
        <div
          className={cn(
            'absolute top-full right-16 mt-1.5 w-72 border rounded-2xl shadow-2xl z-50 overflow-hidden text-xs',
            isDark
              ? 'bg-[#292a2d] border-[#3c4043] text-gray-200'
              : 'bg-white border-gray-200 text-gray-800'
          )}
        >
          <div
            className={cn(
              'flex items-center justify-between px-4 py-3 border-b',
              isDark ? 'border-white/10 bg-[#202124]' : 'border-gray-100 bg-gray-50'
            )}
          >
            <h3 className="font-semibold">Extensions</h3>
            <button
              type="button"
              onClick={onToggleExtensions}
              className={isDark ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-900'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-2 space-y-1.5">
            {extensions.map((ext) => (
              <div
                key={ext.id}
                className={cn(
                  'flex items-center justify-between p-2 rounded-xl',
                  isDark ? 'hover:bg-white/5' : 'hover:bg-gray-50'
                )}
              >
                <div className="flex items-center gap-2">
                  <Puzzle className="w-4 h-4 text-blue-500" />
                  <span className="font-medium">{ext.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleExtension?.(ext.id)}
                  className={cn(
                    'w-8 h-4 rounded-full transition-colors relative',
                    ext.isEnabled ? 'bg-blue-600' : isDark ? 'bg-gray-600' : 'bg-gray-300'
                  )}
                >
                  <div
                    className={cn(
                      'w-3 h-3 rounded-full bg-white absolute top-0.5 transition-transform',
                      ext.isEnabled ? 'right-0.5' : 'left-0.5'
                    )}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* History Popover */}
      {showHistory && (
        <div
          className={cn(
            'absolute top-full right-20 mt-1.5 w-84 border rounded-2xl shadow-2xl z-50 overflow-hidden text-xs',
            isDark
              ? 'bg-[#292a2d] border-[#3c4043] text-gray-200'
              : 'bg-white border-gray-200 text-gray-800'
          )}
        >
          <div
            className={cn(
              'flex items-center justify-between px-4 py-3 border-b',
              isDark ? 'border-white/10 bg-[#202124]' : 'border-gray-100 bg-gray-50'
            )}
          >
            <h3 className="font-semibold">Recent History</h3>
            <div className="flex items-center gap-2.5">
              {onClearHistory && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="text-[11px] text-rose-500 hover:underline"
                >
                  Clear All
                </button>
              )}
              <button
                type="button"
                onClick={onToggleHistory}
                className={isDark ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-900'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className={cn('p-2 border-b', isDark ? 'border-white/5' : 'border-gray-100')}>
            <div
              className={cn(
                'flex items-center gap-2 px-2.5 py-1.5 rounded-lg border',
                isDark ? 'bg-black/30 border-white/10' : 'bg-gray-50 border-gray-200'
              )}
            >
              <Search className="w-3.5 h-3.5 text-gray-400" />
              <input
                type="text"
                placeholder="Search history..."
                value={historySearchQuery}
                onChange={(e) => setHistorySearchQuery(e.target.value)}
                className="bg-transparent outline-none text-xs w-full"
              />
            </div>
          </div>
          <div className={cn('max-h-64 overflow-y-auto divide-y', isDark ? 'divide-white/5' : 'divide-gray-100')}>
            {filteredHistory.length === 0 ? (
              <div className={cn('p-6 text-center', isDark ? 'text-gray-400' : 'text-gray-500')}>
                No history found
              </div>
            ) : (
              filteredHistory.slice(0, 15).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.url);
                    onToggleHistory?.();
                  }}
                  className={cn(
                    'w-full p-2.5 text-left flex items-center justify-between group transition-colors',
                    isDark ? 'hover:bg-white/5' : 'hover:bg-gray-50'
                  )}
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="truncate font-medium group-hover:text-blue-500">{item.title}</div>
                    <div className={cn('text-[10px] truncate', isDark ? 'text-gray-500' : 'text-gray-400')}>
                      {item.url}
                    </div>
                  </div>
                  <span className={cn('text-[10px] shrink-0', isDark ? 'text-gray-500' : 'text-gray-400')}>
                    {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
