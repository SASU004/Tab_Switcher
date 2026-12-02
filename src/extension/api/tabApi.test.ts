import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionApi } from '@/core/browserAdapter';
import { MRU_STORAGE_KEY } from '@/core/storage';
import { cacheThumbnail, thumbnailStorageKey } from '@/core/thumbnailCache';
import { installChromeStub } from '@/test/chromeStub';
import {
  THUMBNAIL_CAPTURE_OPTIONS,
  attemptActiveWindowCapture,
  captureActiveTabThumbnail,
  getCachedThumbnail,
  loadTabSummaries,
  registerThumbnailInvalidation,
  toTabSummary,
} from './tabApi';

const THUMB = 'data:image/jpeg;base64,abc';

let stub: ReturnType<typeof installChromeStub>;

function liveTab(
  id: number | undefined,
  overrides: Partial<chrome.tabs.Tab> = {},
): chrome.tabs.Tab {
  return {
    id,
    index: 0,
    pinned: false,
    highlighted: false,
    windowId: 10,
    active: false,
    incognito: false,
    selected: false,
    discarded: false,
    autoDiscardable: true,
    groupId: -1,
    frozen: false,
    lastAccessed: 0,
    title: `Tab ${String(id)}`,
    favIconUrl: '',
    ...overrides,
  };
}

function api(): ExtensionApi {
  return stub.chrome as unknown as ExtensionApi;
}

beforeEach(() => {
  stub = installChromeStub();
  stub.chrome.tabs.query.mockResolvedValue([liveTab(5)]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('toTabSummary', () => {
  it('maps tabs and normalizes empty favicons', () => {
    expect(toTabSummary(liveTab(3, { favIconUrl: '' }))).toEqual({
      tabId: 3,
      windowId: 10,
      title: 'Tab 3',
      favIconUrl: null,
    });
    expect(toTabSummary(liveTab(3, { favIconUrl: '   ' }))?.favIconUrl).toBeNull();
    expect(toTabSummary(liveTab(3, { favIconUrl: 'https://x/y.ico' }))?.favIconUrl).toBe(
      'https://x/y.ico',
    );
  });

  it('rejects tabs without an ID and tolerates a missing title', () => {
    expect(toTabSummary(liveTab(undefined))).toBeNull();
    expect(toTabSummary(liveTab(3, { title: undefined }))?.title).toBe('');
  });
});

describe('loadTabSummaries', () => {
  it('orders summaries by MRU and appends untracked tabs', async () => {
    stub.local.data.set(MRU_STORAGE_KEY, [2, 1]);
    stub.chrome.tabs.query.mockResolvedValue([liveTab(1), liveTab(2), liveTab(3)]);

    const summaries = await loadTabSummaries(api());

    expect(summaries.map((summary) => summary.tabId)).toEqual([2, 1, 3]);
    expect(summaries[0]).toMatchObject({ windowId: 10, title: 'Tab 2' });
  });

  it('drops stale MRU IDs and ID-less tabs', async () => {
    stub.local.data.set(MRU_STORAGE_KEY, [99, 2]);
    stub.chrome.tabs.query.mockResolvedValue([liveTab(undefined), liveTab(2)]);

    const summaries = await loadTabSummaries(api());

    expect(summaries.map((summary) => summary.tabId)).toEqual([2]);
  });
});

describe('captureActiveTabThumbnail', () => {
  it('captures the active tab and caches the data URL', async () => {
    stub.chrome.tabs.captureVisibleTab.mockResolvedValue(THUMB);

    await expect(captureActiveTabThumbnail(10, api())).resolves.toBe(THUMB);

    expect(stub.chrome.tabs.captureVisibleTab).toHaveBeenCalledWith(
      10,
      THUMBNAIL_CAPTURE_OPTIONS,
    );
    expect(stub.session.data.get(thumbnailStorageKey(5))).toBe(THUMB);
    await expect(getCachedThumbnail(5)).resolves.toBe(THUMB);
  });

  it('does not cache when the capture returns an empty value', async () => {
    stub.chrome.tabs.captureVisibleTab.mockResolvedValue('');

    await expect(captureActiveTabThumbnail(10, api())).resolves.toBeNull();
    expect(stub.session.data.has(thumbnailStorageKey(5))).toBe(false);
  });

  it('returns null when capture fails without pre-classifying the page', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    stub.chrome.tabs.captureVisibleTab.mockRejectedValue(new Error('restricted'));

    await expect(captureActiveTabThumbnail(10, api())).resolves.toBeNull();

    expect(warn).toHaveBeenCalled();
    expect(stub.session.data.has(thumbnailStorageKey(5))).toBe(false);
  });

  it('skips capture when the window has no active tab', async () => {
    stub.chrome.tabs.query.mockResolvedValue([]);

    await expect(captureActiveTabThumbnail(10, api())).resolves.toBeNull();
    expect(stub.chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
  });

  it('serializes concurrent capture attempts', async () => {
    let resolveFirst: ((value: string) => void) | undefined;
    stub.chrome.tabs.captureVisibleTab
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce('data:image/jpeg;base64,second');

    const first = captureActiveTabThumbnail(10, api());
    const second = captureActiveTabThumbnail(10, api());

    await vi.waitFor(() => {
      expect(stub.chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
    });

    resolveFirst?.(THUMB);
    await expect(first).resolves.toBe(THUMB);
    await expect(second).resolves.toBe('data:image/jpeg;base64,second');
    expect(stub.chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(2);
  });
});

describe('attemptActiveWindowCapture', () => {
  it('captures the focused window', async () => {
    stub.chrome.windows.getLastFocused.mockResolvedValue({ id: 42 } as chrome.windows.Window);
    stub.chrome.tabs.query.mockResolvedValue([liveTab(5, { windowId: 42 })]);
    stub.chrome.tabs.captureVisibleTab.mockResolvedValue(THUMB);

    await expect(attemptActiveWindowCapture(api())).resolves.toBe(THUMB);
    expect(stub.chrome.tabs.captureVisibleTab).toHaveBeenCalledWith(42, THUMBNAIL_CAPTURE_OPTIONS);
  });

  it('does nothing when no window is focused', async () => {
    stub.chrome.windows.getLastFocused.mockResolvedValue({ id: -1 } as chrome.windows.Window);

    await expect(attemptActiveWindowCapture(api())).resolves.toBeNull();
    expect(stub.chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
  });
});

describe('registerThumbnailInvalidation', () => {
  it('drops the cache on navigation complete and tab removal', async () => {
    await cacheThumbnail(1, THUMB);
    await cacheThumbnail(2, THUMB);

    const unregister = registerThumbnailInvalidation(api());

    stub.chrome.tabs.onUpdated.emit(1, { status: 'complete' }, liveTab(1));
    await vi.waitFor(() => {
      expect(stub.session.data.has(thumbnailStorageKey(1))).toBe(false);
    });

    stub.chrome.tabs.onUpdated.emit(2, { status: 'loading' }, liveTab(2));
    await Promise.resolve();
    expect(stub.session.data.has(thumbnailStorageKey(2))).toBe(true);

    stub.chrome.tabs.onRemoved.emit(2, { windowId: 10, isWindowClosing: false });
    await vi.waitFor(() => {
      expect(stub.session.data.has(thumbnailStorageKey(2))).toBe(false);
    });

    unregister();

    expect(stub.chrome.tabs.onUpdated.listeners).toHaveLength(0);
    expect(stub.chrome.tabs.onRemoved.listeners).toHaveLength(0);
  });
});
