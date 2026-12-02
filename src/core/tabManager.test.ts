import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionApi } from './browserAdapter';
import {
  handleTabActivated,
  handleTabCreated,
  handleTabRemoved,
  handleWindowFocusChanged,
  reconstructMruFromLiveTabs,
  registerTabTracking,
  validatePersistedMru,
} from './tabManager';
import { loadMruOrder } from './mruManager';
import { MRU_STORAGE_KEY } from './storage';
import { installChromeStub } from '@/test/chromeStub';

let stub: ReturnType<typeof installChromeStub>;

function tab(id: number, windowId = 1): chrome.tabs.Tab {
  return {
    id,
    index: 0,
    pinned: false,
    highlighted: false,
    windowId,
    active: false,
    incognito: false,
    selected: false,
    discarded: false,
    autoDiscardable: true,
    groupId: -1,
    frozen: false,
    lastAccessed: 0,
  };
}

function liveTabs(...ids: number[]): chrome.tabs.Tab[] {
  return ids.map(tab);
}

function seedStorage(order: number[]): void {
  stub.local.data.set(MRU_STORAGE_KEY, order);
}

beforeEach(() => {
  stub = installChromeStub();
  stub.chrome.tabs.query.mockResolvedValue(liveTabs(1, 2, 3));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('activation tracking', () => {
  it('seeds from live tabs and moves the activated tab to the front', async () => {
    await expect(handleTabActivated(3)).resolves.toEqual([3, 1, 2]);
    expect(stub.local.data.get(MRU_STORAGE_KEY)).toEqual([3, 1, 2]);
  });

  it('reorders an existing MRU order', async () => {
    seedStorage([2, 1, 3]);

    await expect(handleTabActivated(1)).resolves.toEqual([1, 2, 3]);
  });

  it('drops stale IDs on every activation', async () => {
    seedStorage([1, 99, 2]);

    await expect(handleTabActivated(2)).resolves.toEqual([2, 1, 3]);
  });

  it('keeps the order global across windows', async () => {
    stub.chrome.tabs.query.mockResolvedValue([tab(1, 1), tab(2, 2), tab(3, 2)]);

    await handleTabActivated(1);
    await expect(handleTabActivated(2)).resolves.toEqual([2, 1, 3]);
  });
});

describe('creation tracking', () => {
  it('appends a new tab to the end', async () => {
    seedStorage([1, 2]);

    await expect(handleTabCreated(3)).resolves.toEqual([1, 2, 3]);
  });

  it('moves an already-tracked tab to the end instead of duplicating it', async () => {
    seedStorage([1, 2, 3]);

    await expect(handleTabCreated(2)).resolves.toEqual([1, 3, 2]);
  });
});

describe('removal tracking', () => {
  it('filters the removed tab out of the order', async () => {
    seedStorage([1, 2, 3]);

    await expect(handleTabRemoved(2)).resolves.toEqual([1, 3]);
    expect(stub.local.data.get(MRU_STORAGE_KEY)).toEqual([1, 3]);
  });

  it('is a no-op for unknown tab IDs', async () => {
    seedStorage([1, 2]);

    await expect(handleTabRemoved(42)).resolves.toEqual([1, 2]);
  });
});

describe('window focus tracking', () => {
  it('treats the active tab of the focused window as most recent', async () => {
    seedStorage([1, 2, 3]);
    stub.chrome.tabs.query.mockImplementation((queryInfo) =>
      Promise.resolve(queryInfo?.active ? liveTabs(3) : liveTabs(1, 2, 3)),
    );

    await expect(handleWindowFocusChanged(10)).resolves.toEqual([3, 1, 2]);
  });

  it('ignores WINDOW_ID_NONE without querying tabs', async () => {
    seedStorage([1, 2]);

    await expect(handleWindowFocusChanged(stub.chrome.windows.WINDOW_ID_NONE)).resolves.toEqual([
      1, 2,
    ]);
    expect(stub.chrome.tabs.query).not.toHaveBeenCalled();
  });

  it('keeps the validated order when the focused window has no active tab', async () => {
    seedStorage([2, 1, 99]);
    stub.chrome.tabs.query.mockImplementation((queryInfo) =>
      Promise.resolve(queryInfo?.active ? [] : liveTabs(1, 2)),
    );

    await expect(handleWindowFocusChanged(10)).resolves.toEqual([2, 1]);
  });
});

describe('worker wake validation', () => {
  it('validates the persisted order against live tabs', async () => {
    seedStorage([3, 1, 99]);

    await expect(validatePersistedMru()).resolves.toEqual([3, 1, 2]);
  });

  it('seeds an empty order from the live tabs', async () => {
    await expect(validatePersistedMru()).resolves.toEqual([1, 2, 3]);
  });
});

describe('session reconstruction', () => {
  it('discards IDs from the previous browser session', async () => {
    seedStorage([9, 8]);

    await expect(reconstructMruFromLiveTabs()).resolves.toEqual([1, 2, 3]);
    expect(stub.local.data.get(MRU_STORAGE_KEY)).toEqual([1, 2, 3]);
  });
});

describe('concurrency', () => {
  it('serializes overlapping events instead of dropping updates', async () => {
    seedStorage([1, 2, 3]);

    const [first, second] = await Promise.all([handleTabActivated(2), handleTabActivated(3)]);

    expect(first).toEqual([2, 1, 3]);
    expect(second).toEqual([3, 2, 1]);
    expect(stub.local.data.get(MRU_STORAGE_KEY)).toEqual([3, 2, 1]);
  });
});

describe('event registration', () => {
  it('registers and removes all lifecycle listeners', async () => {
    const unregister = registerTabTracking(stub.chrome as unknown as ExtensionApi);

    expect(stub.chrome.tabs.onActivated.listeners).toHaveLength(1);
    expect(stub.chrome.tabs.onCreated.listeners).toHaveLength(1);
    expect(stub.chrome.tabs.onRemoved.listeners).toHaveLength(1);
    expect(stub.chrome.windows.onFocusChanged.listeners).toHaveLength(1);

    stub.chrome.tabs.onActivated.emit({ tabId: 2, windowId: 1 });
    await vi.waitFor(async () => {
      await expect(loadMruOrder()).resolves.toEqual([2, 1, 3]);
    });

    stub.chrome.tabs.onCreated.emit(tab(4));
    await vi.waitFor(async () => {
      await expect(loadMruOrder()).resolves.toEqual([2, 1, 3, 4]);
    });

    stub.chrome.tabs.onRemoved.emit(1, { windowId: 1, isWindowClosing: false });
    await vi.waitFor(async () => {
      await expect(loadMruOrder()).resolves.toEqual([2, 3, 4]);
    });

    stub.chrome.tabs.query.mockImplementation((queryInfo) =>
      Promise.resolve(queryInfo?.active ? liveTabs(4) : liveTabs(2, 3, 4)),
    );
    stub.chrome.windows.onFocusChanged.emit(5);
    await vi.waitFor(async () => {
      await expect(loadMruOrder()).resolves.toEqual([4, 2, 3]);
    });

    unregister();

    expect(stub.chrome.tabs.onActivated.listeners).toHaveLength(0);
    expect(stub.chrome.tabs.onCreated.listeners).toHaveLength(0);
    expect(stub.chrome.tabs.onRemoved.listeners).toHaveLength(0);
    expect(stub.chrome.windows.onFocusChanged.listeners).toHaveLength(0);
  });

  it('ignores created events without a tab ID', async () => {
    registerTabTracking(stub.chrome as unknown as ExtensionApi);
    seedStorage([1]);

    stub.chrome.tabs.onCreated.emit({ ...tab(1), id: undefined });

    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(loadMruOrder()).resolves.toEqual([1]);
  });
});
