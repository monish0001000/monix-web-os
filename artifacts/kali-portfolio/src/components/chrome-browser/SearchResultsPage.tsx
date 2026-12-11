import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Globe,
  RefreshCw,
  X,
  Image as ImageIcon,
  Video,
  Newspaper,
  AlertCircle,
  Settings,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { BrowserTheme, OmniboxSuggestion } from './types';
import { fetchLiveSuggestions, resetApiServerCache } from './browserUtils';
import {
  clearSearchCache,
  executeUnifiedSearch,
  SearchCategory,
  UnifiedSearchResults,
} from './searchService';

interface SearchResultsPageProps {
  initialQuery: string;
  onNavigate: (url: string) => void;
  onAskAI?: (prompt: string) => void;
  theme?: BrowserTheme;
  onToggleTheme?: () => void;
  googleCseKey?: string;
  googleCseCx?: string;
}

const SEARCH_TABS: Array<{
  id: SearchCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'all', label: 'All', icon: Search },
  { id: 'images', label: 'Images', icon: ImageIcon },
  { id: 'videos', label: 'Videos', icon: Video },
  { id: 'news', label: 'News', icon: Newspaper },
];

export function SearchResultsPage({
  initialQuery,
  onNavigate,
  theme = 'light',
  onToggleTheme,
  googleCseKey,
  googleCseCx,
}: SearchResultsPageProps) {
  const isDark = theme === 'dark';

  const [query, setQuery] = useState(initialQuery);
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [page, setPage] = useState(1);
  const [activeTab, setActiveTab] = useState<SearchCategory>('all');
  const [retryToken, setRetryToken] = useState(0);

  const [searchData, setSearchData] = useState<UnifiedSearchResults | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Live autocomplete suggestions & fallback Google Suggest chips
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<OmniboxSuggestion[]>([]);
  const [fallbackRelated, setFallbackRelated] = useState<string[]>([]);
  const [selectedSuggestIdx, setSelectedSuggestIdx] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(initialQuery);
    setSearchInput(initialQuery);
    setPage(1);
    setActiveTab('all');
  }, [initialQuery]);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setIsInputFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Debounced Google Suggest autocomplete
  useEffect(() => {
    if (!isInputFocused) {
      setSuggestions([]);
      setSelectedSuggestIdx(-1);
      return;
    }
    const q = searchInput.trim();
    if (!q || q === query) {
      setSuggestions([]);
      setSelectedSuggestIdx(-1);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const items = await fetchLiveSuggestions(q, [], [], 'google');
      if (!cancelled) {
        setSuggestions(items.filter((i) => i.kind === 'search').slice(0, 6));
        setSelectedSuggestIdx(-1);
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchInput, isInputFocused, query]);

  // Execute Google Custom Search
  useEffect(() => {
    let isCancelled = false;
    const currentQ = query.trim();
    if (!currentQ) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    executeUnifiedSearch(currentQ, {
      page,
      type: activeTab,
      googleCseKey,
      googleCseCx,
    })
      .then((fullResults) => {
        if (!isCancelled) {
          setSearchData(fullResults);
          setIsLoading(false);
          if (fullResults.errorCode === 'MISSING_CONFIG') {
            fetchLiveSuggestions(currentQ, [], [], 'google')
              .then((items) => {
                if (!isCancelled) {
                  setFallbackRelated(
                    items.filter((i) => i.kind === 'search').map((i) => i.text).slice(0, 6)
                  );
                }
              })
              .catch(() => {});
          } else {
            setFallbackRelated([]);
          }
        }
      })
      .catch((err) => {
        if (!isCancelled) {
          setSearchData({
            query: currentQ,
            page,
            type: activeTab,
            provider: 'google-cse',
            providerLabel: 'Google Custom Search API',
            configured: true,
            errorCode: 'NETWORK_ERROR',
            errorMessage: err?.message || 'Unexpected error while executing search.',
            organicResults: [],
            relatedSearches: [],
            totalEstimatedResults: 0,
            searchTimeSec: 0,
          });
          setIsLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [query, page, activeTab, googleCseKey, googleCseCx, retryToken]);

  const submitQuery = (nextQ: string) => {
    const clean = nextQ.trim();
    if (!clean) return;
    setIsInputFocused(false);
    setSuggestions([]);
    setPage(1);
    setSearchInput(clean);
    if (clean === query) {
      setRetryToken((t) => t + 1);
    } else {
      setQuery(clean);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSuggestIdx >= 0 && suggestions[selectedSuggestIdx]) {
      submitQuery(suggestions[selectedSuggestIdx].text);
    } else {
      submitQuery(searchInput);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      setSelectedSuggestIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
      e.preventDefault();
      setSelectedSuggestIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setIsInputFocused(false);
    }
  };

  const results = searchData?.organicResults || [];
  const hasError = Boolean(searchData?.errorCode);

  return (
    <div
      ref={containerRef}
      className={cn(
        'w-full h-full flex flex-col overflow-y-auto overflow-x-hidden scroll-smooth select-text',
        isDark
          ? 'bg-[#202124] text-[#e8eaed] selection:bg-blue-500/30 selection:text-blue-200'
          : 'bg-white text-[#202124] selection:bg-blue-100 selection:text-blue-900'
      )}
    >
      {/* Google-style Sticky Header */}
      <header
        className={cn(
          'sticky top-0 z-30 border-b px-4 sm:px-8 pt-4 pb-0',
          isDark ? 'bg-[#202124]/95 border-[#3c4043]' : 'bg-white/95 border-[#ebebeb]'
        )}
      >
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center gap-3 sm:gap-6">
          {/* Google Wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('chrome://newtab')}
            className="flex items-center gap-1.5 shrink-0 cursor-pointer"
            title="Return to New Tab"
          >
            <span className="text-2xl font-semibold tracking-tight select-none">
              <span className="text-[#4285F4]">G</span>
              <span className="text-[#EA4335]">o</span>
              <span className="text-[#FBBC05]">o</span>
              <span className="text-[#4285F4]">g</span>
              <span className="text-[#34A853]">l</span>
              <span className="text-[#EA4335]">e</span>
            </span>
          </button>

          {/* Search Bar + Live Suggestions */}
          <div ref={searchBoxRef} className="flex-1 w-full max-w-2xl relative">
            <form
              onSubmit={handleSearchSubmit}
              className={cn(
                'flex items-center rounded-full px-4 py-2 border transition-all',
                isDark
                  ? 'bg-[#303134] border-[#5f6368] focus-within:border-[#8ab4f8] shadow-md'
                  : 'bg-white border-[#dfe1e5] hover:shadow-md focus-within:shadow-md focus-within:border-blue-400 shadow-xs'
              )}
            >
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onFocus={() => setIsInputFocused(true)}
                onKeyDown={handleInputKeyDown}
                className={cn(
                  'flex-1 bg-transparent text-sm sm:text-[15px] outline-none min-w-0',
                  isDark ? 'text-[#e8eaed] placeholder-gray-400' : 'text-[#202124] placeholder-gray-500'
                )}
                placeholder="Search Google..."
                aria-label="Search Google"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSuggestions([]);
                  }}
                  className={cn(
                    'p-1 rounded-full mr-1',
                    isDark ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-800'
                  )}
                  title="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <div className={cn('w-px h-5 mx-1.5', isDark ? 'bg-white/15' : 'bg-gray-200')} />
              <button
                type="submit"
                className={cn(
                  'p-1 rounded-full transition-colors',
                  isDark ? 'text-[#8ab4f8] hover:bg-white/10' : 'text-[#4285F4] hover:bg-blue-50'
                )}
                title="Search"
              >
                <Search className="w-4 h-4" />
              </button>
            </form>

            {/* Live Autocomplete Dropdown */}
            {isInputFocused && suggestions.length > 0 && (
              <div
                className={cn(
                  'absolute left-0 right-0 top-full mt-1.5 rounded-2xl border shadow-xl overflow-hidden z-50',
                  isDark ? 'bg-[#303134] border-[#5f6368]' : 'bg-white border-gray-200'
                )}
              >
                {suggestions.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      submitQuery(s.text);
                    }}
                    className={cn(
                      'w-full flex items-center gap-3 px-4 py-2 text-left text-sm transition-colors',
                      idx === selectedSuggestIdx
                        ? isDark
                          ? 'bg-white/10'
                          : 'bg-gray-100'
                        : isDark
                          ? 'hover:bg-white/5'
                          : 'hover:bg-gray-50'
                    )}
                  >
                    <Search className={cn('w-3.5 h-3.5 shrink-0', isDark ? 'text-gray-400' : 'text-gray-500')} />
                    <span className="truncate">{s.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Controls: Theme & Settings */}
          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className={cn(
                  'p-2 rounded-full transition-colors',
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
                'p-2 rounded-full transition-colors',
                isDark ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-gray-100 text-gray-600'
              )}
              title="Search Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="max-w-5xl mx-auto flex items-center gap-2 sm:gap-6 mt-3 text-[13px] overflow-x-auto scrollbar-hide">
          {SEARCH_TABS.map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (activeTab !== t.id) {
                    setActiveTab(t.id);
                    setPage(1);
                  }
                }}
                className={cn(
                  'flex items-center gap-1.5 px-2 py-2.5 border-b-[3px] font-medium transition-colors whitespace-nowrap cursor-pointer',
                  isActive
                    ? isDark
                      ? 'border-[#8ab4f8] text-[#8ab4f8]'
                      : 'border-[#1a73e8] text-[#1a73e8]'
                    : isDark
                      ? 'border-transparent text-[#9aa0a6] hover:text-[#e8eaed]'
                      : 'border-transparent text-[#5f6368] hover:text-[#202124]'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto w-full px-4 sm:px-8 py-5 flex-1">
        {/* Stats Bar */}
        {!isLoading && !hasError && (
          <div className={cn('text-xs mb-5 flex flex-wrap items-center justify-between gap-2', isDark ? 'text-[#9aa0a6]' : 'text-[#70757a]')}>
            <div>
              About {searchData?.totalEstimatedResults?.toLocaleString() || 0} results (
              {searchData?.searchTimeSec ?? 0} seconds) &bull; Page {page}
            </div>
            <div className={cn('text-[11px]', isDark ? 'text-gray-400' : 'text-gray-500')}>
              {searchData?.providerLabel || 'Google Custom Search API'}
            </div>
          </div>
        )}

        {/* Loading Skeletons */}
        {isLoading && (
          <div className="max-w-2xl space-y-6 py-2">
            <div className={cn('h-3 w-48 rounded animate-pulse', isDark ? 'bg-white/10' : 'bg-gray-200')} />
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="space-y-2 animate-pulse">
                <div className="flex items-center gap-2.5">
                  <div className={cn('w-6 h-6 rounded-full', isDark ? 'bg-white/10' : 'bg-gray-200')} />
                  <div className="space-y-1">
                    <div className={cn('h-2.5 w-28 rounded', isDark ? 'bg-white/10' : 'bg-gray-200')} />
                    <div className={cn('h-2 w-44 rounded', isDark ? 'bg-white/5' : 'bg-gray-100')} />
                  </div>
                </div>
                <div className={cn('h-4 w-3/4 rounded', isDark ? 'bg-white/15' : 'bg-blue-100/70')} />
                <div className={cn('h-3 w-full rounded', isDark ? 'bg-white/10' : 'bg-gray-100')} />
                <div className={cn('h-3 w-5/6 rounded', isDark ? 'bg-white/10' : 'bg-gray-100')} />
              </div>
            ))}
          </div>
        )}

        {/* Clean Google Search Fallback / API Status Panel */}
        {!isLoading && hasError && searchData && (
          <div
            role="status"
            className={cn(
              'max-w-2xl rounded-2xl border p-6 space-y-4',
              isDark
                ? 'bg-[#292a2d] border-white/10 text-gray-100'
                : 'bg-[#f8f9fa] border-gray-200 text-[#202124]'
            )}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={cn(
                  'w-9 h-9 rounded-full flex items-center justify-center shrink-0',
                  searchData.errorCode === 'MISSING_CONFIG'
                    ? isDark
                      ? 'bg-blue-500/15 text-blue-400'
                      : 'bg-blue-50 text-[#1a73e8]'
                    : isDark
                      ? 'bg-amber-500/15 text-amber-400'
                      : 'bg-amber-50 text-amber-700'
                )}
              >
                {searchData.errorCode === 'MISSING_CONFIG' ? (
                  <Globe className="w-5 h-5" />
                ) : (
                  <AlertCircle className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-1.5 flex-1">
                <h2 className="text-base font-semibold">
                  {searchData.errorCode === 'MISSING_CONFIG'
                    ? `Search "${query}" on Google`
                    : searchData.errorCode === 'QUOTA_EXCEEDED'
                      ? 'Google Search Quota Reached'
                      : searchData.errorCode === 'API_RESTRICTED'
                        ? 'Google Search Access Restricted'
                        : 'Unable to Load Inline Google Results'}
                </h2>
                <p className={cn('text-sm leading-relaxed', isDark ? 'text-gray-300' : 'text-[#5f6368]')}>
                  {searchData.errorMessage}
                </p>
              </div>
            </div>

            {fallbackRelated.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className={cn('text-xs font-medium', isDark ? 'text-gray-400' : 'text-[#5f6368]')}>
                  Live Google suggestions for &ldquo;{query}&rdquo;
                </div>
                <div className="flex flex-wrap gap-2">
                  {fallbackRelated.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => submitQuery(term)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs transition-colors cursor-pointer',
                        isDark
                          ? 'bg-[#202124] border-white/10 hover:bg-white/10 text-gray-200'
                          : 'bg-white border-gray-200 hover:bg-gray-100 text-[#202124]'
                      )}
                    >
                      <Search className="w-3 h-3 opacity-60" />
                      <span>{term}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(query)}${
                  activeTab === 'images'
                    ? '&tbm=isch'
                    : activeTab === 'videos'
                      ? '&tbm=vid'
                      : activeTab === 'news'
                        ? '&tbm=nws'
                        : ''
                }`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-medium transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open &ldquo;{query}&rdquo; on Google.com</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  resetApiServerCache();
                  clearSearchCache();
                  setRetryToken((t) => t + 1);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-medium transition-colors cursor-pointer',
                  isDark
                    ? 'border-white/15 hover:bg-white/10 text-gray-200'
                    : 'border-gray-300 bg-white hover:bg-gray-100 text-[#202124]'
                )}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Search</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('chrome://settings')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer',
                  isDark ? 'text-gray-300 hover:bg-white/10' : 'text-[#5f6368] hover:bg-gray-200/70'
                )}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Search Settings</span>
              </button>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !hasError && results.length === 0 && (
          <div className="max-w-2xl py-8 space-y-3">
            <p className="text-base">
              Your search - <span className="font-semibold">{query}</span> - did not match any documents.
            </p>
            <div className={cn('text-sm space-y-1', isDark ? 'text-gray-400' : 'text-gray-600')}>
              <p>Suggestions:</p>
              <ul className="list-disc list-inside space-y-1 pl-1">
                <li>Make sure all words are spelled correctly.</li>
                <li>Try different or more general keywords.</li>
                {activeTab !== 'all' && (
                  <li>
                    Try switching back to the{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('all');
                        setPage(1);
                      }}
                      className="text-[#1a73e8] hover:underline font-medium"
                    >
                      All
                    </button>{' '}
                    tab.
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}

        {/* Images Grid */}
        {!isLoading && !hasError && results.length > 0 && activeTab === 'images' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {results.map((res, idx) => (
              <button
                key={res.id || idx}
                type="button"
                onClick={() => onNavigate(res.contextLink || res.url)}
                className={cn(
                  'group flex flex-col text-left rounded-xl overflow-hidden border transition-all cursor-pointer',
                  isDark
                    ? 'bg-[#28292d] border-[#3c4043] hover:border-[#8ab4f8]'
                    : 'bg-white border-gray-200 hover:shadow-md'
                )}
              >
                <div className={cn('w-full aspect-4/3 overflow-hidden flex items-center justify-center', isDark ? 'bg-[#303134]' : 'bg-gray-100')}>
                  <img
                    src={res.thumbnailUrl || res.imageUrl}
                    alt={res.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    loading="lazy"
                  />
                </div>
                <div className="p-2.5 space-y-0.5">
                  <div className={cn('text-xs font-medium line-clamp-1', isDark ? 'text-gray-100' : 'text-gray-900')}>
                    {res.title}
                  </div>
                  <div className={cn('text-[11px] truncate flex items-center gap-1', isDark ? 'text-gray-400' : 'text-gray-500')}>
                    <span>{res.sourceName}</span>
                    <ExternalLink className="w-2.5 h-2.5 opacity-60 shrink-0" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Organic Web / Videos / News Results */}
        {!isLoading && !hasError && results.length > 0 && activeTab !== 'images' && (
          <div className="max-w-2xl flex flex-col gap-6">
            {results.map((res, idx) => (
              <article key={res.id || idx} className="group">
                <div className="flex items-center gap-2.5 mb-1">
                  <div
                    className={cn(
                      'w-7 h-7 rounded-full flex items-center justify-center shrink-0 border overflow-hidden',
                      isDark ? 'bg-[#303134] border-[#3c4043]' : 'bg-gray-100 border-gray-200'
                    )}
                  >
                    {res.favicon ? (
                      <img
                        src={res.favicon}
                        alt=""
                        className="w-4 h-4 object-contain"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-gray-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex flex-col">
                    <span className={cn('text-sm leading-tight truncate', isDark ? 'text-[#dadce0]' : 'text-[#202124]')}>
                      {res.sourceName || 'Web'}
                    </span>
                    <span className={cn('text-xs leading-tight truncate', isDark ? 'text-[#9aa0a6]' : 'text-[#4d5156]')}>
                      {res.displayUrl}
                    </span>
                  </div>
                </div>

                <h3 className="text-lg sm:text-[20px] font-normal leading-snug mt-0.5">
                  <button
                    type="button"
                    onClick={() => onNavigate(res.url)}
                    className={cn(
                      'text-left hover:underline cursor-pointer',
                      isDark ? 'text-[#8ab4f8]' : 'text-[#1a0dab]'
                    )}
                  >
                    {res.title}
                  </button>
                </h3>

                {res.snippet && (
                  <p className={cn('mt-1 text-sm leading-relaxed', isDark ? 'text-[#bdc1c6]' : 'text-[#4d5156]')}>
                    {res.snippet}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}

        {/* Related Searches from Google Suggest */}
        {!isLoading && !hasError && searchData?.relatedSearches && searchData.relatedSearches.length > 0 && (
          <div className="max-w-2xl mt-10 pt-6 border-t border-gray-200 dark:border-[#3c4043]">
            <h3 className={cn('text-base font-medium mb-3', isDark ? 'text-gray-200' : 'text-[#202124]')}>
              Related searches
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {searchData.relatedSearches.map((term, tIdx) => (
                <button
                  key={tIdx}
                  type="button"
                  onClick={() => submitQuery(term)}
                  className={cn(
                    'flex items-center gap-3 px-4 py-2.5 rounded-full text-sm text-left transition-colors cursor-pointer',
                    isDark
                      ? 'bg-[#303134] hover:bg-[#3c4043] text-[#e8eaed]'
                      : 'bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#202124]'
                  )}
                >
                  <Search className={cn('w-4 h-4 shrink-0', isDark ? 'text-gray-400' : 'text-gray-500')} />
                  <span className="truncate">{term}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Google-style Pagination */}
        {!isLoading && !hasError && results.length > 0 && (
          <nav
            aria-label="Search pagination"
            className={cn(
              'max-w-2xl flex items-center justify-center gap-1.5 py-8 mt-6 border-t',
              isDark ? 'border-[#3c4043]' : 'border-gray-200'
            )}
          >
            {page > 1 && (
              <button
                type="button"
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={cn(
                  'inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer',
                  isDark ? 'hover:bg-white/10 text-[#8ab4f8]' : 'hover:bg-gray-100 text-[#1a73e8]'
                )}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>
            )}

            <span className="text-lg font-bold mx-2 select-none hidden sm:inline">
              <span className="text-[#4285F4]">G</span>
              <span className="text-[#EA4335]">o</span>
              <span className="text-[#FBBC05]">o</span>
              <span className="text-[#4285F4]">g</span>
              <span className="text-[#34A853]">l</span>
              <span className="text-[#EA4335]">e</span>
            </span>

            {[1, 2, 3, 4, 5].map((pageNum) => (
              <button
                key={pageNum}
                type="button"
                onClick={() => {
                  setPage(pageNum);
                  containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium transition-colors cursor-pointer',
                  pageNum === page
                    ? isDark
                      ? 'bg-[#8ab4f8] text-[#202124] font-bold'
                      : 'bg-[#1a73e8] text-white font-bold'
                    : isDark
                      ? 'hover:bg-white/10 text-[#8ab4f8]'
                      : 'hover:bg-gray-100 text-[#1a73e8]'
                )}
              >
                {pageNum}
              </button>
            ))}

            {page < 10 && (
              <button
                type="button"
                onClick={() => {
                  setPage((p) => Math.min(10, p + 1));
                  containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={cn(
                  'inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer',
                  isDark ? 'hover:bg-white/10 text-[#8ab4f8]' : 'hover:bg-gray-100 text-[#1a73e8]'
                )}
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </nav>
        )}
      </main>
    </div>
  );
}
