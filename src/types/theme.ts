/**
 * Stable theme identifiers. These strings are persisted in
 * `chrome.storage.local` (see REBUILD_PLAN.md, Section G), so they must not
 * change without a migration.
 */
export const THEME_IDS = [
  'aero-glass',
  'windows-fluent',
  'macos-frost',
  'midnight',
  'minimal',
] as const;

export type ThemeName = (typeof THEME_IDS)[number];

/** Fluent is the closest match to the extension's Windows-inspired default. */
export const DEFAULT_THEME_NAME: ThemeName = 'windows-fluent';

export function isThemeName(value: unknown): value is ThemeName {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}
