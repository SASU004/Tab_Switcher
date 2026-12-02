import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { onSwitcherMessage, sendRuntimeMessage } from '@/core/messaging';
import type {
  SwitcherInvokeMode,
  SwitcherMessage,
  TabSummary,
  ThumbnailMap,
} from '@/types/extension';
import { Switcher } from '@/ui/components/Switcher';
import { ThemeProvider } from '@/ui/themes/ThemeProvider';
import {
  getOverlayMountPoint,
  mountOverlay,
  removeOverlay,
} from './overlayHost';

export const OVERLAY_CONTROLLER_KEY = '__tabSwitcherOverlayController';

type ControllerGlobal = { [OVERLAY_CONTROLLER_KEY]?: OverlayController };
type ControllerScope = typeof globalThis & ControllerGlobal;

export interface OverlayController {
  /** Applies one invoke mode; returns whether the overlay is mounted. */
  invoke: (mode: SwitcherInvokeMode, tabId?: number, windowId?: number) => boolean;
  close: () => void;
  dispose: () => void;
}

interface OverlayState {
  host: HTMLElement | null;
  root: Root | null;
  tabId: number | null;
  windowId: number | null;
  tabs: TabSummary[];
  thumbnails: ThumbnailMap;
  selectedTabId: number | null;
  advanceSignal: number;
  releaseSignal: number;
  themeName: string | null;
  reduceMotion: boolean;
  /**
   * True once the first tab-data message has arrived. The switcher is not
   * rendered before this so an empty panel with the default theme never
   * paints while tab data and settings are still loading.
   */
  dataReady: boolean;
  /** True between an invocation and its Alt release/commit. */
  armed: boolean;
  /** Alt was released before the tab data or mount was ready. */
  pendingRelease: boolean;
  /** The selected tab is animating out; never cancel this path. */
  committing: boolean;
  /** Guards against a second activate-tab message for the same session. */
  activationSent: boolean;
}

function reportFailure(error: unknown): void {
  console.warn('[tab-switcher] overlay operation failed', error);
}

function sendMessage(message: SwitcherMessage): void {
  void sendRuntimeMessage(message).catch(reportFailure);
}

function createOverlayState(): OverlayState {
  return {
    host: null,
    root: null,
    tabId: null,
    windowId: null,
    tabs: [],
    thumbnails: {},
    selectedTabId: null,
    advanceSignal: 0,
    releaseSignal: 0,
    themeName: null,
    reduceMotion: false,
    dataReady: false,
    armed: false,
    pendingRelease: false,
    committing: false,
    activationSent: false,
  };
}

