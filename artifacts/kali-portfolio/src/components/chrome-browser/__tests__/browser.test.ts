import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
  parseOmniboxInput,
  isLikelyUrl,
  deriveTabMeta,
  formatBytes,
  formatSpeed,
  resetApiServerCache,
} from '../browserUtils';
import {
  parseContentDispositionFilename,
  deriveDownloadFilename,
  buildSampleDownloadAsset,
  executeRealDownload,
} from '../downloadManager';
import { executeUnifiedSearch, clearSearchCache } from '../searchService';

describe('browserUtils', () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults to light mode, Google search engine, and Google igu home URL', () => {
    const prefs = loadPreferences();
    expect(prefs.theme).toBe('light');
    expect(prefs.searchEngine).toBe('google');
    expect(prefs.homePage).toBe('https://www.google.com/?igu=1&hl=en');
    expect(DEFAULT_PREFERENCES.theme).toBe('light');
    expect(DEFAULT_PREFERENCES.homePage).toBe('https://www.google.com/?igu=1&hl=en');

    savePreferences({ ...DEFAULT_PREFERENCES, homePage: 'chrome://newtab' });
    expect(loadPreferences().homePage).toBe('https://www.google.com/?igu=1&hl=en');
  });

  it('persists and reloads theme and search preferences', () => {
    savePreferences({
      ...DEFAULT_PREFERENCES,
      theme: 'dark',
      searchEngine: 'duckduckgo',
      showBookmarksBar: false,
    });
    const loaded = loadPreferences();
    expect(loaded.theme).toBe('dark');
    expect(loaded.searchEngine).toBe('duckduckgo');
    expect(loaded.showBookmarksBar).toBe(false);
  });

  it('detects URLs vs search queries accurately', () => {
    expect(isLikelyUrl('github.com')).toBe(true);
    expect(isLikelyUrl('https://example.org/docs')).toBe(true);
    expect(isLikelyUrl('localhost:5000')).toBe(true);
    expect(isLikelyUrl('127.0.0.1:8080/test')).toBe(true);
    expect(isLikelyUrl('how to use fetch readableStream')).toBe(false);
    expect(isLikelyUrl('typescript')).toBe(false);
  });

  it('routes omnibox inputs cleanly by search engine or URL', () => {
    expect(parseOmniboxInput('', 'google')).toBe('https://www.google.com/?igu=1&hl=en');
    expect(parseOmniboxInput('github.com', 'google')).toBe('https://github.com');
    expect(parseOmniboxInput('localhost:8080', 'google')).toBe('http://localhost:8080');
    expect(parseOmniboxInput('monix os', 'google')).toBe(
      'https://www.google.com/search?igu=1&hl=en&q=monix%20os'
    );
    expect(parseOmniboxInput('https://www.google.com/search?q=linux+ls', 'google')).toBe(
      'https://www.google.com/search?q=linux+ls'
    );
    expect(parseOmniboxInput('monix os', 'duckduckgo')).toBe('https://duckduckgo.com/?q=monix%20os');
    expect(parseOmniboxInput('monix os', 'bing')).toBe('https://www.bing.com/search?q=monix%20os');
  });

  it('derives accurate tab metadata for internal and external URLs', () => {
    expect(deriveTabMeta('chrome://newtab').title).toBe('New Tab');
    expect(deriveTabMeta('chrome://bookmarks').title).toBe('Bookmarks');
    expect(deriveTabMeta('chrome://search?q=vite').title).toBe('vite - Google Search');
    const extMeta = deriveTabMeta('https://developer.mozilla.org/en-US/');
    expect(extMeta.title).toBe('developer.mozilla.org');
    expect(extMeta.favicon).toContain('developer.mozilla.org');
  });

  it('formats byte counts and transfer speeds', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.00 MB');
    expect(formatSpeed(1024 * 1024)).toBe('1.00 MB/s');
  });
});

