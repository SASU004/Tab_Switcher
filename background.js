/*
 * Brave Tab Switcher - background service worker.
 *
 * Responsibilities:
 *  - Maintain a per-window Most Recently Used (MRU) list of tab ids.
 *  - Persist the list in chrome.storage.session (survives service worker
 *    restarts) and self-heal it against the real tab list.
 *  - Open the in-page overlay, or a standalone popup window when content
 *    scripts are not allowed (brave:// pages, Web Store, PDF viewer, ...).
 *  - Handle the keyboard command and turn repeated presses into "next tab".
 */
'use strict';

importScripts('hotkey.js');

const MRU_STORAGE_KEY = 'tabSwitcher.mru.v1';
const COMMAND_NAME = 'open-tab-switcher';
const BACKUP_COMMAND_NAME = 'open-tab-switcher-backup';
const COMMAND_NAMES = new Set([COMMAND_NAME, BACKUP_COMMAND_NAME]);
const CUSTOM_HOTKEY_KEY = globalThis.TabSwitcherHotkey
  ? globalThis.TabSwitcherHotkey.STORAGE_KEY
  : 'tabSwitcher.customHotkey';

// Ctrl+Space is often reserved by an input method (especially on Windows) or
// by another extension, which leaves the Commands API command unassigned.
// Alt+Q is far less contested and still works as a hold-to-cycle gesture.
const DEFAULT_SHORTCUT_WINDOWS = 'Alt+Q';
const DEFAULT_SHORTCUT_MAC = 'Alt+Q';

// Tab thumbnails. captureVisibleTab can be called at most twice per second, so
// captures are delayed until a tab has settled and then serialized. Images are
// downscaled, kept in session storage for worker restarts, and also cached by
// URL in local storage so previews survive a browser restart.
const THUMB_STORAGE_KEY = 'tabSwitcher.thumbs.v1';
// A second, persistent cache keyed by page URL. Tab ids change when Brave
// restarts, so the session cache cannot give a preview to a tab that has never
// been activated in this session. URL-keyed previews fill that gap.
const THUMB_URL_STORAGE_KEY = 'tabSwitcher.thumbsByUrl.v1';
const FORCE_WINDOW_KEY = 'tabSwitcher.forceWindow';
// The earlier default was "standalone window everywhere", which hides the
// switcher behind normal pages because an unfocused popup cannot be seen and
// cannot blur the page. Migrate once to the visible in-page overlay with blur.
const FORCE_WINDOW_MIGRATED_KEY = 'tabSwitcher.forceWindow.migrated.v2';
const THUMB_LIMIT = 36;
const THUMB_URL_LIMIT = 28;
// Keep well under the 1 MB session-storage quota used by older Chromium builds,
// so thumbnail writes can never crowd out the (tiny) MRU record.
const THUMB_MAX_TOTAL_CHARS = 900000;
const THUMB_URL_MAX_TOTAL_CHARS = 700000;
const THUMB_CAPTURE_DELAY = 240;
const THUMB_CAPTURE_MIN_INTERVAL = 600;
const THUMB_MAX_WIDTH = 480;
const THUMB_QUALITY = 0.62;
const THUMB_SNAPSHOT_BUDGET = 900000;

// chrome.storage.session is available in Chromium 102+. Fall back to local
// storage on the off chance it is missing; stale ids are filtered on startup.
const storageArea = chrome.storage.session || chrome.storage.local;

const state = {
  byWindow: new Map(),
  initialized: false
};

// tabId -> { dataUrl, url, capturedAt }
const thumbnails = new Map();
// stable page key -> { dataUrl, capturedAt }
const thumbnailsByUrl = new Map();
// Pre-blurred backdrops are tiny JPEGs. Doing the blur once here keeps the
// compositor free during the open/close animation.
const blurredBackdrops = new Map();
const BLURRED_BACKDROP_LIMIT = 8;
let thumbPersistTimer = null;
let thumbPersistChain = Promise.resolve();
let thumbUrlPersistTimer = null;
let thumbUrlPersistChain = Promise.resolve();
let forceWindow = false;
const captureState = {
  timer: null,
  windowId: null,
  tabId: null,
  inFlight: false,
  lastAt: 0,
  retries: 0
};

let initPromise = null;
let persistChain = Promise.resolve();
let persistScheduled = false;
let commandQueue = Promise.resolve();
let defaultShortcutPromise = null;
let lastShortcutSignalAt = 0;
let switcherCssPromise = null;

/**
 * The currently visible switcher, if any.
 * { mode: 'content'|'popup', tabId, windowId, sourceWindowId,
 *   popupWindowId, ready }
 */
let activeOverlay = null;

/* ------------------------------------------------------------------ helpers */

function getWindowList(windowId) {
  let list = state.byWindow.get(windowId);
  if (!list) {
    list = [];
    state.byWindow.set(windowId, list);
  }
  return list;
}

function removeTabEverywhere(tabId) {
  for (const list of state.byWindow.values()) {
    const index = list.indexOf(tabId);
    if (index !== -1) {
      list.splice(index, 1);
    }
  }
}

function touchTab(windowId, tabId) {
  const list = getWindowList(windowId);
  const index = list.indexOf(tabId);
  if (index !== -1) {
    list.splice(index, 1);
  }
  list.unshift(tabId);
}

function serializeState() {
  const byWindow = {};
  for (const [windowId, list] of state.byWindow) {
    byWindow[String(windowId)] = list.slice();
  }
  return {
    version: 1,
    updatedAt: Date.now(),
    byWindow
  };
}

function persistNow() {
  if (!state.initialized) {
    return persistChain;
  }
  const payload = {};
  payload[MRU_STORAGE_KEY] = serializeState();
  persistChain = persistChain
    .then(() => storageArea.set(payload))
    .catch((error) => {
      console.warn('[TabSwitcher] Could not persist MRU state:', error);
    });
  return persistChain;
}

function schedulePersist() {
  if (persistScheduled) {
    return;
  }
  persistScheduled = true;
  setTimeout(() => {
    persistScheduled = false;
    void persistNow();
  }, 60);
}

function withState(callback) {
  return initPromise
    .then(callback)
    .catch((error) => {
      console.warn('[TabSwitcher] State operation failed:', error);
    });
}

/* ------------------------------------------------------------- initial load */

