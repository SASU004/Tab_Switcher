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
    expect(option).toHaveAttribute('data-selected', 'true');
    expect(option.className).toContain('ring-2');
  });

  it('renders a thumbnail when one is cached', () => {
    renderEntry(entry({ favIconUrl: 'https://example.com/favicon.ico' }), THUMB);

    const images = screen.getByRole('option').querySelectorAll('img');

    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute('src', THUMB);
    expect(images[0]?.className).toContain('tab-switcher-thumbnail');
  });

  it('keeps the same preview and title structure with or without a thumbnail', () => {
    const { container, rerender } = render(
      <SwitcherEntry
        id="entry-1"
        tab={entry()}
        selected={false}
        thumbnail={THUMB}
        onActivate={vi.fn()}
      />,
    );

    const withThumbnail = container.querySelector('[role="option"]') as HTMLElement;
    const preview = withThumbnail.querySelector('[data-switcher-preview]') as HTMLElement;

    expect(preview).not.toBeNull();
    expect(preview.style.aspectRatio).toBe('16 / 10');
    expect(withThumbnail.querySelector('[data-switcher-title]')).not.toBeNull();

    rerender(
      <SwitcherEntry
        id="entry-1"
        tab={entry()}
        selected={false}
        thumbnail={null}
        onActivate={vi.fn()}
      />,
    );

    const withoutThumbnail = container.querySelector('[role="option"]') as HTMLElement;

    expect(withoutThumbnail.querySelector('[data-switcher-preview]')).not.toBeNull();
    expect(withoutThumbnail.querySelector('[data-switcher-title]')).not.toBeNull();
    expect(withoutThumbnail).toHaveAttribute('data-has-thumbnail', 'false');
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

  it('recovers when a new thumbnail arrives after an earlier failure', () => {
    const secondThumb = 'data:image/jpeg;base64,second';
    const { rerender } = renderEntry(entry(), THUMB);

    fireEvent.error(screen.getByRole('option').querySelector('img') as HTMLImageElement);

    expect(screen.getByRole('option').querySelector('img')).toBeNull();

    rerender(
      <SwitcherEntry
        id="entry-1"
        tab={entry()}
        selected={false}
        thumbnail={secondThumb}
        onActivate={vi.fn()}
      />,
    );

    expect(screen.getByRole('option').querySelector('img')).toHaveAttribute(
      'src',
      secondThumb,
    );
  });

  it('falls back to title-only when the favicon fails', () => {
    renderEntry(entry({ title: 'mail', favIconUrl: 'https://example.com/missing.ico' }));

    fireEvent.error(screen.getByRole('option').querySelector('img') as HTMLImageElement);

    expect(screen.getByRole('option').querySelector('img')).toBeNull();
    expect(screen.getByRole('option')).toHaveTextContent('mail');
  });

  it('recovers when the favicon changes after a failure', () => {
    const nextFavicon = 'https://example.com/next.ico';
    const { rerender } = renderEntry(
      entry({ favIconUrl: 'https://example.com/missing.ico' }),
    );

    fireEvent.error(screen.getByRole('option').querySelector('img') as HTMLImageElement);

    expect(screen.getByRole('option').querySelector('img')).toBeNull();

    rerender(
      <SwitcherEntry
        id="entry-1"
        tab={entry({ favIconUrl: nextFavicon })}
        selected={false}
        onActivate={vi.fn()}
      />,
    );

    expect(screen.getByRole('option').querySelector('img')).toHaveAttribute(
      'src',
      nextFavicon,
    );
  });

  it('renders a placeholder glyph for an untitled tab', () => {
    renderEntry(entry({ title: '   ' }));

    expect(screen.getByRole('option')).toHaveTextContent('U');
    expect(screen.getByRole('option')).toHaveTextContent('Untitled tab');
  });

  it('renders long titles in a two-line clamped title strip', () => {
    renderEntry(entry({ title: 'A very long tab title '.repeat(12) }));

    const title = screen.getByRole('option').querySelector('.tab-switcher-card-title');

    expect(title).not.toBeNull();
    expect(title).toHaveTextContent('A very long tab title');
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