describe('downloadManager', () => {
  const clickedAnchors: Array<{ href: string; download: string; target: string }> = [];

  beforeEach(() => {
    clickedAnchors.length = 0;
    resetApiServerCache();

    vi.stubGlobal('window', {});
    vi.stubGlobal('document', {
      createElement: () => {
        const el = {
          href: '',
          download: '',
          target: '',
          rel: '',
          style: { display: '' },
          click: () => {
            clickedAnchors.push({ href: el.href, download: el.download, target: el.target });
          },
        };
        return el;
      },
      body: {
        appendChild: () => {},
        removeChild: () => {},
      },
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-local-url');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('parses Content-Disposition and URL filenames', () => {
    expect(parseContentDispositionFilename('attachment; filename="report.pdf"')).toBe('report.pdf');
    expect(
      parseContentDispositionFilename("attachment; filename*=UTF-8''my%20file.zip")
    ).toBe('my file.zip');
    expect(deriveDownloadFilename('https://example.com/assets/guide.pdf')).toBe('guide.pdf');
  });

  it('builds a real PDF 1.4 binary for sample PDF downloads', async () => {
    const asset = buildSampleDownloadAsset('pdf');
    expect(asset.filename).toBe('monix_browser_verification.pdf');
    expect(asset.blob.type).toBe('application/pdf');
    const text = await asset.blob.text();
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('streams bytes via ReadableStream and triggers native local anchor download', async () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(payload.slice(0, 4));
        controller.enqueue(payload.slice(4));
        controller.close();
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(stream, {
          status: 200,
          headers: {
            'content-type': 'application/pdf',
            'content-length': String(payload.byteLength),
            'content-disposition': 'attachment; filename="manual.pdf"',
          },
        })
      )
    );

    const progressUpdates: any[] = [];
    const ac = new AbortController();
    const res = await executeRealDownload({
      url: 'https://cdn.example.com/manual.pdf',
      signal: ac.signal,
      onProgress: (p) => progressUpdates.push(p),
    });

    expect(res.status).toBe('completed');
    expect(res.filename).toBe('manual.pdf');
    expect(res.sizeBytes).toBe(8);
    expect(res.method).toBe('stream-blob');
    expect(progressUpdates.length).toBeGreaterThan(0);
    expect(clickedAnchors).toEqual([
      { href: 'blob:mock-local-url', download: 'manual.pdf', target: '' },
    ]);
  });

  it('falls back to browser-direct <a download> when CORS blocks fetch on static hosting', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: string) => {
        if (input === '/api/healthz') {
          return Promise.resolve(
            new Response('<html>index.html</html>', {
              status: 200,
              headers: { 'content-type': 'text/html' },
            })
          );
        }
        return Promise.reject(new TypeError('Failed to fetch (CORS)'));
      })
    );

    const ac = new AbortController();
    const res = await executeRealDownload({
      url: 'https://thirdparty.example.com/archive.zip',
      signal: ac.signal,
      onProgress: () => {},
    });

    expect(res.status).toBe('completed');
    expect(res.method).toBe('browser-direct');
    expect(clickedAnchors).toEqual([
      {
        href: 'https://thirdparty.example.com/archive.zip',
        download: 'archive.zip',
        target: '_blank',
      },
    ]);
  });

  it('reports failed status on HTTP 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: string) => {
        if (input === '/api/healthz') {
          return Promise.resolve(new Response('not found', { status: 404 }));
        }
        return Promise.resolve(new Response('Not Found', { status: 404, statusText: 'Not Found' }));
      })
    );

    const ac = new AbortController();
    const res = await executeRealDownload({
      url: 'https://cdn.example.com/missing.zip',
      signal: ac.signal,
      onProgress: () => {},
    });

    expect(res.status).toBe('failed');
    expect(res.error).toContain('404');
    expect(clickedAnchors.length).toBe(0);
  });

  it('cancels cleanly when AbortController aborts', async () => {
    const ac = new AbortController();
    ac.abort();
    const res = await executeRealDownload({
      url: 'https://cdn.example.com/big.iso',
      signal: ac.signal,
      onProgress: () => {},
    });
    expect(res.status).toBe('cancelled');
    expect(clickedAnchors.length).toBe(0);
  });
});

describe('searchService (Genuine Google CSE)', () => {
  beforeEach(() => {
    clearSearchCache();
    resetApiServerCache();
    vi.stubGlobal('window', {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('surfaces explicit MISSING_CONFIG error instead of Wikipedia/GitHub fallbacks when keys are absent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('not found', { status: 404 }))
    );

    const res = await executeUnifiedSearch('typescript', { page: 1 });
    expect(res.configured).toBe(false);
    expect(res.errorCode).toBe('MISSING_CONFIG');
    expect(res.missingKeys).toContain('GOOGLE_CSE_API_KEY');
    expect(res.missingKeys).toContain('GOOGLE_CSE_CX');
    expect(res.organicResults).toEqual([]);
  });

  it('calls customsearch.googleapis.com/customsearch/v1 with start param and searchType=image', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          searchInformation: { totalResults: '1250', formattedSearchTime: '0.31' },
          items: [
            {
              title: 'TypeScript Logo',
              link: 'https://example.com/ts.png',
              displayLink: 'example.com',
              snippet: 'Official logo',
              image: {
                thumbnailLink: 'https://example.com/ts-thumb.png',
                contextLink: 'https://example.com/brand',
                width: 400,
                height: 400,
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await executeUnifiedSearch('typescript', {
      page: 2,
      type: 'images',
      googleCseKey: 'test-key',
      googleCseCx: 'test-cx',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0][0]);
    expect(calledUrl).toContain('https://customsearch.googleapis.com/customsearch/v1');
    expect(calledUrl).toContain('start=11');
    expect(calledUrl).toContain('searchType=image');
    expect(res.configured).toBe(true);
    expect(res.errorCode).toBeUndefined();
    expect(res.organicResults.length).toBe(1);
    expect(res.organicResults[0].imageUrl).toBe('https://example.com/ts.png');
    expect(res.organicResults[0].contextLink).toBe('https://example.com/brand');
  });

  it('maps HTTP 429 quota exceeded from Google CSE to QUOTA_EXCEEDED errorCode', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: 429,
              message: 'Quota exceeded for quota metric',
              errors: [{ reason: 'rateLimitExceeded' }],
            },
          }),
          { status: 429, headers: { 'content-type': 'application/json' } }
        )
      )
    );

    const res = await executeUnifiedSearch('react', {
      page: 1,
      googleCseKey: 'test-key',
      googleCseCx: 'test-cx',
    });

    expect(res.errorCode).toBe('QUOTA_EXCEEDED');
    expect(res.errorMessage).toContain('Quota exceeded');
    expect(res.organicResults).toEqual([]);
  });
});
