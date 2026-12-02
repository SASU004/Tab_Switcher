import type { ThemeName } from './theme';

/**
 * Storage-backed settings. `selectedThemeName: null` means "use the default
 * theme", which keeps upgraded installs working without a migration.
 */
export interface Settings {
  selectedThemeName: ThemeName | null;
  reduceMotion: boolean;
  onboardingCompleted: boolean;
}

export type SettingsPatch = Partial<Settings>;
