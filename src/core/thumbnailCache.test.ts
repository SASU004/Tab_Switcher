import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeStub } from '@/test/chromeStub';
import {
  MAX_THUMBNAIL_ENTRIES,
  THUMBNAIL_LRU_KEY,
  cacheThumbnail,
  getThumbnail,
  getThumbnails,
  isThumbnailDataUrl,
  removeThumbnail,
  thumbnailStorageKey,
} from './thumbnailCache';

const thumb = (char = 'a', length = 40): string =>
  `data:image/jpeg;base64,${char.repeat(length)}`;

let stub: ReturnType<typeof installChromeStub>;

beforeEach(() => {
  stub = installChromeStub();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('thumbnail keys', () => {
  it('uses the documented session key format', () => {
    expect(thumbnailStorageKey(7)).toBe('thumbnail:7');
    expect(THUMBNAIL_LRU_KEY).toBe('thumbnail:lru');
    expect(MAX_THUMBNAIL_ENTRIES).toBe(100);
  });

  it('accepts only image data URLs', () => {
    expect(isThumbnailDataUrl(thumb())).toBe(true);
    expect(isThumbnailDataUrl('')).toBe(false);
    expect(isThumbnailDataUrl('https://example.com/a.png')).toBe(false);
    expect(isThumbnailDataUrl(null)).toBe(false);
  });
});

describe('cacheThumbnail', () => {
  it('stores the data URL in session storage and records recency', async () => {
    const dataUrl = thumb();

    await cacheThumbnail(7, dataUrl);

    expect(stub.session.data.get('thumbnail:7')).toBe(dataUrl);
    expect(stub.session.data.get(THUMBNAIL_LRU_KEY)).toEqual([7]);
    expect(stub.local.data.size).toBe(0);
  });

  it('keeps the recency list newest-last without duplicates', async () => {
    await cacheThumbnail(7, thumb('a'));
    await cacheThumbnail(8, thumb('b'));
    await cacheThumbnail(7, thumb('c'));

    expect(stub.session.data.get(THUMBNAIL_LRU_KEY)).toEqual([8, 7]);
  });

  it('ignores empty and non-image values', async () => {
    await cacheThumbnail(7, '');
    await cacheThumbnail(8, 'https://example.com/a.png');

    expect(stub.session.data.has('thumbnail:7')).toBe(false);
    expect(stub.session.data.has('thumbnail:8')).toBe(false);
  });

  it('survives a storage write failure without throwing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    stub.session.area.set.mockRejectedValueOnce(new Error('quota'));

    await expect(cacheThumbnail(7, thumb())).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalled();
    expect(stub.session.data.has(THUMBNAIL_LRU_KEY)).toBe(false);
  });
});

describe('LRU eviction', () => {
  it('evicts the least recently used entry by count', async () => {
    const limits = { maxEntries: 2, quotaBytes: 1_000_000 };

    await cacheThumbnail(1, thumb('a'), limits);
    await cacheThumbnail(2, thumb('b'), limits);
    await cacheThumbnail(3, thumb('c'), limits);

    expect(stub.session.data.has('thumbnail:1')).toBe(false);
    expect(stub.session.data.has('thumbnail:2')).toBe(true);
    expect(stub.session.data.has('thumbnail:3')).toBe(true);
    expect(stub.session.data.get(THUMBNAIL_LRU_KEY)).toEqual([2, 3]);
  });

  it('evicts by byte footprint', async () => {
    const limits = { maxEntries: 10, quotaBytes: 140 };

    await cacheThumbnail(1, thumb('a', 40), limits);
    await cacheThumbnail(2, thumb('b', 40), limits);
    await cacheThumbnail(3, thumb('c', 40), limits);

    expect(stub.session.data.has('thumbnail:1')).toBe(false);
    expect(stub.session.data.has('thumbnail:2')).toBe(true);
    expect(stub.session.data.has('thumbnail:3')).toBe(true);
  });

  it('logs when the cache approaches the quota', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const limits = { maxEntries: 10, quotaBytes: 100 };

    await cacheThumbnail(1, thumb('a', 70), limits);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('near its quota'));
  });

  it('sanitizes a corrupt recency list', async () => {
    stub.session.data.set(THUMBNAIL_LRU_KEY, ['x', 0, 2, 2]);

    await cacheThumbnail(3, thumb());

    expect(stub.session.data.get(THUMBNAIL_LRU_KEY)).toEqual([2, 3]);
  });
});

describe('reads and invalidation', () => {
  it('reads a thumbnail and marks it as recently used', async () => {
    await cacheThumbnail(7, thumb('a'));
    await cacheThumbnail(8, thumb('b'));

    await expect(getThumbnail(7)).resolves.toBe(thumb('a'));
    expect(stub.session.data.get(THUMBNAIL_LRU_KEY)).toEqual([8, 7]);
  });

  it('returns null for missing or invalid entries', async () => {
    stub.session.data.set('thumbnail:5', 'not-a-thumbnail');

    await expect(getThumbnail(5)).resolves.toBeNull();
    await expect(getThumbnail(6)).resolves.toBeNull();
  });

  it('returns only cached thumbnails for a batch', async () => {
    await cacheThumbnail(1, thumb('a'));
    await cacheThumbnail(2, thumb('b'));
    await cacheThumbnail(3, thumb('c'));

    const result = await getThumbnails([3, 1, 99]);

    expect(result).toEqual({ 3: thumb('c'), 1: thumb('a') });
    expect(stub.session.data.get(THUMBNAIL_LRU_KEY)).toEqual([2, 1, 3]);
  });

  it('removes an entry and compacts the recency list', async () => {
    await cacheThumbnail(7, thumb('a'));
    await cacheThumbnail(8, thumb('b'));

    await removeThumbnail(7);

    expect(stub.session.data.has('thumbnail:7')).toBe(false);
    expect(stub.session.data.get(THUMBNAIL_LRU_KEY)).toEqual([8]);
  });

  it('does not survive a simulated browser restart', async () => {
    await cacheThumbnail(7, thumb());

    stub.session.data.clear();

    await expect(getThumbnail(7)).resolves.toBeNull();
    expect(stub.session.data.has(THUMBNAIL_LRU_KEY)).toBe(false);
  });
});
