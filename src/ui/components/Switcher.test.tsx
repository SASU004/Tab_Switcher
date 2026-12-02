import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TabSummary, ThumbnailMap } from '@/types/extension';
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

    expect(screen.getByRole('listbox').style.backdropFilter).toBe('blur(0px)');

    rerender(
      <ThemeProvider themeName="midnight">
        <Switcher tabs={TABS} onActivate={vi.fn()} />
      </ThemeProvider>,
    );

    expect(screen.getByRole('listbox').style.backdropFilter).toBe('blur(10px)');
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
});
