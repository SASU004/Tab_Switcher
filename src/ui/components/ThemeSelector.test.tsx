import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { THEME_LABELS, THEMES } from '@/ui/themes';
import { ThemeSelector } from './ThemeSelector';

describe('ThemeSelector', () => {
  it('renders one radio per theme and marks the current value', () => {
    render(<ThemeSelector value="macos-frost" onChange={vi.fn()} />);

    const radios = screen.getAllByRole('radio');

    expect(radios).toHaveLength(THEMES.length);
    expect(screen.getByRole('radio', { name: THEME_LABELS['macos-frost'] })).toBeChecked();
    expect(screen.getByRole('radio', { name: THEME_LABELS.midnight })).not.toBeChecked();
  });

  it('shows a distinct preview card for every theme', () => {
    render(<ThemeSelector value="minimal" onChange={vi.fn()} />);

    const previews = document.querySelectorAll('[data-theme-preview]');

    expect(previews).toHaveLength(THEMES.length);
    expect(
      new Set([...previews].map((preview) => preview.getAttribute('data-theme-preview'))).size,
    ).toBe(THEMES.length);
  });

  it('reports the selected theme name', () => {
    const onChange = vi.fn();

    render(<ThemeSelector value="minimal" onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: THEME_LABELS.midnight }));

    expect(onChange).toHaveBeenCalledWith('midnight');
  });
});
