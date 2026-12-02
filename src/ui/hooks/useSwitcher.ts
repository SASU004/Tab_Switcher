import { useCallback, useState } from 'react';
import type { TabId } from '@/types/mru';

/** The only tab field selection needs; `TabSummary` satisfies it. */
export interface SwitcherTab {
  tabId: TabId;
}

export interface SwitcherSelection {
  /** Currently selected tab, or `null` when there are no tabs. */
  selectedTabId: TabId | null;
  /** Position of the selection in MRU order, or `-1` when nothing is selected. */
  selectedIndex: number;
  selectTabId: (tabId: TabId) => void;
  /** Returns the selection to the most recently used tab (index 0). */
  resetSelection: () => void;
}

/**
 * Selection state for the switcher (REBUILD_PLAN.md, Phase 3).
 *
 * Selection is tracked by tab ID, not array position, so it follows the tab
 * when MRU order changes. The default selection is the most recently used tab
 * (index 0); if the selected tab disappears, selection falls back to it.
 * Keyboard handling and DOM focus belong to Phase 4.
 */
export function useSwitcher(tabs: readonly SwitcherTab[]): SwitcherSelection {
  const [requestedTabId, setRequestedTabId] = useState<TabId | null>(null);

  const selectedTabId =
    requestedTabId !== null && tabs.some((tab) => tab.tabId === requestedTabId)
      ? requestedTabId
      : (tabs[0]?.tabId ?? null);

  const selectedIndex =
    selectedTabId === null ? -1 : tabs.findIndex((tab) => tab.tabId === selectedTabId);

  const selectTabId = useCallback((tabId: TabId) => {
    setRequestedTabId(tabId);
  }, []);

  const resetSelection = useCallback(() => {
    setRequestedTabId(null);
  }, []);

  return { selectedTabId, selectedIndex, selectTabId, resetSelection };
}
