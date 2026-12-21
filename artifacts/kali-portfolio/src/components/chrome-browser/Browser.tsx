import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Tab,
  Download,
  Extension,
  HistoryEntry,
  Bookmark,
  BrowserPreferences,
} from './types';
import { TabBar } from './TabBar';
import { NavigationBar } from './NavigationBar';
import { BookmarksBar } from './BookmarksBar';
import { BrowserContent } from './BrowserContent';
import { AIPanel } from './AIPanel';
import {
  DEFAULT_GOOGLE_HOME_URL,
  deriveTabMeta,
  loadPreferences,
  parseOmniboxInput,
  savePreferences,
} from './browserUtils';
import { buildSampleDownloadAsset, executeRealDownload } from './downloadManager';
import { cn } from '@/lib/utils';
import { useOSStore } from '@/lib/store';
import type { VFSNode } from '@/lib/vfsUtils';

const DEFAULT_BOOKMARKS: Bookmark[] = [
  { id: '1', title: 'Google', url: 'https://www.google.com/?igu=1&hl=en' },
  { id: '2', title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Operating_system' },
  { id: '3', title: 'GitHub', url: 'https://github.com' },
  { id: '4', title: 'MDN Web Docs', url: 'https://developer.mozilla.org' },
  { id: '5', title: 'Hacker News', url: 'https://news.ycombinator.com' },
];

export function Browser() {
  const [preferences, setPreferences] = useState<BrowserPreferences>(() => loadPreferences());

  const [normalTabs, setNormalTabs] = useState<Tab[]>(() => {
    const home = preferences.homePage && preferences.homePage !== 'chrome://newtab'
      ? preferences.homePage
      : DEFAULT_GOOGLE_HOME_URL;
    const homeMeta = deriveTabMeta(home);
    return [
      {
        id: '1',
        title: homeMeta.title || 'Google',
        favicon: homeMeta.favicon,
        url: home,
        isLoading: !home.startsWith('chrome://'),
        history: [home],
        historyIndex: 0,
        mode: preferences.defaultMode,
        reloadKey: 0,
      },
    ];
  });

  const [incognitoTabs, setIncognitoTabs] = useState<Tab[]>([
    {
      id: 'incognito-1',
      title: 'Google',
      favicon: 'https://www.google.com/favicon.ico',
      url: DEFAULT_GOOGLE_HOME_URL,
      isLoading: true,
      history: [DEFAULT_GOOGLE_HOME_URL],
      historyIndex: 0,
      mode: preferences.defaultMode,
      reloadKey: 0,
    },
  ]);

  const [activeNormalTabId, setActiveNormalTabId] = useState<string>('1');

  useEffect(() => {
    try {
      sessionStorage.setItem('monix_browser_session_tabs', JSON.stringify(normalTabs));
      sessionStorage.setItem('monix_browser_session_active_tab', activeNormalTabId);
    } catch {}
  }, [normalTabs, activeNormalTabId]);
  const [activeIncognitoTabId, setActiveIncognitoTabId] = useState<string>('incognito-1');

  const [isIncognito, setIsIncognito] = useState(false);
  const [isAIPanelOpen, setIsAIPanelOpen] = useState(false);
  const [initialAIQuery, setInitialAIQuery] = useState<string>('');

  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => {
    try {
      const saved = localStorage.getItem('monix_browser_bookmarks');
      return saved ? JSON.parse(saved) : DEFAULT_BOOKMARKS;
    } catch {
      return DEFAULT_BOOKMARKS;
    }
  });

  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem('monix_browser_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [downloads, setDownloads] = useState<Download[]>(() => {
    try {
      const saved = localStorage.getItem('monix_browser_downloads');
      if (!saved) return [];
      const parsed: Download[] = JSON.parse(saved);
      // Stale in-flight downloads from a previous session cannot resume streams after reload
      return parsed
        .filter((d) => d && d.filename)
        .map((d) =>
          d.status === 'downloading'
            ? { ...d, status: 'cancelled' as const, note: 'Interrupted by session reload' }
            : d
        );
    } catch {
      return [];
    }
  });

  const [showDownloads, setShowDownloads] = useState(false);
  const [showExtensions, setShowExtensions] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const [extensions, setExtensions] = useState<Extension[]>([
    { id: '1', name: 'Monix Frame Bridge', icon: 'Shield', isEnabled: true },
    { id: '2', name: 'Gemini AI Companion', icon: 'Sparkles', isEnabled: true },
    { id: '3', name: 'Download Stream Tracker', icon: 'Download', isEnabled: true },
  ]);

  const omniboxInputRef = useRef<HTMLInputElement>(null);
  const downloadControllersRef = useRef<Map<string, AbortController>>(new Map());

  const tabs = isIncognito ? incognitoTabs : normalTabs;
  const activeTabId = isIncognito ? activeIncognitoTabId : activeNormalTabId;
  const setTabs = isIncognito ? setIncognitoTabs : setNormalTabs;
  const setActiveTabId = isIncognito ? setActiveIncognitoTabId : setActiveNormalTabId;
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const isDark = preferences.theme === 'dark' || isIncognito;

  const updatePreferences = useCallback((patch: Partial<BrowserPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  const persistDownloads = useCallback((items: Download[]) => {
    try {
      // Do not persist ephemeral blob: object URLs across page reloads
      const serializable = items.slice(0, 50).map((d) => ({
        ...d,
        url: d.url?.startsWith('blob:') ? undefined : d.url,
      }));
      localStorage.setItem('monix_browser_downloads', JSON.stringify(serializable));
    } catch {
      // ignore storage errors
    }
  }, []);

  const saveBookmarks = useCallback((newBookmarks: Bookmark[]) => {
    setBookmarks(newBookmarks);
    try {
      localStorage.setItem('monix_browser_bookmarks', JSON.stringify(newBookmarks));
    } catch {}
  }, []);

  const handleToggleBookmark = useCallback(() => {
    if (!activeTab?.url || activeTab.url === 'chrome://newtab') return;
    const exists = bookmarks.some((b) => b.url === activeTab.url);
    if (exists) {
      saveBookmarks(bookmarks.filter((b) => b.url !== activeTab.url));
    } else {
      const newBm: Bookmark = {
        id: Date.now().toString(),
        title: activeTab.title || activeTab.url,
        url: activeTab.url,
        icon: activeTab.favicon,
      };
      saveBookmarks([...bookmarks, newBm]);
    }
  }, [activeTab, bookmarks, saveBookmarks]);

  const handleAddBookmark = useCallback(
    (title: string, url: string) => {
      if (bookmarks.some((b) => b.url === url)) return;
      const meta = deriveTabMeta(url);
      saveBookmarks([
        ...bookmarks,
        { id: Date.now().toString(), title: title || meta.title, url, icon: meta.favicon },
      ]);
    },
    [bookmarks, saveBookmarks]
  );

  const handleUpdateBookmark = useCallback(
    (id: string, title: string, url: string) => {
      saveBookmarks(bookmarks.map((b) => (b.id === id ? { ...b, title, url } : b)));
    },
    [bookmarks, saveBookmarks]
  );

  const handleRemoveBookmark = useCallback(
    (id: string) => {
      saveBookmarks(bookmarks.filter((b) => b.id !== id));
    },
    [bookmarks, saveBookmarks]
  );

  const isCurrentBookmarked = bookmarks.some((b) => b.url === activeTab?.url);

  // ── Tab Management ────────────────────────────────────────────────────────
  const handleAddTab = useCallback(
    (initialUrl = preferences.homePage || DEFAULT_GOOGLE_HOME_URL) => {
      const meta = deriveTabMeta(initialUrl);
      const newTab: Tab = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: meta.title,
        favicon: meta.favicon,
        url: initialUrl,
        isLoading: !initialUrl.startsWith('chrome://'),
        history: [initialUrl],
        historyIndex: 0,
        mode: preferences.defaultMode,
        reloadKey: 0,
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newTab.id);
    },
    [preferences.defaultMode, preferences.homePage, setTabs, setActiveTabId]
  );

  const handleCloseTab = useCallback(
    (id: string, e?: React.MouseEvent) => {
      e?.stopPropagation();
      setTabs((prev) => {
        if (prev.length === 1) {
          const home = preferences.homePage || DEFAULT_GOOGLE_HOME_URL;
          const homeMeta = deriveTabMeta(home);
          const resetTab: Tab = {
            id: Date.now().toString(),
            title: homeMeta.title || 'Google',
            favicon: homeMeta.favicon,
            url: home,
            isLoading: !home.startsWith('chrome://'),
            history: [home],
            historyIndex: 0,
            mode: preferences.defaultMode,
            reloadKey: 0,
          };
          setActiveTabId(resetTab.id);
          return [resetTab];
        }
        const idx = prev.findIndex((t) => t.id === id);
        const filtered = prev.filter((t) => t.id !== id);
        if (activeTabId === id) {
          const nextTab = filtered[Math.min(idx, filtered.length - 1)] || filtered[filtered.length - 1];
          if (nextTab) setActiveTabId(nextTab.id);
        }
        return filtered;
      });
    },
    [activeTabId, preferences.defaultMode, setTabs, setActiveTabId]
  );

  const handleReorderTabs = useCallback(
    (fromIndex: number, toIndex: number) => {
      setTabs((prev) => {
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.length ||
          toIndex >= prev.length ||
          fromIndex === toIndex
        ) {
          return prev;
        }
        const next = [...prev];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return next;
      });
    },
    [setTabs]
  );

  const handleDuplicateTab = useCallback(
    (id: string) => {
      const source = tabs.find((t) => t.id === id);
      if (!source) return;
      const copy: Tab = {
        ...source,
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        history: source.history ? [...source.history] : [source.url],
      };
      setTabs((prev) => [...prev, copy]);
      setActiveTabId(copy.id);
    },
    [tabs, setTabs, setActiveTabId]
  );

  const handleCloseOtherTabs = useCallback(
    (id: string) => {
      const keep = tabs.find((t) => t.id === id);
      if (!keep) return;
      setTabs([keep]);
      setActiveTabId(keep.id);
    },
    [tabs, setTabs, setActiveTabId]
  );

  // ── Navigation ────────────────────────────────────────────────────────────
  const handleNavigate = useCallback(
    (rawUrl: string) => {
      const finalUrl = parseOmniboxInput(rawUrl, preferences.searchEngine);
      const meta = deriveTabMeta(finalUrl);

      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeTabId) return t;
          const curHist = t.history || [t.url];
          const curIdx = t.historyIndex ?? curHist.length - 1;
          const newHist = [...curHist.slice(0, curIdx + 1), finalUrl];
          return {
            ...t,
            url: finalUrl,
            title: meta.title,
            favicon: meta.favicon,
            isLoading: !finalUrl.startsWith('chrome://'),
            history: newHist,
            historyIndex: newHist.length - 1,
            mode: t.mode || preferences.defaultMode,
            reloadKey: (t.reloadKey || 0) + 1,
          };
        })
      );

      if (
        finalUrl &&
        !isIncognito &&
        (finalUrl.startsWith('chrome://search') || !finalUrl.startsWith('chrome://'))
      ) {
        const newEntry: HistoryEntry = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          url: finalUrl,
          title: meta.title,
          favicon: meta.favicon,
          timestamp: Date.now(),
        };
        setHistoryEntries((prev) => {
          const updated = [newEntry, ...prev.filter((h) => h.url !== finalUrl)].slice(0, 150);
          try {
            localStorage.setItem('monix_browser_history', JSON.stringify(updated));
          } catch {}
          return updated;
        });
      }
    },
    [activeTabId, isIncognito, preferences.defaultMode, preferences.searchEngine, setTabs]
  );

  const canGoBack = (activeTab?.historyIndex ?? 0) > 0;
  const canGoForward = (activeTab?.historyIndex ?? 0) < (activeTab?.history?.length ?? 1) - 1;

  useEffect(() => {
    const onNav = (e: Event) => {
      const url = (e as CustomEvent<{ url?: string }>).detail?.url;
      if (url) handleNavigate(url);
    };
    window.addEventListener("monix-browser-navigate", onNav);
    return () => window.removeEventListener("monix-browser-navigate", onNav);
  }, [handleNavigate]);

  const handleBack = useCallback(() => {
    if (!canGoBack) return;
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTabId) return t;
        const newIdx = (t.historyIndex || 0) - 1;
        const prevUrl = t.history?.[newIdx] || DEFAULT_GOOGLE_HOME_URL;
        const meta = deriveTabMeta(prevUrl);
        return {
          ...t,
          url: prevUrl,
          title: meta.title,
          favicon: meta.favicon,
          historyIndex: newIdx,
          isLoading: !prevUrl.startsWith('chrome://'),
          reloadKey: (t.reloadKey || 0) + 1,
        };
      })
    );
  }, [activeTabId, canGoBack, setTabs]);

  const handleForward = useCallback(() => {
    if (!canGoForward) return;
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTabId) return t;
        const newIdx = (t.historyIndex || 0) + 1;
        const nextUrl = t.history?.[newIdx] || t.url;
        const meta = deriveTabMeta(nextUrl);
        return {
          ...t,
          url: nextUrl,
          title: meta.title,
          favicon: meta.favicon,
          historyIndex: newIdx,
          isLoading: !nextUrl.startsWith('chrome://'),
          reloadKey: (t.reloadKey || 0) + 1,
        };
      })
    );
  }, [activeTabId, canGoForward, setTabs]);

  const handleReloadTab = useCallback(
    (targetId: string) => {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === targetId
            ? {
                ...t,
                isLoading: !t.url.startsWith('chrome://'),
                reloadKey: (t.reloadKey || 0) + 1,
              }
            : t
        )
      );
    },
    [setTabs]
  );

  const handleHome = useCallback(() => {
    const home =
      preferences.homePage && preferences.homePage !== 'chrome://newtab'
        ? preferences.homePage
        : DEFAULT_GOOGLE_HOME_URL;
    handleNavigate(home);
  }, [handleNavigate, preferences.homePage]);

  const handleChangeMode = useCallback(
    (mode: 'proxy' | 'direct' | 'reader') => {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTabId ? { ...t, mode, reloadKey: (t.reloadKey || 0) + 1 } : t
        )
      );
    },
    [activeTabId, setTabs]
  );

  const handleLoadComplete = useCallback(
    (id: string) => {
      setTabs((prev) =>
        prev.map((t) => (t.id === id && t.isLoading ? { ...t, isLoading: false } : t))
      );
    },
    [setTabs]
  );

  const handleUpdateTitle = useCallback(
    (id: string, newTitle: string, favicon?: string) => {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === id
            ? { ...t, title: newTitle, favicon: favicon ?? t.favicon }
            : t
        )
      );
    },
    [setTabs]
  );

  const handleAskAI = useCallback((queryText: string) => {
    setIsAIPanelOpen(true);
    setInitialAIQuery(queryText);
  }, []);

  const handleRemoveHistoryItem = useCallback((id: string) => {
    setHistoryEntries((prev) => {
      const updated = prev.filter((h) => h.id !== id);
      try {
        localStorage.setItem('monix_browser_history', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistoryEntries([]);
    try {
      localStorage.removeItem('monix_browser_history');
    } catch {}
  }, []);

  // ── Real Local Downloads ──────────────────────────────────────────────────
  const handleDownload = useCallback(
    async (url: string, customFilename?: string, opts?: { useSavePicker?: boolean }) => {
      const downloadId = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const controller = new AbortController();
      downloadControllersRef.current.set(downloadId, controller);

      let initialName = customFilename?.trim() || '';
      if (!initialName) {
        try {
          initialName =
            decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '') ||
            `download_${Date.now()}`;
        } catch {
          initialName = `download_${Date.now()}`;
        }
      }

      const initialEntry: Download = {
        id: downloadId,
        filename: initialName,
        progress: 0,
        status: 'downloading',
        sourceUrl: url,
        timestamp: Date.now(),
      };

      setDownloads((prev) => {
        const updated = [initialEntry, ...prev];
        persistDownloads(updated);
        return updated;
      });
      setShowDownloads(true);

      const result = await executeRealDownload({
        url,
        filename: customFilename,
        signal: controller.signal,
        useSavePicker: opts?.useSavePicker ?? preferences.askSaveLocation,
        onProgress: (patch) => {
          setDownloads((prev) =>
            prev.map((d) => (d.id === downloadId ? { ...d, ...patch } : d))
          );
        },
      });

      downloadControllersRef.current.delete(downloadId);

      setDownloads((prev) => {
        const updated = prev.map((d) =>
          d.id === downloadId
            ? {
                ...d,
                filename: result.filename,
                status: result.status,
                progress: result.status === 'completed' ? 100 : d.progress,
                size: result.sizeLabel || d.size,
                url: result.blobUrl || (result.method === 'browser-direct' ? url : undefined),
                mimeType: result.mimeType,
                method: result.method,
                note: result.note,
                error: result.error,
              }
            : d
        );
        persistDownloads(updated);
        return updated;
      });

      // Optionally mirror a VFS reference for convenience (without ever trapping the file inside VFS)
      if (result.status === 'completed' && result.blobUrl) {
        const dotIdx = result.filename.lastIndexOf('.');
        const ext = dotIdx !== -1 ? result.filename.slice(dotIdx + 1).toLowerCase() : 'bin';
        const vfsNode: VFSNode = {
          id: `Downloads/${result.filename}`,
          name: result.filename,
          type: 'file',
          parentId: 'Downloads',
          url: result.blobUrl,
          ext,
          size: result.sizeBytes || 0,
          isUserCreated: true,
        };
        useOSStore.getState().addVFSNode(vfsNode);
      }
    },
    [persistDownloads, preferences.askSaveLocation]
  );

  const handleCancelDownload = useCallback(
    (id: string) => {
      const controller = downloadControllersRef.current.get(id);
      if (controller) {
        controller.abort();
        downloadControllersRef.current.delete(id);
      }
      setDownloads((prev) => {
        const updated = prev.map((d) =>
          d.id === id && d.status === 'downloading'
            ? { ...d, status: 'cancelled' as const, note: 'Cancelled by user' }
            : d
        );
        persistDownloads(updated);
        return updated;
      });
    },
    [persistDownloads]
  );

  const handleRetryDownload = useCallback(
    (dl: Download) => {
      const source = dl.sourceUrl || dl.url;
      if (!source || source.startsWith('blob:')) return;
      handleDownload(source, dl.filename);
    },
    [handleDownload]
  );

  const handleRemoveDownload = useCallback(
    (id: string) => {
      const target = downloads.find((d) => d.id === id);
      if (target) {
        if (target.url?.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(target.url);
          } catch {}
        }
        useOSStore.getState().removeVFSNode(`Downloads/${target.filename}`);
      }
      setDownloads((prev) => {
        const updated = prev.filter((d) => d.id !== id);
        persistDownloads(updated);
        return updated;
      });
    },
    [downloads, persistDownloads]
  );

  const handleClearCompletedDownloads = useCallback(() => {
    setDownloads((prev) => {
      const active = prev.filter((d) => d.status === 'downloading');
      persistDownloads(active);
      return active;
    });
  }, [persistDownloads]);

  const handleDownloadSample = useCallback(
    (type: 'pdf' | 'report' | 'image' | 'script' = 'pdf') => {
      const { blob, filename } = buildSampleDownloadAsset(type);
      const blobUrl = URL.createObjectURL(blob);
      handleDownload(blobUrl, filename);
    },
    [handleDownload]
  );

  // External search listener from Monix OS (e.g. Aura terminal)
  useEffect(() => {
    function onAuraSearch(e: Event) {
      const queryText = (e as CustomEvent<{ query: string }>).detail?.query;
      if (!queryText) return;
      handleNavigate(queryText);
    }
    window.addEventListener('aura-browser-search', onAuraSearch);
    return () => window.removeEventListener('aura-browser-search', onAuraSearch);
  }, [handleNavigate]);

  // Browser keyboard shortcuts scoped to browser container
  const handleBrowserKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
      e.preventDefault();
      handleAddTab(preferences.homePage || DEFAULT_GOOGLE_HOME_URL);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
      e.preventDefault();
      handleCloseTab(activeTabId);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      omniboxInputRef.current?.focus();
      omniboxInputRef.current?.select();
    } else if (e.altKey && e.key === 'ArrowLeft') {
      e.preventDefault();
      handleBack();
    } else if (e.altKey && e.key === 'ArrowRight') {
      e.preventDefault();
      handleForward();
    }
  };

  return (
    <div
      tabIndex={-1}
      onKeyDown={handleBrowserKeyDown}
      className={cn(
        'flex flex-col w-full overflow-hidden font-sans select-none outline-none',
        isDark ? 'bg-[#202124]' : 'bg-white'
      )}
      style={{ height: '100%' }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col shrink-0">
        <TabBar
          tabs={tabs}
          activeTabId={activeTabId}
          onTabClick={setActiveTabId}
          onCloseTab={handleCloseTab}
          onAddTab={() => handleAddTab(preferences.homePage || DEFAULT_GOOGLE_HOME_URL)}
          onReorderTabs={handleReorderTabs}
          onDuplicateTab={handleDuplicateTab}
          onReloadTab={handleReloadTab}
          onCloseOtherTabs={handleCloseOtherTabs}
          onToggleAI={() => setIsAIPanelOpen((v) => !v)}
          isAIPanelOpen={isAIPanelOpen}
          isIncognito={isIncognito}
          theme={preferences.theme}
        />

        <NavigationBar
          activeTab={activeTab}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onBack={handleBack}
          onForward={handleForward}
          onReload={() => handleReloadTab(activeTabId)}
          onHome={handleHome}
          onNavigate={handleNavigate}
          isBookmarked={isCurrentBookmarked}
          onToggleBookmark={handleToggleBookmark}
          currentMode={activeTab.mode || preferences.defaultMode}
          onChangeMode={handleChangeMode}
          onToggleAI={() => setIsAIPanelOpen((v) => !v)}
          isAIPanelOpen={isAIPanelOpen}
          isIncognito={isIncognito}
          onToggleIncognito={() => setIsIncognito((v) => !v)}
          theme={preferences.theme}
          onToggleTheme={() =>
            updatePreferences({ theme: preferences.theme === 'dark' ? 'light' : 'dark' })
          }
          searchEngine={preferences.searchEngine}
          showDownloads={showDownloads}
          onToggleDownloads={() => {
            setShowDownloads((v) => !v);
            setShowExtensions(false);
            setShowHistory(false);
          }}
          showExtensions={showExtensions}
          onToggleExtensions={() => {
            setShowExtensions((v) => !v);
            setShowDownloads(false);
            setShowHistory(false);
          }}
          showHistory={showHistory}
          onToggleHistory={() => {
            setShowHistory((v) => !v);
            setShowDownloads(false);
            setShowExtensions(false);
          }}
          onClearHistory={handleClearHistory}
          downloads={downloads}
          extensions={extensions}
          historyEntries={historyEntries}
          bookmarks={bookmarks}
          onToggleExtension={(id) => {
            setExtensions((prev) =>
              prev.map((ext) => (ext.id === id ? { ...ext, isEnabled: !ext.isEnabled } : ext))
            );
          }}
          onCancelDownload={handleCancelDownload}
          onDownloadSample={handleDownloadSample}
          omniboxInputRef={omniboxInputRef}
        />

        {preferences.showBookmarksBar && (
          <BookmarksBar
            bookmarks={bookmarks}
            onNavigate={handleNavigate}
            onOpenNewTab={(url) => handleAddTab(url)}
            onRemoveBookmark={handleRemoveBookmark}
            isIncognito={isIncognito}
            theme={preferences.theme}
          />
        )}
      </div>

      <div
        className={cn(
          'flex flex-1 overflow-hidden relative',
          isDark ? 'bg-[#202124]' : 'bg-white'
        )}
      >
        <div className="flex-1 h-full relative">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className={cn('absolute inset-0', tab.id === activeTabId ? 'block' : 'hidden')}
            >
              <BrowserContent
                tab={tab}
                onLoadComplete={handleLoadComplete}
                onNavigate={handleNavigate}
                onOpenNewTab={(url) => handleAddTab(url)}
                onAskAI={handleAskAI}
                onUpdateTitle={handleUpdateTitle}
                historyEntries={historyEntries}
                onRemoveHistoryItem={handleRemoveHistoryItem}
                onClearHistory={handleClearHistory}
                bookmarks={bookmarks}
                onAddBookmark={handleAddBookmark}
                onUpdateBookmark={handleUpdateBookmark}
                onRemoveBookmark={handleRemoveBookmark}
                preferences={preferences}
                onUpdatePreferences={updatePreferences}
                downloads={downloads}
                onDownload={handleDownload}
                onCancelDownload={handleCancelDownload}
                onRetryDownload={handleRetryDownload}
                onDownloadSample={handleDownloadSample}
                onRemoveDownload={handleRemoveDownload}
                onClearCompletedDownloads={handleClearCompletedDownloads}
                isIncognito={isIncognito}
              />
            </div>
          ))}
        </div>

        {/* AI Sidebar Panel */}
        <div
          className={cn(
            'absolute sm:relative right-0 h-full w-full sm:w-[390px] border-l flex-col shadow-2xl z-20 transition-all',
            isDark ? 'border-white/10 bg-[#202124]' : 'border-gray-200 bg-white',
            isAIPanelOpen ? 'flex' : 'hidden'
          )}
        >
          <AIPanel
            onClose={() => setIsAIPanelOpen(false)}
            currentUrl={activeTab.url}
            initialQuery={initialAIQuery}
            onClearInitialQuery={() => setInitialAIQuery('')}
            theme={preferences.theme}
            isIncognito={isIncognito}
          />
        </div>
      </div>
    </div>
  );
}
