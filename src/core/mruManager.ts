import type { MruOrder, TabId } from '@/types/mru';
import { MRU_STORAGE_KEY, getLocalValue, setLocalValue } from './storage';

/** Configurable cap from REBUILD_PLAN.md, Section E ("configurable max, e.g., 50"). */
export const MAX_MRU_ENTRIES = 50;

function isTabId(value: unknown): value is TabId {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function clamp(order: MruOrder, maxEntries: number): TabId[] {
  return order.slice(0, Math.max(0, maxEntries));
}

/**
 * Validates a persisted or message-supplied MRU array: tab IDs only, no
 * duplicates, at most `maxEntries` entries.
 */
export function sanitizeMruOrder(raw: unknown, maxEntries = MAX_MRU_ENTRIES): TabId[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const seen = new Set<TabId>();
  const order: TabId[] = [];

  for (const value of raw) {
    if (!isTabId(value) || seen.has(value)) {
      continue;
    }

    seen.add(value);
    order.push(value);

    if (order.length >= maxEntries) {
      break;
    }
  }

  return order;
}

/** Moves an existing tab to index 0, or inserts it there. */
export function moveToFront(
  order: MruOrder,
  tabId: TabId,
  maxEntries = MAX_MRU_ENTRIES,
): TabId[] {
  return clamp([tabId, ...order.filter((id) => id !== tabId)], maxEntries);
}

/**
 * Appends a new tab to the end, removing any stale duplicate entry first.
 * At capacity, eviction always drops the least-recently-used entry (the last
 * element), never the front of the order.
 */
export function appendToEnd(
  order: MruOrder,
  tabId: TabId,
  maxEntries = MAX_MRU_ENTRIES,
): TabId[] {
  return clamp([...order.filter((id) => id !== tabId), tabId], maxEntries);
}

export function removeTab(order: MruOrder, tabId: TabId): TabId[] {
  return order.filter((id) => id !== tabId);
}

/**
 * Drops stale tab IDs while preserving the stored order, then appends live
 * tabs that were not tracked yet (for example a tab created while the service
 * worker was suspended).
 */
export function reconcileOrder(
  order: MruOrder,
  liveTabIds: readonly TabId[],
  maxEntries = MAX_MRU_ENTRIES,
): TabId[] {
  const live = new Set(liveTabIds);
  const reconciled = order.filter((id) => live.has(id));
  const seen = new Set(reconciled);

  for (const id of liveTabIds) {
    if (!seen.has(id)) {
      seen.add(id);
      reconciled.push(id);
    }
  }

  return clamp(reconciled, maxEntries);
}

/**
 * Session-start reconstruction: discard stale IDs from a previous browser
 * session and seed the order from the live tabs Chrome returns.
 */
export function reconstructOrder(
  liveTabIds: readonly TabId[],
  maxEntries = MAX_MRU_ENTRIES,
): TabId[] {
  return sanitizeMruOrder(liveTabIds, maxEntries);
}

export async function loadMruOrder(): Promise<TabId[]> {
  const raw = await getLocalValue<unknown>(MRU_STORAGE_KEY, []);
  return sanitizeMruOrder(raw);
}

export async function persistMruOrder(order: MruOrder): Promise<TabId[]> {
  const normalized = sanitizeMruOrder(order);
  await setLocalValue(MRU_STORAGE_KEY, normalized);
  return normalized;
}
