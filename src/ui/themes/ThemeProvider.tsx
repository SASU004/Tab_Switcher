import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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

/** The OS-level motion preference, independent of the extension setting. */
function systemPrefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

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
  // Read the OS preference before the first paint, then follow live changes.
  const [systemReduceMotion, setSystemReduceMotion] = useState(systemPrefersReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReduceMotion(query.matches);

    update();
    query.addEventListener('change', update);

    return () => query.removeEventListener('change', update);
  }, []);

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
      animationsEnabled: !reduceMotion && !systemReduceMotion,
    }),
    [theme, resolvedName, reduceMotion, systemReduceMotion],
  );

  return (
    <div ref={wrapperRef} className={className}>
      <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
    </div>
  );
}
