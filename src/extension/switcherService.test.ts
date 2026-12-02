import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionApi } from '@/core/browserAdapter';
import { MRU_STORAGE_KEY, SETTINGS_STORAGE_KEY } from '@/core/storage';
import { installChromeStub } from '@/test/chromeStub';
import { THUMBNAIL_CAPTURE_OPTIONS } from './api/tabApi';
import { createSwitcherService } from './switcherService';

const THUMB = 'data:image/jpeg;base64,abc';

let stub: ReturnType<typeof installChromeStub>;

function api(): ExtensionApi {
  return stub.chrome as unknown as ExtensionApi;
}

function liveTab(
  id: number,
  overrides: Partial<chrome.tabs.Tab> = {},
): chrome.tabs.Tab {
  return {
    id,
    index: 0,
    pinned: false,
    highlighted: false,
    windowId: 1,
    active: false,
    incognito: false,
    selected: false,
    discarded: false,
    autoDiscardable: true,
    groupId: -1,
    frozen: false,
    lastAccessed: 0,
    title: `Tab ${String(id)}`,
    favIconUrl: '',
    ...overrides,
  };
}

export function senderFor(tabId: number): chrome.runtime.MessageSender {
  return { tab: liveTab(tabId) };
}

beforeEach(() => {
  stub = installChromeStub();
  stub.local.data.set(MRU_STORAGE_KEY, [5, 6]);
  stub.local.data.set(SETTINGS_STORAGE_KEY, {
    selectedThemeName: 'midnight',
    reduceMotion: true,
    onboardingCompleted: false,
  });

  stub.chrome.tabs.query.mockImplementation((queryInfo?: chrome.tabs.QueryInfo) => {
    if (queryInfo?.active) {
      return Promise.resolve([liveTab(5, { active: true })]);
    }
    return Promise.resolve([liveTab(5), liveTab(6)]);
  });
  stub.chrome.tabs.captureVisibleTab.mockResolvedValue(THUMB);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Routes invoke modes like the real content script would. */
function installOverlay(openInitially = false) {
  let open = openInitially;

  stub.chrome.tabs.sendMessage.mockImplementation(
    (_tabId: number, message: { type: string; mode?: string }) => {
      if (message.type !== 'switcher-invoke') {
        return Promise.resolve(undefined);
      }

      switch (message.mode) {
        case 'probe':
          return open ? Promise.resolve({ open: true }) : Promise.reject(new Error('none'));
        case 'arm':
          return Promise.resolve({ open });
        case 'show':
          open = true;
          return Promise.resolve({ open: true });
        case 'advance':
          return Promise.resolve({ open });
        default:
          return Promise.reject(new Error('unknown mode'));
      }
    },
  );
}

describe('first invocation', () => {
  it('arms before capture, injects, mounts, and selects the next MRU tab', async () => {
    installOverlay();

    const service = createSwitcherService(api());
    await service.handleCommand();

    expect(stub.chrome.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 5, allFrames: false },
      files: ['contentScript.js'],
    });
    expect(stub.chrome.tabs.captureVisibleTab).toHaveBeenCalledWith(1, THUMBNAIL_CAPTURE_OPTIONS);

    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'switcher-invoke',
      tabId: 5,
      windowId: 1,
      mode: 'probe',
    });
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'switcher-invoke',
      tabId: 5,
      windowId: 1,
      mode: 'arm',
    });
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'switcher-invoke',
      tabId: 5,
      windowId: 1,
      mode: 'show',
    });

    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'tab-data',
      tabs: [
        { tabId: 5, windowId: 1, title: 'Tab 5', favIconUrl: null },
        { tabId: 6, windowId: 1, title: 'Tab 6', favIconUrl: null },
      ],
      selectedTabId: 6,
      themeName: 'midnight',
      reduceMotion: true,
    });
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'thumbnail',
      tabId: 5,
      dataUrl: THUMB,
    });
  });

  it('wraps to the first MRU tab when the active tab is last', async () => {
    stub.local.data.set(MRU_STORAGE_KEY, [6, 5]);
    installOverlay();

    const service = createSwitcherService(api());
    await service.handleCommand();

    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ type: 'tab-data', selectedTabId: 6 }),
    );
  });

  it('does not show an overlay when injection is restricted', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    stub.chrome.tabs.sendMessage.mockRejectedValue(new Error('no receiver'));
    stub.chrome.scripting.executeScript.mockRejectedValue(new Error('restricted'));

    const service = createSwitcherService(api());
    await expect(service.handleCommand()).resolves.toBeUndefined();

    expect(stub.chrome.tabs.captureVisibleTab).toHaveBeenCalled();
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalled();
  });
});

