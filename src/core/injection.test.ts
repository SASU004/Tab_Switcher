import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionApi } from './browserAdapter';
import {
  CONTENT_SCRIPT_FILE,
  advanceOverlay,
  armOverlay,
  injectContentScript,
  probeOverlay,
  showOverlay,
} from './injection';
import { installChromeStub } from '@/test/chromeStub';

let stub: ReturnType<typeof installChromeStub>;

function api(): ExtensionApi {
  return stub.chrome as unknown as ExtensionApi;
}

beforeEach(() => {
  stub = installChromeStub();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('probeOverlay', () => {
  it('reports an open overlay without mutating it', async () => {
    stub.chrome.tabs.sendMessage.mockResolvedValue({ open: true });

    await expect(probeOverlay(5, 1, api())).resolves.toEqual({ open: true });

    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'switcher-invoke',
      tabId: 5,
      windowId: 1,
      mode: 'probe',
    });
  });

  it('treats a closed or malformed response as closed', async () => {
    stub.chrome.tabs.sendMessage.mockResolvedValueOnce({ open: false });
    await expect(probeOverlay(5, 1, api())).resolves.toEqual({ open: false });

    stub.chrome.tabs.sendMessage.mockResolvedValueOnce(undefined);
    await expect(probeOverlay(5, 1, api())).resolves.toEqual({ open: false });
  });

  it('returns null when no content-script receiver exists', async () => {
    stub.chrome.tabs.sendMessage.mockRejectedValue(new Error('no receiver'));

    await expect(probeOverlay(5, 1, api())).resolves.toBeNull();
  });
});

describe('showOverlay', () => {
  it('sends a show request and reports acknowledgement', async () => {
    stub.chrome.tabs.sendMessage.mockResolvedValue({ open: true });

    await expect(showOverlay(5, 1, api())).resolves.toBe(true);
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'switcher-invoke',
      tabId: 5,
      windowId: 1,
      mode: 'show',
    });
  });

  it('returns false when the instance does not acknowledge', async () => {
    stub.chrome.tabs.sendMessage.mockRejectedValue(new Error('gone'));

    await expect(showOverlay(5, 1, api())).resolves.toBe(false);
  });
});

describe('armOverlay', () => {
  it('arms the content script before the capture', async () => {
    stub.chrome.tabs.sendMessage.mockResolvedValue({ open: false });

    await expect(armOverlay(5, 1, api())).resolves.toBe(true);
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'switcher-invoke',
      tabId: 5,
      windowId: 1,
      mode: 'arm',
    });
  });
});

describe('advanceOverlay', () => {
  it('advances an open overlay without sending tab data', async () => {
    stub.chrome.tabs.sendMessage.mockResolvedValue({ open: true });

    await expect(advanceOverlay(5, 1, api())).resolves.toBe(true);
    expect(stub.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'switcher-invoke',
      tabId: 5,
      windowId: 1,
      mode: 'advance',
    });
  });

  it('reports false when the overlay is not mounted', async () => {
    stub.chrome.tabs.sendMessage.mockResolvedValue({ open: false });

    await expect(advanceOverlay(5, 1, api())).resolves.toBe(false);
  });
});

describe('injectContentScript', () => {
  it('injects the fixed content bundle', async () => {
    await expect(injectContentScript(5, api())).resolves.toBe(true);

    expect(stub.chrome.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 5, allFrames: false },
      files: [CONTENT_SCRIPT_FILE],
    });
  });

  it('returns false without throwing on restricted pages', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    stub.chrome.scripting.executeScript.mockRejectedValue(new Error('restricted'));

    await expect(injectContentScript(5, api())).resolves.toBe(false);
    expect(info).toHaveBeenCalled();
  });
});
