import { describe, expect, it } from 'vitest';
import { THEME_IDS } from '@/types/theme';
import {
  DEFAULT_THEME,
  applyThemeVariables,
  themeShadow,
  themeToCssVariables,
  toRgba,
  type BaseTheme,
} from './baseTheme';
import { getTheme, THEME_LABELS, THEMES } from './index';

const REQUIRED_FIELDS: Array<keyof BaseTheme> = [
  'name',
  'surfaceColor',
  'surfaceOpacity',
  'blurStrength',
  'borderColor',
  'borderRadius',
  'shadowColor',
  'shadowOpacity',
  'shadowOffset',
  'accentColor',
  'accentHoverColor',
  'primaryTextColor',
  'secondaryTextColor',
  'selectionBackground',
  'selectionTextColor',
  'animationDuration',
  'animationEasing',
];

describe('theme registry', () => {
  it('defines all five themes once with distinct names', () => {
    expect(THEMES).toHaveLength(5);
    expect(new Set(THEMES.map((theme) => theme.name))).toEqual(new Set(THEME_IDS));
    expect(new Set(THEMES.map((theme) => theme.name)).size).toBe(THEMES.length);
  });

  it('gives every theme a complete, usable definition and label', () => {
    for (const theme of THEMES) {
      for (const field of REQUIRED_FIELDS) {
        expect(theme[field], `${theme.name}.${field}`).toBeDefined();
      }

      expect(theme.surfaceOpacity).toBeGreaterThanOrEqual(0);
      expect(theme.surfaceOpacity).toBeLessThanOrEqual(1);
      expect(theme.shadowOpacity).toBeGreaterThanOrEqual(0);
      expect(theme.shadowOpacity).toBeLessThanOrEqual(1);
      expect(theme.blurStrength).toBeGreaterThanOrEqual(0);
      expect(theme.borderRadius).toBeGreaterThan(0);
      expect(theme.animationDuration).toBeGreaterThan(0);
      expect(THEME_LABELS[theme.name]).not.toBe('');
    }
  });

  it('keeps a distinct visual identity per theme', () => {
    const signatures = THEMES.map((theme) =>
      [
        theme.surfaceColor,
        theme.surfaceOpacity,
        theme.blurStrength,
        theme.borderRadius,
        theme.accentColor,
        theme.selectionBackground,
        theme.animationDuration,
      ].join('|'),
    );

    expect(new Set(signatures).size).toBe(THEMES.length);
  });

  it('resolves unknown or missing names to the default theme', () => {
    expect(getTheme(null)).toBe(DEFAULT_THEME);
    expect(getTheme(undefined)).toBe(DEFAULT_THEME);
    expect(getTheme('does-not-exist')).toBe(DEFAULT_THEME);
    expect(getTheme('midnight').name).toBe('midnight');
  });
});

describe('color helpers', () => {
  it('converts hex colors to rgba with a clamped opacity', () => {
    expect(toRgba('#ffffff', 0.3)).toBe('rgba(255, 255, 255, 0.3)');
    expect(toRgba('#000', 1)).toBe('rgb(0, 0, 0)');
    expect(toRgba('#00ffc6', 2)).toBe('rgb(0, 255, 198)');
    expect(toRgba('#000000', -1)).toBe('rgba(0, 0, 0, 0)');
  });

  it('passes through non-hex colors and uses color-mix for alpha', () => {
    expect(toRgba('rgba(1, 2, 3, 0.5)', 1)).toBe('rgba(1, 2, 3, 0.5)');
    expect(toRgba('rgb(1, 2, 3)', 0.5)).toBe(
      'color-mix(in srgb, rgb(1, 2, 3) 50%, transparent)',
    );
  });

  it('builds the shadow from the theme offset, color and opacity', () => {
    expect(themeShadow(DEFAULT_THEME)).toBe('0px 10px 28px rgba(0, 0, 0, 0.35)');
  });
});

describe('themeToCssVariables', () => {
  it('maps the theme onto both theme and shadcn tokens', () => {
    const variables = themeToCssVariables(DEFAULT_THEME);

    expect(variables['--theme-surface']).toBe('rgba(31, 41, 55, 0.88)');
    expect(variables['--theme-surface-solid']).toBe('rgb(31, 41, 55)');
    expect(variables['--theme-blur']).toBe('12px');
    expect(variables['--theme-accent']).toBe('#00a8e8');
    expect(variables['--theme-animation-duration']).toBe('250ms');
    expect(variables['--popover']).toBe('rgba(31, 41, 55, 0.88)');
    expect(variables['--accent']).toBe('rgba(0, 168, 232, 0.25)');
    expect(variables['--accent-foreground']).toBe('#f8fafc');
    expect(variables['--ring']).toBe('#00a8e8');
    expect(variables['--radius']).toBe('10px');
    expect(variables['--radius-xl']).toBe('14px');
  });

  it('applies the variables and theme marker to an element', () => {
    const element = document.createElement('div');

    applyThemeVariables(element, getTheme('midnight'));

    expect(element.dataset.theme).toBe('midnight');
    expect(element.style.getPropertyValue('--theme-accent')).toBe('#00ffc6');
    expect(element.style.getPropertyValue('--theme-selection-bg')).toBe(
      'rgba(0, 255, 198, 0.4)',
    );
  });
});