async function init() {
  let stored = {};
  let storedThumbs = null;
  try {
    const data = await storageArea.get([MRU_STORAGE_KEY, THUMB_STORAGE_KEY]);
    stored = (data && data[MRU_STORAGE_KEY]) || {};
    storedThumbs = (data && data[THUMB_STORAGE_KEY]) || null;
  } catch (error) {
    console.warn('[TabSwitcher] Could not read stored state:', error);
  }

  try {
    const local = await chrome.storage.local.get([
      THUMB_URL_STORAGE_KEY,
      FORCE_WINDOW_KEY,
      FORCE_WINDOW_MIGRATED_KEY
    ]);
    const urlRecord = local && local[THUMB_URL_STORAGE_KEY];
    if (urlRecord && urlRecord.byUrl && typeof urlRecord.byUrl === 'object') {
      for (const [key, entry] of Object.entries(urlRecord.byUrl)) {
        if (
          key &&
          entry &&
          typeof entry.dataUrl === 'string' &&
          entry.dataUrl.startsWith('data:image/')
        ) {
          thumbnailsByUrl.set(key, {
            dataUrl: entry.dataUrl,
            capturedAt: Number(entry.capturedAt) || 0
          });
        }
      }
      trimUrlThumbnails();
    }
    const migrated = Boolean(local && local[FORCE_WINDOW_MIGRATED_KEY]);
    const hasPref = Object.prototype.hasOwnProperty.call(local || {}, FORCE_WINDOW_KEY);
    if (!migrated) {
      // Reset the old implicit "true" so normal tabs show the visible, blurred
      // overlay again. The user can re-enable standalone mode in options.
      forceWindow = false;
      const migration = {};
      migration[FORCE_WINDOW_KEY] = false;
      migration[FORCE_WINDOW_MIGRATED_KEY] = true;
      void chrome.storage.local.set(migration).catch(() => {});
    } else {
      forceWindow = hasPref ? Boolean(local[FORCE_WINDOW_KEY]) : false;
    }
  } catch (error) {
    /* URL previews and the display preference are optional. */
  }

  const tabs = await chrome.tabs.query({});
  const byWindow = new Map();
  for (const tab of tabs) {
    if (tab.id == null || tab.windowId == null) {
      continue;
    }
    if (!byWindow.has(tab.windowId)) {
      byWindow.set(tab.windowId, []);
    }
    byWindow.get(tab.windowId).push(tab);
  }

  const nextState = new Map();
  for (const [windowId, windowTabs] of byWindow) {
    const validIds = new Set(windowTabs.map((tab) => tab.id));
    const saved = Array.isArray(stored[String(windowId)])
      ? stored[String(windowId)]
      : Array.isArray(stored[windowId])
        ? stored[windowId]
        : [];
    const ordered = [];
    const seen = new Set();

    for (const rawId of saved) {
      const id = Number(rawId);
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    }

    windowTabs
      .slice()
      .sort((a, b) => a.index - b.index)
      .forEach((tab) => {
        if (!seen.has(tab.id)) {
          seen.add(tab.id);
          ordered.push(tab.id);
        }
      });

    const active = windowTabs.find((tab) => tab.active);
    if (active) {
      const index = ordered.indexOf(active.id);
      if (index > 0) {
        ordered.splice(index, 1);
        ordered.unshift(active.id);
      }
    }

    nextState.set(windowId, ordered);
  }

  if (storedThumbs && storedThumbs.byTab && typeof storedThumbs.byTab === 'object') {
    const liveTabs = new Map(tabs.map((tab) => [tab.id, tab]));
    for (const [rawId, entry] of Object.entries(storedThumbs.byTab)) {
      const id = Number(rawId);
      if (!Number.isFinite(id) || !entry || typeof entry.dataUrl !== 'string') {
        continue;
      }
      if (!entry.dataUrl.startsWith('data:image/')) {
        continue;
      }
      const liveTab = liveTabs.get(id);
      if (!liveTab) {
        continue;
      }
      const entryUrl = typeof entry.url === 'string' ? entry.url : '';
      const liveUrl = liveTab.url || liveTab.pendingUrl || '';
      if (entryUrl && liveUrl && entryUrl !== liveUrl) {
        continue;
      }
      thumbnails.set(id, {
        dataUrl: entry.dataUrl,
        url: entryUrl,
        capturedAt: Number(entry.capturedAt) || Date.now()
      });
    }
    trimThumbnails();
    scheduleThumbPersist();
  }

  state.byWindow = nextState;
  state.initialized = true;
  await persistNow();

  // Give the tab the user is already looking at a preview immediately after a
  // restart. Other tabs reuse the URL-keyed cache until they are activated.
  for (const tab of tabs) {
    if (tab.active && tab.windowId != null && canCaptureUrl(tab.url || tab.pendingUrl || '')) {
      scheduleThumbnailCapture(tab.windowId, tab.id);
      break;
    }
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[FORCE_WINDOW_KEY]) {
    return;
  }
  forceWindow = Boolean(changes[FORCE_WINDOW_KEY].newValue);
});

initPromise = init().catch((error) => {
  console.error('[TabSwitcher] Initialisation failed:', error);
  state.initialized = true;
});

/* ---------------------------------------------------------- tab thumbnails */

function thumbnailChars(entry) {
  return entry && typeof entry.dataUrl === 'string' ? entry.dataUrl.length : 0;
}

function trimThumbnails() {
  let total = 0;
  for (const entry of thumbnails.values()) {
    total += thumbnailChars(entry);
  }
  if (thumbnails.size <= THUMB_LIMIT && total <= THUMB_MAX_TOTAL_CHARS) {
    return false;
  }

  const oldest = Array.from(thumbnails.entries()).sort(
    (a, b) => (a[1].capturedAt || 0) - (b[1].capturedAt || 0)
  );
  let index = 0;
  let changed = false;
  while (
    (thumbnails.size > THUMB_LIMIT || total > THUMB_MAX_TOTAL_CHARS) &&
    index < oldest.length
  ) {
    const [id, entry] = oldest[index];
    index += 1;
    if (thumbnails.delete(id)) {
      total -= thumbnailChars(entry);
      changed = true;
    }
  }
  return changed;
}

function previewUrlKey(url) {
  if (typeof url !== 'string' || !url) {
    return '';
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'file:') {
      return url.split('#')[0];
    }
    const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '');
    return parsed.protocol + '//' + parsed.host + path;
  } catch (error) {
    return url.split('#')[0];
  }
}

function trimUrlThumbnails() {
  let total = 0;
  for (const entry of thumbnailsByUrl.values()) {
    total += thumbnailChars(entry);
  }
  if (thumbnailsByUrl.size <= THUMB_URL_LIMIT && total <= THUMB_URL_MAX_TOTAL_CHARS) {
    return false;
  }

  const oldest = Array.from(thumbnailsByUrl.entries()).sort(
    (a, b) => (a[1].capturedAt || 0) - (b[1].capturedAt || 0)
  );
  let index = 0;
  let changed = false;
  while (
    (thumbnailsByUrl.size > THUMB_URL_LIMIT || total > THUMB_URL_MAX_TOTAL_CHARS) &&
    index < oldest.length
  ) {
    const [key, entry] = oldest[index];
    index += 1;
    if (thumbnailsByUrl.delete(key)) {
      total -= thumbnailChars(entry);
      changed = true;
    }
  }
  return changed;
}

function serializeUrlThumbnails() {
  const byUrl = {};
  for (const [key, entry] of thumbnailsByUrl) {
    byUrl[key] = {
      dataUrl: entry.dataUrl,
      capturedAt: entry.capturedAt || 0
    };
  }
  return { version: 1, updatedAt: Date.now(), byUrl };
}

function scheduleUrlThumbPersist() {
  if (thumbUrlPersistTimer) {
    return;
  }
  thumbUrlPersistTimer = setTimeout(() => {
    thumbUrlPersistTimer = null;
    void persistUrlThumbnails();
  }, 1200);
}

function persistUrlThumbnails() {
  const payload = {};
  payload[THUMB_URL_STORAGE_KEY] = serializeUrlThumbnails();
  thumbUrlPersistChain = thumbUrlPersistChain
    .then(() => chrome.storage.local.set(payload))
    .catch((error) => {
      console.warn('[TabSwitcher] Could not persist URL previews:', error);
    });
  return thumbUrlPersistChain;
}

function serializeThumbnails() {
  const byTab = {};
  for (const [tabId, entry] of thumbnails) {
    byTab[String(tabId)] = {
      dataUrl: entry.dataUrl,
      url: entry.url || '',
      capturedAt: entry.capturedAt || 0
    };
  }
  return { version: 1, updatedAt: Date.now(), byTab };
}

function scheduleThumbPersist() {
  if (thumbPersistTimer) {
    return;
  }
  thumbPersistTimer = setTimeout(() => {
    thumbPersistTimer = null;
    void persistThumbnails();
  }, 900);
}

