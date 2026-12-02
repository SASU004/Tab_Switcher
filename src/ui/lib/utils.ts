import type { ThumbnailMap } from '@/types/extension';

export const UNTITLED_TAB = 'Untitled tab';

/** Titles are best-effort; an empty title must still render a usable label. */
export function normalizeTitle(title: string): string {
  return title.trim() || UNTITLED_TAB;
}

/** Truncates long titles for display while preserving the label fallback. */
export function truncateTitle(title: string, maxLength = 80): string {
  const normalized = normalizeTitle(title);
  if (maxLength <= 0 || normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

export function getTitleInitial(title: string): string {
  return normalizeTitle(title).charAt(0).toUpperCase();
}

/**
 * Favicons are best-effort: missing, empty, and whitespace-only values move
 * the entry to the title-only fallback (REBUILD_PLAN.md, Section H).
 */
export function getFaviconUrl(favIconUrl: string | null | undefined): string | null {
  const trimmed = typeof favIconUrl === 'string' ? favIconUrl.trim() : '';
  return trimmed === '' ? null : trimmed;
}

export function getThumbnailForTab(
  thumbnails: ThumbnailMap | undefined,
  tabId: number,
): string | null {
  return thumbnails?.[tabId] ?? null;
}
