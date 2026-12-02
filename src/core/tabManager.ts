import type { TabId } from '@/types/mru';
import { getBrowser, type ExtensionApi } from './browserAdapter';
import {
  appendToEnd,
  loadMruOrder,
  moveToFront,
  persistMruOrder,
  reconcileOrder,
  reconstructOrder,
  removeTab,
} from './mruManager';

/**
 * Serializes read-modify-write cycles. Storage is the source of truth (the
 * service worker may be suspended at any time), so concurrent tab events must
 * not interleave and drop an update.
 */
let queue: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function reportFailure(error: unknown): void {
  console.error('[tab-switcher] MRU update failed', error);
}

async function queryLiveTabIds(api: ExtensionApi): Promise<TabId[]> {
  const tabs = await api.tabs.query({});
  const tabIds: TabId[] = [];

  for (const tab of tabs) {
    if (typeof tab.id === 'number') {
      tabIds.push(tab.id);
    }
  }

  return tabIds;
}

/** Loads the persisted order and validates it against the live tab set. */
async function readValidatedOrder(api: ExtensionApi): Promise<TabId[]> {
  const [stored, liveTabIds] = await Promise.all([loadMruOrder(), queryLiveTabIds(api)]);
  return reconcileOrder(stored, liveTabIds);
}

/**
 * Validates and seeds the persisted order whenever the worker wakes up
 * (including after MV3 suspension), so storage is always consistent with the
 * live tab set before any event is handled.
 */
export function validatePersistedMru(): Promise<TabId[]> {
  return serialize(async () => {
    const api = getBrowser();
    return persistMruOrder(await readValidatedOrder(api));
  });
}

export function handleTabActivated(tabId: TabId): Promise<TabId[]> {
  return serialize(async () => {
    const api = getBrowser();
    const order = await readValidatedOrder(api);
    return persistMruOrder(moveToFront(order, tabId));
  });
}

export function handleTabCreated(tabId: TabId): Promise<TabId[]> {
  return serialize(async () => {
    const api = getBrowser();
    const order = await readValidatedOrder(api);
    return persistMruOrder(appendToEnd(order, tabId));
  });
}

export function handleTabRemoved(tabId: TabId): Promise<TabId[]> {
  return serialize(async () => {
    const order = await loadMruOrder();
    return persistMruOrder(removeTab(order, tabId));
  });
}

export async function handleWindowFocusChanged(windowId: number): Promise<TabId[]> {
  const api = getBrowser();

  if (windowId === api.windows.WINDOW_ID_NONE) {
    return loadMruOrder();
  }

  return serialize(async () => {
    const [activeTab] = await api.tabs.query({ active: true, windowId });
    const order = await readValidatedOrder(api);

    return typeof activeTab?.id === 'number'
      ? persistMruOrder(moveToFront(order, activeTab.id))
      : persistMruOrder(order);
  });
}

/**
 * Discards the persisted order and seeds a fresh one from the live tabs.
 * Called on browser startup, where persisted tab IDs belong to the previous
 * session and cannot be mapped to the new one.
 */
export function reconstructMruFromLiveTabs(): Promise<TabId[]> {
  return serialize(async () => {
    const liveTabIds = await queryLiveTabIds(getBrowser());
    return persistMruOrder(reconstructOrder(liveTabIds));
  });
}

/**
 * Registers tab/window lifecycle listeners. Must run synchronously when the
 * service worker starts so Chrome can wake it for these events.
 */
export function registerTabTracking(api: ExtensionApi = getBrowser()): () => void {
  const onActivated = (info: chrome.tabs.OnActivatedInfo): void => {
    handleTabActivated(info.tabId).catch(reportFailure);
  };

  const onCreated = (tab: chrome.tabs.Tab): void => {
    if (typeof tab.id === 'number') {
      handleTabCreated(tab.id).catch(reportFailure);
    }
  };

  const onRemoved = (tabId: number): void => {
    handleTabRemoved(tabId).catch(reportFailure);
  };

  const onFocusChanged = (windowId: number): void => {
    handleWindowFocusChanged(windowId).catch(reportFailure);
  };

  api.tabs.onActivated.addListener(onActivated);
  api.tabs.onCreated.addListener(onCreated);
  api.tabs.onRemoved.addListener(onRemoved);
  api.windows.onFocusChanged.addListener(onFocusChanged);

  return () => {
    api.tabs.onActivated.removeListener(onActivated);
    api.tabs.onCreated.removeListener(onCreated);
    api.tabs.onRemoved.removeListener(onRemoved);
    api.windows.onFocusChanged.removeListener(onFocusChanged);
  };
}
