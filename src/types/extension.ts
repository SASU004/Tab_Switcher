/** Manifest-declared command that opens the switcher (see `commands` in the manifest). */
export const SWITCHER_COMMAND = 'open-switcher';

/** Tab metadata exchanged between the service worker and the injected overlay. */
export interface TabSummary {
  tabId: number;
  windowId: number;
  title: string;
  favIconUrl: string | null;
}

/**
 * Runtime message contract (REBUILD_PLAN.md, Section B.5).
 *
 * Injected UI -> service worker: switcher-ready, switcher-ack, activate-tab,
 * cancel-switcher, switcher-closed.
 * Service worker -> injected UI: switcher-invoke, switcher-state, tab-data,
 * thumbnail.
 */
export type SwitcherMessage =
  | { type: 'switcher-invoke' }
  | { type: 'switcher-ready'; tabId: number }
  | { type: 'switcher-ack'; tabId: number }
  | { type: 'switcher-state'; open: boolean }
  | { type: 'tab-data'; tabs: TabSummary[]; selectedTabId: number | null }
  | { type: 'thumbnail'; tabId: number; dataUrl: string | null }
  | { type: 'activate-tab'; tabId: number; windowId: number }
  | { type: 'cancel-switcher' }
  | { type: 'switcher-closed' };

export type SwitcherMessageType = SwitcherMessage['type'];

/** Session-cached thumbnail data URLs, keyed by tab ID. */
export type ThumbnailMap = Readonly<Record<number, string>>;
