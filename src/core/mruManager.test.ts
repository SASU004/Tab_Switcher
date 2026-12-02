import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeStub } from '@/test/chromeStub';
import {
  MAX_MRU_ENTRIES,
  appendToEnd,
  loadMruOrder,
  moveToFront,
  persistMruOrder,
  reconcileOrder,
  reconstructOrder,
  removeTab,
  sanitizeMruOrder,
} from './mruManager';
import { MRU_STORAGE_KEY } from './storage';

let stub: ReturnType<typeof installChromeStub>;

beforeEach(() => {
  stub = installChromeStub();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sanitizeMruOrder', () => {
  it('returns an empty order for non-arrays', () => {
    expect(sanitizeMruOrder(undefined)).toEqual([]);
    expect(sanitizeMruOrder(null)).toEqual([]);
    expect(sanitizeMruOrder('1,2,3')).toEqual([]);
    expect(sanitizeMruOrder({ 0: 1 })).toEqual([]);
  });

  it('keeps positive integer tab IDs only', () => {
    expect(sanitizeMruOrder([1, '2', 3.5, -4, 0, Number.NaN, 5])).toEqual([1, 5]);
  });

  it('removes duplicates and respects the cap', () => {
    expect(sanitizeMruOrder([1, 2, 1, 3, 2])).toEqual([1, 2, 3]);
    expect(sanitizeMruOrder([1, 2, 3, 4], 2)).toEqual([1, 2]);
  });
});

describe('MRU ordering operations', () => {
  it('moves an existing tab to the front without duplicating it', () => {
    expect(moveToFront([1, 2, 3], 3)).toEqual([3, 1, 2]);
    expect(moveToFront([1, 2, 3], 1)).toEqual([1, 2, 3]);
  });

  it('inserts an untracked tab at the front', () => {
    expect(moveToFront([1, 2], 9)).toEqual([9, 1, 2]);
  });

  it('evicts the least recently used tab from the end when full', () => {
    expect(moveToFront([1, 2, 3], 4, 3)).toEqual([4, 1, 2]);
    expect(appendToEnd([1, 2, 3], 4, 3)).toEqual([1, 2, 3]);
  });

  it('never evicts the front of the order', () => {
    const order = [1, 2, 3, 4, 5];

    expect(moveToFront(order, 6, 5)).toEqual([6, 1, 2, 3, 4]);
    expect(appendToEnd(order, 6, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(moveToFront([1, 2, 3, 4, 5], 2, 5)).toEqual([2, 1, 3, 4, 5]);
  });

  it('appends new tabs to the end and re-appends duplicates', () => {
    expect(appendToEnd([1, 2], 3)).toEqual([1, 2, 3]);
    expect(appendToEnd([1, 2, 3], 2)).toEqual([1, 3, 2]);
  });

  it('caps the appended order at the least recently used end', () => {
    expect(appendToEnd([1, 2, 3], 4, 3)).toEqual([1, 2, 3]);
    expect(appendToEnd([1, 2, 3], 2, 2)).toEqual([1, 3]);
    expect(appendToEnd([1, 2, 3], 4, 0)).toEqual([]);
  });

  it('removes a tab and compacts the order', () => {
    expect(removeTab([1, 2, 3], 2)).toEqual([1, 3]);
    expect(removeTab([1, 2, 3], 9)).toEqual([1, 2, 3]);
  });
});

describe('reconcileOrder', () => {
  it('drops stale IDs while preserving the stored order', () => {
    expect(reconcileOrder([3, 99, 1], [1, 2, 3])).toEqual([3, 1, 2]);
  });

  it('appends live tabs that were not tracked yet', () => {
    expect(reconcileOrder([2], [1, 2, 3])).toEqual([2, 1, 3]);
  });

  it('deduplicates the live set before appending', () => {
    expect(reconcileOrder([], [1, 1, 2])).toEqual([1, 2]);
  });

  it('respects the cap', () => {
    expect(reconcileOrder([1], [1, 2, 3], 2)).toEqual([1, 2]);
  });
});

describe('reconstructOrder', () => {
  it('seeds the order from live tabs only', () => {
    expect(reconstructOrder([5, 6, 7, 5])).toEqual([5, 6, 7]);
  });

  it('caps the reconstructed order', () => {
    expect(reconstructOrder([1, 2, 3, 4], 2)).toEqual([1, 2]);
  });
});

describe('MRU persistence', () => {
  it('persists a normalized order under the storage key', async () => {
    const saved = await persistMruOrder([3, 3, 1, -2, 2]);

    expect(saved).toEqual([3, 1, 2]);
    expect(stub.local.data.get(MRU_STORAGE_KEY)).toEqual([3, 1, 2]);
    await expect(loadMruOrder()).resolves.toEqual([3, 1, 2]);
  });

  it('sanitizes corrupt stored data on read', async () => {
    stub.local.data.set(MRU_STORAGE_KEY, ['nope', 4, 4, 0]);

    await expect(loadMruOrder()).resolves.toEqual([4]);
  });

  it('returns an empty order when nothing is stored', async () => {
    await expect(loadMruOrder()).resolves.toEqual([]);
    expect(MAX_MRU_ENTRIES).toBe(50);
  });
});
