import { DEFAULT_THEME_NAME, isThemeName, type ThemeName } from '@/types/theme';

export { DEFAULT_THEME_NAME, isThemeName };
export type { ThemeName };

/**
 * Shared shape every theme implements (REBUILD_PLAN.md, Section G). Values are
 * translated to CSS custom properties by `themeContext.ts`; components never
 * branch on a theme name.
 */
export interface BaseTheme {
  name: ThemeName;
  // Background
  surfaceColor: string;
  surfaceOpacity: number;
  surfaceGradient?: string;
  // Blur
  blurStrength: number;
  // Borders
  borderColor: string;
  borderRadius: number;
  // Shadows
  shadowColor: string;
  shadowOpacity: number;
  shadowOffset: [number, number];
  // Accents
  accentColor: string;
  accentHoverColor: string;
  // Text
  primaryTextColor: string;
  secondaryTextColor: string;
  // Selection
  selectionBackground: string;
  selectionTextColor: string;
  // Animation
  animationDuration: number;
  animationEasing: string;
}

export const DEFAULT_THEME: BaseTheme = {
  name: DEFAULT_THEME_NAME,
  surfaceColor: '#1f2937',
  surfaceOpacity: 0.88,
  blurStrength: 12,
  borderColor: 'rgba(255, 255, 255, 0.15)',
  borderRadius: 10,
  shadowColor: '#000000',
  shadowOpacity: 0.35,
  shadowOffset: [0, 10],
  accentColor: '#00a8e8',
  accentHoverColor: '#33bdf0',
  primaryTextColor: '#f8fafc',
  secondaryTextColor: '#cbd5e1',
  selectionBackground: 'rgba(0, 168, 232, 0.25)',
  selectionTextColor: '#f8fafc',
  animationDuration: 250,
  animationEasing: 'ease-out',
};

/** Converts a hex color and opacity into an `rgb()`/`rgba()` value. */
export function toRgba(color: string, opacity = 1): string {
  const alpha = Math.min(1, Math.max(0, opacity));
  const match = /^#([0-9a-f]{3,8})$/i.exec(color.trim());

  if (match) {
    const raw = match[1] ?? '';
    const expanded =
      raw.length === 3 || raw.length === 4
        ? raw
            .slice(0, 3)
            .split('')
            .map((part) => `${part}${part}`)
            .join('')
        : raw.slice(0, 6);

    if (expanded.length === 6) {
      const value = Number.parseInt(expanded, 16);
      const red = (value >> 16) & 0xff;
      const green = (value >> 8) & 0xff;
      const blue = value & 0xff;

      return alpha >= 1 ? `rgb(${red}, ${green}, ${blue})` : `rgba(${red}, ${green}, ${blue}, ${alpha})`;
    }
  }

  if (alpha >= 1) {
    return color;
  }

  return `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
}

/** Drop shadow built from the theme's offset, color and opacity. */
export function themeShadow(theme: BaseTheme): string {
  const [x, y] = theme.shadowOffset;
  return `${x}px ${y}px 28px ${toRgba(theme.shadowColor, theme.shadowOpacity)}`;
}

/** CSS custom properties consumed by Tailwind tokens and theme components. */
export function themeToCssVariables(theme: BaseTheme): Record<`--${string}`, string> {
  const surface = toRgba(theme.surfaceColor, theme.surfaceOpacity);
  const solidSurface = toRgba(theme.surfaceColor, 1);
  const radius = theme.borderRadius;

  return {
    '--theme-surface': surface,
    // Opaque fallback used when `backdrop-filter` is unavailable.
    '--theme-surface-solid': solidSurface,
    '--theme-surface-gradient': theme.surfaceGradient ?? 'none',
    '--theme-blur': `${theme.blurStrength}px`,
    '--theme-border': theme.borderColor,
    '--theme-radius': `${radius}px`,
    '--theme-shadow': themeShadow(theme),
    '--theme-accent': theme.accentColor,
    '--theme-accent-hover': theme.accentHoverColor,
    '--theme-text-primary': theme.primaryTextColor,
    '--theme-text-secondary': theme.secondaryTextColor,
    '--theme-selection-bg': theme.selectionBackground,
    '--theme-selection-text': theme.selectionTextColor,
    '--theme-animation-duration': `${theme.animationDuration}ms`,
    '--theme-animation-easing': theme.animationEasing,

    // Re-map the existing shadcn/Tailwind tokens so current components pick up
    // the active theme without per-theme class names.
    '--background': surface,
    '--foreground': theme.primaryTextColor,
    '--card': surface,
    '--card-foreground': theme.primaryTextColor,
    '--popover': surface,
    '--popover-foreground': theme.primaryTextColor,
    '--accent': theme.selectionBackground,
    '--accent-foreground': theme.selectionTextColor,
    '--primary': theme.accentColor,
    '--primary-foreground': theme.primaryTextColor,
    '--border': theme.borderColor,
    '--input': theme.borderColor,
    '--ring': theme.accentColor,
    '--muted-foreground': theme.secondaryTextColor,
    '--radius': `${radius}px`,
    '--radius-sm': `${Math.max(0, radius - 4)}px`,
    '--radius-md': `${Math.max(0, radius - 2)}px`,
    '--radius-lg': `${radius}px`,
    '--radius-xl': `${radius + 4}px`,
  };
}

/** Applies the theme variables to the provider's wrapper element. */
export function applyThemeVariables(element: HTMLElement, theme: BaseTheme): void {
  for (const [property, value] of Object.entries(themeToCssVariables(theme))) {
    element.style.setProperty(property, value);
  }

  element.dataset.theme = theme.name;
}
