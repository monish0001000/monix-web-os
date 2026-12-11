export type SearchCategory = "all" | "images" | "videos" | "news";

export type SearchErrorCode =
  | "MISSING_CONFIG"
  | "QUOTA_EXCEEDED"
  | "API_RESTRICTED"
  | "INVALID_CONFIG"
  | "NETWORK_ERROR"
  | "API_ERROR";

export interface SearchResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  favicon?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  contextLink?: string;
  width?: number;
  height?: number;
}

export interface SearchData {
  query: string;
  page: number;
  type: SearchCategory;
  results: SearchResult[];
  related: string[];
  totalCount: number;
  timeSec: string;
  provider: "google-cse";
  providerLabel: string;
  configured: boolean;
  errorCode?: SearchErrorCode;
  errorMessage?: string;
  missingKeys?: string[];
}

interface SearchCacheEntry {
  data: SearchData;
  timestamp: number;
}

const SEARCH_CACHE = new Map<string, SearchCacheEntry>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getMissingKeys(apiKey: string, cx: string): string[] {
  const missing: string[] = [];
  if (!apiKey) missing.push("GOOGLE_CSE_API_KEY");
  if (!cx) missing.push("GOOGLE_CSE_CX");
  return missing;
}

function mapCseHttpError(status: number, reason: string, message: string): {
  errorCode: SearchErrorCode;
  errorMessage: string;
} {
  const lowerReason = reason.toLowerCase();
  const lowerMsg = message.toLowerCase();

  if (
    status === 429 ||
    lowerReason.includes("limit") ||
    lowerReason.includes("quota") ||
    lowerMsg.includes("quota")
  ) {
    return {
      errorCode: "QUOTA_EXCEEDED",
      errorMessage:
        message || "Google Custom Search API daily quota exceeded. Try again later or update your API key.",
    };
  }

  if (status === 403 || lowerReason.includes("forbidden") || lowerReason.includes("ipreferer")) {
    return {
      errorCode: "API_RESTRICTED",
      errorMessage:
        message ||
        "Google Custom Search API request was rejected (403). Check API key restrictions and ensure Custom Search API is enabled.",
    };
  }

  if (status === 400 || lowerMsg.includes("invalid") || lowerReason.includes("invalid")) {
    return {
      errorCode: "INVALID_CONFIG",
      errorMessage:
        message || "Invalid Google Custom Search configuration. Verify GOOGLE_CSE_API_KEY and GOOGLE_CSE_CX.",
    };
  }

  return {
    errorCode: "API_ERROR",
    errorMessage: message || `Google Custom Search API returned HTTP ${status}.`,
  };
}

/**
 * Fetch Google Autocomplete suggestions from suggestqueries.google.com.
 */