function persistThumbnails() {
  const payload = {};
  payload[THUMB_STORAGE_KEY] = serializeThumbnails();
  thumbPersistChain = thumbPersistChain
    .then(() => storageArea.set(payload))
    .catch(async (error) => {
      // Session storage has a small quota on older Chromium versions. Drop the
      // oldest half and retry once instead of failing every future write.
      console.warn('[TabSwitcher] Could not persist thumbnails:', error);
      const oldest = Array.from(thumbnails.entries()).sort(
        (a, b) => (a[1].capturedAt || 0) - (b[1].capturedAt || 0)
      );
      const drop = Math.ceil(oldest.length / 2);
      for (let index = 0; index < drop; index += 1) {
        thumbnails.delete(oldest[index][0]);
      }
      const retry = {};
      retry[THUMB_STORAGE_KEY] = serializeThumbnails();
      try {
        await storageArea.set(retry);
      } catch (retryError) {
        /* Previews still work from memory for this worker lifetime. */
      }
    });
  return thumbPersistChain;
}

function setThumbnail(tabId, url, dataUrl) {
  if (tabId == null || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return;
  }
  thumbnails.set(tabId, {
    dataUrl,
    url: url || '',
    capturedAt: Date.now()
  });
  trimThumbnails();
  scheduleThumbPersist();

  const key = previewUrlKey(url);
  if (key) {
    thumbnailsByUrl.set(key, { dataUrl, capturedAt: Date.now() });
    trimUrlThumbnails();
    scheduleUrlThumbPersist();
  }
}

function deleteThumbnail(tabId) {
  if (thumbnails.delete(tabId)) {
    scheduleThumbPersist();
  }
}

function canCaptureUrl(url) {
  return /^(https?|file):/i.test(url || '');
}

function scheduleThumbnailCapture(windowId, tabId) {
  if (windowId == null) {
    return;
  }
  if (captureState.tabId !== tabId) {
    captureState.retries = 0;
  }
  captureState.windowId = windowId;
  captureState.tabId = tabId == null ? null : tabId;
  if (captureState.timer) {
    clearTimeout(captureState.timer);
  }
  captureState.timer = setTimeout(() => {
    captureState.timer = null;
    void runThumbnailCapture();
  }, THUMB_CAPTURE_DELAY);
}

async function runThumbnailCapture() {
  if (captureState.inFlight) {
    scheduleThumbnailCapture(captureState.windowId, captureState.tabId);
    return;
  }

  const windowId = captureState.windowId;
  if (windowId == null) {
    return;
  }

  // Never capture while our own overlay or fallback window is showing; it would
  // end up in the thumbnail (and the fallback window hides the source window).
  if (activeOverlay) {
    return;
  }

  let tab = null;
  try {
    const tabs = await chrome.tabs.query({ active: true, windowId });
    tab = tabs && tabs[0] ? tabs[0] : null;
  } catch (error) {
    return;
  }

  if (!tab || tab.id == null) {
    return;
  }
  if (captureState.tabId != null && tab.id !== captureState.tabId) {
    return;
  }
  if (tab.status === 'loading') {
    if (captureState.retries < 10) {
      captureState.retries += 1;
      scheduleThumbnailCapture(windowId, tab.id);
    }
    return;
  }
  captureState.retries = 0;

  const tabUrl = tab.url || tab.pendingUrl || '';
  if (!canCaptureUrl(tabUrl)) {
    return;
  }

  const wait = THUMB_CAPTURE_MIN_INTERVAL - (Date.now() - captureState.lastAt);
  if (wait > 0) {
    if (captureState.timer) {
      clearTimeout(captureState.timer);
    }
    captureState.timer = setTimeout(() => {
      captureState.timer = null;
      void runThumbnailCapture();
    }, wait);
    return;
  }

  captureState.inFlight = true;
  captureState.lastAt = Date.now();
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, {
      format: 'jpeg',
      quality: 72
    });

    let stillActive = null;
    try {
      const [current] = await chrome.tabs.query({ active: true, windowId });
      stillActive = current || null;
    } catch (error) {
      stillActive = null;
    }

    const currentUrl = stillActive ? stillActive.url || stillActive.pendingUrl || '' : '';
    if (
      !dataUrl ||
      activeOverlay ||
      (stillActive && stillActive.id !== tab.id) ||
      (currentUrl && tabUrl && currentUrl !== tabUrl)
    ) {
      return;
    }

    const shrunk = await shrinkDataUrl(dataUrl);
    setThumbnail(tab.id, tabUrl, shrunk);
  } catch (error) {
    // Protected pages, missing file access, and capture quota errors all land
    // here. A missing thumbnail is cosmetic, so just skip it.
  } finally {
    captureState.inFlight = false;
  }
}

function blobToDataUrl(blob) {
  return blob.arrayBuffer().then((buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let index = 0; index < bytes.length; index += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk));
    }
    return 'data:' + (blob.type || 'image/jpeg') + ';base64,' + btoa(binary);
  });
}

async function shrinkDataUrl(dataUrl) {
  try {
    if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
      return dataUrl;
    }
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, THUMB_MAX_WIDTH / bitmap.width);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) {
      if (typeof bitmap.close === 'function') {
        bitmap.close();
      }
      return dataUrl;
    }
    context.drawImage(bitmap, 0, 0, width, height);
    if (typeof bitmap.close === 'function') {
      bitmap.close();
    }
    const shrunk = await canvas.convertToBlob({ type: 'image/jpeg', quality: THUMB_QUALITY });
    if (!shrunk || !shrunk.size) {
      return dataUrl;
    }
    return await blobToDataUrl(shrunk);
  } catch (error) {
    return dataUrl;
  }
}

/* --------------------------------------------------------------- MRU events */

chrome.tabs.onActivated.addListener((activeInfo) => {
  scheduleThumbnailCapture(activeInfo.windowId, activeInfo.tabId);

  withState(() => {
    touchTab(activeInfo.windowId, activeInfo.tabId);

    if (
      activeOverlay &&
      activeOverlay.mode === 'content' &&
      activeOverlay.windowId === activeInfo.windowId &&
      activeOverlay.tabId !== activeInfo.tabId
    ) {
      closeContentOverlay('external-activation');
    }

    schedulePersist();
  });
});

chrome.tabs.onCreated.addListener((tab) => {
  withState(() => {
    if (tab.id == null || tab.windowId == null) {
      return;
    }
    const list = getWindowList(tab.windowId);
    if (tab.active) {
      touchTab(tab.windowId, tab.id);
    } else if (!list.includes(tab.id)) {
      list.push(tab.id);
    }
    schedulePersist();
  });
});

chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  deleteThumbnail(tabId);

  withState(() => {
    removeTabEverywhere(tabId);

    if (activeOverlay) {
      const overlayTabGone = activeOverlay.tabId === tabId;
      const overlayWindowGone =
        activeOverlay.mode === 'popup' &&
        activeOverlay.popupWindowId === removeInfo.windowId;
      const sourceWindowGone =
        activeOverlay.mode === 'popup' &&
        activeOverlay.sourceWindowId === removeInfo.windowId;

      if (overlayTabGone || overlayWindowGone) {
        clearActiveOverlay();
      } else if (sourceWindowGone) {
        closePopupOverlay();
      }
    }

    schedulePersist();
  });
});

chrome.tabs.onAttached.addListener((tabId, attachInfo) => {
  withState(async () => {
    removeTabEverywhere(tabId);
    try {
      const tab = await chrome.tabs.get(tabId);
      const list = getWindowList(attachInfo.newWindowId);
      if (tab.active) {
        touchTab(attachInfo.newWindowId, tabId);
      } else if (!list.includes(tabId)) {
        list.push(tabId);
      }
    } catch (error) {
      touchTab(attachInfo.newWindowId, tabId);
    }
    schedulePersist();
  });
});

