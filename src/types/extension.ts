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
 * Service worker -> injected UI: switcher-invoke, switcher-state, switcher-close,
 * tab-data, thumbnail.
 */
export type SwitcherInvokeMode = 'probe' | 'arm' | 'show' | 'advance';

export type SwitcherMessage =
  | {
      type: 'switcher-invoke';
      /** Filled in by the service worker so the overlay can identify itself. */
      tabId?: number;
      windowId?: number;
      /**
       * `probe` only reports whether the overlay is open; `arm` starts
       * buffering Alt release before the overlay mounts; `show` mounts it;
       * `advance` moves the selection. Defaults to `probe`.
       */
      mode?: SwitcherInvokeMode;
    }
  | { type: 'switcher-ready'; tabId: number }
  | { type: 'switcher-ack'; tabId: number }
  | { type: 'switcher-state'; open: boolean }
  | {
      type: 'tab-data';
      tabs: TabSummary[];
      selectedTabId: number | null;
      themeName?: string | null;
      reduceMotion?: boolean;
    }
  | { type: 'thumbnail'; tabId: number; dataUrl: string | null }
  | { type: 'activate-tab'; tabId: number; windowId: number }
  | { type: 'cancel-switcher' }
  | { type: 'switcher-closed' }
  | { type: 'switcher-close' };

export type SwitcherMessageType = SwitcherMessage['type'];

/** Session-cached thumbnail data URLs, keyed by tab ID. */
export type ThumbnailMap = Readonly<Record<number, string>>;
