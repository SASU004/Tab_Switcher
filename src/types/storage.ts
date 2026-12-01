/**
 * Storage-backed settings. Phase 1 covers only the preferences required to
 * persist onboarding and the reduce-motion flag; theme/preference fields are
 * added by later phases without changing the storage keys.
 */
export interface Settings {
  selectedThemeName: string | null;
  reduceMotion: boolean;
  onboardingCompleted: boolean;
}

export type SettingsPatch = Partial<Settings>;
