import {
  Bookmark,
  BrowserPreferences,
  HistoryEntry,
  OmniboxSuggestion,
  SearchEngine,
} from './types';

export const PREFS_STORAGE_KEY = 'monix_browser_prefs';
export const THEME_STORAGE_KEY = 'monix_browser_theme';

export const DEFAULT_GOOGLE_HOME_URL = 'https://www.google.com/?igu=1&hl=en';

export const DEFAULT_PREFERENCES: BrowserPreferences = {
  theme: 'light',
  searchEngine: 'google',
  homePage: DEFAULT_GOOGLE_HOME_URL,
  showBookmarksBar: true,
  defaultMode: 'proxy',
  askSaveLocation: false,
  googleCseKey: '',
  googleCseCx: '',
};

/**
 * Load persisted browser preferences (defaults to Light Mode & Google Search).
 */
export function loadPreferences(): BrowserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<BrowserPreferences>) : {};
    const theme =
      parsed.theme === 'dark' || parsed.theme === 'light'
        ? parsed.theme
        : savedTheme === 'dark' || savedTheme === 'light'
          ? savedTheme
          : DEFAULT_PREFERENCES.theme;

    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      theme,
      searchEngine:
        parsed.searchEngine === 'duckduckgo' || parsed.searchEngine === 'bing'
          ? parsed.searchEngine
          : 'google',
      homePage:
        parsed.homePage?.trim() && parsed.homePage.trim() !== 'chrome://newtab'
          ? parsed.homePage.trim()
          : DEFAULT_GOOGLE_HOME_URL,
      showBookmarksBar:
        typeof parsed.showBookmarksBar === 'boolean'
          ? parsed.showBookmarksBar
          : DEFAULT_PREFERENCES.showBookmarksBar,
      defaultMode: parsed.defaultMode === 'direct' ? 'direct' : 'proxy',
      askSaveLocation: Boolean(parsed.askSaveLocation),
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

/**
 * Save browser preferences to localStorage.
 */
export function savePreferences(prefs: BrowserPreferences): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    localStorage.setItem(THEME_STORAGE_KEY, prefs.theme);
    localStorage.setItem('g_search_theme', prefs.theme);
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Format byte count into a human-readable string.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Format transfer speed in bytes/sec into a readable string.
 */
export function formatSpeed(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '';
  return `${formatBytes(bps)}/s`;
}

/**
 * Determine whether a raw omnibox string looks like a URL rather than a search query.
 */
export function isLikelyUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (/^(https?:\/\/|chrome:\/\/|about:|blob:|data:)/i.test(trimmed)) return true;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/.*)?$/i.test(trimmed)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(trimmed)) return true;
  // Domain pattern like example.com, docs.python.org/3/, github.com
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(trimmed);
}

/**
 * Parse raw omnibox input into a normalized target URL or search route.
 */
export function parseOmniboxInput(raw: string, searchEngine: SearchEngine = 'google'): string {
  let finalUrl = raw.trim();
  if (!finalUrl) return DEFAULT_GOOGLE_HOME_URL;

  if (
    !/^https?:\/\//i.test(finalUrl) &&
    !/^(chrome:\/\/|about:|blob:|data:)/i.test(finalUrl)
  ) {
    if (/^(localhost|127\.0\.0\.1|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/.*)?$/i.test(finalUrl)) {
      finalUrl = `http://${finalUrl}`;
    } else if (isLikelyUrl(finalUrl)) {
      finalUrl = `https://${finalUrl}`;
    } else {
      if (searchEngine === 'duckduckgo') {
        return `https://duckduckgo.com/?q=${encodeURIComponent(finalUrl)}`;
      }
      if (searchEngine === 'bing') {
        return `https://www.bing.com/search?q=${encodeURIComponent(finalUrl)}`;
      }
      return `https://www.google.com/search?igu=1&hl=en&q=${encodeURIComponent(finalUrl)}`;
    }
  }

  return finalUrl;
}

/**
 * Derive tab title and favicon from a URL.
 */
