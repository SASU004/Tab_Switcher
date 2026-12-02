import type { BaseTheme } from './baseTheme';

/** Windows Aero: highly translucent white-blue glass with sky-blue accents. */
export const aeroGlassTheme: BaseTheme = {
  name: 'aero-glass',
  surfaceColor: '#ffffff',
  surfaceOpacity: 0.3,
  surfaceGradient: 'linear-gradient(150deg, rgba(255, 255, 255, 0.45), rgba(190, 226, 255, 0.18))',
  blurStrength: 20,
  borderColor: 'rgba(255, 255, 255, 0.3)',
  borderRadius: 14,
  shadowColor: '#0b2545',
  shadowOpacity: 0.22,
  shadowOffset: [0, 12],
  accentColor: '#87ceeb',
  accentHoverColor: '#5eb8e0',
  primaryTextColor: '#0b1b2b',
  secondaryTextColor: '#48606f',
  selectionBackground: 'rgba(135, 206, 235, 0.3)',
  selectionTextColor: '#0b1b2b',
  animationDuration: 300,
  animationEasing: 'ease-out',
};
