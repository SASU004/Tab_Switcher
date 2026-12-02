import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeStub } from '@/test/chromeStub';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  getLocalValue,
  getSessionValue,
  getSettings,
  parseSettings,
  removeLocalValue,
  removeSessionValue,
  saveSettings,
  setLocalValue,
  setSessionValue,
  updateSettings,
} from './storage';

let stub: ReturnType<typeof installChromeStub>;

beforeEach(() => {
  stub = installChromeStub();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseSettings', () => {
  it('returns defaults for missing or malformed input', () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('nope')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ reduceMotion: 'yes', onboardingCompleted: 1 })).toEqual(
      DEFAULT_SETTINGS,
    );
  });

  it('trims valid theme names and rejects blank ones', () => {
    expect(parseSettings({ selectedThemeName: '  aero-glass  ' })).toEqual({
      ...DEFAULT_SETTINGS,
      selectedThemeName: 'aero-glass',
    });
    expect(parseSettings({ selectedThemeName: '   ' })).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ selectedThemeName: 42 })).toEqual(DEFAULT_SETTINGS);
  });

  it('rejects theme names that are not in the registry', () => {
    expect(parseSettings({ selectedThemeName: 'unknown-theme' })).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ selectedThemeName: 'windows-fluent' }).selectedThemeName).toBe(
      'windows-fluent',
    );
  });

  it('keeps valid booleans', () => {
    expect(parseSettings({ reduceMotion: true, onboardingCompleted: true })).toEqual({
      selectedThemeName: null,
      reduceMotion: true,
      onboardingCompleted: true,
    });
  });
});

describe('settings storage', () => {
  it('returns defaults when nothing has been stored', async () => {
    await expect(getSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it('normalizes settings before persisting them', async () => {
    const saved = await saveSettings({
      selectedThemeName: 'midnight',
      reduceMotion: true,
      onboardingCompleted: false,
    });

    expect(saved.selectedThemeName).toBe('midnight');
    expect(stub.local.data.get(SETTINGS_STORAGE_KEY)).toEqual(saved);
    await expect(getSettings()).resolves.toEqual(saved);
  });

  it('merges patches onto the stored settings', async () => {
    await saveSettings({
      selectedThemeName: 'minimal',
      reduceMotion: false,
      onboardingCompleted: false,
    });

    const updated = await updateSettings({ onboardingCompleted: true });

    expect(updated).toEqual({
      selectedThemeName: 'minimal',
      reduceMotion: false,
      onboardingCompleted: true,
    });
    await expect(getSettings()).resolves.toEqual(updated);
  });

  it('sanitizes corrupt stored values on read', async () => {
    stub.local.data.set(SETTINGS_STORAGE_KEY, { selectedThemeName: 7, reduceMotion: 'yes' });

    await expect(getSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });
});

describe('raw storage helpers', () => {
  it('round-trips local values and falls back when absent', async () => {
    await expect(getLocalValue('missing', 'fallback')).resolves.toBe('fallback');

    await setLocalValue('pref', { enabled: true });
    await expect(getLocalValue('pref', null)).resolves.toEqual({ enabled: true });

    await removeLocalValue('pref');
    await expect(getLocalValue('pref', null)).resolves.toBeNull();
  });

  it('round-trips session values and returns null when absent', async () => {
    await expect(getSessionValue<string>('thumbnail:1')).resolves.toBeNull();

    await setSessionValue('thumbnail:1', 'data:image/png;base64,abc');
    await expect(getSessionValue<string>('thumbnail:1')).resolves.toBe(
      'data:image/png;base64,abc',
    );

    await removeSessionValue('thumbnail:1');
    await expect(getSessionValue<string>('thumbnail:1')).resolves.toBeNull();
  });
});
