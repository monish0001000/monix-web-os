export type BrowserTheme = 'light' | 'dark';
export type SearchEngine = 'google' | 'duckduckgo' | 'bing';

export interface BrowserPreferences {
  theme: BrowserTheme;
  searchEngine: SearchEngine;
  homePage: string;
  showBookmarksBar: boolean;
  defaultMode: 'proxy' | 'direct';
  askSaveLocation: boolean;
  googleCseKey?: string;
  googleCseCx?: string;
}

export interface Tab {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  isLoading: boolean;
  history?: string[];
  historyIndex?: number;
  mode?: 'proxy' | 'direct' | 'reader';
  reloadKey?: number;
}

export interface Message {
  id: string;
  role: 'user' | 'model';
  text: string;
  image?: string;
  groundingChunks?: any[];
}

export interface Download {
  id: string;
  filename: string;
  progress: number; // 0-100, or -1 when total size is unknown during streaming
  status: 'downloading' | 'completed' | 'failed' | 'cancelled';
  url?: string;
  sourceUrl?: string;
  size?: string;
  receivedBytes?: number;
  totalBytes?: number;
  speedBps?: number;
  mimeType?: string;
  method?: 'stream-blob' | 'fs-access' | 'browser-direct';
  note?: string;
  error?: string;
  timestamp?: number;
}

export interface Extension {
  id: string;
  name: string;
  icon: string;
  isEnabled: boolean;
  description?: string;
}

export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  timestamp: number;
  favicon?: string;
}

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  icon?: string;
  folder?: string;
}

export interface OmniboxSuggestion {
  id: string;
  text: string;
  url: string;
  kind: 'search' | 'url' | 'history' | 'bookmark';
  subtitle?: string;
}
