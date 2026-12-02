import type { SwitcherInvokeMode, SwitcherMessage } from '@/types/extension';
import { getBrowser, type ExtensionApi } from './browserAdapter';
import { isRecord } from './guards';

/** Fixed injected bundle path from the manifest build contract. */
export const CONTENT_SCRIPT_FILE = 'contentScript.js';

export interface OverlayProbeResult {
  /** True when the content-script instance has a mounted overlay. */
  open: boolean;
}

function isProbeResponse(value: unknown): value is OverlayProbeResult {
  return isRecord(value) && typeof value.open === 'boolean';
}

async function sendInvoke(
  tabId: number,
  windowId: number,
  mode: SwitcherInvokeMode,
  api: ExtensionApi,
): Promise<unknown> {
  const message: SwitcherMessage = { type: 'switcher-invoke', tabId, windowId, mode };
  return api.tabs.sendMessage(tabId, message);
}

/**
 * Reports whether an existing overlay instance is open. A probe never mounts,
 * arms, or advances anything; a rejected `tabs.sendMessage` means no
 * content-script receiver exists for this tab.
 */
export async function probeOverlay(
  tabId: number,
  windowId: number,
  api: ExtensionApi = getBrowser(),
): Promise<OverlayProbeResult | null> {
  try {
    const response: unknown = await sendInvoke(tabId, windowId, 'probe', api);
    return isProbeResponse(response) ? response : { open: false };
  } catch {
    return null;
  }
}

/**
 * Arms the content script before a potentially slow thumbnail capture. An Alt
 * release observed while the overlay is still mounting is buffered and applied
 * once the tab data arrives.
 */
export async function armOverlay(
  tabId: number,
  windowId: number,
  api: ExtensionApi = getBrowser(),
): Promise<boolean> {
  try {
    const response: unknown = await sendInvoke(tabId, windowId, 'arm', api);
    return isProbeResponse(response);
  } catch {
    return false;
  }
}

/**
 * Asks a live content-script instance to mount the overlay. The service worker
 * calls this only after the capture attempt, so a fresh screenshot never
 * includes the overlay.
 */
export async function showOverlay(
  tabId: number,
  windowId: number,
  api: ExtensionApi = getBrowser(),
): Promise<boolean> {
  try {
    const response: unknown = await sendInvoke(tabId, windowId, 'show', api);
    return isProbeResponse(response) && response.open;
  } catch {
    return false;
  }
}

/** Explicitly advances selection without resending tab data or thumbnails. */
export async function advanceOverlay(
  tabId: number,
  windowId: number,
  api: ExtensionApi = getBrowser(),
): Promise<boolean> {
  try {
    const response: unknown = await sendInvoke(tabId, windowId, 'advance', api);
    return isProbeResponse(response) && response.open;
  } catch {
    return false;
  }
}

/**
 * Injects the self-contained content script into the tab. Restricted pages
 * reject here; the caller keeps the independent capture result cached and
 * treats the overlay as unavailable without throwing (REBUILD_PLAN.md,
 * Section C: protected pages).
 */
export async function injectContentScript(
  tabId: number,
  api: ExtensionApi = getBrowser(),
): Promise<boolean> {
  try {
    await api.scripting.executeScript({
      target: { tabId, allFrames: false },
      files: [CONTENT_SCRIPT_FILE],
    });
    return true;
  } catch (error) {
    console.info('[tab-switcher] overlay injection unavailable for this page', error);
    return false;
  }
}