chrome.tabs.onDetached.addListener((tabId, detachInfo) => {
  withState(() => {
    const list = state.byWindow.get(detachInfo.oldWindowId);
    if (list) {
      const index = list.indexOf(tabId);
      if (index !== -1) {
        list.splice(index, 1);
      }
    }
    schedulePersist();
  });
});

chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
  const thumbnail = thumbnails.get(removedTabId);
  if (thumbnail) {
    thumbnails.delete(removedTabId);
    thumbnails.set(addedTabId, thumbnail);
    scheduleThumbPersist();
  }

  withState(async () => {
    for (const list of state.byWindow.values()) {
      const index = list.indexOf(removedTabId);
      if (index !== -1) {
        list[index] = addedTabId;
      }
    }
    // A prerendered/replaced tab can become the active one immediately.
    try {
      const tab = await chrome.tabs.get(addedTabId);
      if (tab && tab.active && tab.windowId != null) {
        touchTab(tab.windowId, addedTabId);
      }
    } catch (error) {
      /* Tab disappeared again. */
    }
    schedulePersist();
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === 'loading') {
    // The old screenshot belongs to the previous document.
    deleteThumbnail(tabId);
  }

  if (
    changeInfo.status === 'complete' &&
    tab &&
    tab.active &&
    tab.windowId != null &&
    canCaptureUrl(tab.url || tab.pendingUrl || '')
  ) {
    scheduleThumbnailCapture(tab.windowId, tabId);
  } else if (
    changeInfo.url &&
    changeInfo.status !== 'loading' &&
    tab &&
    tab.active &&
    tab.windowId != null &&
    canCaptureUrl(changeInfo.url)
  ) {
    // Single-page-app navigation: no load cycle will fire, so refresh anyway.
    scheduleThumbnailCapture(tab.windowId, tabId);
  }

  if (!activeOverlay || activeOverlay.mode !== 'content' || activeOverlay.tabId !== tabId) {
    return;
  }
  if (changeInfo.status === 'loading') {
    // The document (and therefore the overlay) is being replaced.
    activeOverlay = null;
  }
});

chrome.windows.onRemoved.addListener((windowId) => {
  withState(() => {
    state.byWindow.delete(windowId);

    if (activeOverlay) {
      if (activeOverlay.mode === 'popup' && activeOverlay.popupWindowId === windowId) {
        clearActiveOverlay();
      } else if (activeOverlay.mode === 'popup' && activeOverlay.sourceWindowId === windowId) {
        closePopupOverlay();
      }
    }

    schedulePersist();
  });
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    return;
  }

  scheduleThumbnailCapture(windowId, null);

  // Switching to another browser window should dismiss an in-page overlay
  // even if the page never received a blur event (for example when focus was
  // inside a cross-origin iframe).
  if (
    activeOverlay &&
    activeOverlay.mode === 'content' &&
    activeOverlay.windowId !== windowId
  ) {
    closeContentOverlay('window-blur');
  }

  withState(async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (tab && tab.id != null) {
        touchTab(windowId, tab.id);
        schedulePersist();
      }
    } catch (error) {
      /* Window disappeared between the event and the query. */
    }
  });
});

/* ------------------------------------------------------------- tab snapshots */

async function reconcileWindow(windowId, tabs) {
  const validIds = new Set(tabs.map((tab) => tab.id));
  const list = getWindowList(windowId);
  const next = [];
  const seen = new Set();

  for (const id of list) {
    if (validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      next.push(id);
    }
  }

  tabs
    .slice()
    .sort((a, b) => a.index - b.index)
    .forEach((tab) => {
      if (!seen.has(tab.id)) {
        seen.add(tab.id);
        next.push(tab.id);
      }
    });

  const active = tabs.find((tab) => tab.active);
  if (active) {
    const index = next.indexOf(active.id);
    if (index > 0) {
      next.splice(index, 1);
      next.unshift(active.id);
    }
  }

  const changed =
    list.length !== next.length || list.some((id, index) => id !== next[index]);
  state.byWindow.set(windowId, next);

  if (changed) {
    schedulePersist();
  }
  return next;
}

// Content scripts cannot fetch chrome-extension:// resources from page context.
// Fetch once here, from the extension's own origin, and hand the text to the
// overlay through a message instead.
function getSwitcherCss() {
  if (!switcherCssPromise) {
    switcherCssPromise = fetch(chrome.runtime.getURL('switcher.css'))
      .then((response) => (response && response.ok ? response.text() : ''))
      .catch(() => '');
  }
  return switcherCssPromise;
}

async function blobToDataUrl(blob) {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = '';
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk));
  }
  return 'data:' + (blob.type || 'image/jpeg') + ';base64,' + btoa(binary);
}

async function blurBackdrop(dataUrl) {
  if (!dataUrl) {
    return '';
  }
  if (blurredBackdrops.has(dataUrl)) {
    return blurredBackdrops.get(dataUrl);
  }
  if (
    typeof OffscreenCanvas !== 'function' ||
    typeof createImageBitmap !== 'function' ||
    typeof btoa !== 'function'
  ) {
    return '';
  }

  try {
    const response = await fetch(dataUrl);
    const source = await response.blob();
    const bitmap = await createImageBitmap(source);
    const canvas = new OffscreenCanvas(320, 200);
    const context = canvas.getContext('2d');
    if (!context) {
      return '';
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    try {
      context.filter = 'blur(14px) saturate(1.35) brightness(0.62)';
    } catch (error) {
      /* Older Chromium: the low-resolution upscale still softens it. */
    }
    context.drawImage(bitmap, 0, 0, 320, 200);
    if (typeof bitmap.close === 'function') {
      bitmap.close();
    }
    const output = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.6 });
    const result = await blobToDataUrl(output);
    blurredBackdrops.set(dataUrl, result);
    if (blurredBackdrops.size > BLURRED_BACKDROP_LIMIT) {
      const oldest = blurredBackdrops.keys().next().value;
      blurredBackdrops.delete(oldest);
    }
    return result;
  } catch (error) {
    return '';
  }
}