describe('repeated invocation', () => {
  it('advances without capture or a full data refresh when the overlay is open', async () => {
    installOverlay(true);

    const service = createSwitcherService(api());
    await service.handleCommand();

    expect(stub.chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
    expect(stub.chrome.scripting.executeScript).not.toHaveBeenCalled();
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'switcher-invoke',
      tabId: 5,
      windowId: 1,
      mode: 'probe',
    });
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'switcher-invoke',
      tabId: 5,
      windowId: 1,
      mode: 'advance',
    });
    expect(stub.chrome.tabs.sendMessage).not.toHaveBeenCalledWith(
      5,
      expect.objectContaining({ type: 'tab-data' }),
    );
  });

  it('serialises burst presses into one mount and later advances', async () => {
    installOverlay();

    const service = createSwitcherService(api());
    await Promise.all([service.handleCommand(), service.handleCommand()]);

    expect(stub.chrome.scripting.executeScript).toHaveBeenCalledTimes(1);
    expect(stub.chrome.tabs.captureVisibleTab).toHaveBeenCalledTimes(1);
    expect(
      stub.chrome.tabs.sendMessage.mock.calls.filter(
        ([, message]) => (message as { mode?: string }).mode === 'show',
      ),
    ).toHaveLength(1);
    expect(
      stub.chrome.tabs.sendMessage.mock.calls.filter(
        ([, message]) => (message as { mode?: string }).mode === 'advance',
      ),
    ).toHaveLength(1);
    expect(
      stub.chrome.tabs.sendMessage.mock.calls.filter(
        ([, message]) => (message as { type?: string }).type === 'tab-data',
      ),
    ).toHaveLength(1);
  });
});

describe('session cleanup', () => {
  it('closes a background overlay when another tab activates', () => {
    const service = createSwitcherService(api());
    service.handleMessage({ type: 'switcher-ready', tabId: 5 }, senderFor(5));
    expect(service.getOpenTabIds()).toEqual([5]);

    service.handleTabActivated(6);

    expect(service.getOpenTabIds()).toEqual([]);
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, { type: 'switcher-close' });
  });

  it('clears state on removal, navigation, and close messages', () => {
    const service = createSwitcherService(api());
    service.handleMessage({ type: 'switcher-ack', tabId: 5 }, senderFor(5));
    service.handleTabRemoved(5);
    expect(service.getOpenTabIds()).toEqual([]);

    service.handleMessage({ type: 'switcher-ready', tabId: 5 }, senderFor(5));
    service.handleTabUpdated(5, { status: 'loading' });
    expect(service.getOpenTabIds()).toEqual([]);

    service.handleMessage({ type: 'switcher-ready', tabId: 5 }, senderFor(5));
    service.handleMessage({ type: 'switcher-closed' }, senderFor(5));
    expect(service.getOpenTabIds()).toEqual([]);
  });

  it('activates the selected tab and focuses its window', async () => {
    const service = createSwitcherService(api());
    service.handleMessage({ type: 'switcher-ready', tabId: 5 }, senderFor(5));

    await service.handleMessage(
      { type: 'activate-tab', tabId: 6, windowId: 2 },
      senderFor(5),
    );

    expect(service.getOpenTabIds()).toEqual([]);
    expect(stub.chrome.tabs.update).toHaveBeenCalledWith(6, { active: true });
    expect(stub.chrome.windows.update).toHaveBeenCalledWith(2, { focused: true });
  });
});
