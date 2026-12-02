import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TabSummary } from '@/types/extension';
import { SwitcherEntry } from './SwitcherEntry';

function entry(overrides: Partial<TabSummary> = {}): TabSummary {
  return {
    tabId: 1,
    windowId: 10,
    title: 'Docs',
    favIconUrl: null,
    ...overrides,
  };
}

describe('SwitcherEntry', () => {
  it('renders the title and selection state', () => {
    render(
      <SwitcherEntry id="entry-1" tab={entry()} selected onActivate={vi.fn()} />,
    );

    const option = screen.getByRole('option');

    expect(option).toHaveTextContent('Docs');
    expect(option).toHaveAttribute('aria-selected', 'true');
    expect(option.className).toContain('ring-2');
  });

  it('renders the favicon when available', () => {
    render(
      <SwitcherEntry
        id="entry-1"
        tab={entry({ favIconUrl: 'https://example.com/favicon.ico' })}
        selected={false}
        onActivate={vi.fn()}
      />,
    );

    expect(screen.getByRole('option').querySelector('img')).toHaveAttribute(
      'src',
      'https://example.com/favicon.ico',
    );
  });

  it('falls back to the title initial when the favicon fails', () => {
    render(
      <SwitcherEntry
        id="entry-1"
        tab={entry({ title: 'mail', favIconUrl: 'https://example.com/missing.ico' })}
        selected={false}
        onActivate={vi.fn()}
      />,
    );

    fireEvent.error(screen.getByRole('option').querySelector('img') as HTMLImageElement);

    expect(screen.getByRole('option').querySelector('img')).toBeNull();
    expect(screen.getByRole('option')).toHaveTextContent('M');
  });

  it('uses an untitled fallback and activates on click', () => {
    const onActivate = vi.fn();
    render(
      <SwitcherEntry id="entry-1" tab={entry({ title: '   ' })} selected={false} onActivate={onActivate} />,
    );

    const option = screen.getByRole('option');

    expect(option).toHaveTextContent('Untitled tab');
    fireEvent.click(option);
    expect(onActivate).toHaveBeenCalledWith(1);
  });
});
