import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TabSummary, ThumbnailMap } from '@/types/extension';
import { computeSwitcherLayout, SWITCHER_GLOW_GUTTER, SWITCHER_RAIL_PADDING } from '@/ui/lib/switcherLayout';
import { ThemeProvider } from '@/ui/themes/ThemeProvider';
import { Switcher } from './Switcher';

const TABS: TabSummary[] = [
  { tabId: 1, windowId: 10, title: 'Docs', favIconUrl: null },
  { tabId: 2, windowId: 20, title: 'Mail', favIconUrl: null },
  { tabId: 3, windowId: 20, title: 'Music', favIconUrl: null },
];

interface RenderOptions {
  thumbnails?: ThumbnailMap;
  initialSelectedTabId?: number | null;
  advanceSignal?: number;
  releaseSignal?: number;
  reduceMotion?: boolean;
  onCommitStart?: () => void;
}

function renderSwitcher(
  tabs: readonly TabSummary[] = TABS,
  options: RenderOptions = {},
) {
  const onActivate = vi.fn();
  const view = render(
    <ThemeProvider
      themeName="midnight"
      reduceMotion={options.reduceMotion ?? true}
    >
      <Switcher
        tabs={tabs}
        thumbnails={options.thumbnails}
        initialSelectedTabId={options.initialSelectedTabId}
        advanceSignal={options.advanceSignal}
        releaseSignal={options.releaseSignal}
        onCommitStart={options.onCommitStart}
        onActivate={onActivate}
      />
    </ThemeProvider>,
  );

  return { ...view, onActivate };
}

function options(): HTMLElement[] {
  return screen.getAllByRole('option');
}

/** jsdom does not implement scrollIntoView, so install and restore a stub. */
function stubScrollIntoView() {
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  const scrollIntoView = vi.fn();

  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: scrollIntoView,
  });

  return {
    scrollIntoView,
    restore: () => {
      if (descriptor) {
        Object.defineProperty(Element.prototype, 'scrollIntoView', descriptor);
      } else {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      }
    },
  };
}

