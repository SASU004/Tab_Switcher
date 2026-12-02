import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeStub } from '@/test/chromeStub';
import { isSwitcherMessage, onSwitcherMessage, sendRuntimeMessage } from './messaging';

let stub: ReturnType<typeof installChromeStub>;

beforeEach(() => {
  stub = installChromeStub();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isSwitcherMessage', () => {
  it('accepts every message in the contract', () => {
    const messages = [
      { type: 'switcher-invoke' },
      { type: 'switcher-invoke', tabId: 1, windowId: 2, mode: 'show' },
      { type: 'switcher-invoke', tabId: 1, windowId: 2, mode: 'advance' },
      { type: 'switcher-ready', tabId: 1 },
      { type: 'switcher-ack', tabId: 1 },
      { type: 'switcher-state', open: true },
      {
        type: 'tab-data',
        tabs: [{ tabId: 1, windowId: 2, title: 'Tab', favIconUrl: null }],
        selectedTabId: 1,
        themeName: 'midnight',
        reduceMotion: true,
      },
      { type: 'thumbnail', tabId: 1, dataUrl: null },
      { type: 'activate-tab', tabId: 1, windowId: 2 },
      { type: 'cancel-switcher' },
      { type: 'switcher-closed' },
      { type: 'switcher-close' },
    ];

    for (const message of messages) {
      expect(isSwitcherMessage(message)).toBe(true);
    }
  });

  it('rejects unknown types and malformed payloads', () => {
    expect(isSwitcherMessage(undefined)).toBe(false);
    expect(isSwitcherMessage('switcher-invoke')).toBe(false);
    expect(isSwitcherMessage({ type: 'not-a-message' })).toBe(false);
    expect(isSwitcherMessage({ type: 'switcher-ready' })).toBe(false);
    expect(isSwitcherMessage({ type: 'switcher-ack', tabId: '1' })).toBe(false);
    expect(isSwitcherMessage({ type: 'switcher-state', open: 'yes' })).toBe(false);
    expect(isSwitcherMessage({ type: 'activate-tab', tabId: 1 })).toBe(false);
    expect(isSwitcherMessage({ type: 'thumbnail', tabId: 1, dataUrl: 5 })).toBe(false);
    expect(
      isSwitcherMessage({
        type: 'tab-data',
        tabs: [{ tabId: 1 }],
        selectedTabId: null,
      }),
    ).toBe(false);
    expect(
      isSwitcherMessage({
        type: 'tab-data',
        tabs: [{ tabId: 1, windowId: 2, title: 'Tab', favIconUrl: null }],
        selectedTabId: '1',
      }),
    ).toBe(false);
    expect(isSwitcherMessage({ type: 'switcher-invoke', mode: 'nope' })).toBe(false);
    expect(isSwitcherMessage({ type: 'switcher-invoke', mode: 1 })).toBe(false);
    expect(
      isSwitcherMessage({
        type: 'tab-data',
        tabs: [],
        selectedTabId: null,
        reduceMotion: 'yes',
      }),
    ).toBe(false);
  });
});

describe('sendRuntimeMessage', () => {
  it('forwards the message through the browser adapter', async () => {
    await sendRuntimeMessage({ type: 'switcher-closed' });

    expect(stub.chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'switcher-closed' });
  });
});

describe('onSwitcherMessage', () => {
  it('ignores messages outside the contract', () => {
    const handler = vi.fn();
    onSwitcherMessage(handler);

    const listener = stub.listeners[0];
    expect(listener).toBeDefined();

    const sendResponse = vi.fn();
    const result = listener?.({ type: 'something-else' }, {}, sendResponse);

    expect(handler).not.toHaveBeenCalled();
    expect(result).toBeUndefined();
  });

  it('handles switcher messages and unsubscribes cleanly', () => {
    const handler = vi.fn();
    const unsubscribe = onSwitcherMessage(handler);

    const listener = stub.listeners[0];
    expect(listener).toBeDefined();

    listener?.({ type: 'switcher-invoke' }, { id: 'sender' }, vi.fn());

    expect(handler).toHaveBeenCalledWith({ type: 'switcher-invoke' }, { id: 'sender' });

    unsubscribe();
    expect(stub.listeners).toHaveLength(0);
  });

  it('sends synchronous handler results through sendResponse', () => {
    const handler = vi.fn(() => ({ open: true }));
    onSwitcherMessage(handler);

    const listener = stub.listeners[0];
    const sendResponse = vi.fn();

    listener?.({ type: 'switcher-invoke' }, {}, sendResponse);

    expect(sendResponse).toHaveBeenCalledWith({ open: true });
  });

  it('resolves async handlers through sendResponse', async () => {
    const handler = vi.fn(() => Promise.resolve('ack'));
    onSwitcherMessage(handler);

    const listener = stub.listeners[0];
    const sendResponse = vi.fn();
    const handled = listener?.({ type: 'switcher-ready', tabId: 3 }, {}, sendResponse);

    expect(handled).toBe(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(sendResponse).toHaveBeenCalledWith('ack');
  });
});
