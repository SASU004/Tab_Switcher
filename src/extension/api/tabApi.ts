import { getBrowser, type ExtensionApi } from '@/core/browserAdapter';
import { loadMruOrder, reconcileOrder } from '@/core/mruManager';
import {
  cacheThumbnail,
  getThumbnail,
  getThumbnails,
  isThumbnailDataUrl,
  removeThumbnail,
} from '@/core/thumbnailCache';
import type { TabId } from '@/types/mru';
import type { TabSummary } from '@/types/extension';

/** JPEG capture options from REBUILD_PLAN.md, Section H. */
export const THUMBNAIL_CAPTURE_OPTIONS = { format: 'jpeg', quality: 60 } as const;

function reportThumbnailFailure(error: unknown): void {
  console.warn('[tab-switcher] thumbnail operation failed', error);
}

/**
 * Maps a live Chrome tab onto the message contract, treating missing or empty
 * favicons and titles as best-effort fallbacks (REBUILD_PLAN.md, Section H).
 */
export function toTabSummary(tab: chrome.tabs.Tab): TabSummary | null {
  if (typeof tab.id !== 'number') {
    return null;
  }

  const favIconUrl =
    typeof tab.favIconUrl === 'string' && tab.favIconUrl.trim() !== ''
      ? tab.favIconUrl
      : null;

  return {
    tabId: tab.id,
    windowId: tab.windowId,
    title: tab.title ?? '',
    favIconUrl,
  };
}

/**
 * Live tabs in global MRU order, ready for the `tab-data` message. Stale IDs
 * are dropped and previously unseen tabs are appended, mirroring the MRU
 * engine's reconciliation rules.
 */
export async function loadTabSummaries(api: ExtensionApi = getBrowser()): Promise<TabSummary[]> {
  const [tabs, storedOrder] = await Promise.all([api.tabs.query({}), loadMruOrder()]);
  const byId = new Map<TabId, chrome.tabs.Tab>();

  for (const tab of tabs) {
    if (typeof tab.id === 'number') {
      byId.set(tab.id, tab);
    }
  }

  const order = reconcileOrder(storedOrder, [...byId.keys()]);
  const summaries: TabSummary[] = [];

  for (const tabId of order) {
    const tab = byId.get(tabId);
    const summary = tab ? toTabSummary(tab) : null;
    if (summary) {
      summaries.push(summary);
    }
  }

  return summaries;
}

let captureQueue: Promise<unknown> = Promise.resolve();

function serializeCapture<T>(task: () => Promise<T>): Promise<T> {
  const run = captureQueue.then(task, task);
  captureQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/**
 * Attempts a capture of the window's active tab and caches it under that
 * tab's ID. Capture failures are expected (restricted window state, file URL
 * without a grant, expired permission) and are not pre-classified by page
 * type; the caller falls back to icons/titles.
 */
export async function captureActiveTabThumbnail(
  windowId: number,
  api: ExtensionApi = getBrowser(),
): Promise<string | null> {
  return serializeCapture(async () => {
    try {
      const [activeTab] = await api.tabs.query({ active: true, windowId });
      if (typeof activeTab?.id !== 'number') {
        return null;
      }

      const dataUrl = await api.tabs.captureVisibleTab(windowId, THUMBNAIL_CAPTURE_OPTIONS);
      if (!isThumbnailDataUrl(dataUrl)) {
        return null;
      }

      await cacheThumbnail(activeTab.id, dataUrl);
      return dataUrl;
    } catch (error) {
      reportThumbnailFailure(error);
      return null;
    }
  });
}

/**
 * Resolves the focused window and captures its active tab. Invoked from the
 * command handler, never from tab activation events (REBUILD_PLAN.md, Section
 * H: capture only when the user invokes the switcher).
 */
export async function attemptActiveWindowCapture(
  api: ExtensionApi = getBrowser(),
): Promise<string | null> {
  try {
    const window = await api.windows.getLastFocused();
    if (typeof window.id !== 'number' || window.id === api.windows.WINDOW_ID_NONE) {
      return null;
    }

    return await captureActiveTabThumbnail(window.id, api);
  } catch (error) {
    reportThumbnailFailure(error);
    return null;
  }
}

export function getCachedThumbnail(tabId: TabId): Promise<string | null> {
  return getThumbnail(tabId);
}

export function loadCachedThumbnails(tabIds: readonly TabId[]): Promise<Record<TabId, string>> {
  return getThumbnails(tabIds);
}

/**
 * Drops cached thumbnails when a tab is reloaded/navigated (the capture is
 * stale) or closed (the tab ID is gone for the rest of the session).
 */
export function registerThumbnailInvalidation(api: ExtensionApi = getBrowser()): () => void {
  const onUpdated = (tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo): void => {
    if (changeInfo.status === 'complete') {
      removeThumbnail(tabId).catch(reportThumbnailFailure);
    }
  };

  const onRemoved = (tabId: number): void => {
    removeThumbnail(tabId).catch(reportThumbnailFailure);
  };

  api.tabs.onUpdated.addListener(onUpdated);
  api.tabs.onRemoved.addListener(onRemoved);

  return () => {
    api.tabs.onUpdated.removeListener(onUpdated);
    api.tabs.onRemoved.removeListener(onRemoved);
  };
}