describe('Switcher', () => {
  it('renders tabs in MRU order with the most recent selected', () => {
    renderSwitcher();

    const rendered = options();

    expect(rendered.map((option) => option.getAttribute('title'))).toEqual([
      'Docs',
      'Mail',
      'Music',
    ]);
    expect(rendered[0]).toHaveAttribute('aria-selected', 'true');
    expect(rendered[1]).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('listbox')).toHaveAttribute(
      'aria-activedescendant',
      (rendered[0] as HTMLElement).id,
    );
  });

  it('starts on the supplied next MRU tab', () => {
    renderSwitcher(TABS, { initialSelectedTabId: 2 });

    expect(options()[1]).toHaveAttribute('aria-selected', 'true');
  });

  it('applies an advance that arrived before the first render', () => {
    renderSwitcher(TABS, { initialSelectedTabId: 2, advanceSignal: 1 });

    expect(options()[2]).toHaveAttribute('aria-selected', 'true');
  });

  it('moves the selection with arrows and Tab', () => {
    renderSwitcher();

    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(options()[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(options()[2]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(options()[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(options()[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('listbox')).toHaveFocus();
  });

  it('clamps arrow navigation instead of wrapping', () => {
    renderSwitcher();

    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(options()[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(window, { key: 'End' });
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(options()[2]).toHaveAttribute('aria-selected', 'true');
  });

  it('wraps command-driven advancement from the last tab to the first', () => {
    const { rerender } = renderSwitcher(TABS, { advanceSignal: 0 });

    rerender(
      <ThemeProvider themeName="midnight" reduceMotion>
        <Switcher tabs={TABS} advanceSignal={1} onActivate={vi.fn()} />
      </ThemeProvider>,
    );
    expect(options()[1]).toHaveAttribute('aria-selected', 'true');

    rerender(
      <ThemeProvider themeName="midnight" reduceMotion>
        <Switcher tabs={TABS} advanceSignal={2} onActivate={vi.fn()} />
      </ThemeProvider>,
    );
    expect(options()[2]).toHaveAttribute('aria-selected', 'true');

    rerender(
      <ThemeProvider themeName="midnight" reduceMotion>
        <Switcher tabs={TABS} advanceSignal={3} onActivate={vi.fn()} />
      </ThemeProvider>,
    );
    expect(options()[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('jumps to the first and last entries with Home and End', () => {
    renderSwitcher();

    fireEvent.keyDown(window, { key: 'End' });
    expect(options()[2]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(window, { key: 'Home' });
    expect(options()[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('prevents the page from seeing navigation keys', () => {
    renderSwitcher();

    const event = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('activates the selected tab on Enter', async () => {
    const { onActivate } = renderSwitcher();

    fireEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'Enter' });

    await waitFor(() => expect(onActivate).toHaveBeenCalledWith(2, 20));
  });

  it('does not exit when Escape is pressed', () => {
    const { onActivate } = renderSwitcher();

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onActivate).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('activates the selection when the Alt-release signal arrives', async () => {
    const { onActivate } = renderSwitcher(TABS, { initialSelectedTabId: 2, releaseSignal: 1 });

    await waitFor(() => expect(onActivate).toHaveBeenCalledWith(2, 20));
  });

  it('activates a clicked entry and starts dismissing', async () => {
    const onCommitStart = vi.fn();
    const { onActivate } = renderSwitcher(TABS, { onCommitStart });

    fireEvent.click(options()[2] as HTMLElement);

    expect(onCommitStart).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onActivate).toHaveBeenCalledWith(3, 20));
  });

  it('ignores a second activation while dismissing', async () => {
    const { onActivate } = renderSwitcher();

    fireEvent.click(options()[0] as HTMLElement);
    fireEvent.click(options()[1] as HTMLElement);

    await waitFor(() => expect(onActivate).toHaveBeenCalledTimes(1));
    expect(onActivate).toHaveBeenCalledWith(1, 10);
  });

  it('marks the panel as closing while the dismissal animation runs', () => {
    const onCommitStart = vi.fn();
    renderSwitcher(TABS, { onCommitStart, reduceMotion: false });

    fireEvent.click(options()[0] as HTMLElement);

    expect(onCommitStart).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('listbox')).toHaveAttribute('data-state', 'closing');
    expect(screen.getByRole('listbox').className).toContain('pointer-events-none');
  });

  it('moves focus into the listbox and restores it on unmount', () => {
    const pageButton = document.createElement('button');
    pageButton.textContent = 'page';
    document.body.append(pageButton);
    pageButton.focus();

    const { unmount } = renderSwitcher();

    expect(screen.getByRole('listbox')).toHaveFocus();

    unmount();

    expect(pageButton).toHaveFocus();
    pageButton.remove();
  });

  it('renders cached thumbnails and removes them on unmount', () => {
    const thumb = 'data:image/jpeg;base64,abc';
    const { container, unmount } = renderSwitcher(TABS, { thumbnails: { 1: thumb } });

    expect(container.querySelector(`img[src="${thumb}"]`)).not.toBeNull();

    unmount();

    expect(container.querySelector('img')).toBeNull();
  });

  it('renders a visible, theme-aware focus ring on the selected entry', () => {
    renderSwitcher();

    const selected = options()[0] as HTMLElement;

    expect(selected.className).toContain('ring-2');
    expect(selected.className).toContain('ring-ring');
  });

  it('restyles the modal immediately when the theme changes', () => {
    const { rerender } = render(
      <ThemeProvider themeName="minimal">
        <Switcher tabs={TABS} onActivate={vi.fn()} />
      </ThemeProvider>,
    );

    expect(screen.getByRole('listbox').style.backdropFilter).toContain('blur(0px)');

    rerender(
      <ThemeProvider themeName="midnight">
        <Switcher tabs={TABS} onActivate={vi.fn()} />
      </ThemeProvider>,
    );

    expect(screen.getByRole('listbox').style.backdropFilter).toContain('blur(10px)');
    expect(document.querySelector('[data-theme="midnight"]')).not.toBeNull();
  });

  it('disables its animation when reduce motion is enabled', () => {
    render(
      <ThemeProvider themeName="midnight" reduceMotion>
        <Switcher tabs={TABS} onActivate={vi.fn()} />
      </ThemeProvider>,
    );

    const listbox = screen.getByRole('listbox');

    // A disabled transition keeps the first painted frame at the final state.
    expect(listbox.style.opacity || '1').toBe('1');
  });

  it('handles an empty tab list without activating anything', () => {
    const { onActivate } = renderSwitcher([]);

    expect(screen.getByText('No open tabs')).toBeInTheDocument();
    expect(screen.getByRole('listbox')).not.toHaveAttribute('aria-activedescendant');

    fireEvent.keyDown(window, { key: 'Enter' });

    expect(onActivate).not.toHaveBeenCalled();
  });

  it('centers the panel and renders a grid card rail', () => {
    renderSwitcher();

    const listbox = screen.getByRole('listbox');
    const root = listbox.parentElement as HTMLElement;
    const grid = listbox.querySelector('ul');

    expect(root.className).toContain('tab-switcher-scrim');
    expect(root.className).toContain('items-center');
    expect(root.className).toContain('justify-center');
    expect(grid).not.toBeNull();
    expect(grid?.className).toContain('grid');
    expect(listbox).toHaveAttribute('data-columns', '3');
  });

  it('expands the rail clip box so the selection glow is not cut off', () => {
    renderSwitcher();

    const rail = screen
      .getByRole('listbox')
      .querySelector('.tab-switcher-scroll') as HTMLElement;
    const gutter = SWITCHER_RAIL_PADDING + SWITCHER_GLOW_GUTTER;

    expect(rail.style.margin).toBe(`-${SWITCHER_GLOW_GUTTER}px`);
    expect(rail.style.padding).toBe(`${gutter}px`);
    expect(rail.style.scrollPadding).toBe(`${gutter}px`);
    // Scrolling still clips at the expanded viewport instead of being removed.
    expect(rail.style.overflowY).toBe('auto');
    expect(rail.style.overflowX).toBe('hidden');
  });

  it('adapts columns, rows and scrolling to the tab count and viewport', () => {
    const many: TabSummary[] = Array.from({ length: 40 }, (_, index) => ({
      tabId: index + 1,
      windowId: 100,
      title: `Tab ${index + 1}`,
      favIconUrl: null,
    }));
    const expected = computeSwitcherLayout({
      tabCount: many.length,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });

    renderSwitcher(many);

    const listbox = screen.getByRole('listbox');

    expect(listbox).toHaveAttribute('data-columns', String(expected.columns));
    expect(listbox).toHaveAttribute('data-rows', String(expected.rows));
    expect(listbox).toHaveAttribute(
      'data-scrollable',
      expected.scrollable ? 'true' : 'false',
    );
  });

  it('keeps the same card structure with and without cached thumbnails', () => {
    const thumb = 'data:image/jpeg;base64,abc';
    renderSwitcher(TABS, { thumbnails: { 1: thumb } });

    for (const option of options()) {
      expect(option.querySelector('[data-switcher-preview]')).not.toBeNull();
      expect(option.querySelector('[data-switcher-title]')).not.toBeNull();
    }
  });

  it('scrolls the selected card into view while navigating', () => {
    const stub = stubScrollIntoView();

    try {
      renderSwitcher(TABS, { reduceMotion: false });
      stub.scrollIntoView.mockClear();

      fireEvent.keyDown(window, { key: 'ArrowDown' });

      expect(stub.scrollIntoView).toHaveBeenCalled();
      expect(
        stub.scrollIntoView.mock.calls[stub.scrollIntoView.mock.calls.length - 1]?.[0],
      ).toMatchObject({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'smooth',
      });
    } finally {
      stub.restore();
    }
  });

  it('scrolls instantly when reduced motion is enabled', () => {
    const stub = stubScrollIntoView();

    try {
      renderSwitcher(TABS, { reduceMotion: true });
      stub.scrollIntoView.mockClear();

      fireEvent.keyDown(window, { key: 'ArrowDown' });

      expect(
        stub.scrollIntoView.mock.calls[stub.scrollIntoView.mock.calls.length - 1]?.[0],
      ).toMatchObject({ behavior: 'auto' });
    } finally {
      stub.restore();
    }
  });

  it.each([
    'aero-glass',
    'windows-fluent',
    'macos-frost',
    'midnight',
    'minimal',
  ] as const)('renders the %s theme with the shared switcher structure', (themeName) => {
    render(
      <ThemeProvider themeName={themeName} reduceMotion>
        <Switcher tabs={TABS} onActivate={vi.fn()} />
      </ThemeProvider>,
    );

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(document.querySelector(`[data-theme="${themeName}"]`)).not.toBeNull();
    expect(options()).toHaveLength(TABS.length);
  });
});
