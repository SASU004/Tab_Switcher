import type { Settings, SettingsPatch } from '@/types/storage';
import { isThemeName } from '@/types/theme';
import { getBrowser } from './browserAdapter';
import { isRecord } from './guards';

/** Single key holding the persisted settings record in `chrome.storage.local`. */
export const SETTINGS_STORAGE_KEY = 'settings';

/** Single key holding the persisted MRU tab-ID array in `chrome.storage.local`. */
export const MRU_STORAGE_KEY = 'mruOrder';

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  selectedThemeName: null,
  reduceMotion: false,
  onboardingCompleted: false,
};

/**
 * Validates and normalizes a stored settings record. Unknown or malformed
 * values fall back to defaults so invalid data can never reach the UI
 * (REBUILD_PLAN.md, Section L: "Sanitized inputs").
 */
export function parseSettings(raw: unknown): Settings {
  const source = isRecord(raw) ? raw : {};
  const themeName =
    typeof source.selectedThemeName === 'string' ? source.selectedThemeName.trim() : '';

  return {
    selectedThemeName: isThemeName(themeName) ? themeName : null,
    reduceMotion:
      typeof source.reduceMotion === 'boolean' ? source.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
    onboardingCompleted:
      typeof source.onboardingCompleted === 'boolean'
        ? source.onboardingCompleted
        : DEFAULT_SETTINGS.onboardingCompleted,
  };
}

export async function getSettings(): Promise<Settings> {
  const stored = await getBrowser().storage.local.get(SETTINGS_STORAGE_KEY);
  return parseSettings(stored[SETTINGS_STORAGE_KEY]);
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  const normalized = parseSettings(settings);
  await getBrowser().storage.local.set({ [SETTINGS_STORAGE_KEY]: normalized });
  return normalized;
}

export async function updateSettings(patch: SettingsPatch): Promise<Settings> {
  const current = await getSettings();
  return saveSettings({ ...current, ...patch });
}

export async function getLocalValue<T>(key: string, fallback: T): Promise<T> {
  const stored = await getBrowser().storage.local.get(key);
  const value = stored[key] as T | undefined;
  return value === undefined ? fallback : value;
}

export async function setLocalValue<T>(key: string, value: T): Promise<void> {
  await getBrowser().storage.local.set({ [key]: value });
}

export async function removeLocalValue(key: string): Promise<void> {
  await getBrowser().storage.local.remove(key);
}

export async function getSessionValue<T>(key: string): Promise<T | null> {
  const stored = await getBrowser().storage.session.get(key);
  return (stored[key] as T | undefined) ?? null;
}

export async function setSessionValue<T>(key: string, value: T): Promise<void> {
  await getBrowser().storage.session.set({ [key]: value });
}

export async function removeSessionValue(key: string): Promise<void> {
  await getBrowser().storage.session.remove(key);
}

/** Batch read used by the session-scoped thumbnail cache. */
export async function getSessionValues<T>(keys: readonly string[]): Promise<Record<string, T>> {
  if (keys.length === 0) {
    return {};
  }

  const stored = await getBrowser().storage.session.get([...keys]);
  return stored as Record<string, T>;
}

/** Batch delete used by thumbnail eviction. */
export async function removeSessionValues(keys: readonly string[]): Promise<void> {
  if (keys.length === 0) {
    return;
  }

  await getBrowser().storage.session.remove([...keys]);
}