async function buildSnapshot(windowId) {
  const tabs = await chrome.tabs.query({ windowId });
  await reconcileWindow(windowId, tabs);

  const mru = state.byWindow.get(windowId) || [];
  const byId = new Map(tabs.map((tab) => [tab.id, tab]));
  const ordered = [];

  for (const id of mru) {
    const tab = byId.get(id);
    if (tab) {
      ordered.push(tab);
      byId.delete(id);
    }
  }

  Array.from(byId.values())
    .sort((a, b) => a.index - b.index)
    .forEach((tab) => ordered.push(tab));

  const activeTab = ordered.find((tab) => tab.active) || tabs.find((tab) => tab.active);
  const activeTabId = activeTab ? activeTab.id : null;

  // Both renderers use a heavily blurred copy of the source page as their
  // frosted backdrop. A cached screenshot avoids another capture whenever one
  // is already available.
  let backdrop = '';
  if (activeTab && canCaptureUrl(activeTab.url || activeTab.pendingUrl || '')) {
    const cached = thumbnails.get(activeTab.id);
    const cachedUrl = cached && cached.url ? cached.url : '';
    const currentUrl = activeTab.url || activeTab.pendingUrl || '';
    if (cached && cached.dataUrl && (!cachedUrl || cachedUrl === currentUrl)) {
      backdrop = cached.dataUrl;
    } else {
      try {
        const shot = await chrome.tabs.captureVisibleTab(windowId, {
          format: 'jpeg',
          quality: 62
        });
        if (shot) {
          backdrop = await shrinkDataUrl(shot);
        }
      } catch (error) {
        /* Protected pages simply keep the Catppuccin gradient backdrop. */
      }
    }
  }

  // Pre-blur once, then send the tiny JPEG. If the worker cannot rasterize it,
  // the CSS keeps its fallback blur.
  let backdropBlurred = false;
  if (backdrop) {
    const blurred = await blurBackdrop(backdrop);
    if (blurred) {
      backdrop = blurred;
      backdropBlurred = true;
    }
  }

  // Keep the message bounded: include thumbnails in MRU order until the budget
  // is used up. The most relevant cards (the ones nearest the selection) win.
  let thumbnailBudget = Math.max(0, THUMB_SNAPSHOT_BUDGET - backdrop.length);

  const items = ordered
    .filter((tab) => tab.id !== activeTabId)
    .map((tab) => {
      const url = tab.url || tab.pendingUrl || '';
      const entry = thumbnails.get(tab.id);
      const urlEntry = entry ? null : thumbnailsByUrl.get(previewUrlKey(url));
      let thumbnail = '';
      if (
        entry &&
        entry.dataUrl &&
        (!entry.url || !url || entry.url === url) &&
        entry.dataUrl.length <= thumbnailBudget
      ) {
        thumbnail = entry.dataUrl;
        thumbnailBudget -= entry.dataUrl.length;
      } else if (urlEntry && urlEntry.dataUrl && urlEntry.dataUrl.length <= thumbnailBudget) {
        // A tab opened in a new session has a new id, so the session cache
        // cannot know it. Reuse the preview captured for this page before.
        thumbnail = urlEntry.dataUrl;
        thumbnailBudget -= urlEntry.dataUrl.length;
      }
      return {
        id: tab.id,
        title: tab.title || '',
        url,
        favIconUrl: tab.favIconUrl || '',
        thumbnail,
        pinned: Boolean(tab.pinned),
        audible: Boolean(tab.audible),
        windowId: tab.windowId,
        index: tab.index
      };
    });

  return {
    windowId,
    activeTabId,
    backdrop,
    backdropBlurred,
    tabs: items
  };
}

/* ------------------------------------------------------------ shortcut info */

async function getDefaultShortcut() {
  if (!defaultShortcutPromise) {
    defaultShortcutPromise = (async () => {
      try {
        const info = await chrome.runtime.getPlatformInfo();
        return info && info.os === 'mac' ? DEFAULT_SHORTCUT_MAC : DEFAULT_SHORTCUT_WINDOWS;
      } catch (error) {
        return DEFAULT_SHORTCUT_WINDOWS;
      }
    })();
  }
  return defaultShortcutPromise;
}

async function getAssignedShortcut() {
  try {
    const commands = await chrome.commands.getAll();
    const primary = commands.find((item) => item.name === COMMAND_NAME);
    if (primary && primary.shortcut) {
      return primary.shortcut;
    }
    const backup = commands.find((item) => item.name === BACKUP_COMMAND_NAME);
    if (backup && backup.shortcut) {
      return backup.shortcut;
    }
  } catch (error) {
    /* Commands API unavailable; the action button still works. */
  }
  return '';
}

async function getCustomShortcut() {
  try {
    const data = await chrome.storage.local.get(CUSTOM_HOTKEY_KEY);
    const value = data && data[CUSTOM_HOTKEY_KEY];
    return typeof value === 'string' ? value : '';
  } catch (error) {
    return '';
  }
}

async function getShortcutInfo(preferredChord) {
  const assignedShortcut = await getAssignedShortcut();
  const customShortcut = await getCustomShortcut();
  const fallback = await getDefaultShortcut();
  // The chord that actually opened the switcher wins, so the footer always
  // describes the keys the user just pressed. Otherwise prefer the in-page
  // hotkey, then the browser command, then the advertised default.
  const shortcut = preferredChord || customShortcut || assignedShortcut || fallback;
  const hotkey = globalThis.TabSwitcherHotkey;
  const description = hotkey
    ? hotkey.describe(shortcut)
    : { valid: false, modifier: null, modifierLabel: 'Alt', requiredModifiers: ['Alt'], keyLabel: 'Q' };

  return {
    shortcut,
    assignedShortcut,
    customShortcut,
    assigned: Boolean(assignedShortcut),
    modifier: description.modifier,
    modifierLabel: description.modifierLabel,
    requiredModifiers: description.requiredModifiers,
    keyLabel: description.keyLabel
  };
}

async function shortcutForCommand(name) {
  try {
    const commands = await chrome.commands.getAll();
    const found = commands.find((item) => item.name === name);
    return found && found.shortcut ? found.shortcut : '';
  } catch (error) {
    return '';
  }
}

/* -------------------------------------------------------------- overlay open */

async function ensureContentScript(tabId) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, { type: 'ts:ping' }, { frameId: 0 });
    if (response && response.ok) {
      return true;
    }
  } catch (error) {
    /* Not injected yet (tab opened before install/reload), try injection. */
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: ['hotkey.js']
    });
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: ['ui.js']
    });
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: ['content.js']
    });
    const response = await chrome.tabs.sendMessage(tabId, { type: 'ts:ping' }, { frameId: 0 });
    return Boolean(response && response.ok);
  } catch (error) {
    return false;
  }
}

function isInjectableUrl(url) {
  return /^(https?|file|ftp):/i.test(url || '');
}

// After an install, update, or a developer reload, tabs that were already open
// still run the previous content script (or none at all). Inject the current
// one so the in-page hotkey works immediately instead of only after a refresh.
async function injectIntoOpenTabs() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch (error) {
    return;
  }

  for (const tab of tabs) {
    if (!tab || tab.id == null) {
      continue;
    }
    if (!isInjectableUrl(tab.url || tab.pendingUrl || '')) {
      continue;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [0] },
        files: ['hotkey.js']
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [0] },
        files: ['ui.js']
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [0] },
        files: ['content.js']
      });
    } catch (error) {
      /* Restricted page, discarded tab, or file access not granted. */
    }
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void injectIntoOpenTabs();
});

async function openSwitcher(trigger, chord) {
  await initPromise;

  let activeTab = null;
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    activeTab = tab || null;
  } catch (error) {
    activeTab = null;
  }

  if (!activeTab || activeTab.id == null || activeTab.windowId == null) {
    return;
  }

  // Never inject into our own fallback page (e.g. if the worker restarted
  // while the fallback window was focused).
  const activeUrl = activeTab.url || activeTab.pendingUrl || '';
  if (activeUrl.startsWith(POPUP_PAGE_URL)) {
    return;
  }

  const sourceWindowId = activeTab.windowId;
  const shortcut = await getShortcutInfo(chord);

  // The standalone window is the same renderer as the in-page overlay, but it
  // behaves identically on every page. Options can force it globally for users
  // who want that consistency instead of the blurred in-page screen.
  if (forceWindow) {
    // Keep focus on the source tab when the command can be watched there. That
    // lets the content script forward the modifier release to the popup, so the
    // hold-to-switch gesture still works with the standalone layout.
    const releaseCapable = await ensureContentScript(activeTab.id);
    await openPopupSwitcher(sourceWindowId, trigger, chord, {
      sourceTabId: activeTab.id,
      releaseCapable: trigger === 'command' && releaseCapable
    });
    return;
  }

  const canInject = await ensureContentScript(activeTab.id);

  if (!canInject) {
    await openPopupSwitcher(sourceWindowId, trigger, chord);
    return;
  }

  let snapshot;
  try {
    snapshot = await buildSnapshot(sourceWindowId);
  } catch (error) {
    await openPopupSwitcher(sourceWindowId, trigger, chord);
    return;
  }
  const meta = {
    trigger,
    mode: 'overlay',
    hintModifier: shortcut.modifierLabel,
    modifier: shortcut.modifier,
    modifierLabel: shortcut.modifierLabel,
    requiredModifiers: shortcut.requiredModifiers,
    cycleKeyLabel: shortcut.keyLabel || 'Q',
    shortcut: shortcut.shortcut,
    assigned: shortcut.assigned
  };

  activeOverlay = {
    mode: 'content',
    tabId: activeTab.id,
    windowId: sourceWindowId,
    sourceWindowId,
    popupWindowId: null,
    ready: false
  };

  try {
    const response = await chrome.tabs.sendMessage(
      activeTab.id,
      {
        type: 'ts:open',
        tabs: snapshot.tabs,
        activeTabId: snapshot.activeTabId,
        windowId: sourceWindowId,
        backdrop: snapshot.backdrop || '',
        backdropBlurred: Boolean(snapshot.backdropBlurred),
        meta
      },
      { frameId: 0 }
    );

    if (!response || !response.ok) {
      throw new Error('Overlay did not acknowledge the open request.');
    }
    if (activeOverlay) {
      activeOverlay.ready = true;
    }
  } catch (error) {
    activeOverlay = null;
    await openPopupSwitcher(sourceWindowId, trigger, chord);
  }
}

