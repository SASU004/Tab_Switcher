import type { BaseTheme } from './baseTheme';

/** Minimal: near-opaque light surface, no blur, quiet inline selection. */
export const minimalTheme: BaseTheme = {
  name: 'minimal',
  surfaceColor: '#ffffff',
  surfaceOpacity: 0.97,
  blurStrength: 0,
  borderColor: 'rgba(0, 0, 0, 0.1)',
  borderRadius: 6,
  shadowColor: '#111827',
  shadowOpacity: 0.14,
  shadowOffset: [0, 8],
  accentColor: '#111827',
  accentHoverColor: '#374151',
  primaryTextColor: '#111827',
  secondaryTextColor: '#6b7280',
  selectionBackground: 'rgba(17, 24, 39, 0.08)',
  selectionTextColor: '#111827',
  animationDuration: 150,
  animationEasing: 'ease-out',
};
