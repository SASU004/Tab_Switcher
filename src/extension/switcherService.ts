import { getBrowser, type ExtensionApi } from '@/core/browserAdapter';
import {
  advanceOverlay,
  armOverlay,
  injectContentScript,
  probeOverlay,
  showOverlay,
} from '@/core/injection';
import { getSettings } from '@/core/storage';
import {
  captureActiveTabThumbnail,
  loadCachedThumbnails,
  loadTabSummaries,
} from '@/extension/api/tabApi';
import type { SwitcherMessage } from '@/types/extension';

type OverlaySessions = Map<number, number | null>;

export interface ActiveTab {
  tabId: number;
  windowId: number;
}

export interface SwitcherService {
  handleCommand: () => Promise<void>;
  handleMessage: (message: SwitcherMessage, sender: chrome.runtime.MessageSender) => unknown;
  handleTabActivated: (tabId: number) => void;
  handleTabRemoved: (tabId: number) => void;
  handleTabUpdated: (tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) => void;
  /** Open overlay tab IDs, exposed for cleanup assertions. */
  getOpenTabIds: () => number[];
}

function reportFailure(error: unknown): void {
  console.warn('[tab-switcher] switcher service operation failed', error);
}

async function resolveActiveTab(api: ExtensionApi): Promise<ActiveTab | null> {
  const window = await api.windows.getLastFocused();
  if (typeof window.id !== 'number' || window.id === api.windows.WINDOW_ID_NONE) {
    return null;
  }

  const [tab] = await api.tabs.query({ active: true, windowId: window.id });
  if (typeof tab?.id !== 'number') {
    return null;
  }

  return { tabId: tab.id, windowId: window.id };
}

/**
 * First selection is the next MRU tab, not the active tab: the active tab is
 * what the user is leaving, so opening on it would make the first release a
 * no-op. With a single tab there is nothing to skip to, so it stays selected.
 */
function pickInitialTabId(tabs: readonly { tabId: number }[], activeTabId: number | null): number | null {
  const fallback = tabs[0]?.tabId ?? null;
  if (activeTabId === null || tabs.length <= 1) {
    return tabs.some((tab) => tab.tabId === activeTabId) ? activeTabId : fallback;
  }

  const activeIndex = tabs.findIndex((tab) => tab.tabId === activeTabId);
  if (activeIndex < 0) {
    return fallback;
  }

  return tabs[(activeIndex + 1) % tabs.length]?.tabId ?? fallback;
}

/**
 * Owns the transient service-worker side of the switcher session: command
 * orchestration, message routing, data delivery, and per-tab cleanup
 * (REBUILD_PLAN.md, Sections B and C).
 */
export function createSwitcherService(api: ExtensionApi = getBrowser()): SwitcherService {
  const sessions: OverlaySessions = new Map();
  let commandQueue: Promise<void> = Promise.resolve();

  const clearSession = (tabId: number): void => {
    sessions.delete(tabId);
  };

  const notifyClose = (tabId: number): void => {
    if (!sessions.has(tabId)) {
      return;
    }

    clearSession(tabId);
    void api.tabs.sendMessage(tabId, { type: 'switcher-close' }).catch(() => undefined);
  };

  const sendSwitcherData = async (
    tabId: number,
    activeTabId: number | null,
  ): Promise<void> => {
    const [tabs, settings] = await Promise.all([loadTabSummaries(api), getSettings()]);
    const selectedTabId = pickInitialTabId(tabs, activeTabId);
    const thumbnails = await loadCachedThumbnails(tabs.map((entry) => entry.tabId));

    try {
      await api.tabs.sendMessage(tabId, {
        type: 'tab-data',
        tabs,
        selectedTabId,
        themeName: settings.selectedThemeName,
        reduceMotion: settings.reduceMotion,
      });
    } catch (error) {
      clearSession(tabId);
      reportFailure(error);
      return;
    }

    for (const [rawTabId, dataUrl] of Object.entries(thumbnails)) {
      try {
        await api.tabs.sendMessage(tabId, {
          type: 'thumbnail',
          tabId: Number(rawTabId),
          dataUrl,
        });
      } catch (error) {
        clearSession(tabId);
        reportFailure(error);
        return;
      }
    }
  };

  const runCommand = async (): Promise<void> => {
    const active = await resolveActiveTab(api);
    if (!active) {
      console.info('[tab-switcher] no active tab is available for the switcher');
      return;
    }

    const probe = await probeOverlay(active.tabId, active.windowId, api);
    if (probe?.open) {
      // Repeated invocation: only move the selection. Capturing now would
      // screenshot the overlay, and resending the full data set would clear
      // the session-cached thumbnails.
      await advanceOverlay(active.tabId, active.windowId, api);
      return;
    }

    let overlayAvailable = probe !== null;
    if (!overlayAvailable) {
      overlayAvailable = await injectContentScript(active.tabId, api);
    }

    // Arm before the capture so an Alt release during the slow screenshot is
    // buffered by the content script instead of being lost.
    if (overlayAvailable) {
      await armOverlay(active.tabId, active.windowId, api);
    }

    // Capture remains independent of injection: a restricted page still gets
    // its thumbnail cached for later, even though it cannot host the overlay.
    await captureActiveTabThumbnail(active.windowId, api);

    if (!overlayAvailable) {
      console.info(
        '[tab-switcher] overlay unavailable on this page; any captured thumbnail remains cached.',
      );
      return;
    }

    const shown = await showOverlay(active.tabId, active.windowId, api);
    if (!shown) {
      console.info('[tab-switcher] overlay did not acknowledge the invocation');
      return;
    }

    await sendSwitcherData(active.tabId, active.tabId);
  };

  const handleCommand = (): Promise<void> => {
    // Commands can arrive in bursts while the first capture is still running.
    // Serialising them keeps one mount/injection and turns later presses into
    // explicit advances instead of competing refreshes.
    const run = commandQueue.then(runCommand, runCommand);
    commandQueue = run.catch(() => undefined);
    return run;
  };

  const handleMessage = (
    message: SwitcherMessage,
    sender: chrome.runtime.MessageSender,
  ): unknown => {
    const senderTabId = sender.tab?.id;

    switch (message.type) {
      case 'switcher-ready':
      case 'switcher-ack': {
        const tabId = senderTabId ?? message.tabId;
        sessions.set(tabId, sender.tab?.windowId ?? null);
        return { ok: true };
      }

      case 'activate-tab': {
        if (typeof senderTabId === 'number') {
          clearSession(senderTabId);
        } else {
          clearSession(message.tabId);
        }

        return (async () => {
          await api.tabs.update(message.tabId, { active: true });
          await api.windows.update(message.windowId, { focused: true }).catch(reportFailure);
          return { ok: true };
        })();
      }

      case 'cancel-switcher':
      case 'switcher-closed': {
        if (typeof senderTabId === 'number') {
          clearSession(senderTabId);
        }
        return { ok: true };
      }

      default:
        return undefined;
    }
  };

  const handleTabActivated = (tabId: number): void => {
    for (const openTabId of [...sessions.keys()]) {
      if (openTabId !== tabId) {
        notifyClose(openTabId);
      }
    }
  };

  const handleTabRemoved = (tabId: number): void => {
    clearSession(tabId);
  };

  const handleTabUpdated = (tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo): void => {
    if (changeInfo.status === 'loading') {
      clearSession(tabId);
    }
  };

  return {
    handleCommand,
    handleMessage,
    handleTabActivated,
    handleTabRemoved,
    handleTabUpdated,
    getOpenTabIds: () => [...sessions.keys()],
  };
}
