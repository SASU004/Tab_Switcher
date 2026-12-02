import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TabSummary } from '@/types/extension';
import { SwitcherEntry } from './SwitcherEntry';

const THUMB = 'data:image/jpeg;base64,abc';

function entry(overrides: Partial<TabSummary> = {}): TabSummary {
  return {
    tabId: 1,
    windowId: 10,
    title: 'Docs',
    favIconUrl: null,
    ...overrides,
  };
}

function renderEntry(tab: TabSummary, thumbnail: string | null = null) {
  return render(
    <SwitcherEntry id="entry-1" tab={tab} selected={false} thumbnail={thumbnail} onActivate={vi.fn()} />,
  );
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

  it('renders a thumbnail when one is cached', () => {
    renderEntry(entry({ favIconUrl: 'https://example.com/favicon.ico' }), THUMB);

    const images = screen.getByRole('option').querySelectorAll('img');

    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute('src', THUMB);
  });

  it('renders the favicon when no thumbnail is available', () => {
    renderEntry(entry({ favIconUrl: 'https://example.com/favicon.ico' }));

    expect(screen.getByRole('option').querySelector('img')).toHaveAttribute(
      'src',
      'https://example.com/favicon.ico',
    );
  });

  it('falls back to a thumbnail error then the favicon', () => {
    renderEntry(entry({ favIconUrl: 'https://example.com/favicon.ico' }), THUMB);

    fireEvent.error(screen.getByRole('option').querySelector('img') as HTMLImageElement);

    expect(screen.getByRole('option').querySelector('img')).toHaveAttribute(
      'src',
      'https://example.com/favicon.ico',
    );
  });

  it('falls back to title-only when the favicon fails', () => {
    renderEntry(entry({ title: 'mail', favIconUrl: 'https://example.com/missing.ico' }));

    fireEvent.error(screen.getByRole('option').querySelector('img') as HTMLImageElement);

    expect(screen.getByRole('option').querySelector('img')).toBeNull();
    expect(screen.getByRole('option')).toHaveTextContent('mail');
  });

  it('renders a placeholder glyph for an untitled tab', () => {
    renderEntry(entry({ title: '   ' }));

    expect(screen.getByRole('option')).toHaveTextContent('U');
    expect(screen.getByRole('option')).toHaveTextContent('Untitled tab');
  });

  it('activates on click', () => {
    const onActivate = vi.fn();
    render(
      <SwitcherEntry id="entry-1" tab={entry()} selected={false} onActivate={onActivate} />,
    );

    fireEvent.click(screen.getByRole('option'));

    expect(onActivate).toHaveBeenCalledWith(1);
  });
});
