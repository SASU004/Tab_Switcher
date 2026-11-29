/*
 * Brave Tab Switcher - content script.
 *
 * Renders the switcher inside a closed shadow root so page CSS cannot affect
 * it, owns the keyboard interaction, and asks the service worker to activate
 * the chosen tab.
 */
(function () {
  'use strict';

  try {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) {
      return;
    }
  } catch (error) {
    return;
  }

  const HOST_ID = 'brave-tab-switcher-host';
  const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Meta', 'Shift']);
  const DEFAULT_SHORTCUT = 'Alt+Q';
  const HOTKEY = globalThis.TabSwitcherHotkey || null;

  const FALLBACK_CSS =
    '.ts-overlay{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;' +
    'justify-content:center;padding:40px 24px 90px;overflow:hidden;isolation:isolate;' +
    'background:radial-gradient(110% 80% at 50% 0%,rgba(49,50,68,.34),transparent 68%),' +
    'linear-gradient(180deg,rgba(17,17,27,.42),rgba(17,17,27,.7));' +
    'color:#cdd6f4;font-family:"Segoe UI",sans-serif;pointer-events:auto;opacity:0;' +
    'transition:opacity 160ms linear;will-change:opacity}' +
    '.ts-overlay [hidden]{display:none!important}' +
    '.ts-overlay::before{content:"";position:absolute;inset:-80px;z-index:-2;background-color:#11111b;' +
    'background-image:var(--ts-backdrop,none);background-position:center;background-size:cover;' +
    'opacity:.72;transform:scale(1.06);pointer-events:none}' +
    '.ts-overlay[data-backdrop="blurred"]::before{opacity:.8}' +
    '.ts-overlay::after{content:"";position:absolute;inset:0;z-index:-1;background:' +
    'radial-gradient(120% 110% at 50% 50%,transparent 42%,rgba(17,17,27,.42)),' +
    'radial-gradient(70% 50% at 50% 0%,rgba(203,166,247,.16),transparent 68%),' +
    'radial-gradient(60% 45% at 50% 100%,rgba(137,180,250,.08),transparent 70%),' +
    'linear-gradient(180deg,rgba(30,30,46,.16),rgba(17,17,27,.58));pointer-events:none}' +
    '.ts-overlay.is-open{opacity:1}.ts-overlay.is-closing{opacity:0;pointer-events:none}' +
    '.ts-stage{position:relative;display:flex;flex-direction:column;align-items:center;' +
    'width:var(--ts-stage-w,auto);max-width:calc(100vw - 48px);padding:18px;' +
    'border:1px solid rgba(205,214,244,.14);border-radius:20px;isolation:isolate;' +
    'background:linear-gradient(150deg,rgba(49,50,68,.56),rgba(30,30,46,.6) 44%,rgba(17,17,27,.78));' +
    'box-shadow:0 32px 90px rgba(17,17,27,.66),0 0 0 1px rgba(17,17,27,.28),' +
    'inset 0 1px 0 rgba(255,255,255,.08);opacity:0;transform:translate3d(0,12px,0) scale(.985);' +
    'will-change:transform,opacity;transition:transform 160ms cubic-bezier(.16,.84,.28,1),opacity 120ms linear}' +
    '.ts-stage::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:' +
    'radial-gradient(90% 60% at 50% 0%,rgba(255,255,255,.09),transparent 62%),' +
    'linear-gradient(120deg,rgba(255,255,255,.07),transparent 30%,transparent 68%,rgba(203,166,247,.07));' +
    'pointer-events:none}' +
    '.ts-stage::after{content:"";position:absolute;top:-1px;left:18%;right:18%;height:1px;background:' +
    'linear-gradient(90deg,transparent,rgba(203,166,247,.5),transparent);opacity:.75;pointer-events:none}' +
    '.ts-overlay.is-open .ts-stage{opacity:1;transform:none}' +
    '.ts-cards{position:relative;display:grid;grid-template-columns:repeat(var(--ts-cols,4),var(--ts-card-w,220px));' +
    'justify-content:center;align-content:center;gap:var(--ts-gap,10px);max-width:100%;padding:12px 14px;overflow:hidden}' +
    '.ts-card{position:relative;display:flex;flex-direction:column;width:var(--ts-card-w,220px);padding:0;border:0;' +
    'border-radius:14px;background:transparent;color:#cdd6f4;font:inherit;text-align:left;cursor:pointer;' +
    'transform:scale(.965);transition:transform 180ms cubic-bezier(.2,.8,.2,1)}' +
    '.ts-card:hover{transform:scale(1)}.ts-card.is-selected,.ts-card.is-selected:hover{transform:scale(1.045)}' +
    '.ts-card::after{content:"";position:absolute;inset:-1px;z-index:2;border-radius:15px;opacity:0;' +
    'box-shadow:0 0 0 1px #cba6f7,0 0 0 4px rgba(203,166,247,.12),0 18px 42px rgba(17,17,27,.55),' +
    '0 0 34px rgba(203,166,247,.22);pointer-events:none;transition:opacity 160ms linear}' +
    '.ts-card.is-selected::after{opacity:1}' +
    '.ts-card-frame{display:flex;flex-direction:column;width:100%;overflow:hidden;border:1px solid rgba(205,214,244,.12);' +
    'border-radius:13px;background:linear-gradient(180deg,rgba(49,50,68,.9),rgba(24,24,37,.96));' +
    'box-shadow:0 12px 30px rgba(17,17,27,.45),inset 0 1px 0 rgba(255,255,255,.06)}' +
    '.ts-card-header{display:flex;align-items:center;gap:8px;min-width:0;padding:9px 11px;' +
    'border-bottom:1px solid rgba(205,214,244,.08);background:linear-gradient(180deg,rgba(205,214,244,.08),rgba(205,214,244,.02))}' +
    '.ts-thumb{position:relative;display:block;width:100%;aspect-ratio:16/10;overflow:hidden;' +
    'background:radial-gradient(120% 120% at 20% 0%,rgba(203,166,247,.16),transparent 55%),' +
    'linear-gradient(160deg,rgba(205,214,244,.06),rgba(17,17,27,.42));box-shadow:inset 0 1px 0 rgba(255,255,255,.04)}' +
    '.ts-thumb::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(17,17,27,.16),' +
    'transparent 28%,transparent 72%,rgba(17,17,27,.22));pointer-events:none}' +
    '.ts-thumb-placeholder{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}' +
    '.ts-thumb-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0}' +
    '.ts-thumb.has-thumb .ts-thumb-img{opacity:1}.ts-thumb.has-thumb .ts-thumb-placeholder{opacity:0}' +
    '.ts-thumb-letter{display:flex;align-items:center;justify-content:center;width:42px;height:42px;' +
    'border-radius:10px;color:#11111b;font-weight:700;transition:opacity .16s ease}' +
    '.ts-thumb-placeholder.has-favicon .ts-thumb-letter{opacity:0}' +
    '.ts-thumb-favicon{position:absolute;top:50%;left:50%;width:64px;height:64px;object-fit:contain;' +
    'opacity:0;transform:translate(-50%,-50%)}' +
    '.ts-thumb-placeholder.has-favicon .ts-thumb-favicon{opacity:1}' +
    '.ts-favicon{position:relative;display:inline-flex;width:16px;height:16px;overflow:hidden}' +
    '.ts-favicon-fallback{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;' +
    'border-radius:4px;color:#11111b;font-size:9px;font-weight:700}' +
    '.ts-favicon-img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;padding:2px}' +
    '.ts-favicon.has-image .ts-favicon-img{opacity:1}.ts-favicon.has-image .ts-favicon-fallback{opacity:0}' +
    '.ts-card-title{flex:1 1 auto;min-width:0;overflow:hidden;color:#bac2de;font-size:12px;font-weight:500;' +
    'white-space:nowrap;text-overflow:ellipsis}.ts-card.is-selected .ts-card-title{color:#cdd6f4}' +
    '.ts-footer{position:absolute;z-index:2;left:50%;bottom:26px;display:flex;align-items:center;gap:16px;' +
    'max-width:calc(100vw - 48px);padding:9px 14px 9px 16px;border:1px solid rgba(205,214,244,.14);' +
    'border-radius:999px;background:linear-gradient(180deg,rgba(49,50,68,.72),rgba(24,24,37,.88));' +
    'box-shadow:0 18px 42px rgba(17,17,27,.5),inset 0 1px 0 rgba(255,255,255,.07);transform:translateX(-50%)}' +
    '.ts-hints{display:flex;align-items:center;flex-wrap:wrap;gap:6px}' +
    '.ts-hint-item{display:inline-flex;align-items:center;gap:4px;color:#a6adc8;font-size:11px;white-space:nowrap}' +
    '.ts-hint-item kbd{padding:2px 6px;border:1px solid rgba(205,214,244,.12);border-radius:6px;' +
    'background:rgba(205,214,244,.07);box-shadow:inset 0 -1px 0 rgba(17,17,27,.45);color:#cdd6f4;' +
    'font-family:inherit;font-size:10px;line-height:1.2}' +
    '.ts-dot{color:#6c7086;font-size:10px}' +
    '.ts-counter{flex:0 0 auto;padding:2px 8px;border:1px solid rgba(205,214,244,.08);border-radius:999px;' +
    'background:rgba(205,214,244,.06);color:#bac2de;font-size:10.5px;font-variant-numeric:tabular-nums}' +
    '.ts-empty{display:flex;flex-direction:column;align-items:center;gap:10px;padding:40px 20px;text-align:center}' +
    '.ts-empty-icon{width:52px;height:52px;color:#6c7086}.ts-empty-icon svg{width:100%;height:100%}' +
    '.ts-empty-title{font-size:16px;font-weight:600}.ts-empty-text{max-width:280px;color:#a6adc8;font-size:12.5px}' +
    '.ts-pin-card{width:13px;height:13px;color:#a6adc8}';

  /* -------------------------------------------------------- double injection */

  const previous = globalThis.__braveTabSwitcher;
  if (previous && previous.alive) {
    try {
      previous.cleanup();
    } catch (error) {
      /* The previous instance may belong to an invalidated extension context. */
    }
  }

  /* ------------------------------------------------------------ shared state */

  let host = null;
  let shadow = null;
  let stylesheet = null;
  let cssPromise = null;
  let session = null;
  let releaseArmed = null;
  let previousFocus = null;
  let closing = false;
  let shortcutInfo = null;
  // Start empty so the default below can be installed after the helper
  // functions are defined. The worker's real assignment replaces it on load.
  let shortcutMatchers = [];
  let lastShortcutFetch = 0;

  const heldModifiers = new Set();
  const lastReleaseAt = new Map();

  /* ------------------------------------------------------------------ styles */

  // A content script runs in the page's origin, so fetching an extension URL
  // is rejected as cross-origin. Ask the service worker for the stylesheet
  // text instead; it can read the file from the extension's own origin.
  function loadCss() {
    if (!cssPromise) {
      if (!chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
        cssPromise = Promise.resolve(FALLBACK_CSS);
      } else {
        cssPromise = Promise.resolve()
          .then(() => chrome.runtime.sendMessage({ type: 'ts:css' }))
          .then((response) =>
            response && typeof response.css === 'string' && response.css
              ? response.css
              : FALLBACK_CSS
          )
          .catch(() => FALLBACK_CSS);
      }
    }
    return cssPromise;
  }

  function applyStyles(root, css) {
    try {
      if (typeof CSSStyleSheet === 'function' && 'adoptedStyleSheets' in root) {
        if (!stylesheet) {
          stylesheet = new CSSStyleSheet();
        }
        stylesheet.replaceSync(css);
        root.adoptedStyleSheets = [stylesheet];
        return;
      }
    } catch (error) {
      /* Constructed stylesheets can be blocked; fall back to a style element. */
    }
    const style = document.createElement('style');
    style.textContent = css;
    root.append(style);
  }

  function ensureHost(css) {
    if (host && host.isConnected) {
      return host;
    }
    const stale = document.getElementById(HOST_ID);
    if (stale) {
      stale.remove();
    }

    host = document.createElement('div');
    host.id = HOST_ID;
    host.tabIndex = -1;
    host.setAttribute('aria-hidden', 'false');
    host.style.cssText =
      'all:initial;position:fixed;inset:0;z-index:2147483647;display:block;' +
      'pointer-events:none;outline:none;background:transparent;';

    shadow = host.attachShadow({ mode: 'closed' });
    applyStyles(shadow, css);
    document.documentElement.appendChild(host);
    return host;
  }

  /* ------------------------------------------------------------------ focus */

  function focusOverlay() {
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    try {
      host.focus({ preventScroll: true });
    } catch (error) {
      try {
        host.focus();
      } catch (innerError) {
        /* Focus is a nice-to-have; keyboard listeners are on window anyway. */
      }
    }
  }

  function restoreFocus() {
    const target = previousFocus;
    previousFocus = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      try {
        target.focus({ preventScroll: true });
      } catch (error) {
        /* The page may have removed or disabled the element. */
      }
    }
  }

  /* ---------------------------------------------------------------- messages */

  function safeSend(message) {
    try {
      const result = chrome.runtime.sendMessage(message);
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch (error) {
      /* Extension context was invalidated. */
    }
  }

  /* ------------------------------------------------------------------ commit */

  function disarmReleaseState() {
    releaseArmed = null;
  }

  function commitTab(tab) {
    disarmReleaseState();
    if (!session) {
      return;
    }
    if (!tab) {
      cancelOverlay('empty');
      return;
    }
    const current = session;
    session = null;
    closing = true;
    current.view.close();
    restoreFocus();

    try {
      chrome.runtime
        .sendMessage({
          type: 'ts:commit',
          tabId: tab.id,
          sourceWindowId: current.windowId
        })
        .catch(() => {});
    } catch (error) {
      /* Nothing else we can do if the worker is gone. */
    }

    window.setTimeout(() => {
      closing = false;
    }, 200);
  }

  function cancelOverlay(reason) {
    disarmReleaseState();
    if (!session) {
      return;
    }
    const current = session;
    session = null;
    closing = true;
    current.view.close();
    restoreFocus();
    safeSend({ type: 'ts:closed', reason: reason || 'cancelled' });
    window.setTimeout(() => {
      closing = false;
    }, 200);
  }

  /* -------------------------------------------------------------- open/close */

  function requiredModifiersFor(meta) {
    if (meta && Array.isArray(meta.requiredModifiers) && meta.requiredModifiers.length) {
      return meta.requiredModifiers.slice();
    }
    return ['Alt'];
  }

  function buildMatchers(info) {
    if (!HOTKEY) {
      return [];
    }
    const raws = [];
    if (info && info.customShortcut) {
      raws.push(info.customShortcut);
    }
    if (info && info.assignedShortcut) {
      raws.push(info.assignedShortcut);
    }
    if (!raws.length && info && info.shortcut) {
      raws.push(info.shortcut);
    }
    if (!raws.length) {
      raws.push(DEFAULT_SHORTCUT);
    }

    const seen = new Set();
    const matchers = [];
    raws.forEach(function (raw) {
      if (seen.has(raw)) {
        return;
      }
      seen.add(raw);
      const parsed = HOTKEY.parse(raw);
      if (parsed) {
        matchers.push({ raw: raw, parsed: parsed });
      }
    });
    return matchers;
  }

  function setShortcutInfo(info) {
    if (!info) {
      return;
    }
    shortcutInfo = info;
    shortcutMatchers = buildMatchers(info);
  }

  function requestShortcutInfo() {
    try {
      const result = chrome.runtime.sendMessage({ type: 'ts:shortcutInfo' });
      if (result && typeof result.then === 'function') {
        result
          .then(function (response) {
            if (response && response.ok && response.shortcut) {
              setShortcutInfo(response);
            }
          })
          .catch(function () {});
      }
    } catch (error) {
      /* The service worker may not be reachable yet. */
    }
  }

  function refreshShortcutInfo() {
    const now = Date.now();
    if (now - lastShortcutFetch < 60000) {
      return;
    }
    lastShortcutFetch = now;
    requestShortcutInfo();
  }

  function matchShortcut(event) {
    if (!HOTKEY || !shortcutMatchers.length) {
      return null;
    }
    for (let index = 0; index < shortcutMatchers.length; index += 1) {
      const matcher = shortcutMatchers[index];
      if (HOTKEY.matches(event, matcher.parsed)) {
        return matcher.raw;
      }
    }
    return null;
  }

  // Some Chromium builds swallow the modifier keyup for a browser command. The
  // chord key's own keyup is a reliable fallback when its modifier flag is off.
  function isChordKeyUp(event) {
    for (let index = 0; index < shortcutMatchers.length; index += 1) {
      const parsed = shortcutMatchers[index].parsed;
      if (
        (parsed.key && String(event.key).toLowerCase() === parsed.key.toLowerCase()) ||
        (parsed.code && event.code === parsed.code)
      ) {
        return true;
      }
    }
    return false;
  }

  function modifiersPhysicallyHeld(event, required, releasedKey) {
    return required.some(function (key) {
      if (key === releasedKey) {
        return false;
      }
      if (key === 'Alt') {
        return Boolean(event.altKey);
      }
      if (key === 'Control') {
        return Boolean(event.ctrlKey);
      }
      if (key === 'Shift') {
        return Boolean(event.shiftKey);
      }
      if (key === 'Meta') {
        return Boolean(event.metaKey);
      }
      return heldModifiers.has(key);
    });
  }

  function maybeQuickCommit() {
    if (!session || session.trigger !== 'command') {
      return;
    }
    const required = session.requiredModifiers || [];
    if (!required.length) {
      return;
    }
    const stillHeld = required.some(function (key) {
      return heldModifiers.has(key);
    });
    if (stillHeld) {
      return;
    }
    let releasedAt = 0;
    required.forEach(function (key) {
      const at = lastReleaseAt.get(key) || 0;
      if (at > releasedAt) {
        releasedAt = at;
      }
    });
    // A slow stylesheet message can open the overlay after the user already
    // let go of Alt. Accept a recent release from before the overlay existed.
    if (releasedAt && performance.now() - releasedAt < 700) {
      commitTab(session.view.getSelected());
    }
  }

  async function openOverlay(payload) {
    if (session) {
      session.view.advance(1);
      return { ok: true, alreadyOpen: true };
    }

    const css = await loadCss();
    ensureHost(css);

    const tabs = Array.isArray(payload.tabs) ? payload.tabs : [];
    const meta = payload.meta || {};
    const trigger = meta.trigger || 'command';

    const view = globalThis.TabSwitcherUI.createView({
      mount: shadow,
      tabs,
      meta,
      onActivate: (tab) => commitTab(tab),
      onCancel: () => cancelOverlay('backdrop')
    });

    // Blur the captured source page behind the panel. The CSS variable must be
    // set on the overlay itself so it is not shadowed by the base rule.
    if (typeof payload.backdrop === 'string' && /^data:image\//.test(payload.backdrop)) {
      view.overlay.style.setProperty('--ts-backdrop', 'url("' + payload.backdrop + '")');
      if (payload.backdropBlurred) {
        view.overlay.dataset.backdrop = 'blurred';
      }
    }

    closing = false;
    session = {
      view,
      trigger,
      requiredModifiers: trigger === 'command' ? requiredModifiersFor(meta) : [],
      windowId: payload.windowId,
      openedAt: performance.now()
    };

    focusOverlay();

    if (trigger === 'command' && session.requiredModifiers.length) {
      // Catch a release that arrived before the stylesheet message finished,
      // then a normal quick tap. All three checks are no-ops once committed.
      maybeQuickCommit();
      window.setTimeout(maybeQuickCommit, 40);
      window.setTimeout(maybeQuickCommit, 140);
    }

    return { ok: true };
  }

  function closeFromBackground(reason) {
    disarmReleaseState();
    if (!session) {
      return false;
    }
    const current = session;
    session = null;
    closing = true;
    current.view.close();
    restoreFocus();
    window.setTimeout(() => {
      closing = false;
    }, 200);
    return true;
  }

  /* ---------------------------------------------------------------- keyboard */

  function trackModifier(event) {
    if (!MODIFIER_KEYS.has(event.key)) {
      return;
    }
    if (event.type === 'keydown') {
      heldModifiers.add(event.key);
      lastReleaseAt.delete(event.key);
    } else {
      heldModifiers.delete(event.key);
      lastReleaseAt.set(event.key, performance.now());
    }
  }

  function onKeyDown(event) {
    const key = event.key;
    const matched = matchShortcut(event);
    if (matched) {
      // Swallow the chord even on auto-repeat, but only send one trigger per
      // physical press. The Commands API does not auto-repeat either.
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (!event.repeat) {
        safeSend({ type: 'ts:trigger', shortcut: matched });
      }
      return;
    }

    // A command may open the standalone window while this page keeps focus.
    // Forward navigation keys to that window so arrows still cycle tabs.
    if (releaseArmed && !MODIFIER_KEYS.has(key)) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      safeSend({
        type: 'ts:popupKey',
        key,
        shiftKey: event.shiftKey,
        repeat: event.repeat
      });
      return;
    }

    if (!session) {
      return;
    }

    if (MODIFIER_KEYS.has(key)) {
      return;
    }

    // Swallow every other key while the switcher is visible so page-level
    // shortcuts (Gmail, YouTube, web apps, ...) cannot fire behind the overlay.
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    switch (key) {
      case 'Tab':
        session.view.advance(event.shiftKey ? -1 : 1);
        break;
      case 'ArrowRight':
        session.view.advance(1);
        break;
      case 'ArrowLeft':
        session.view.advance(-1);
        break;
      case 'ArrowDown':
        session.view.advanceRow(1);
        break;
      case 'ArrowUp':
        session.view.advanceRow(-1);
        break;
      case 'Enter':
        if (!event.repeat) {
          commitTab(session.view.getSelected());
        }
        break;
      case 'Escape':
        if (!event.repeat) {
          cancelOverlay('escape');
        }
        break;
      default:
        break;
    }
  }

  function onKeyUp(event) {
    if (releaseArmed) {
      const required = releaseArmed.requiredModifiers || [];
      const isRelease =
        required.indexOf(event.key) !== -1 || isChordKeyUp(event);
      if (isRelease && !modifiersPhysicallyHeld(event, required, event.key)) {
        event.preventDefault();
        disarmReleaseState();
        safeSend({ type: 'ts:release' });
      }
      return;
    }

    if (!session || session.trigger !== 'command') {
      return;
    }
    const required = session.requiredModifiers || [];
    const modifierRelease = required.indexOf(event.key) !== -1;
    const chordRelease = isChordKeyUp(event);
    if (!modifierRelease && !chordRelease) {
      return;
    }
    if (modifiersPhysicallyHeld(event, required, event.key)) {
      return;
    }
    if (chordRelease) {
      // The real keyup never arrived; clear the stale held state so the next
      // gesture starts clean.
      required.forEach(function (key) {
        heldModifiers.delete(key);
        lastReleaseAt.set(key, performance.now());
      });
    }
    event.preventDefault();
    commitTab(session.view.getSelected());
  }

  function onWindowBlur() {
    // Opening a popup can emit a brief blur in some pages. Keep the tracked
    // modifiers so the real keyup can still commit the selected tab.
    if (releaseArmed) {
      return;
    }
    heldModifiers.clear();
    if (session && !closing) {
      // A toolbar click can deliver a late blur just after the overlay opens.
      if (session.trigger === 'action' && performance.now() - session.openedAt < 350) {
        return;
      }
      cancelOverlay('window-blur');
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden' && session && !closing) {
      cancelOverlay('hidden');
    }
  }

  /* ---------------------------------------------------------------- messaging */

  function onMessage(message, sender, sendResponse) {
    if (!message || typeof message.type !== 'string') {
      return false;
    }

    switch (message.type) {
      case 'ts:ping':
        sendResponse({ ok: true });
        return false;

      case 'ts:armRelease':
        releaseArmed = {
          requiredModifiers: Array.isArray(message.requiredModifiers) &&
            message.requiredModifiers.length
            ? message.requiredModifiers.slice()
            : ['Alt']
        };
        sendResponse({ ok: true });
        return false;

      case 'ts:disarmRelease':
        disarmReleaseState();
        sendResponse({ ok: true });
        return false;

      case 'ts:open':
        openOverlay(message)
          .then((response) => sendResponse(response))
          .catch((error) => {
            console.warn('[TabSwitcher] Could not open overlay:', error);
            sendResponse({ ok: false, error: 'open-failed' });
          });
        return true;

      case 'ts:advance':
        if (session) {
          session.view.advance(message.delta < 0 ? -1 : 1);
          sendResponse({ ok: true });
        } else {
          sendResponse({ ok: false });
        }
        return false;

      case 'ts:close':
        sendResponse({ ok: closeFromBackground(message.reason) });
        return false;

      default:
        return false;
    }
  }

  /* -------------------------------------------------------------------- init */

  function onStorageChanged(changes, area) {
    if (area !== 'local' || !HOTKEY || !changes || !changes[HOTKEY.STORAGE_KEY]) {
      return;
    }
    lastShortcutFetch = 0;
    requestShortcutInfo();
  }

  window.addEventListener('keydown', trackModifier, { capture: true, passive: true });
  window.addEventListener('keyup', trackModifier, { capture: true, passive: true });
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('focus', refreshShortcutInfo);
  document.addEventListener('visibilitychange', onVisibilityChange);
  chrome.runtime.onMessage.addListener(onMessage);
  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(onStorageChanged);
  }

  setShortcutInfo({ shortcut: DEFAULT_SHORTCUT });
  void loadCss();
  requestShortcutInfo();
  window.setTimeout(refreshShortcutInfo, 1500);

  const api = {
    alive: true,
    cleanup: function () {
      api.alive = false;
      if (session) {
        try {
          session.view.destroy();
        } catch (error) {
          /* Ignore. */
        }
        session = null;
      }
      releaseArmed = null;
      window.removeEventListener('keydown', trackModifier, { capture: true });
      window.removeEventListener('keyup', trackModifier, { capture: true });
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', refreshShortcutInfo);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      try {
        chrome.runtime.onMessage.removeListener(onMessage);
        if (chrome.storage && chrome.storage.onChanged) {
          chrome.storage.onChanged.removeListener(onStorageChanged);
        }
      } catch (error) {
        /* Context already invalidated. */
      }
      if (host) {
        host.remove();
        host = null;
        shadow = null;
      }
    }
  };

  globalThis.__braveTabSwitcher = api;
})();