function popupDimensions(tabCount, bounds) {
  const windowWidth = bounds && Number.isFinite(bounds.width) ? bounds.width : 1280;
  const windowHeight = bounds && Number.isFinite(bounds.height) ? bounds.height : 800;
  const count = Math.max(1, tabCount || 1);
  const cols =
    count <= 2
      ? count
      : count <= 4
        ? Math.min(3, count)
        : count <= 8
          ? 4
          : count <= 12
            ? 4
            : count <= 18
              ? 5
              : 6;
  const rows = Math.ceil(count / cols);
  const gap = cols >= 6 ? 8 : cols >= 4 ? 10 : 14;
  const cardWidth =
    count <= 2 ? 420 : count <= 4 ? 340 : count <= 8 ? 300 : count <= 12 ? 270 : count <= 18 ? 240 : 200;
  const stageWidth = cols * cardWidth + (cols - 1) * gap + 64;
  const stageHeight = rows * (cardWidth * 0.625 + 30) + (rows - 1) * gap + 60;
  return {
    width: Math.round(Math.min(windowWidth - 40, Math.max(460, stageWidth + 64))),
    height: Math.round(Math.min(windowHeight - 60, Math.max(420, stageHeight + 100)))
  };
}

async function popupTabCount(sourceWindowId) {
  try {
    const tabs = await chrome.tabs.query({ windowId: sourceWindowId });
    const ordinary = tabs.filter(
      (tab) => !(tab.url || tab.pendingUrl || '').startsWith(POPUP_PAGE_URL)
    );
    const active = ordinary.find((tab) => tab.active);
    return Math.max(1, ordinary.length - (active ? 1 : 0));
  } catch (error) {
    return 1;
  }
}

async function openPopupSwitcher(sourceWindowId, trigger, chord, options) {
  const opts = options || {};
  let sourceTabId = opts.sourceTabId;
  if (sourceTabId == null) {
    sourceTabId = await findPopupSourceTab(sourceWindowId);
  }
  const releaseMode = trigger === 'command';
  const shortcut = await getShortcutInfo(chord);
  const requiredModifiers =
    Array.isArray(shortcut.requiredModifiers) && shortcut.requiredModifiers.length
      ? shortcut.requiredModifiers.slice()
      : ['Alt'];
  const releaseCapable = Boolean(
    opts.releaseCapable && releaseMode && sourceTabId != null
  );

  let bounds = null;
  try {
    bounds = await chrome.windows.get(sourceWindowId);
  } catch (error) {
    return;
  }
  const count = await popupTabCount(sourceWindowId);
  const dimensions = popupDimensions(count, bounds);

  const existing = await findExistingPopup();
  if (existing && existing.sourceWindowId === sourceWindowId) {
    activeOverlay = recordForPopup(existing);
    activeOverlay.trigger = trigger;
    activeOverlay.sourceTabId = sourceTabId;
    activeOverlay.releaseArmed = releaseCapable;
    activeOverlay.requiredModifiers = releaseCapable ? requiredModifiers : [];
    try {
      await chrome.windows.update(existing.windowId, {
        ...dimensions,
        focused: true
      });
    } catch (error) {
      activeOverlay = null;
      return;
    }
    await nudgeOverlay(1);
    if (releaseCapable) {
      void armRelease(sourceTabId, chord);
    }
    return;
  }
  if (existing) {
    // Leftover popup from a different window: discard it before opening one
    // that shows this window's tabs.
    await removePopupWindow(existing);
  }

  const createOptions = {
    url:
      chrome.runtime.getURL('switcher.html') +
      '?windowId=' +
      encodeURIComponent(String(sourceWindowId)) +
      '&trigger=' +
      encodeURIComponent(trigger || 'command') +
      '&chord=' +
      encodeURIComponent(chord || '') +
      '&release=' +
      (releaseCapable ? '1' : '0'),
    type: 'popup',
    width: dimensions.width,
    height: dimensions.height,
    // The popup must be focused or it can hide behind the browser window. The
    // modifier release is only watched on pages that can host a content script;
    // protected pages stay sticky until Enter or a click.
    focused: true
  };

  if (
    bounds &&
    Number.isFinite(bounds.left) &&
    Number.isFinite(bounds.top) &&
    Number.isFinite(bounds.width) &&
    Number.isFinite(bounds.height)
  ) {
    createOptions.left = Math.round(
      bounds.left + Math.max(0, (bounds.width - dimensions.width) / 2)
    );
    createOptions.top = Math.round(
      bounds.top + Math.max(0, (bounds.height - dimensions.height) / 2)
    );
  }

  try {
    const created = await chrome.windows.create(createOptions);
    const popupTab = created.tabs && created.tabs[0];
    activeOverlay = {
      mode: 'popup',
      tabId: popupTab ? popupTab.id : null,
      windowId: sourceWindowId,
      sourceWindowId,
      popupWindowId: created.id,
      sourceTabId,
      trigger,
      releaseArmed: releaseCapable,
      requiredModifiers: releaseCapable ? requiredModifiers : [],
      ready: false
    };

    if (releaseCapable) {
      void armRelease(sourceTabId, chord);
    }
  } catch (error) {
    console.warn('[TabSwitcher] Could not open fallback window:', error);
    activeOverlay = null;
  }
}

async function findPopupSourceTab(windowId) {
  try {
    const tabs = await chrome.tabs.query({ windowId });
    const ordinary = tabs.filter(
      (tab) => !(tab.url || tab.pendingUrl || '').startsWith(POPUP_PAGE_URL)
    );
    const tab = ordinary.find((candidate) => candidate.active) || ordinary[0];
    return tab && tab.id != null ? tab.id : null;
  } catch (error) {
    return null;
  }
}

async function armRelease(sourceTabId, chord) {
  const shortcut = await getShortcutInfo(chord);
  const requiredModifiers = Array.isArray(shortcut.requiredModifiers) &&
    shortcut.requiredModifiers.length
    ? shortcut.requiredModifiers.slice()
    : ['Alt'];

  try {
    const response = await chrome.tabs.sendMessage(
      sourceTabId,
      {
        type: 'ts:armRelease',
        requiredModifiers,
        shortcut: shortcut.shortcut
      },
      { frameId: 0 }
    );
    if (!response || !response.ok) {
      return false;
    }
    if (activeOverlay && activeOverlay.mode === 'popup') {
      activeOverlay.releaseArmed = true;
      activeOverlay.requiredModifiers = requiredModifiers;
    }
    return true;
  } catch (error) {
    return false;
  }
}

