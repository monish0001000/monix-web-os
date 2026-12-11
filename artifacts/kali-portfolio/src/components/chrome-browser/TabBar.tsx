import React, { useState, useEffect } from 'react';
import { Plus, X, Sparkles, Globe, RotateCw, Copy, XCircle } from 'lucide-react';
import { Tab, BrowserTheme } from './types';
import { cn } from '@/lib/utils';

interface TabBarProps {
  tabs: Tab[];
  activeTabId: string;
  onTabClick: (id: string) => void;
  onCloseTab: (id: string, e?: React.MouseEvent) => void;
  onAddTab: () => void;
  onReorderTabs?: (fromIndex: number, toIndex: number) => void;
  onDuplicateTab?: (id: string) => void;
  onReloadTab?: (id: string) => void;
  onCloseOtherTabs?: (id: string) => void;
  onToggleAI?: () => void;
  isAIPanelOpen?: boolean;
  isIncognito?: boolean;
  theme?: BrowserTheme;
}

export function TabBar({
  tabs,
  activeTabId,
  onTabClick,
  onCloseTab,
  onAddTab,
  onReorderTabs,
  onDuplicateTab,
  onReloadTab,
  onCloseOtherTabs,
  onToggleAI,
  isAIPanelOpen,
  isIncognito,
  theme = 'light',
}: TabBarProps) {
  const isDark = theme === 'dark' || isIncognito;
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; tabId: string } | null>(null);

  useEffect(() => {
    if (!tabMenu) return;
    const close = () => setTabMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [tabMenu]);

  return (
    <div
      className={cn(
        'flex items-end h-10 px-2 pt-1.5 gap-1 relative select-none border-b',
        isIncognito
          ? 'bg-[#1b1c20] border-[#2c2d33]'
          : isDark
            ? 'bg-[#202124] border-[#35363a]'
            : 'bg-[#dee1e6] border-[#d2d5da]'
      )}
    >
      {/* Scrollable Tab Strip */}
      <div className="flex items-end gap-1 flex-1 min-w-0 overflow-x-auto scrollbar-hide">
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeTabId;
          const isDropTarget = dragOverIndex === index && dragIndex !== index;

          return (
            <div
              key={tab.id}
              draggable
              onDragStart={(e) => {
                setDragIndex(index);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', tab.id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverIndex !== index) setDragOverIndex(index);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== index) {
                  onReorderTabs?.(dragIndex, index);
                }
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onClick={() => onTabClick(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id, e);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setTabMenu({
                  x: Math.min(e.clientX, window.innerWidth - 190),
                  y: Math.min(e.clientY, window.innerHeight - 160),
                  tabId: tab.id,
                });
              }}
              className={cn(
                'group relative flex items-center h-[33px] min-w-[115px] sm:min-w-[155px] max-w-[225px] px-2.5 rounded-t-xl cursor-default select-none transition-colors shrink-0',
                isActive
                  ? isIncognito
                    ? 'bg-[#2a2b30] text-gray-100 z-10 shadow-sm'
                    : isDark
                      ? 'bg-[#35363a] text-gray-100 z-10 shadow-sm'
                      : 'bg-white text-[#202124] z-10 shadow-sm'
                  : isDark
                    ? 'bg-transparent text-gray-400 hover:bg-white/[0.07] hover:text-gray-200'
                    : 'bg-transparent text-[#5f6368] hover:bg-black/[0.06] hover:text-[#202124]',
                isDropTarget && 'ring-2 ring-blue-500/70'
              )}
              title={tab.title || 'New Tab'}
            >
              {!isActive && index > 0 && tabs[index - 1]?.id !== activeTabId && (
                <div
                  className={cn(
                    'absolute left-0 top-1/2 -translate-y-1/2 w-[1px] h-4 group-hover:opacity-0',
                    isDark ? 'bg-white/15' : 'bg-black/15'
                  )}
                />
              )}

              <div className="flex items-center gap-2 flex-1 min-w-0">
                {tab.isLoading ? (
                  <div className="w-3.5 h-3.5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin shrink-0" />
                ) : tab.favicon ? (
                  <img
                    src={tab.favicon}
                    alt=""
                    className="w-3.5 h-3.5 shrink-0 rounded-xs"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <Globe
                    className={cn(
                      'w-3.5 h-3.5 shrink-0',
                      isActive
                        ? isDark
                          ? 'text-blue-400'
                          : 'text-blue-600'
                        : isDark
                          ? 'text-gray-500'
                          : 'text-gray-500'
                    )}
                  />
                )}
                <span className="text-xs font-medium truncate flex-1">
                  {tab.title || 'New Tab'}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => onCloseTab(tab.id, e)}
                className={cn(
                  'p-0.5 ml-1 rounded-full shrink-0 transition-opacity',
                  isActive ? 'opacity-80 hover:opacity-100' : 'opacity-0 group-hover:opacity-80 hover:opacity-100',
                  isDark ? 'hover:bg-white/15 text-gray-300' : 'hover:bg-black/10 text-gray-600'
                )}
                title="Close tab"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onAddTab}
          className={cn(
            'p-1.5 mb-0.5 ml-0.5 rounded-full transition-colors shrink-0',
            isDark ? 'hover:bg-white/10 text-gray-300' : 'hover:bg-black/10 text-[#444746]'
          )}
          title="New Tab (Ctrl+T)"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Ask Gemini Action */}
      <div className="hidden sm:flex items-center pb-1 pl-2 shrink-0">
        <button
          type="button"
          onClick={onToggleAI}
          className={cn(
            'flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors border',
            isAIPanelOpen
              ? isDark
                ? 'bg-blue-500/20 text-blue-300 border-blue-400/40'
                : 'bg-blue-600 text-white border-blue-600 shadow-xs'
              : isDark
                ? 'bg-white/10 hover:bg-white/15 text-gray-200 border-white/10'
                : 'bg-white/80 hover:bg-white text-gray-700 border-gray-300/80 shadow-xs'
          )}
          title="Toggle Gemini AI Assistant"
        >
          <Sparkles className={cn('w-3.5 h-3.5', isAIPanelOpen && !isDark ? 'text-white' : 'text-blue-500')} />
          <span>Ask Gemini</span>
        </button>
      </div>

      {/* Tab Context Menu */}
      {tabMenu && (
        <div
          className={cn(
            'fixed z-50 rounded-xl shadow-xl border py-1.5 text-xs min-w-[175px]',
            isDark
              ? 'bg-[#292a2d] border-[#3c4043] text-gray-200'
              : 'bg-white border-gray-200 text-gray-800'
          )}
          style={{ top: tabMenu.y, left: tabMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              onReloadTab?.(tabMenu.tabId);
              setTabMenu(null);
            }}
            className={cn(
              'w-full flex items-center gap-2 px-3 py-1.5 text-left',
              isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
            )}
          >
            <RotateCw className="w-3.5 h-3.5" /> Reload Tab
          </button>
          <button
            type="button"
            onClick={() => {
              onDuplicateTab?.(tabMenu.tabId);
              setTabMenu(null);
            }}
            className={cn(
              'w-full flex items-center gap-2 px-3 py-1.5 text-left',
              isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
            )}
          >
            <Copy className="w-3.5 h-3.5" /> Duplicate Tab
          </button>
          <div className={cn('my-1 border-t', isDark ? 'border-white/10' : 'border-gray-200')} />
          {tabs.length > 1 && (
            <button
              type="button"
              onClick={() => {
                onCloseOtherTabs?.(tabMenu.tabId);
                setTabMenu(null);
              }}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-1.5 text-left',
                isDark ? 'hover:bg-white/10' : 'hover:bg-gray-100'
              )}
            >
              <XCircle className="w-3.5 h-3.5" /> Close Other Tabs
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onCloseTab(tabMenu.tabId);
              setTabMenu(null);
            }}
            className={cn(
              'w-full flex items-center gap-2 px-3 py-1.5 text-left text-rose-500',
              isDark ? 'hover:bg-rose-500/15' : 'hover:bg-rose-50'
            )}
          >
            <X className="w-3.5 h-3.5" /> Close Tab
          </button>
        </div>
      )}
    </div>
  );
}
