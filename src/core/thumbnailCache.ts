import type { TabId } from '@/types/mru';
import { getBrowser } from './browserAdapter';
import {
  getSessionValues,
  removeSessionValues,
  setSessionValue,
} from './storage';

/** Session cache entry key from REBUILD_PLAN.md, Section H. */
export const THUMBNAIL_KEY_PREFIX = 'thumbnail:';

/** Session-scoped recency list (oldest first) used for LRU eviction. */
export const THUMBNAIL_LRU_KEY = `${THUMBNAIL_KEY_PREFIX}lru`;

export const MAX_THUMBNAIL_ENTRIES = 100;

/** Stay below the ~10MB `chrome.storage.session` quota. */
export const THUMBNAIL_QUOTA_BYTES = 8 * 1024 * 1024;

/** Log a diagnostic once the cache approaches the quota. */
export const THUMBNAIL_QUOTA_WARN_RATIO = 0.8;

export interface ThumbnailCacheLimits {
  maxEntries: number;
  quotaBytes: number;
}

const DEFAULT_LIMITS: ThumbnailCacheLimits = {
  maxEntries: MAX_THUMBNAIL_ENTRIES,
  quotaBytes: THUMBNAIL_QUOTA_BYTES,
};

const LRU_SANITIZE_LIMIT = 1000;

let queue: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function thumbnailStorageKey(tabId: TabId): string {
  return `${THUMBNAIL_KEY_PREFIX}${tabId}`;
}

export function isThumbnailDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:image/');
}

function sanitizeTabIds(raw: unknown): TabId[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const seen = new Set<TabId>();
  const ids: TabId[] = [];

  for (const value of raw) {
    if (typeof value === 'number' && Number.isInteger(value) && value > 0 && !seen.has(value)) {
      seen.add(value);
      ids.push(value);

      if (ids.length >= LRU_SANITIZE_LIMIT) {
        break;
      }
    }
  }

  return ids;
}

async function readLru(): Promise<TabId[]> {
  const stored = await getSessionValues<unknown>([THUMBNAIL_LRU_KEY]);
  return sanitizeTabIds(stored[THUMBNAIL_LRU_KEY]);
}

async function writeLru(ids: readonly TabId[]): Promise<void> {
  await setSessionValue(THUMBNAIL_LRU_KEY, [...ids]);
}

function moveToEnd(ids: readonly TabId[], tabId: TabId): TabId[] {
  return [...ids.filter((id) => id !== tabId), tabId];
}

/**
 * Records a capture in the session cache and trims the cache to its entry and
 * byte limits, evicting least-recently-used thumbnails first.
 */
async function cacheAndTrim(
  tabId: TabId,
  dataUrl: string,
  limits: ThumbnailCacheLimits,
): Promise<void> {
  const api = getBrowser();
  const key = thumbnailStorageKey(tabId);

  try {
    await api.storage.session.set({ [key]: dataUrl });
  } catch (error) {
    console.warn('[tab-switcher] failed to cache thumbnail', error);
    return;
  }

  const lru = moveToEnd(await readLru(), tabId);
  const keys = lru.map(thumbnailStorageKey);
  const stored = await getSessionValues<unknown>(keys);
  const sizes = new Map<TabId, number>();

  for (const id of lru) {
    const value = stored[thumbnailStorageKey(id)];
    sizes.set(id, typeof value === 'string' ? value.length : 0);
  }

  let bytes = [...sizes.values()].reduce((total, size) => total + size, 0);
  const evicted: string[] = [];

  while (lru.length > 0 && (lru.length > limits.maxEntries || bytes > limits.quotaBytes)) {
    const victim = lru.shift();
    if (victim === undefined) {
      break;
    }

    bytes -= sizes.get(victim) ?? 0;
    evicted.push(thumbnailStorageKey(victim));
  }

  if (evicted.length > 0) {
    await removeSessionValues(evicted);
  }

  await writeLru(lru);

  if (bytes > limits.quotaBytes * THUMBNAIL_QUOTA_WARN_RATIO) {
    console.warn(
      `[tab-switcher] thumbnail cache is near its quota (${bytes}/${limits.quotaBytes} bytes)`,
    );
  }
}

export async function cacheThumbnail(
  tabId: TabId,
  dataUrl: string,
  limits: ThumbnailCacheLimits = DEFAULT_LIMITS,
): Promise<void> {
  if (!isThumbnailDataUrl(dataUrl)) {
    return;
  }

  await serialize(() => cacheAndTrim(tabId, dataUrl, limits));
}

/** Reads a cached thumbnail and marks it as recently used. */
export async function getThumbnail(tabId: TabId): Promise<string | null> {
  return serialize(async () => {
    const key = thumbnailStorageKey(tabId);
    const stored = await getSessionValues<unknown>([key]);
    const value = stored[key];

    if (!isThumbnailDataUrl(value)) {
      return null;
    }

    await writeLru(moveToEnd(await readLru(), tabId));
    return value;
  });
}

/**
 * Batch read for switcher data. `tabIds` is expected in MRU order; the LRU
 * list is touched in reverse so the first entry remains the most recent.
 */
export async function getThumbnails(tabIds: readonly TabId[]): Promise<Record<TabId, string>> {
  return serialize(async () => {
    const keys = tabIds.map(thumbnailStorageKey);
    const stored = await getSessionValues<unknown>(keys);
    const result: Record<TabId, string> = {};

    for (const tabId of tabIds) {
      const value = stored[thumbnailStorageKey(tabId)];
      if (isThumbnailDataUrl(value)) {
        result[tabId] = value;
      }
    }

    const lru = await readLru();
    let next = lru;
    for (let index = tabIds.length - 1; index >= 0; index -= 1) {
      const tabId = tabIds[index];
      if (tabId !== undefined && result[tabId] !== undefined) {
        next = moveToEnd(next, tabId);
      }
    }

    if (next !== lru) {
      await writeLru(next);
    }

    return result;
  });
}

export async function removeThumbnail(tabId: TabId): Promise<void> {
  await serialize(async () => {
    await removeSessionValues([thumbnailStorageKey(tabId)]);

    const lru = await readLru();
    if (lru.includes(tabId)) {
      await writeLru(lru.filter((id) => id !== tabId));
    }
  });
}