function disarmRelease() {
  const overlay = activeOverlay;
  if (!overlay || overlay.mode !== 'popup') {
    return;
  }
  overlay.releaseArmed = false;
  overlay.requiredModifiers = [];
  if (overlay.sourceTabId == null) {
    return;
  }
  chrome.tabs
    .sendMessage(overlay.sourceTabId, { type: 'ts:disarmRelease' }, { frameId: 0 })
    .catch(() => {});
}

async function forwardToPopup(message) {
  const overlay = activeOverlay;
  if (!overlay || overlay.mode !== 'popup' || overlay.tabId == null) {
    return false;
  }
  try {
    const response = await chrome.tabs.sendMessage(overlay.tabId, message, { frameId: 0 });
    return Boolean(response && response.ok);
  } catch (error) {
    return false;
  }
}

/* ---------------------------------------------------------- overlay closing */

const POPUP_PAGE_URL = chrome.runtime.getURL('switcher.html');

function popupSourceWindowId(url) {
  if (!url || !url.startsWith(POPUP_PAGE_URL)) {
    return null;
  }
  try {
    const raw = new URL(url).searchParams.get('windowId');
    if (raw === null || raw === '') {
      return null;
    }
    const id = Number(raw);
    return Number.isFinite(id) ? id : null;
  } catch (error) {
    return null;
  }
}

async function findExistingPopup() {
  try {
    const windows = await chrome.windows.getAll({ populate: true, windowTypes: ['popup'] });
    for (const win of windows) {
      const tab = (win.tabs || []).find((candidate) => {
        const url = candidate.url || candidate.pendingUrl || '';
        return url.startsWith(POPUP_PAGE_URL);
      });
      if (tab) {
        return {
          windowId: win.id,
          tabId: tab.id,
          sourceWindowId: popupSourceWindowId(tab.url || tab.pendingUrl || '')
        };
      }
    }
  } catch (error) {
    /* windows API unavailable; nothing to adopt. */
  }
  return null;
}

function recordForPopup(existing) {
  return {
    mode: 'popup',
    tabId: existing.tabId,
    windowId: existing.sourceWindowId,
    sourceWindowId: existing.sourceWindowId,
    popupWindowId: existing.windowId,
    ready: true
  };
}

async function removePopupWindow(existing) {
  if (!existing) {
    return;
  }
  if (activeOverlay && activeOverlay.popupWindowId === existing.windowId) {
    activeOverlay = null;
  }
  try {
    await chrome.windows.remove(existing.windowId);
  } catch (error) {
    /* Already closed. */
  }
}

async function adoptExistingPopup(sourceWindowId) {
  const existing = await findExistingPopup();
  if (!existing) {
    return false;
  }

  // A popup left over from another window must not receive this window's
  // keystrokes; close it and let the caller open a fresh one.
  if (sourceWindowId != null && existing.sourceWindowId !== sourceWindowId) {
    await removePopupWindow(existing);
    return false;
  }

  activeOverlay = recordForPopup(existing);
  const advanced = await nudgeOverlay(1);
  if (!advanced) {
    // Still loading (or temporarily unresponsive): focus it instead of
    // opening a duplicate window. The next command press will advance it.
    try {
      await chrome.windows.update(existing.windowId, { focused: true });
    } catch (error) {
      activeOverlay = null;
      return false;
    }
  }
  return true;
}

function clearActiveOverlay() {
  activeOverlay = null;
}

function closeContentOverlay(reason) {
  const overlay = activeOverlay;
  if (!overlay || overlay.mode !== 'content') {
    return;
  }
  activeOverlay = null;
  if (overlay.tabId != null) {
    chrome.tabs
      .sendMessage(overlay.tabId, { type: 'ts:close', reason: reason || 'closed' }, { frameId: 0 })
      .catch(() => {});
  }
}

function closePopupOverlay() {
  const overlay = activeOverlay;
  if (!overlay || overlay.mode !== 'popup') {
    return;
  }
  disarmRelease();
  activeOverlay = null;
  if (overlay.popupWindowId != null) {
    chrome.windows.remove(overlay.popupWindowId).catch(() => {});
  }
}

async function closeAnyOverlay() {
  if (!activeOverlay) {
    return false;
  }
  if (activeOverlay.mode === 'content') {
    closeContentOverlay('toggled');
  } else {
    closePopupOverlay();
  }
  return true;
}

async function nudgeOverlay(delta) {
  const overlay = activeOverlay;
  if (!overlay) {
    return false;
  }

  if (overlay.mode === 'content') {
    try {
      const response = await chrome.tabs.sendMessage(
        overlay.tabId,
        { type: 'ts:advance', delta },
        { frameId: 0 }
      );
      return Boolean(response && response.ok);
    } catch (error) {
      return false;
    }
  }

  try {
    const response = await chrome.runtime.sendMessage({ type: 'ts:advance', delta });
    return Boolean(response && response.ok);
  } catch (error) {
    return false;
  }
}

/* ------------------------------------------------------------------- commit */

