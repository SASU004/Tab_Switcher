import type { BaseTheme } from './baseTheme';

/** macOS Ventura+: light frosted glass with an Apple-blue selection. */
export const macosFrostTheme: BaseTheme = {
  name: 'macos-frost',
  surfaceColor: '#f5f5f7',
  surfaceOpacity: 0.55,
  surfaceGradient: 'linear-gradient(170deg, rgba(255, 255, 255, 0.55), rgba(226, 232, 240, 0.25))',
  blurStrength: 25,
  borderColor: 'rgba(0, 0, 0, 0.1)',
  borderRadius: 16,
  shadowColor: '#0f172a',
  shadowOpacity: 0.18,
  shadowOffset: [0, 14],
  accentColor: '#3b82f6',
  accentHoverColor: '#2563eb',
  primaryTextColor: '#1f2937',
  secondaryTextColor: '#6b7280',
  selectionBackground: 'rgba(59, 130, 246, 0.35)',
  selectionTextColor: '#0b1220',
  animationDuration: 350,
  animationEasing: 'ease-in-out',
};
