import { aeroGlassTheme } from './aeroGlassTheme';
import { DEFAULT_THEME, type BaseTheme, type ThemeName } from './baseTheme';
import { macosFrostTheme } from './macosFrostTheme';
import { midnightTheme } from './midnightTheme';
import { minimalTheme } from './minimalTheme';
import { windowsFluentTheme } from './windowsFluentTheme';

/** Registry order is the order shown in settings. */
export const THEMES: readonly BaseTheme[] = [
  aeroGlassTheme,
  windowsFluentTheme,
  macosFrostTheme,
  midnightTheme,
  minimalTheme,
];

export const THEME_LABELS: Readonly<Record<ThemeName, string>> = {
  'aero-glass': 'Aero Glass',
  'windows-fluent': 'Windows Fluent',
  'macos-frost': 'macOS Frost',
  midnight: 'Midnight',
  minimal: 'Minimal',
};

const THEMES_BY_NAME = new Map<ThemeName, BaseTheme>(
  THEMES.map((theme) => [theme.name, theme]),
);

/** Unknown or missing names resolve to the default rather than throwing. */
export function getTheme(name: string | null | undefined): BaseTheme {
  if (name === null || name === undefined) {
    return DEFAULT_THEME;
  }

  return THEMES_BY_NAME.get(name as ThemeName) ?? DEFAULT_THEME;
}
