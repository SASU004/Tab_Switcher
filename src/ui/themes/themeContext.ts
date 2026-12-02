import { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_THEME_NAME, type BaseTheme, type ThemeName } from './baseTheme';
import { getTheme } from './index';

export interface ThemeContextValue {
  theme: BaseTheme;
  themeName: ThemeName;
  reduceMotion: boolean;
  /** False when the user asked for reduced motion; gates Framer Motion props. */
  animationsEnabled: boolean;
}

export interface ThemeProviderProps {
  themeName?: string | null;
  reduceMotion?: boolean;
  className?: string;
  children?: ReactNode;
}

export const DEFAULT_THEME_CONTEXT: ThemeContextValue = {
  theme: getTheme(DEFAULT_THEME_NAME),
  themeName: DEFAULT_THEME_NAME,
  reduceMotion: false,
  animationsEnabled: true,
};

export const ThemeContext = createContext<ThemeContextValue>(DEFAULT_THEME_CONTEXT);

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export type MotionEasing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';

export interface ThemeMotion {
  duration: number;
  ease: MotionEasing;
}

/** Maps the CSS easing stored in a theme onto a Framer Motion easing. */
export function mapEasingToMotion(easing: string): MotionEasing {
  switch (easing.trim().toLowerCase()) {
    case 'linear':
      return 'linear';
    case 'ease-in':
      return 'easeIn';
    case 'ease-in-out':
      return 'easeInOut';
    default:
      return 'easeOut';
  }
}

/** A zero-duration transition when animations are disabled. */
export function getThemeMotion(theme: BaseTheme, animationsEnabled: boolean): ThemeMotion {
  if (!animationsEnabled) {
    return { duration: 0, ease: 'linear' };
  }

  return {
    duration: theme.animationDuration / 1000,
    ease: mapEasingToMotion(theme.animationEasing),
  };
}
