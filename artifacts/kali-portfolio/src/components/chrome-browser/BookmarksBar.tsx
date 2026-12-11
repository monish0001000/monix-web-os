import React, { useState, useEffect } from 'react';
import { Bookmark, BrowserTheme } from './types';
import { cn } from '@/lib/utils';
import { Globe, Trash2, ExternalLink, Star } from 'lucide-react';

interface BookmarksBarProps {
  bookmarks: Bookmark[];
  onNavigate: (url: string) => void;
  onOpenNewTab?: (url: string) => void;
  onRemoveBookmark?: (id: string) => void;
  isIncognito?: boolean;
  theme?: BrowserTheme;
}

export function BookmarksBar({
  bookmarks,
  onNavigate,
  onOpenNewTab,
  onRemoveBookmark,
  isIncognito,
  theme = 'light',
}: BookmarksBarProps) {
  const isDark = theme === 'dark' || isIncognito;
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; bookmark: Bookmark } | null>(null);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [ctxMenu]);

  return (
    <div
      className={cn(
        'hidden sm:flex items-center gap-1 px-2.5 py-0.5 border-b h-8 overflow-x-auto scrollbar-hide text-xs relative select-none',
        isIncognito
          ? 'bg-[#2a2b30] border-[#383940]'
          : isDark
            ? 'bg-[#35363a] border-[#45474c]'
            : 'bg-white border-gray-200'
      )}
      onClick={() => setCtxMenu(null)}
    >
      {bookmarks.length === 0 ? (
        <button
          type="button"
          onClick={() => onNavigate('chrome://bookmarks')}
          className={cn(
            'flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px]',
            isDark ? 'text-gray-400 hover:bg-white/10' : 'text-gray-500 hover:bg-gray-100'
          )}
        >
          <Star className="w-3 h-3" />
          <span>No bookmarks yet — click the star icon to save a page</span>
        </button>
      ) : (
        bookmarks.map((bookmark) => {
          let domain = '';
          try {
            domain = new URL(bookmark.url).hostname;
          } catch {
            domain = bookmark.title;
          }
          const faviconSrc =
            bookmark.icon ||
            (domain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32` : '');

          return (
            <button
              key={bookmark.id}
              type="button"
              onClick={() => onNavigate(bookmark.url)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setCtxMenu({
                  x: Math.min(e.clientX, window.innerWidth - 180),
                  y: Math.min(e.clientY, window.innerHeight - 140),
                  bookmark,
                });
              }}
              className={cn(
                'flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors group shrink-0',
                isDark ? 'hover:bg-white/10 text-gray-200' : 'hover:bg-gray-100 text-[#3c4043]'
              )}
              title={`${bookmark.title} (${bookmark.url})`}
            >
              {faviconSrc ? (
                <img
                  src={faviconSrc}
                  alt=""
                  className="w-3.5 h-3.5 shrink-0 rounded-xs"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                <Globe className="w-3.5 h-3.5 shrink-0 opacity-60" />
              )}
              <span className="text-xs max-w-[125px] truncate">{bookmark.title}</span>
            </button>
          );
        })
      )}

      {/* Bookmarks Context Menu */}
      {ctxMenu && (
        <div
          className={cn(
            'fixed z-50 border rounded-xl shadow-2xl py-1.5 text-xs min-w-[170px]',
            isDark
              ? 'bg-[#292a2d] border-[#3c4043] text-gray-200'
              : 'bg-white border-gray-200 text-gray-800'
          )}
          style={{ top: ctxMenu.y, left: ctxMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className={cn(
              'px-3 py-1 font-semibold text-[11px] border-b truncate max-w-[200px]',
              isDark ? 'text-gray-400 border-white/10' : 'text-gray-500 border-gray-100'
            )}
          >
            {ctxMenu.bookmark.title}
          </div>
          <button
            type="button"
            onClick={() => {
              onNavigate(ctxMenu.bookmark.url);
              setCtxMenu(null);
            }}
            className={cn(
              'w-full flex items-center gap-2 px-3 py-1.5 text-left',
              isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
            )}
          >
            <Globe className="w-3.5 h-3.5 text-blue-500" /> Open
          </button>
          {onOpenNewTab && (
            <button
              type="button"
              onClick={() => {
                onOpenNewTab(ctxMenu.bookmark.url);
                setCtxMenu(null);
              }}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-1.5 text-left',
                isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
              )}
            >
              <ExternalLink className="w-3.5 h-3.5 text-emerald-500" /> Open in New Tab
            </button>
          )}
          {onRemoveBookmark && (
            <button
              type="button"
              onClick={() => {
                onRemoveBookmark(ctxMenu.bookmark.id);
                setCtxMenu(null);
              }}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-1.5 text-rose-500 text-left',
                isDark ? 'hover:bg-rose-500/15' : 'hover:bg-rose-50'
              )}
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete Bookmark
            </button>
          )}
        </div>
      )}
    </div>
  );
}
