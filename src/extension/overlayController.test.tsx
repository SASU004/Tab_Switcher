import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SwitcherMessage } from '@/types/extension';
import { installChromeStub } from '@/test/chromeStub';
import { OVERLAY_HOST_ID } from './overlayHost';
import {
  OVERLAY_CONTROLLER_KEY,
  bootstrapOverlayController,
  type OverlayController,
} from './overlayController';

const CSS = ':host{--background:#fff}';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let stub: ReturnType<typeof installChromeStub>;
let controller: OverlayController | null = null;

function resetSingleton(): void {
  delete (globalThis as unknown as Record<string, unknown>)[OVERLAY_CONTROLLER_KEY];
}

function sentMessages(): Array<{ type?: string }> {
  const calls = stub.chrome.runtime.sendMessage.mock.calls as unknown as Array<
    [{ type?: string }]
  >;
  return calls.map(([message]) => message);
}

function dispatch(message: SwitcherMessage): unknown {
  const listener = stub.listeners[0];
  let response: unknown;

  act(() => {
    listener?.(message, {}, (value?: unknown) => {
      response = value;
    });
  });

  return response;
}

function invoke(mode: 'probe' | 'arm' | 'show' | 'advance'): boolean {
  let result = false;
  act(() => {
    result = controller?.invoke(mode, 5, 1) ?? false;
  });
  return result;
}

function overlayOptions(): Element[] {
  const shadow = document.getElementById(OVERLAY_HOST_ID)?.shadowRoot;
  return Array.from(shadow?.querySelectorAll('[role="option"]') ?? []);
}

function selectedTitle(): string | null {
  const selected = overlayOptions().find(
    (option) => option.getAttribute('aria-selected') === 'true',
  );
  return selected?.getAttribute('title') ?? null;
}

async function sendTabData(): Promise<void> {
  await act(async () => {
    dispatch({
      type: 'tab-data',
      tabs: [
        { tabId: 5, windowId: 1, title: 'Five', favIconUrl: null },
        { tabId: 6, windowId: 1, title: 'Six', favIconUrl: null },
      ],
      selectedTabId: 5,
      themeName: 'midnight',
      reduceMotion: true,
    });
    await Promise.resolve();
  });
}

async function releaseAlt(): Promise<void> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true }));
    await Promise.resolve();
  });
}

async function clickOption(index: number): Promise<void> {
  await act(async () => {
    overlayOptions()[index]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
  });
}

beforeEach(() => {
  stub = installChromeStub();
  resetSingleton();
  controller = bootstrapOverlayController(CSS);
});

