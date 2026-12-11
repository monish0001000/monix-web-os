import { checkApiServerAvailable } from './browserUtils';

export type SearchCategory = 'all' | 'images' | 'videos' | 'news';

export type SearchErrorCode =
  | 'MISSING_CONFIG'
  | 'QUOTA_EXCEEDED'
  | 'API_RESTRICTED'
  | 'INVALID_CONFIG'
  | 'NETWORK_ERROR'
  | 'API_ERROR';

export interface OrganicSearchResult {
  id: string;
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
  sourceName?: string;
  favicon?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  contextLink?: string;
  width?: number;
  height?: number;
}

export interface UnifiedSearchResults {
  query: string;
  page: number;
  type: SearchCategory;
  provider: 'google-cse';
  providerLabel: string;
  configured: boolean;
  errorCode?: SearchErrorCode;
  errorMessage?: string;
  missingKeys?: string[];
  organicResults: OrganicSearchResult[];
  relatedSearches: string[];
  totalEstimatedResults: number;
  searchTimeSec: number;
}

export interface ExecuteSearchOptions {
  page?: number;
  type?: SearchCategory;
  googleCseKey?: string;
  googleCseCx?: string;
}

const searchCache = new Map<string, UnifiedSearchResults>();

export function clearSearchCache(): void {
  searchCache.clear();
}

export function formatDisplayUrl(rawUrl: string, fallbackDomain: string): string {
  try {
    const u = new URL(rawUrl);
    const path = u.pathname.split('/').filter(Boolean).slice(0, 2).join(' › ');
    return path ? `${u.hostname} › ${path}` : u.hostname;
  } catch {
    return fallbackDomain;
  }
}

function mapCseHttpError(
  status: number,
  reason: string,
  message: string
): { errorCode: SearchErrorCode; errorMessage: string } {
  const lowerReason = reason.toLowerCase();
  const lowerMsg = message.toLowerCase();

  if (
    status === 429 ||
    lowerReason.includes('limit') ||
    lowerReason.includes('quota') ||
    lowerMsg.includes('quota')
  ) {
    return {
      errorCode: 'QUOTA_EXCEEDED',
      errorMessage:
        message ||
        'Google Custom Search API daily quota exceeded. Try again later or update your API key in Settings.',
    };
  }

  if (status === 403 || lowerReason.includes('forbidden') || lowerReason.includes('ipreferer')) {
    return {
      errorCode: 'API_RESTRICTED',
      errorMessage:
        message ||
        'Google Custom Search API request was rejected (403). Check API key restrictions and ensure Custom Search API is enabled.',
    };
  }

  if (status === 400 || lowerMsg.includes('invalid') || lowerReason.includes('invalid')) {
    return {
      errorCode: 'INVALID_CONFIG',
      errorMessage:
        message ||
        'Invalid Google Custom Search configuration. Verify your API Key and Search Engine ID (CX).',
    };
  }

  return {
    errorCode: 'API_ERROR',
    errorMessage: message || `Google Custom Search API returned HTTP ${status}.`,
  };
}

/**
 * Execute genuine Google Custom Search via:
 * 1. Express api-server (/api/search) using server-side GOOGLE_CSE_API_KEY + GOOGLE_CSE_CX
 * 2. Explicitly passed credentials in options (for programmatic/test calls; private keys are never read from Vite bundles)
 * Never falls back to Wikipedia, GitHub, DuckDuckGo, or synthetic AI overviews.
 */
