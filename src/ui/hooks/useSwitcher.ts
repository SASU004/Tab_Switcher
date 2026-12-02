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
  selectNext: () => void;
  selectPrevious: () => void;
  /** Advances to the next entry, wrapping from the last tab to the first. */
  selectNextCircular: () => void;
  /** Advances several entries, used when commands arrive before a render. */
  selectNextCircularBy: (stepCount: number) => void;
  selectFirst: () => void;
  selectLast: () => void;
  /** Returns the selection to the most recently used tab (index 0). */
  resetSelection: () => void;
}

/**
 * Selection state for the switcher (REBUILD_PLAN.md, Phase 3).
 *
 * Selection is tracked by tab ID, not array position, so it follows the tab
 * when MRU order changes. The default selection is the most recently used tab
 * (index 0), unless `initialTabId` names another live tab; the overlay uses
 * that to skip the active tab on its first invocation. Phase 4 maps keyboard
 * input onto these operations.
 */
export function useSwitcher(
  tabs: readonly SwitcherTab[],
  initialTabId: TabId | null = null,
): SwitcherSelection {
  const [requestedTabId, setRequestedTabId] = useState<TabId | null>(null);

  const initialSelectedTabId =
    initialTabId !== null && tabs.some((tab) => tab.tabId === initialTabId) ? initialTabId : null;

  const selectedTabId =
    requestedTabId !== null && tabs.some((tab) => tab.tabId === requestedTabId)
      ? requestedTabId
      : (initialSelectedTabId ?? tabs[0]?.tabId ?? null);

  const selectedIndex =
    selectedTabId === null ? -1 : tabs.findIndex((tab) => tab.tabId === selectedTabId);

  const selectTabId = useCallback((tabId: TabId) => {
    setRequestedTabId(tabId);
  }, []);

  const selectAt = useCallback(
    (index: number) => {
      const tab = tabs[index];
      if (tab) {
        setRequestedTabId(tab.tabId);
      }
    },
    [tabs],
  );

  const selectNext = useCallback(() => {
    selectAt(Math.min(selectedIndex + 1, tabs.length - 1));
  }, [selectAt, selectedIndex, tabs.length]);

  const selectNextCircularBy = useCallback(
    (stepCount: number) => {
      if (tabs.length === 0 || stepCount <= 0) {
        return;
      }

      const nextIndex = ((selectedIndex < 0 ? -1 : selectedIndex) + stepCount) % tabs.length;
      const tab = tabs[nextIndex];
      if (tab) {
        setRequestedTabId(tab.tabId);
      }
    },
    [selectedIndex, tabs],
  );

  const selectNextCircular = useCallback(() => {
    selectNextCircularBy(1);
  }, [selectNextCircularBy]);

  const selectPrevious = useCallback(() => {
    selectAt(Math.max(selectedIndex - 1, 0));
  }, [selectAt, selectedIndex]);

  const selectFirst = useCallback(() => {
    selectAt(0);
  }, [selectAt]);

  const selectLast = useCallback(() => {
    selectAt(tabs.length - 1);
  }, [selectAt, tabs.length]);

  const resetSelection = useCallback(() => {
    setRequestedTabId(null);
  }, []);

  return {
    selectedTabId,
    selectedIndex,
    selectTabId,
    selectNext,
    selectNextCircular,
    selectNextCircularBy,
    selectPrevious,
    selectFirst,
    selectLast,
    resetSelection,
  };
}
