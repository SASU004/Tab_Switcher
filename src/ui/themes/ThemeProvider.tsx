import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  applyThemeVariables,
  DEFAULT_THEME_NAME,
  isThemeName,
  type ThemeName,
} from './baseTheme';
import { getTheme } from './index';
import {
  ThemeContext,
  type ThemeContextValue,
  type ThemeProviderProps,
} from './themeContext';

/**
 * Applies the selected theme's CSS variables to a wrapper element so the
 * options page and the shadow-rooted overlay get the same token values.
 */
export function ThemeProvider({
  themeName,
  reduceMotion = false,
  className,
  children,
}: ThemeProviderProps) {
  const resolvedName: ThemeName = isThemeName(themeName) ? themeName : DEFAULT_THEME_NAME;
  const theme = getTheme(resolvedName);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (wrapperRef.current) {
      applyThemeVariables(wrapperRef.current, theme);
    }
  }, [theme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      themeName: resolvedName,
      reduceMotion,
      animationsEnabled: !reduceMotion,
    }),
    [theme, resolvedName, reduceMotion],
  );

  return (
    <div ref={wrapperRef} className={className}>
      <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
    </div>
  );
}