export function deriveTabMeta(url: string): { title: string; favicon?: string } {
  if (!url || url === 'chrome://newtab') {
    return { title: 'New Tab', favicon: undefined };
  }
  if (url === 'chrome://ai') return { title: 'AI Assistant', favicon: undefined };
  if (url === 'chrome://history') return { title: 'History', favicon: undefined };
  if (url === 'chrome://settings') return { title: 'Settings', favicon: undefined };
  if (url === 'chrome://downloads') return { title: 'Downloads', favicon: undefined };
  if (url === 'chrome://bookmarks') return { title: 'Bookmarks', favicon: undefined };

  if (url.startsWith('chrome://search')) {
    try {
      const q = new URL(url.replace('chrome://', 'http://')).searchParams.get('q');
      return {
        title: q ? `${q} - Google Search` : 'Google Search',
        favicon: 'https://www.google.com/favicon.ico',
      };
    } catch {
      return { title: 'Google Search', favicon: 'https://www.google.com/favicon.ico' };
    }
  }

  try {
    const parsed = new URL(url);
    const domain = parsed.hostname;
    return {
      title: domain || url,
      favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`,
    };
  } catch {
    return { title: url, favicon: undefined };
  }
}

let cachedApiAvailable: { value: boolean; checkedAt: number } | null = null;
const API_CHECK_TTL_MS = 30_000;

/**
 * Detect whether the local Express api-server is actually responding with JSON
 * (important because static Firebase Hosting rewrites all paths to index.html).
 */
export async function checkApiServerAvailable(force = false): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return false;
  if (!force && cachedApiAvailable && Date.now() - cachedApiAvailable.checkedAt < API_CHECK_TTL_MS) {
    return cachedApiAvailable.value;
  }

  try {
    const res = await fetch('/api/healthz', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(1500),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      const available = data?.status === 'ok';
      cachedApiAvailable = { value: available, checkedAt: Date.now() };
      return available;
    }
  } catch {
    // not running
  }

  cachedApiAvailable = { value: false, checkedAt: Date.now() };
  return false;
}

/**
 * Reset API availability cache (useful in tests).
 */
export function resetApiServerCache(): void {
  cachedApiAvailable = null;
}

/**
 * Fetch Google Autocomplete suggestions via JSONP when running statically without api-server.
 */
function fetchGoogleSuggestJsonp(query: string, timeoutMs = 2000): Promise<string[]> {
  if (typeof document === 'undefined') return Promise.resolve([]);
  return new Promise((resolve) => {
    const cbName = `__monix_suggest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      if ((window as any)[cbName]) {
        try {
          delete (window as any)[cbName];
        } catch {
          (window as any)[cbName] = undefined;
        }
      }
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve([]);
      }
    }, timeoutMs);

    (window as any)[cbName] = (payload: any) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      if (Array.isArray(payload?.[1])) {
        const items = payload[1]
          .map((item: any) => (Array.isArray(item) ? item[0] : item))
          .filter((s: unknown): s is string => typeof s === 'string')
          .slice(0, 6);
        resolve(items);
      } else {
        resolve([]);
      }
    };

    script.src = `https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&q=${encodeURIComponent(query)}&callback=${cbName}`;
    script.async = true;
    script.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        cleanup();
        resolve([]);
      }
    };
    document.head.appendChild(script);
  });
}

/**
 * Build live omnibox suggestions from bookmarks, history, URL detection, and live search autocomplete.
 */
export async function fetchLiveSuggestions(
  rawQuery: string,
  bookmarks: Bookmark[],
  history: HistoryEntry[],
  searchEngine: SearchEngine
): Promise<OmniboxSuggestion[]> {
  const q = rawQuery.trim();
  if (!q) return [];

  const lower = q.toLowerCase();
  const suggestions: OmniboxSuggestion[] = [];
  const seenUrls = new Set<string>();

  // 1. Direct URL or Search primary action
  if (isLikelyUrl(q)) {
    const targetUrl = parseOmniboxInput(q, searchEngine);
    suggestions.push({
      id: `url-primary`,
      text: q,
      url: targetUrl,
      kind: 'url',
      subtitle: `Go to ${targetUrl}`,
    });
    seenUrls.add(targetUrl);
  } else {
    suggestions.push({
      id: `search-primary`,
      text: q,
      url: parseOmniboxInput(q, searchEngine),
      kind: 'search',
      subtitle: `Search ${searchEngine.charAt(0).toUpperCase() + searchEngine.slice(1)}`,
    });
  }

  // 2. Matching Bookmarks
  for (const bm of bookmarks) {
    if (
      bm.title.toLowerCase().includes(lower) ||
      bm.url.toLowerCase().includes(lower)
    ) {
      if (!seenUrls.has(bm.url)) {
        suggestions.push({
          id: `bm-${bm.id}`,
          text: bm.title,
          url: bm.url,
          kind: 'bookmark',
          subtitle: bm.url,
        });
        seenUrls.add(bm.url);
      }
    }
    if (suggestions.length >= 4) break;
  }

  // 3. Matching History
  for (const h of history) {
    if (
      h.title.toLowerCase().includes(lower) ||
      h.url.toLowerCase().includes(lower)
    ) {
      if (!seenUrls.has(h.url)) {
        suggestions.push({
          id: `hist-${h.id}`,
          text: h.title,
          url: h.url,
          kind: 'history',
          subtitle: h.url,
        });
        seenUrls.add(h.url);
      }
    }
    if (suggestions.length >= 6) break;
  }

  // 4. Live web autocomplete (skipped for internal chrome:// strings)
  if (!q.startsWith('chrome://') && !isLikelyUrl(q)) {
    let remoteTerms: string[] = [];
    const hasApi = await checkApiServerAvailable();

    if (hasApi) {
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(q)}`, {
          signal: AbortSignal.timeout(1800),
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          if (Array.isArray(data?.suggestions)) {
            remoteTerms = data.suggestions;
          }
        }
      } catch {
        // ignore
      }
    }

    if (remoteTerms.length === 0) {
      remoteTerms = await fetchGoogleSuggestJsonp(q);
    }

    for (const term of remoteTerms) {
      if (term.toLowerCase() === lower) continue;
      const url = parseOmniboxInput(term, searchEngine);
      if (!seenUrls.has(url)) {
        suggestions.push({
          id: `live-${term}`,
          text: term,
          url,
          kind: 'search',
          subtitle: `Search ${searchEngine.charAt(0).toUpperCase() + searchEngine.slice(1)}`,
        });
        seenUrls.add(url);
      }
      if (suggestions.length >= 8) break;
    }
  }

  return suggestions.slice(0, 8);
}