afterEach(() => {
  act(() => {
    controller?.dispose();
  });
  controller = null;
  resetSingleton();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('bootstrapOverlayController', () => {
  it('reuses one controller across repeated injection', () => {
    expect(bootstrapOverlayController(CSS)).toBe(controller);
    expect(stub.listeners).toHaveLength(1);
  });

  it('does not mount or advance anything for a probe', () => {
    expect(invoke('probe')).toBe(false);
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(stub.chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('arms the content script without mounting', () => {
    expect(invoke('arm')).toBe(false);
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(stub.chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });
});

describe('overlay lifecycle', () => {
  it('mounts a single host and reports ready', () => {
    expect(invoke('show')).toBe(true);
    expect(invoke('show')).toBe(true);

    expect(document.querySelectorAll(`#${OVERLAY_HOST_ID}`)).toHaveLength(1);
    expect(stub.chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'switcher-ready',
      tabId: 5,
    });
    expect(sentMessages().filter((message) => message.type === 'switcher-ready')).toHaveLength(1);
  });

  it('stays blank until tab data and settings arrive', async () => {
    invoke('show');

    const shadow = document.getElementById(OVERLAY_HOST_ID)?.shadowRoot;

    expect(shadow).not.toBeNull();
    expect(shadow?.querySelector('[role="listbox"]')).toBeNull();
    expect(overlayOptions()).toHaveLength(0);
    expect(shadow?.textContent ?? '').not.toContain('No open tabs');

    await sendTabData();

    expect(shadow?.querySelector('[role="listbox"]')).not.toBeNull();
    expect(overlayOptions()).toHaveLength(2);
    // The loaded theme is applied before the first panel paint.
    expect(shadow?.querySelector('[data-theme="midnight"]')).not.toBeNull();
  });

  it('advances the selection only on an explicit advance command', async () => {
    invoke('show');
    await sendTabData();
    expect(selectedTitle()).toBe('Five');

    expect(invoke('probe')).toBe(true);
    expect(selectedTitle()).toBe('Five');

    expect(invoke('advance')).toBe(true);
    expect(selectedTitle()).toBe('Six');
    expect(stub.chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'switcher-ack',
      tabId: 5,
    });
  });

  it('does not mount for an advance when closed', () => {
    expect(invoke('advance')).toBe(false);
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
  });

  it('activates the selected tab when Alt is released', async () => {
    invoke('show');
    await sendTabData();

    await releaseAlt();

    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(stub.chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'activate-tab',
      tabId: 5,
      windowId: 1,
    });
  });

  it('buffers an Alt release that arrives before the tab data', async () => {
    invoke('arm');
    invoke('show');

    await releaseAlt();

    expect(stub.chrome.runtime.sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'activate-tab' }),
    );

    await sendTabData();

    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(stub.chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'activate-tab',
      tabId: 5,
      windowId: 1,
    });
  });

  it('never sends two activations for repeated releases', async () => {
    invoke('show');
    await sendTabData();

    await releaseAlt();
    await releaseAlt();

    expect(sentMessages().filter((message) => message.type === 'activate-tab')).toHaveLength(1);
  });

  it('activates a clicked entry and dismisses immediately', async () => {
    invoke('show');
    await sendTabData();

    await clickOption(1);

    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(stub.chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'activate-tab',
      tabId: 6,
      windowId: 1,
    });
  });

  it('closes on switcher-close and sends no activate message', async () => {
    invoke('show');
    await sendTabData();
    dispatch({ type: 'switcher-close' });

    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(stub.chrome.runtime.sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'activate-tab' }),
    );
  });

  it('does not reuse stale tab data after a close and reopen', async () => {
    invoke('show');
    await sendTabData();
    expect(overlayOptions()).toHaveLength(2);

    dispatch({ type: 'switcher-close' });
    expect(document.querySelectorAll(`[data-tab-switcher-host]`)).toHaveLength(0);

    expect(invoke('show')).toBe(true);
    expect(document.querySelectorAll(`[data-tab-switcher-host]`)).toHaveLength(1);

    const shadow = document.getElementById(OVERLAY_HOST_ID)?.shadowRoot;
    expect(overlayOptions()).toHaveLength(0);
    expect(shadow?.querySelector('[role="listbox"]')).toBeNull();

    await sendTabData();
    expect(overlayOptions()).toHaveLength(2);
  });

  it('cancels instead of activating when the window loses focus', async () => {
    invoke('show');
    await sendTabData();

    act(() => {
      window.dispatchEvent(new Event('blur'));
    });

    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(stub.chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'switcher-closed' });
    expect(stub.chrome.runtime.sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'activate-tab' }),
    );
  });

  it('cancels instead of activating when the tab becomes hidden', async () => {
    invoke('show');
    await sendTabData();

    const visibility = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden');

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(visibility).toHaveBeenCalled();
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(stub.chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'switcher-closed' });
    expect(stub.chrome.runtime.sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'activate-tab' }),
    );
  });
});

describe('dispose', () => {
  it('removes listeners, the host, and the singleton marker', async () => {
    invoke('show');
    await sendTabData();
    controller?.dispose();

    expect(stub.listeners).toHaveLength(0);
    expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
    expect(
      (globalThis as unknown as Record<string, unknown>)[OVERLAY_CONTROLLER_KEY],
    ).toBeUndefined();

    await releaseAlt();
    expect(stub.chrome.runtime.sendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'activate-tab' }),
    );
  });
});
