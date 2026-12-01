import type { SwitcherMessage, TabSummary } from '@/types/extension';
import { getBrowser } from './browserAdapter';
import { isRecord } from './guards';

const MESSAGE_TYPES: ReadonlySet<string> = new Set<SwitcherMessage['type']>([
  'switcher-invoke',
  'switcher-ready',
  'switcher-ack',
  'switcher-state',
  'tab-data',
  'thumbnail',
  'activate-tab',
  'cancel-switcher',
  'switcher-closed',
]);

function isTabSummary(value: unknown): value is TabSummary {
  return (
    isRecord(value) &&
    typeof value.tabId === 'number' &&
    typeof value.windowId === 'number' &&
    typeof value.title === 'string' &&
    (value.favIconUrl === null || typeof value.favIconUrl === 'string')
  );
}

/**
 * Hand-written runtime guard for the message contract. Messages cross an
 * extension boundary, so the receiver never trusts the payload shape.
 */
export function isSwitcherMessage(value: unknown): value is SwitcherMessage {
  if (!isRecord(value) || typeof value.type !== 'string' || !MESSAGE_TYPES.has(value.type)) {
    return false;
  }

  switch (value.type) {
    case 'switcher-ready':
    case 'switcher-ack':
      return typeof value.tabId === 'number';
    case 'switcher-state':
      return typeof value.open === 'boolean';
    case 'tab-data':
      return (
        Array.isArray(value.tabs) &&
        value.tabs.every(isTabSummary) &&
        (value.selectedTabId === null || typeof value.selectedTabId === 'number')
      );
    case 'thumbnail':
      return (
        typeof value.tabId === 'number' &&
        (value.dataUrl === null || typeof value.dataUrl === 'string')
      );
    case 'activate-tab':
      return typeof value.tabId === 'number' && typeof value.windowId === 'number';
    case 'switcher-invoke':
    case 'cancel-switcher':
    case 'switcher-closed':
      return true;
    default:
      return false;
  }
}

export async function sendRuntimeMessage(message: SwitcherMessage): Promise<unknown> {
  return getBrowser().runtime.sendMessage(message);
}

export type SwitcherMessageHandler = (
  message: SwitcherMessage,
  sender: chrome.runtime.MessageSender,
) => void | Promise<unknown>;

/** Subscribes to switcher messages; returns an unsubscribe function. */
export function onSwitcherMessage(handler: SwitcherMessageHandler): () => void {
  const listener = (
    message: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void,
  ): boolean | undefined => {
    if (!isSwitcherMessage(message)) {
      return undefined;
    }

    const result = handler(message, sender);
    if (result instanceof Promise) {
      result.then(sendResponse, () => sendResponse(undefined));
      return true;
    }

    return undefined;
  };

  const runtime = getBrowser().runtime;
  runtime.onMessage.addListener(listener);

  return () => {
    runtime.onMessage.removeListener(listener);
  };
}