export async function executeUnifiedSearch(
  query: string,
  options: ExecuteSearchOptions = {}
): Promise<UnifiedSearchResults> {
  const cleanQ = query.trim();
  if (!cleanQ) {
    throw new Error('Search query cannot be empty');
  }

  const page = Math.max(1, Math.min(10, options.page || 1));
  const type: SearchCategory =
    options.type === 'images' || options.type === 'videos' || options.type === 'news'
      ? options.type
      : 'all';

  const cseKey = (options.googleCseKey?.trim() || '').trim();
  const cseCx = (options.googleCseCx?.trim() || '').trim();

  const cacheKey = `${cleanQ.toLowerCase()}::p${page}::t${type}::${cseCx}`;
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  const startTime = Date.now();

  // Path 1: Explicit options override (tests / caller-provided credentials)
  if (cseKey && cseCx) {
    try {
      const startIdx = Math.min(91, (page - 1) * 10 + 1);
      const params = new URLSearchParams({
        key: cseKey,
        cx: cseCx,
        start: String(startIdx),
        hl: 'en',
      });

      if (type === 'images') {
        params.set('q', cleanQ);
        params.set('searchType', 'image');
      } else if (type === 'videos') {
        params.set('q', `${cleanQ} (site:youtube.com OR site:vimeo.com OR site:dailymotion.com)`);
      } else if (type === 'news') {
        params.set('q', `${cleanQ} news`);
        params.set('dateRestrict', 'm1');
      } else {
        params.set('q', cleanQ);
      }

      const cseRes = await fetch(
        `https://customsearch.googleapis.com/customsearch/v1?${params.toString()}`,
        { signal: AbortSignal.timeout(7000) }
      );

      if (!cseRes.ok) {
        let reason = '';
        let message = '';
        try {
          const errJson: any = await cseRes.json();
          message = errJson?.error?.message || '';
          reason = errJson?.error?.errors?.[0]?.reason || '';
        } catch {
          // ignore parse failure
        }
        const mapped = mapCseHttpError(cseRes.status, reason, message);
        return {
          query: cleanQ,
          page,
          type,
          provider: 'google-cse',
          providerLabel: 'Google Custom Search API',
          configured: true,
          errorCode: mapped.errorCode,
          errorMessage: mapped.errorMessage,
          organicResults: [],
          relatedSearches: [],
          totalEstimatedResults: 0,
          searchTimeSec: parseFloat(((Date.now() - startTime) / 1000).toFixed(2)),
        };
      }

      const cseJson: any = await cseRes.json();
      const items: any[] = Array.isArray(cseJson.items) ? cseJson.items : [];
      const organicResults: OrganicSearchResult[] = items.map((item, idx) => {
        const targetUrl =
          type === 'images' ? item.image?.contextLink || item.link : item.link;
        let domain = item.displayLink || '';
        try {
          domain = new URL(targetUrl).hostname.replace(/^www\./, '');
        } catch {
          // keep displayLink
        }
        return {
          id: `cse-${page}-${idx + 1}`,
          title: item.title || targetUrl,
          url: targetUrl,
          displayUrl: formatDisplayUrl(targetUrl, domain),
          snippet: item.snippet || '',
          sourceName: domain,
          favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`,
          ...(type === 'images'
            ? {
                imageUrl: item.link,
                thumbnailUrl: item.image?.thumbnailLink || item.link,
                contextLink: item.image?.contextLink || item.link,
                width: item.image?.width,
                height: item.image?.height,
              }
            : {}),
        };
      });

      const result: UnifiedSearchResults = {
        query: cleanQ,
        page,
        type,
        provider: 'google-cse',
        providerLabel: 'Google Custom Search API',
        configured: true,
        organicResults,
        relatedSearches: [],
        totalEstimatedResults:
          parseInt(cseJson?.searchInformation?.totalResults || '0', 10) || organicResults.length,
        searchTimeSec:
          parseFloat(cseJson?.searchInformation?.formattedSearchTime || '0') ||
          parseFloat(((Date.now() - startTime) / 1000).toFixed(2)),
      };

      searchCache.set(cacheKey, result);
      return result;
    } catch (err: any) {
      return {
        query: cleanQ,
        page,
        type,
        provider: 'google-cse',
        providerLabel: 'Google Custom Search API',
        configured: true,
        errorCode: 'NETWORK_ERROR',
        errorMessage:
          err?.message || 'Network error while contacting Google Custom Search API.',
        organicResults: [],
        relatedSearches: [],
        totalEstimatedResults: 0,
        searchTimeSec: parseFloat(((Date.now() - startTime) / 1000).toFixed(2)),
      };
    }
  }

  // Path 2: Local Express api-server (/api/search)
  const hasApi = await checkApiServerAvailable();
  if (hasApi) {
    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(cleanQ)}&page=${page}&type=${encodeURIComponent(type)}`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        }
      );
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        const organicResults: OrganicSearchResult[] = (data.results || []).map(
          (r: any, idx: number) => ({
            id: `cse-${page}-${idx + 1}`,
            title: r.title,
            url: r.url,
            displayUrl: formatDisplayUrl(r.url, r.domain || ''),
            snippet: r.snippet || '',
            sourceName: r.domain,
            favicon:
              r.favicon ||
              `https://www.google.com/s2/favicons?domain=${encodeURIComponent(r.domain || '')}&sz=32`,
            imageUrl: r.imageUrl,
            thumbnailUrl: r.thumbnailUrl,
            contextLink: r.contextLink,
            width: r.width,
            height: r.height,
          })
        );

        const unified: UnifiedSearchResults = {
          query: cleanQ,
          page,
          type,
          provider: 'google-cse',
          providerLabel: data.providerLabel || 'Google Custom Search API',
          configured: data.configured !== false,
          errorCode: data.errorCode,
          errorMessage: data.errorMessage,
          missingKeys: data.missingKeys,
          organicResults,
          relatedSearches: Array.isArray(data.related) ? data.related : [],
          totalEstimatedResults: data.totalCount || organicResults.length,
          searchTimeSec: parseFloat(
            data.timeSec || ((Date.now() - startTime) / 1000).toFixed(2)
          ),
        };

        if (!unified.errorCode) {
          searchCache.set(cacheKey, unified);
        }
        return unified;
      }
    } catch (err: any) {
      return {
        query: cleanQ,
        page,
        type,
        provider: 'google-cse',
        providerLabel: 'Google Custom Search API',
        configured: true,
        errorCode: 'NETWORK_ERROR',
        errorMessage:
          err?.message || 'Failed to reach /api/search on local API server.',
        organicResults: [],
        relatedSearches: [],
        totalEstimatedResults: 0,
        searchTimeSec: parseFloat(((Date.now() - startTime) / 1000).toFixed(2)),
      };
    }
  }

  // Path 3: Server credentials not configured yet -> return calm configuration state
  const missingKeys: string[] = [];
  if (!cseKey) missingKeys.push('GOOGLE_CSE_API_KEY');
  if (!cseCx) missingKeys.push('GOOGLE_CSE_CX');

  return {
    query: cleanQ,
    page,
    type,
    provider: 'google-cse',
    providerLabel: 'Google Search',
    configured: false,
    errorCode: 'MISSING_CONFIG',
    missingKeys,
    errorMessage:
      'Inline search results require the MONIX Search backend connection. Open your query on Google.com or configure search in Settings.',
    organicResults: [],
    relatedSearches: [],
    totalEstimatedResults: 0,
    searchTimeSec: parseFloat(((Date.now() - startTime) / 1000).toFixed(2)),
  };
}