async function commitTab(tabId, sourceWindowId) {
  await initPromise;

  let tab = null;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch (error) {
    return { ok: false, error: 'tab-missing' };
  }

  if (!tab || tab.id == null) {
    return { ok: false, error: 'tab-missing' };
  }
  if (sourceWindowId != null && tab.windowId !== sourceWindowId) {
    return { ok: false, error: 'wrong-window' };
  }

  const overlay = activeOverlay;
  disarmRelease();
  activeOverlay = null;

  touchTab(tab.windowId, tab.id);
  schedulePersist();

  try {
    await chrome.tabs.update(tab.id, { active: true });
  } catch (error) {
    return { ok: false, error: 'activate-failed' };
  }

  try {
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch (error) {
    /* The tab is active even if focusing the window failed. */
  }

  if (overlay && overlay.mode === 'popup' && overlay.popupWindowId != null) {
    setTimeout(() => {
      chrome.windows.remove(overlay.popupWindowId).catch(() => {});
    }, 50);
  }

  return { ok: true };
}

/* ---------------------------------------------------------------- messaging */

async function handlePopupInit(message, sender) {
  await initPromise;

  const sourceWindowId = Number(message.sourceWindowId);
  if (!Number.isFinite(sourceWindowId)) {
    return { ok: false, error: 'bad-window' };
  }

  let windowExists = true;
  try {
    await chrome.windows.get(sourceWindowId);
  } catch (error) {
    windowExists = false;
  }
  if (!windowExists) {
    return { ok: false, error: 'window-gone' };
  }

  const shortcut = await getShortcutInfo(
    typeof message.chord === 'string' ? message.chord : ''
  );
  const releaseSignal =
    typeof message.release === 'boolean'
      ? message.release
      : String(message.release) === '1';

  let overlay = activeOverlay;
  if (
    !overlay ||
    overlay.mode !== 'popup' ||
    overlay.popupWindowId !== (sender.tab ? sender.tab.windowId : null)
  ) {
    overlay = {
      mode: 'popup',
      tabId: sender.tab ? sender.tab.id : null,
      windowId: sourceWindowId,
      sourceWindowId,
      popupWindowId: sender.tab ? sender.tab.windowId : null,
      trigger: message.trigger || 'command',
      releaseArmed: false,
      requiredModifiers: [],
      ready: true
    };
    activeOverlay = overlay;
  } else {
    overlay.ready = true;
  }

  // Both the URL flag and the worker's armed state must agree. A protected-page
  // popup has neither, so it cannot inherit a release from an earlier tab.
  const releaseArmed = releaseSignal && Boolean(overlay.releaseArmed);
  overlay.releaseArmed = releaseArmed;
  overlay.requiredModifiers = releaseArmed
    ? Array.isArray(shortcut.requiredModifiers) && shortcut.requiredModifiers.length
      ? shortcut.requiredModifiers.slice()
      : ['Alt']
    : [];

  const snapshot = await buildSnapshot(sourceWindowId);
  const trigger = overlay.trigger || message.trigger || 'command';
  const releaseMode = releaseArmed && trigger === 'command';
  const requiredModifiers = releaseMode ? overlay.requiredModifiers : [];

  return {
    ok: true,
    windowId: sourceWindowId,
    tabs: snapshot.tabs,
    backdrop: snapshot.backdrop || '',
    backdropBlurred: Boolean(snapshot.backdropBlurred),
    meta: {
      trigger: releaseMode ? trigger : 'action',
      release: releaseMode,
      mode: 'window',
      hintModifier: shortcut.modifierLabel,
      modifier: shortcut.modifier,
      modifierLabel: shortcut.modifierLabel,
      requiredModifiers,
      cycleKeyLabel: shortcut.keyLabel || 'Q',
      shortcut: shortcut.shortcut,
      assigned: shortcut.assigned
    }
  };
}

async function handleMessage(message, sender) {
  switch (message.type) {
    case 'ts:ping':
      return { ok: true };

    case 'ts:css': {
      const css = await getSwitcherCss();
      return css ? { ok: true, css } : { ok: false, error: 'css-unavailable' };
    }

    case 'ts:shortcutInfo': {
      const info = await getShortcutInfo();
      return {
        ok: true,
        shortcut: info.shortcut,
        assignedShortcut: info.assignedShortcut,
        customShortcut: info.customShortcut,
        assigned: info.assigned,
        modifier: info.modifier,
        modifierLabel: info.modifierLabel,
        requiredModifiers: info.requiredModifiers,
        keyLabel: info.keyLabel
      };
    }

    case 'ts:trigger':
      await enqueueCommand(typeof message.shortcut === 'string' ? message.shortcut : '');
      return { ok: true };

    // The source page forwards these when a command opened an unfocused popup:
    // it keeps the modifier-release gesture and keyboard cycling working.
    case 'ts:release': {
      const ok = await forwardToPopup({ type: 'ts:release' });
      if (!ok) {
        disarmRelease();
      }
      return { ok };
    }

    case 'ts:popupKey':
      return {
        ok: await forwardToPopup({
          type: 'ts:popupKey',
          key: typeof message.key === 'string' ? message.key : '',
          shiftKey: Boolean(message.shiftKey),
          repeat: Boolean(message.repeat)
        })
      };

    case 'ts:popupInit':
      return handlePopupInit(message, sender);

    case 'ts:commit':
      return commitTab(message.tabId, message.sourceWindowId);

    case 'ts:closed':
    case 'ts:cancel':
      if (activeOverlay) {
        const senderTabId = sender.tab ? sender.tab.id : null;
        const senderWindowId = sender.tab ? sender.tab.windowId : null;
        if (
          activeOverlay.tabId === senderTabId ||
          (activeOverlay.mode === 'popup' && activeOverlay.popupWindowId === senderWindowId)
        ) {
          const overlay = activeOverlay;
          disarmRelease();
          activeOverlay = null;
          if (overlay.mode === 'popup' && overlay.popupWindowId != null) {
            chrome.windows.remove(overlay.popupWindowId).catch(() => {});
          }
        }
      } else if (
        sender.tab &&
        sender.tab.windowId != null &&
        (sender.url || '').startsWith(POPUP_PAGE_URL)
      ) {
        // The worker may have restarted and lost the popup record.
        const popupWindowId = sender.tab.windowId;
        setTimeout(() => {
          chrome.windows.remove(popupWindowId).catch(() => {});
        }, 50);
      }
      return { ok: true };

    case 'ts:requestClose':
      await closeAnyOverlay();
      return { ok: true };

    default:
      return { ok: false, error: 'unknown-message' };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string' || message.type.indexOf('ts:') !== 0) {
    return false;
  }

  handleMessage(message, sender)
    .then((response) => sendResponse(response))
    .catch((error) => {
      console.warn('[TabSwitcher] Message handling failed:', error);
      sendResponse({ ok: false, error: 'handler-failed' });
    });

  return true;
});

/* ---------------------------------------------------------------- commands */

async function getActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return tab || null;
  } catch (error) {
    return null;
  }
}

async function handleCommand(chord) {
  await initPromise;

  if (activeOverlay) {
    const advanced = await nudgeOverlay(1);
    if (advanced) {
      return;
    }
    if (activeOverlay.mode === 'popup' && activeOverlay.popupWindowId != null) {
      // The popup is probably still loading. Bring it forward instead of
      // creating a second one; the next press will advance it.
      try {
        await chrome.windows.update(activeOverlay.popupWindowId, { focused: true });
        return;
      } catch (error) {
        activeOverlay = null;
      }
    } else {
      activeOverlay = null;
    }
  }

  const activeTab = await getActiveTab();
  const activeUrl = activeTab ? activeTab.url || activeTab.pendingUrl || '' : '';
  const activeIsPopup = Boolean(activeTab && activeUrl.startsWith(POPUP_PAGE_URL));
  let sourceWindowId = activeTab ? activeTab.windowId : null;

  // If the shortcut was pressed while the fallback window itself is focused,
  // target the window it was opened for rather than the popup window.
  if (activeIsPopup) {
    const popupSource = popupSourceWindowId(activeUrl);
    if (popupSource != null) {
      sourceWindowId = popupSource;
    }
    if (await adoptExistingPopup(sourceWindowId)) {
      return;
    }
  } else {
    // A popup that is no longer focused is stale; do not let it intercept the
    // shortcut meant for the active window.
    const stale = await findExistingPopup();
    if (stale) {
      await removePopupWindow(stale);
    }
  }

  await openSwitcher('command', chord);
}

function enqueueCommand(chordOrGetter) {
  // The Commands API and the content-script fallback can both see the same
  // physical key press. Drop the duplicate signal so a single press never
  // opens and advances at the same time.
  const now = Date.now();
  if (now - lastShortcutSignalAt < 120) {
    return Promise.resolve();
  }
  lastShortcutSignalAt = now;

  const run = commandQueue.then(async () => {
    let chord = chordOrGetter;
    if (typeof chord === 'function') {
      chord = await chord();
    }
    await handleCommand(typeof chord === 'string' ? chord : '');
  });
  commandQueue = run.catch((error) => {
    console.warn('[TabSwitcher] Command failed:', error);
  });
  return run;
}

chrome.commands.onCommand.addListener((command) => {
  if (!COMMAND_NAMES.has(command)) {
    return;
  }
  void enqueueCommand(() => shortcutForCommand(command));
});

chrome.action.onClicked.addListener(() => {
  commandQueue = commandQueue
    .then(async () => {
      await initPromise;

      // Clicking the toolbar button toggles an in-page overlay closed.
      if (activeOverlay && activeOverlay.mode === 'content') {
        await closeAnyOverlay();
        return;
      }

      // A fallback popup cannot be focused from another window's toolbar, so
      // any popup found here is stale. Close it and open for this window.
      const stale = await findExistingPopup();
      if (stale) {
        await removePopupWindow(stale);
      }
      if (activeOverlay && activeOverlay.mode === 'popup') {
        activeOverlay = null;
      }

      await openSwitcher('action');
    })
    .catch((error) => {
      console.warn('[TabSwitcher] Action click failed:', error);
    });
});

/* Best-effort flush when the worker is about to be suspended. */
if (chrome.runtime.onSuspend) {
  chrome.runtime.onSuspend.addListener(() => {
    if (thumbPersistTimer) {
      clearTimeout(thumbPersistTimer);
      thumbPersistTimer = null;
    }
    void persistNow();
    void persistThumbnails();
  });
}
