import type { BaseTheme } from './baseTheme';

/** Midnight: near-black surface with neon cyan glow and fast motion. */
export const midnightTheme: BaseTheme = {
  name: 'midnight',
  surfaceColor: '#0a0a0f',
  surfaceOpacity: 0.94,
  surfaceGradient: 'linear-gradient(155deg, rgba(0, 255, 198, 0.08), transparent 60%)',
  blurStrength: 10,
  borderColor: 'rgba(255, 255, 255, 0.05)',
  borderRadius: 12,
  shadowColor: '#00ffc6',
  shadowOpacity: 0.16,
  shadowOffset: [0, 12],
  accentColor: '#00ffc6',
  accentHoverColor: '#33ffd3',
  primaryTextColor: '#e6fffb',
  secondaryTextColor: '#8aa8a3',
  selectionBackground: 'rgba(0, 255, 198, 0.4)',
  selectionTextColor: '#04110f',
  animationDuration: 200,
  animationEasing: 'ease-out',
};