export async function fetchGoogleSuggest(query: string): Promise<string[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  try {
    const res = await fetch(
      `https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(cleanQuery)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(2500),
      }
    );
    if (!res.ok) return [];
    const json: any = await res.json();
    if (!Array.isArray(json?.[1])) return [];
    return json[1]
      .filter((s: unknown): s is string => typeof s === "string" && s.toLowerCase() !== cleanQuery.toLowerCase())
      .slice(0, 8);
  } catch {
    return [];
  }
}

/**
 * Execute a genuine Google Custom Search JSON API request.
 * Never falls back to Wikipedia, GitHub, DuckDuckGo, or synthetic AI overviews.
 */
export async function fetchLiveGoogleResults(
  query: string,
  page: number = 1,
  type: SearchCategory = "all"
): Promise<SearchData> {
  const startTime = Date.now();
  const cleanQuery = query.trim();
  const safePage = Math.max(1, Math.min(10, Number.isFinite(page) ? page : 1));
  const safeType: SearchCategory =
    type === "images" || type === "videos" || type === "news" ? type : "all";

  const googleCseKey = (
    process.env.GOOGLE_CSE_API_KEY ||
    process.env.VITE_GOOGLE_CSE_API_KEY ||
    process.env.VITE_GOOGLE_CSE_KEY ||
    ""
  ).trim();
  const googleCseCx = (
    process.env.GOOGLE_CSE_CX ||
    process.env.VITE_GOOGLE_CSE_CX ||
    ""
  ).trim();

  const missingKeys = getMissingKeys(googleCseKey, googleCseCx);
  if (missingKeys.length > 0) {
    const related = await fetchGoogleSuggest(cleanQuery);
    return {
      query: cleanQuery,
      page: safePage,
      type: safeType,
      results: [],
      related,
      totalCount: 0,
      timeSec: ((Date.now() - startTime) / 1000).toFixed(2),
      provider: "google-cse",
      providerLabel: "Google Custom Search API",
      configured: false,
      errorCode: "MISSING_CONFIG",
      missingKeys,
      errorMessage: `Google Search requires ${missingKeys.join(" and ")} to be configured on the server (or via VITE_GOOGLE_CSE_API_KEY / VITE_GOOGLE_CSE_CX or chrome://settings).`,
    };
  }

  const cacheKey = `${cleanQuery.toLowerCase()}_p${safePage}_t${safeType}`;
  const cached = SEARCH_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return {
      ...cached.data,
      timeSec: "0.01",
    };
  }

  const startIdx = Math.min(91, (safePage - 1) * 10 + 1);
  const cseParams = new URLSearchParams({
    key: googleCseKey,
    cx: googleCseCx,
    start: String(startIdx),
    hl: "en",
  });

  if (safeType === "images") {
    cseParams.set("q", cleanQuery);
    cseParams.set("searchType", "image");
  } else if (safeType === "videos") {
    cseParams.set("q", `${cleanQuery} (site:youtube.com OR site:vimeo.com OR site:dailymotion.com)`);
  } else if (safeType === "news") {
    cseParams.set("q", `${cleanQuery} news`);
    cseParams.set("dateRestrict", "m1");
  } else {
    cseParams.set("q", cleanQuery);
  }

  const cseUrl = `https://customsearch.googleapis.com/customsearch/v1?${cseParams.toString()}`;

  const [cseSettled, related] = await Promise.all([
    fetch(cseUrl, { signal: AbortSignal.timeout(7000) }),
    fetchGoogleSuggest(cleanQuery),
  ]).catch((err) => {
    throw err;
  });

  if (!cseSettled.ok) {
    let reason = "";
    let message = "";
    try {
      const errJson: any = await cseSettled.json();
      message = errJson?.error?.message || "";
      reason = errJson?.error?.errors?.[0]?.reason || "";
    } catch {
      // ignore parse failure
    }
    const mapped = mapCseHttpError(cseSettled.status, reason, message);
    return {
      query: cleanQuery,
      page: safePage,
      type: safeType,
      results: [],
      related,
      totalCount: 0,
      timeSec: ((Date.now() - startTime) / 1000).toFixed(2),
      provider: "google-cse",
      providerLabel: "Google Custom Search API",
      configured: true,
      errorCode: mapped.errorCode,
      errorMessage: mapped.errorMessage,
    };
  }

  const cseJson: any = await cseSettled.json();
  const items: any[] = Array.isArray(cseJson.items) ? cseJson.items : [];
  const results: SearchResult[] = items.map((item) => {
    const targetUrl =
      safeType === "images" ? item.image?.contextLink || item.link : item.link;
    let domain = item.displayLink || "";
    try {
      domain = new URL(targetUrl).hostname.replace(/^www\./, "");
    } catch {
      // keep displayLink
    }

    return {
      title: item.title || targetUrl,
      url: targetUrl,
      domain,
      snippet: item.snippet || "",
      favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`,
      ...(safeType === "images"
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

  const totalCount =
    parseInt(cseJson?.searchInformation?.totalResults || "0", 10) || results.length;
  const timeSec =
    cseJson?.searchInformation?.formattedSearchTime ||
    ((Date.now() - startTime) / 1000).toFixed(2);

  const searchData: SearchData = {
    query: cleanQuery,
    page: safePage,
    type: safeType,
    results: results.slice(0, 10),
    related,
    totalCount,
    timeSec: String(timeSec),
    provider: "google-cse",
    providerLabel: "Google Custom Search API",
    configured: true,
  };

  if (SEARCH_CACHE.size > 500) {
    const oldestKey = SEARCH_CACHE.keys().next().value;
    if (oldestKey) SEARCH_CACHE.delete(oldestKey);
  }
  SEARCH_CACHE.set(cacheKey, { data: searchData, timestamp: Date.now() });

  return searchData;
}

/**
 * Render Light-Mode-first Google Search HTML when accessed via /api/proxy?url=google.com/search?q=...
 */
export function renderGoogleSearchHtml(data: SearchData, _originalUrl: string): string {
  const safeQuery = escapeHtml(data.query);

  const errorBannerHtml = data.errorCode
    ? `
    <div class="g-error-banner">
      <div class="g-error-title">Google Search Configuration Required (${escapeHtml(data.errorCode)})</div>
      <p class="g-error-msg">${escapeHtml(data.errorMessage || "Google Custom Search API is unavailable.")}</p>
      ${
        data.missingKeys && data.missingKeys.length > 0
          ? `<div class="g-error-keys">Missing environment variables: <code>${escapeHtml(data.missingKeys.join(", "))}</code></div>`
          : ""
      }
    </div>`
    : "";

  const resultsHtml =
    data.results.length > 0
      ? data.results
          .map((r) => {
            const safeTitle = escapeHtml(r.title);
            const safeSnippet = escapeHtml(r.snippet);
            const safeUrl = escapeHtml(r.url);
            const safeDomain = escapeHtml(r.domain);
            const faviconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(r.domain)}&sz=32`;

            return `
      <div class="g-result">
        <div class="g-site-meta">
          <img class="g-favicon" src="${faviconUrl}" alt="" onerror="this.style.opacity='0'">
          <div class="g-site-info">
            <span class="g-site-name">${safeDomain}</span>
            <cite class="g-cite">${safeUrl}</cite>
          </div>
        </div>
        <h3 class="g-title">
          <a href="${safeUrl}" class="g-link">${safeTitle}</a>
        </h3>
        <div class="g-snippet">${safeSnippet}</div>
      </div>`;
          })
          .join("\n")
      : !data.errorCode
        ? `<div class="g-empty">Your search - <strong>${safeQuery}</strong> - did not match any documents.</div>`
        : "";

  const relatedHtml = data.related
    .map((item) => {
      const safeItem = escapeHtml(item);
      return `
      <a href="/api/proxy?url=${encodeURIComponent(
        `https://www.google.com/search?q=${encodeURIComponent(item)}`
      )}" class="g-chip">
        <span>${safeItem}</span>
      </a>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeQuery} - Google Search</title>
  <style>
    :root {
      --bg: #ffffff;
      --card-bg: #f8f9fa;
      --text: #202124;
      --subtext: #5f6368;
      --title: #1a0dab;
      --border: #dadce0;
      --chip-bg: #f1f3f4;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.58;
    }
    .g-header {
      position: sticky;
      top: 0;
      background: var(--bg);
      border-bottom: 1px solid #ebebeb;
      padding: 16px 24px;
      display: flex;
      align-items: center;
      gap: 20px;
    }
    .g-logo { font-size: 22px; font-weight: 700; text-decoration: none; }
    .search-form {
      flex: 1;
      max-width: 640px;
      display: flex;
      background: #fff;
      border: 1px solid #dfe1e5;
      border-radius: 24px;
      padding: 6px 14px;
      box-shadow: 0 1px 4px rgba(0,0,0,0.08);
    }
    .search-input {
      flex: 1;
      border: none;
      outline: none;
      font-size: 15px;
      color: var(--text);
    }
    .g-main { max-width: 720px; margin: 20px 24px 40px; }
    .g-stats { color: var(--subtext); font-size: 12px; margin-bottom: 16px; }
    .g-error-banner {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 20px;
    }
    .g-error-title { font-weight: 600; margin-bottom: 6px; }
    .g-error-keys { margin-top: 8px; font-size: 12px; }
    .g-result { margin-bottom: 24px; }
    .g-site-meta { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
    .g-favicon { width: 18px; height: 18px; border-radius: 50%; }
    .g-site-info { display: flex; flex-direction: column; }
    .g-site-name { font-size: 13px; color: var(--text); }
    .g-cite { font-size: 12px; color: var(--subtext); font-style: normal; }
    .g-title { font-size: 19px; font-weight: 400; margin-bottom: 4px; }
    .g-link { color: var(--title); text-decoration: none; }
    .g-link:hover { text-decoration: underline; }
    .g-snippet { color: #4d5156; font-size: 14px; }
    .g-empty { padding: 24px 0; color: var(--subtext); }
    .g-related { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 24px; }
    .g-chip {
      background: var(--chip-bg);
      color: var(--text);
      padding: 6px 14px;
      border-radius: 18px;
      text-decoration: none;
      font-size: 13px;
    }
  </style>
</head>
<body>
  <header class="g-header">
    <a href="/api/proxy?url=${encodeURIComponent("https://www.google.com/?igu=1&hl=en")}" class="g-logo">
      <span style="color:#4285F4">G</span><span style="color:#EA4335">o</span><span style="color:#FBBC05">o</span><span style="color:#4285F4">g</span><span style="color:#34A853">l</span><span style="color:#EA4335">e</span>
    </a>
    <form class="search-form" action="/api/proxy" method="GET" onsubmit="event.preventDefault(); window.location.href='/api/proxy?url=' + encodeURIComponent('https://www.google.com/search?q=' + encodeURIComponent(this.q.value));">
      <input class="search-input" type="text" name="q" value="${safeQuery}" placeholder="Search Google..." />
    </form>
  </header>
  <main class="g-main">
    <div class="g-stats">About ${data.totalCount.toLocaleString()} results (${escapeHtml(data.timeSec)} seconds)</div>
    ${errorBannerHtml}
    ${resultsHtml}
    ${relatedHtml ? `<div class="g-related">${relatedHtml}</div>` : ""}
  </main>
</body>
</html>`;
}
