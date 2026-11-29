/*
 * Brave Tab Switcher - standalone switcher window controller.
 *
 * Used for protected pages and when the standalone layout is enabled in the
 * options. It renders the same UI as the in-page overlay and talks to the
 * service worker over runtime messaging.
 */
(function () {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const rawWindowId = params.get('windowId');
  const sourceWindowId =
    rawWindowId === null || rawWindowId === '' ? Number.NaN : Number(rawWindowId);
  const trigger = params.get('trigger') === 'action' ? 'action' : 'command';
  const chord = params.get('chord') || '';
  const releaseSignal = params.get('release') === '1';
  const MODIFIER_KEYS = new Set(['Alt', 'Control', 'Meta', 'Shift']);
  const pendingReleases = new Map();
  const heldModifiers = new Set();

  let view = null;
  let closing = false;
  let blurArmed = false;
  let requiredModifiers = [];

  const app = document.getElementById('app');

  function closeWindow(delay) {
    window.setTimeout(function () {
      try {
        window.close();
      } catch (error) {
        /* Background also removes the popup window. */
      }
    }, delay || 0);
  }

  function send(message) {
    try {
      const result = chrome.runtime.sendMessage(message);
      if (result && typeof result.then === 'function') {
        return result.catch(function () {
          return { ok: false };
        });
      }
      return Promise.resolve({ ok: false });
    } catch (error) {
      return Promise.resolve({ ok: false });
    }
  }

  function commit(tab) {
    if (!view || !tab || closing) {
      return;
    }
    closing = true;
    view.close();
    send({
      type: 'ts:commit',
      tabId: tab.id,
      sourceWindowId: Number.isFinite(sourceWindowId) ? sourceWindowId : undefined
    }).then(function (response) {
      if (!response || !response.ok) {
        closing = false;
        closeWindow(0);
      }
    });
    closeWindow(160);
  }

  function cancel(reason) {
    if (closing) {
      return;
    }
    closing = true;
    if (view) {
      view.close();
    }
    send({ type: 'ts:closed', reason: reason || 'cancelled' });
    closeWindow(160);
  }

  function requiredModifiersFor(meta) {
    if (meta && Array.isArray(meta.requiredModifiers) && meta.requiredModifiers.length) {
      return meta.requiredModifiers.slice();
    }
    return ['Alt'];
  }

  const CHORD_ALIASES = {
    space: ' ',
    backquote: '`',
    comma: ',',
    period: '.',
    minus: '-',
    equal: '=',
    slash: '/',
    backslash: '\\',
    semicolon: ';',
    quote: "'",
    bracketleft: '[',
    bracketright: ']'
  };

  function isChordKey(event) {
    const token = chord.split('+').pop().trim();
    if (!token) {
      return false;
    }
    const lowered = token.toLowerCase();
    const expected = CHORD_ALIASES[lowered] || lowered;
    const key = String(event.key || '').toLowerCase();
    if (key === String(expected).toLowerCase()) {
      return true;
    }
    const code = String(event.code || '');
    return code === 'Key' + token.toUpperCase() || code === 'Digit' + token || code === token;
  }

  function modifiersStillHeld(event, releasedKey) {
    return requiredModifiers.some(function (key) {
      if (key === releasedKey) {
        return heldModifiers.has(key);
      }
      if (typeof event.getModifierState === 'function' && event.getModifierState(key)) {
        return true;
      }
      return heldModifiers.has(key);
    });
  }

  function init(response) {
    if (!response || !response.ok) {
      closeWindow(0);
      return;
    }
    if (!globalThis.TabSwitcherUI) {
      closeWindow(0);
      return;
    }

    // Only pages with a content script can forward the real modifier release.
    // Protected pages stay sticky because Brave never delivers that keyup to
    // the popup either.
    const releaseMode = Boolean(response.meta && response.meta.release);
    const meta = Object.assign({}, response.meta, {
      mode: 'window',
      trigger: releaseMode ? 'command' : 'action',
      release: releaseMode
    });
    requiredModifiers = releaseMode ? requiredModifiersFor(response.meta) : [];

    try {
      view = globalThis.TabSwitcherUI.createView({
        mount: app,
        tabs: response.tabs || [],
        meta: meta,
        onActivate: function (tab) {
          commit(tab);
        },
        onCancel: function () {
          cancel('backdrop');
        }
      });
    } catch (error) {
      closeWindow(0);
      return;
    }

    // Use the captured source page as a blurred, frosted backdrop. The variable
    // must live on the overlay: the overlay's own rule otherwise overrides an
    // inherited value from the document root.
    if (
      view &&
      typeof response.backdrop === 'string' &&
      /^data:image\//.test(response.backdrop)
    ) {
      view.overlay.style.setProperty('--ts-backdrop', 'url("' + response.backdrop + '")');
      if (response.backdropBlurred) {
        view.overlay.dataset.backdrop = 'blurred';
      }
    }

    // Keep DOM key events in the popup instead of the source window.
    try {
      window.focus();
      if (document.body && typeof document.body.focus === 'function') {
        document.body.focus({ preventScroll: true });
      }
    } catch (error) {
      /* The window is already focused. */
    }

    // A very quick tap can release the modifier before the popup has finished
    // initialising. Remember keyups seen at script load and commit once ready.
    const now = performance.now();
    const recentlyReleased = requiredModifiers.some(function (key) {
      return (pendingReleases.get(key) || 0) > now - 400;
    });
    if (recentlyReleased) {
      window.setTimeout(function () {
        if (view && !closing) {
          commit(view.getSelected());
        }
      }, 0);
    }

    window.setTimeout(function () {
      blurArmed = true;
    }, 450);
  }

  function applyKey(key, shiftKey, repeat, event) {
    if (!view || closing) {
      return false;
    }

    let handled = true;
    switch (key) {
      case 'Tab':
        view.advance(shiftKey ? -1 : 1);
        break;
      case 'ArrowRight':
        view.advance(1);
        break;
      case 'ArrowLeft':
        view.advance(-1);
        break;
      case 'ArrowDown':
        view.advanceRow(1);
        break;
      case 'ArrowUp':
        view.advanceRow(-1);
        break;
      case 'Enter':
        if (!repeat) {
          commit(view.getSelected());
        }
        break;
      case 'Escape':
        if (!repeat) {
          cancel('escape');
        }
        break;
      default:
        handled = false;
        break;
    }

    if (event && handled) {
      event.preventDefault();
      event.stopPropagation();
    }
    return handled;
  }

  function onKeyDown(event) {
    if (MODIFIER_KEYS.has(event.key)) {
      pendingReleases.delete(event.key);
      heldModifiers.add(event.key);
    }
    applyKey(event.key, event.shiftKey, event.repeat, event);
  }

  function onKeyUp(event) {
    if (!view || closing || !requiredModifiers.length) {
      return;
    }
    if (MODIFIER_KEYS.has(event.key)) {
      heldModifiers.delete(event.key);
      pendingReleases.set(event.key, performance.now());
    }

    // The chord's own keyup is also a release signal when the modifier was
    // already let go. This covers fast taps where the modifier keyup happened
    // before the popup received focus.
    const modifierRelease = requiredModifiers.indexOf(event.key) !== -1;
    if (!modifierRelease && !isChordKey(event)) {
      return;
    }
    if (modifiersStillHeld(event, event.key)) {
      return;
    }
    commit(view.getSelected());
  }

  function onMessage(message, sender, sendResponse) {
    if (!message || typeof message.type !== 'string') {
      return false;
    }

    if (message.type === 'ts:advance') {
      if (view && !closing) {
        view.advance(message.delta < 0 ? -1 : 1);
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false });
      }
      return false;
    }

    if (message.type === 'ts:release') {
      if (view && !closing && requiredModifiers.length) {
        commit(view.getSelected());
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false });
      }
      return false;
    }

    if (message.type === 'ts:popupKey') {
      sendResponse({ ok: applyKey(message.key, message.shiftKey, message.repeat, null) });
      return false;
    }

    if (message.type === 'ts:close') {
      if (view && !closing) {
        cancel(message.reason || 'closed');
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false });
      }
      return false;
    }

    return false;
  }

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', function () {
    if (blurArmed && !closing) {
      cancel('window-blur');
    }
  });
  chrome.runtime.onMessage.addListener(onMessage);

  if (!Number.isFinite(sourceWindowId)) {
    closeWindow(0);
  } else {
    send({
      type: 'ts:popupInit',
      sourceWindowId: sourceWindowId,
      trigger: trigger,
      chord: chord,
      release: releaseSignal
    }).then(init);
  }
})();