function createOverlayController(css: string): OverlayController {
  const state = createOverlayState();

  const isMounted = (): boolean => state.root !== null && state.host?.isConnected === true;

  /**
   * Applies a release buffered while the overlay was arming or waiting for tab
   * data. Waiting for tabs here prevents activating a tab the user never saw.
   */
  const flushPendingRelease = (): void => {
    if (!state.pendingRelease || state.committing) {
      return;
    }

    if (!isMounted() || state.tabs.length === 0) {
      return;
    }

    state.pendingRelease = false;
    state.releaseSignal += 1;
    render();
  };

  const render = (): void => {
    if (!state.root || !state.dataReady) {
      return;
    }

    state.root.render(
      createElement(
        ThemeProvider,
        { themeName: state.themeName, reduceMotion: state.reduceMotion },
        createElement(Switcher, {
          tabs: state.tabs,
          thumbnails: state.thumbnails,
          initialSelectedTabId: state.selectedTabId,
          advanceSignal: state.advanceSignal,
          releaseSignal: state.releaseSignal,
          onCommitStart: () => {
            state.committing = true;
            state.pendingRelease = false;
          },
          onActivate: (tabId: number, windowId: number) => {
            if (state.activationSent) {
              return;
            }

            state.activationSent = true;
            disposeDom();
            sendMessage({ type: 'activate-tab', tabId, windowId });
          },
        }),
      ),
    );
  };

  const disposeDom = (): void => {
    const root = state.root;
    const host = state.host;

    state.root = null;
    state.host = null;

    try {
      root?.unmount();
    } catch (error) {
      reportFailure(error);
    }

    removeOverlay(host);

    state.tabs = [];
    state.thumbnails = {};
    state.selectedTabId = null;
    state.advanceSignal = 0;
    state.releaseSignal = 0;
    state.dataReady = false;
    state.armed = false;
    state.pendingRelease = false;
    state.committing = false;
    state.activationSent = false;
  };

  /** Aborts a non-committing session: blur, hidden page, explicit close. */
  const closeAndNotify = (type: 'cancel-switcher' | 'switcher-closed'): void => {
    if (state.committing) {
      return;
    }

    const wasMounted = state.root !== null || state.host !== null;
    state.armed = false;
    state.pendingRelease = false;
    disposeDom();

    if (wasMounted) {
      sendMessage({ type });
    }
  };

  const ensureMounted = (): boolean => {
    if (isMounted()) {
      return true;
    }

    if (state.root || state.host) {
      disposeDom();
    }

    const host = mountOverlay(css);
    if (!host) {
      return false;
    }

    const mountPoint = getOverlayMountPoint(host);
    if (!mountPoint) {
      removeOverlay(host);
      return false;
    }

    state.host = host;
    state.root = createRoot(mountPoint);
    render();
    return true;
  };

  const show = (): boolean => {
    if (state.committing) {
      return false;
    }

    if (isMounted()) {
      return true;
    }

    if (!ensureMounted()) {
      return false;
    }

    sendMessage({ type: 'switcher-ready', tabId: state.tabId ?? 0 });
    flushPendingRelease();
    return true;
  };

  const advance = (): boolean => {
    if (!isMounted() || state.committing) {
      return false;
    }

    state.advanceSignal += 1;
    render();
    sendMessage({ type: 'switcher-ack', tabId: state.tabId ?? 0 });
    return true;
  };

  const invoke = (
    mode: SwitcherInvokeMode,
    tabId?: number,
    windowId?: number,
  ): boolean => {
    state.tabId = tabId ?? state.tabId;
    state.windowId = windowId ?? state.windowId;

    switch (mode) {
      case 'probe':
        return isMounted();
      case 'arm':
        if (!state.committing) {
          state.armed = true;
        }
        return isMounted();
      case 'show':
        return show();
      case 'advance':
        return advance();
    }
  };

  const handleTabData = (message: Extract<SwitcherMessage, { type: 'tab-data' }>): void => {
    // Data for a session that already closed must not be rendered by a later
    // invocation; the service worker only sends it after `show`, so nothing
    // is lost by ignoring it while unmounted.
    if (!isMounted()) {
      return;
    }

    state.tabs = message.tabs;
    state.selectedTabId = message.selectedTabId;
    state.thumbnails = {};
    state.dataReady = true;

    if (message.themeName !== undefined) {
      state.themeName = message.themeName;
    }
    if (message.reduceMotion !== undefined) {
      state.reduceMotion = message.reduceMotion;
    }

    render();
    flushPendingRelease();
  };

  const handleThumbnail = (message: Extract<SwitcherMessage, { type: 'thumbnail' }>): void => {
    if (!isMounted()) {
      return;
    }

    if (message.dataUrl === null) {
      const next = { ...state.thumbnails };
      delete next[message.tabId];
      state.thumbnails = next;
    } else {
      state.thumbnails = { ...state.thumbnails, [message.tabId]: message.dataUrl };
    }

    render();
  };

  /**
   * Alt release is observed in the page because `chrome.commands` only reports
   * key-down. A release before the overlay mounts is buffered rather than lost.
   */
  const handleKeyUp = (event: KeyboardEvent): void => {
    if (event.key !== 'Alt' || state.committing) {
      return;
    }

    if (!isMounted() && !state.armed) {
      return;
    }

    state.pendingRelease = true;
    flushPendingRelease();
  };

  const handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      closeAndNotify('switcher-closed');
    }
  };

  const handleWindowBlur = (): void => {
    closeAndNotify('switcher-closed');
  };

  const unsubscribe = onSwitcherMessage((message) => {
    switch (message.type) {
      case 'switcher-invoke':
        return {
          open: invoke(message.mode ?? 'probe', message.tabId, message.windowId),
        };
      case 'tab-data':
        handleTabData(message);
        return undefined;
      case 'thumbnail':
        handleThumbnail(message);
        return undefined;
      case 'switcher-close':
        if (!state.committing) {
          disposeDom();
        }
        return { ok: true };
      default:
        return undefined;
    }
  });

  window.addEventListener('keyup', handleKeyUp, true);
  window.addEventListener('blur', handleWindowBlur);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  const dispose = (): void => {
    window.removeEventListener('keyup', handleKeyUp, true);
    window.removeEventListener('blur', handleWindowBlur);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    unsubscribe();
    disposeDom();

    const scope = globalThis as ControllerScope;
    if (scope[OVERLAY_CONTROLLER_KEY] === controller) {
      delete scope[OVERLAY_CONTROLLER_KEY];
    }
  };

  const close = (): void => {
    closeAndNotify('cancel-switcher');
  };

  const controller: OverlayController = { invoke, close, dispose };
  return controller;
}

/**
 * Singleton bootstrap. Re-execution in the same isolated world returns the
 * existing controller, so repeated injection cannot create a second overlay or
 * duplicate keyboard/message listeners.
 */
export function bootstrapOverlayController(css: string): OverlayController {
  const scope = globalThis as ControllerScope;
  const existing = scope[OVERLAY_CONTROLLER_KEY];
  if (existing) {
    return existing;
  }

  const controller = createOverlayController(css);
  scope[OVERLAY_CONTROLLER_KEY] = controller;
  return controller;
}
