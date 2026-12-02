import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionApi } from '@/core/browserAdapter';
import { loadMruOrder } from '@/core/mruManager';
import { registerTabTracking } from '@/core/tabManager';
import { MRU_STORAGE_KEY } from '@/core/storage';
import { installChromeStub } from '@/test/chromeStub';
import { useSwitcher, type SwitcherTab } from './useSwitcher';

const tabs = (...ids: number[]): SwitcherTab[] => ids.map((tabId) => ({ tabId }));

function liveTab(id: number): chrome.tabs.Tab {
  return {
    id,
    index: id - 1,
    pinned: false,
    highlighted: false,
    windowId: 1,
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

describe('useSwitcher', () => {
  it('selects the most recently used tab by default', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3)));

    expect(result.current.selectedTabId).toBe(1);
    expect(result.current.selectedIndex).toBe(0);
  });

  it('starts on the supplied initial tab instead of the active tab', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3), 2));

    expect(result.current.selectedTabId).toBe(2);
    expect(result.current.selectedIndex).toBe(1);
  });

  it('ignores an initial tab that is no longer in the list', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3), 99));

    expect(result.current.selectedTabId).toBe(1);
    expect(result.current.selectedIndex).toBe(0);
  });

  it('selects the first tab once the list arrives', () => {
    const { result, rerender } = renderHook(({ list }) => useSwitcher(list), {
      initialProps: { list: tabs() },
    });

    expect(result.current.selectedTabId).toBeNull();
    expect(result.current.selectedIndex).toBe(-1);

    rerender({ list: tabs(4, 5) });

    expect(result.current.selectedTabId).toBe(4);
    expect(result.current.selectedIndex).toBe(0);
  });

  it('selects a tab by ID', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3)));

    act(() => result.current.selectTabId(3));

    expect(result.current.selectedTabId).toBe(3);
    expect(result.current.selectedIndex).toBe(2);
  });

  it('ignores an ID that is not in the MRU order', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3)));

    act(() => result.current.selectTabId(99));

    expect(result.current.selectedTabId).toBe(1);
    expect(result.current.selectedIndex).toBe(0);
  });

  it('keeps the selection by tab ID when MRU order changes', () => {
    const { result, rerender } = renderHook(({ list }) => useSwitcher(list), {
      initialProps: { list: tabs(1, 2, 3) },
    });

    act(() => result.current.selectTabId(2));
    rerender({ list: tabs(3, 2, 1) });

    expect(result.current.selectedTabId).toBe(2);
    expect(result.current.selectedIndex).toBe(1);
  });

  it('falls back to the most recent tab when the selection disappears', () => {
    const { result, rerender } = renderHook(({ list }) => useSwitcher(list), {
      initialProps: { list: tabs(1, 2, 3) },
    });

    act(() => result.current.selectTabId(2));
    rerender({ list: tabs(3, 1) });

    expect(result.current.selectedTabId).toBe(3);
    expect(result.current.selectedIndex).toBe(0);
  });

  it('resets the selection to the most recently used tab', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3)));

    act(() => result.current.selectTabId(3));
    act(() => result.current.resetSelection());

    expect(result.current.selectedTabId).toBe(1);
    expect(result.current.selectedIndex).toBe(0);
  });

  it('moves the selection forward and backward without wrapping', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3)));

    act(() => result.current.selectNext());
    expect(result.current.selectedTabId).toBe(2);
    act(() => result.current.selectNext());
    expect(result.current.selectedTabId).toBe(3);
    act(() => result.current.selectNext());
    expect(result.current.selectedTabId).toBe(3);

    act(() => result.current.selectPrevious());
    expect(result.current.selectedTabId).toBe(2);
    act(() => result.current.selectPrevious());
    act(() => result.current.selectPrevious());
    expect(result.current.selectedTabId).toBe(1);
  });

  it('wraps command-driven advancement from the last tab to the first', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3), 2));

    act(() => result.current.selectNextCircular());
    expect(result.current.selectedTabId).toBe(3);

    act(() => result.current.selectNextCircular());
    expect(result.current.selectedTabId).toBe(1);

    act(() => result.current.selectNextCircular());
    expect(result.current.selectedTabId).toBe(2);
  });

  it('advances several entries at once for buffered commands', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3), 2));

    act(() => result.current.selectNextCircularBy(2));
    expect(result.current.selectedTabId).toBe(1);

    act(() => result.current.selectNextCircularBy(4));
    expect(result.current.selectedTabId).toBe(2);
  });

  it('jumps to the first and last entries', () => {
    const { result } = renderHook(() => useSwitcher(tabs(1, 2, 3)));

    act(() => result.current.selectLast());
    expect(result.current.selectedTabId).toBe(3);
    expect(result.current.selectedIndex).toBe(2);

    act(() => result.current.selectFirst());
    expect(result.current.selectedTabId).toBe(1);
    expect(result.current.selectedIndex).toBe(0);
  });

  it('treats movement on an empty order as a no-op', () => {
    const { result } = renderHook(() => useSwitcher(tabs()));

    act(() => {
      result.current.selectNext();
      result.current.selectPrevious();
      result.current.selectFirst();
      result.current.selectLast();
    });

    expect(result.current.selectedTabId).toBeNull();
    expect(result.current.selectedIndex).toBe(-1);
  });

  it('reports no selection for an empty MRU order', () => {
    const { result } = renderHook(() => useSwitcher(tabs()));

    act(() => result.current.selectTabId(1));

    expect(result.current.selectedTabId).toBeNull();
    expect(result.current.selectedIndex).toBe(-1);
  });
});

describe('useSwitcher with tab events', () => {
  let stub: ReturnType<typeof installChromeStub>;

  beforeEach(() => {
    stub = installChromeStub();
    stub.chrome.tabs.query.mockResolvedValue([1, 2, 3].map(liveTab));
    stub.local.data.set(MRU_STORAGE_KEY, [1, 2, 3]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reflects the MRU order rebuilt from a tab activation', async () => {
    const unregister = registerTabTracking(stub.chrome as unknown as ExtensionApi);
    const { result, rerender } = renderHook(({ list }) => useSwitcher(list), {
      initialProps: { list: tabs(1, 2, 3) },
    });

    expect(result.current.selectedTabId).toBe(1);

    stub.chrome.tabs.onActivated.emit({ tabId: 3, windowId: 1 });
    await vi.waitFor(async () => {
      await expect(loadMruOrder()).resolves.toEqual([3, 1, 2]);
    });

    rerender({ list: tabs(3, 1, 2) });

    expect(result.current.selectedTabId).toBe(3);
    expect(result.current.selectedIndex).toBe(0);

    unregister();
  });
});
