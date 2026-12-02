import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from './ThemeProvider';
import { getThemeMotion, mapEasingToMotion, useTheme } from './themeContext';
import { DEFAULT_THEME } from './baseTheme';
import { midnightTheme } from './midnightTheme';

afterEach(() => {
  vi.unstubAllGlobals();
});

function ThemeProbe() {
  const { themeName, reduceMotion, animationsEnabled, theme } = useTheme();

  return (
    <p data-testid="probe">
      {themeName}|{String(reduceMotion)}|{String(animationsEnabled)}|{theme.accentColor}
    </p>
  );
}

describe('ThemeProvider', () => {
  it('applies the selected theme variables and marker to its wrapper', () => {
    const { container } = render(
      <ThemeProvider themeName="midnight" className="wrapper">
        <span>content</span>
      </ThemeProvider>,
    );

    const wrapper = container.firstElementChild as HTMLElement;

    expect(wrapper).toHaveClass('wrapper');
    expect(wrapper.dataset.theme).toBe('midnight');
    expect(wrapper.style.getPropertyValue('--theme-accent')).toBe('#00ffc6');
    expect(wrapper.style.getPropertyValue('--popover')).toBe('rgba(10, 10, 15, 0.94)');
  });

  it('exposes theme state through useTheme', () => {
    render(
      <ThemeProvider themeName="midnight">
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('probe')).toHaveTextContent('midnight|false|true|#00ffc6');
  });

  it('resolves an unknown stored theme to the default', () => {
    render(
      <ThemeProvider themeName="not-a-theme">
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('probe')).toHaveTextContent('windows-fluent|false|true');
    expect(DEFAULT_THEME.name).toBe('windows-fluent');
  });

  it('disables animations when reduce motion is enabled', () => {
    render(
      <ThemeProvider themeName="midnight" reduceMotion>
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('probe')).toHaveTextContent('midnight|true|false');
  });

  it('honors the operating system reduced-motion preference', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );

    render(
      <ThemeProvider themeName="midnight">
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('probe')).toHaveTextContent('midnight|false|false');
  });
});

describe('theme motion', () => {
  it('maps CSS easings onto Framer Motion easings', () => {
    expect(mapEasingToMotion('linear')).toBe('linear');
    expect(mapEasingToMotion('ease-in')).toBe('easeIn');
    expect(mapEasingToMotion('ease-in-out')).toBe('easeInOut');
    expect(mapEasingToMotion('ease-out')).toBe('easeOut');
    expect(mapEasingToMotion('cubic-bezier(0.1, 0.2, 0.3, 1)')).toBe('easeOut');
  });

  it('uses the theme duration and zeroes it when motion is reduced', () => {
    expect(getThemeMotion(midnightTheme, true)).toEqual({
      duration: midnightTheme.animationDuration / 1000,
      ease: 'easeOut',
    });
    expect(getThemeMotion(midnightTheme, false)).toEqual({ duration: 0, ease: 'linear' });
  });
});
