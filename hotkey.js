/*
 * Brave Tab Switcher - keyboard shortcut helpers.
 *
 * Shared by the content script, the service worker (via importScripts) and the
 * options page. Chrome's Commands API only accepts a small key set; the in-page
 * fallback is not bound by that, so it also understands punctuation keys.
 */
(function () {
  'use strict';

  if (globalThis.TabSwitcherHotkey) {
    return;
  }

  const STORAGE_KEY = 'tabSwitcher.customHotkey';
  const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Meta', 'Shift']);

  const NAMED = {
    Space: { key: ' ', code: 'Space', label: 'Space' },
    Comma: { key: ',', code: 'Comma', label: ',' },
    Period: { key: '.', code: 'Period', label: '.' },
    Backquote: { key: '`', code: 'Backquote', label: '`' },
    Minus: { key: '-', code: 'Minus', label: '-' },
    Equal: { key: '=', code: 'Equal', label: '=' },
    BracketLeft: { key: '[', code: 'BracketLeft', label: '[' },
    BracketRight: { key: ']', code: 'BracketRight', label: ']' },
    Semicolon: { key: ';', code: 'Semicolon', label: ';' },
    Quote: { key: "'", code: 'Quote', label: "'" },
    Slash: { key: '/', code: 'Slash', label: '/' },
    Backslash: { key: '\\', code: 'Backslash', label: '\\' },
    Up: { key: 'ArrowUp', code: 'ArrowUp', label: '↑' },
    Down: { key: 'ArrowDown', code: 'ArrowDown', label: '↓' },
    Left: { key: 'ArrowLeft', code: 'ArrowLeft', label: '←' },
    Right: { key: 'ArrowRight', code: 'ArrowRight', label: '→' },
    Home: { key: 'Home', code: 'Home', label: 'Home' },
    End: { key: 'End', code: 'End', label: 'End' },
    PageUp: { key: 'PageUp', code: 'PageUp', label: 'PgUp' },
    PageDown: { key: 'PageDown', code: 'PageDown', label: 'PgDn' },
    Insert: { key: 'Insert', code: 'Insert', label: 'Insert' },
    Delete: { key: 'Delete', code: 'Delete', label: 'Del' },
    Tab: { key: 'Tab', code: 'Tab', label: 'Tab' }
  };

  const CODE_TO_TOKEN = {};
  Object.keys(NAMED).forEach(function (token) {
    CODE_TO_TOKEN[NAMED[token].code] = token;
  });

  // Combinations owned by Windows or by Chromium's browser UI. The browser
  // handles these before a page (or an extension command) ever sees them.
  const RESERVED = new Set([
    'Alt+Space',
    'Alt+F4',
    'Alt+Left',
    'Alt+Right',
    'Alt+Tab',
    'Alt+Shift+Tab',
    'Ctrl+Tab',
    'Ctrl+Shift+Tab',
    'Ctrl+W',
    'Ctrl+Shift+W',
    'Ctrl+T',
    'Ctrl+Shift+T',
    'Ctrl+N',
    'Ctrl+Shift+N',
    'Ctrl+L',
    'Ctrl+R',
    'Ctrl+Shift+R',
    'Ctrl+F',
    'Ctrl+D',
    'Ctrl+H',
    'Ctrl+J',
    'Ctrl+P',
    'Ctrl+S',
    'Ctrl+O',
    'Ctrl+U',
    'Ctrl+Shift+I',
    'Ctrl+Shift+J',
    'Ctrl+Shift+C',
    'Ctrl+PageUp',
    'Ctrl+PageDown',
    'Ctrl+1',
    'Ctrl+2',
    'Ctrl+3',
    'Ctrl+4',
    'Ctrl+5',
    'Ctrl+6',
    'Ctrl+7',
    'Ctrl+8',
    'Ctrl+9',
    'F5',
    'F11',
    'F12'
  ]);

  function tokenFromEvent(event) {
    const code = typeof event.code === 'string' ? event.code : '';
    if (/^Key[A-Z]$/.test(code)) {
      return code.slice(3);
    }
    if (/^Digit[0-9]$/.test(code)) {
      return code.slice(5);
    }
    if (/^Numpad[0-9]$/.test(code)) {
      return code;
    }
    if (CODE_TO_TOKEN[code]) {
      return CODE_TO_TOKEN[code];
    }

    const key = event.key;
    if (!key) {
      return null;
    }
    if (/^[a-z]$/i.test(key)) {
      return key.toUpperCase();
    }
    if (/^[0-9]$/.test(key)) {
      return key;
    }
    return null;
  }

  function parse(shortcut) {
    if (typeof shortcut !== 'string' || !shortcut) {
      return null;
    }
    const parts = shortcut
      .split('+')
      .map(function (part) {
        return part.trim();
      })
      .filter(Boolean);
    if (parts.length < 2) {
      return null;
    }

    const token = parts[parts.length - 1];
    const modifiers = new Set(parts.slice(0, -1));
    let keyDef = null;

    if (NAMED[token]) {
      keyDef = NAMED[token];
    } else if (/^[A-Z]$/i.test(token)) {
      keyDef = { key: token.toLowerCase(), code: 'Key' + token.toUpperCase(), label: token.toUpperCase() };
    } else if (/^[0-9]$/.test(token)) {
      keyDef = { key: token, code: 'Digit' + token, label: token };
    } else if (/^Numpad[0-9]$/.test(token)) {
      keyDef = { key: token.slice(6), code: token, label: token.slice(6) };
    }

    if (!keyDef) {
      return null;
    }

    return {
      token: token,
      key: keyDef.key,
      code: keyDef.code,
      label: keyDef.label,
      ctrl: modifiers.has('Ctrl') || modifiers.has('MacCtrl'),
      alt: modifiers.has('Alt'),
      shift: modifiers.has('Shift'),
      meta: modifiers.has('Command') || modifiers.has('Meta')
    };
  }

  function normalize(shortcut) {
    const parsed = parse(shortcut);
    if (!parsed) {
      return '';
    }
    const parts = [];
    if (parsed.ctrl) {
      parts.push('Ctrl');
    }
    if (parsed.alt) {
      parts.push('Alt');
    }
    if (parsed.shift) {
      parts.push('Shift');
    }
    if (parsed.meta) {
      parts.push('Command');
    }
    parts.push(parsed.token);
    return parts.join('+');
  }

  function fromEvent(event) {
    if (!event || event.isComposing) {
      return null;
    }
    if (MODIFIER_KEYS.has(event.key)) {
      return null;
    }
    if (!event.ctrlKey && !event.altKey && !event.metaKey) {
      return null;
    }

    const token = tokenFromEvent(event);
    if (!token) {
      return null;
    }

    const parts = [];
    if (event.ctrlKey) {
      parts.push('Ctrl');
    }
    if (event.altKey) {
      parts.push('Alt');
    }
    if (event.shiftKey) {
      parts.push('Shift');
    }
    if (event.metaKey) {
      parts.push('Command');
    }
    parts.push(token);
    return parts.join('+');
  }

  function isReserved(shortcut) {
    const parsed = parse(shortcut);
    if (!parsed) {
      return true;
    }
    if (parsed.token === 'Tab') {
      return true;
    }
    return RESERVED.has(normalize(shortcut));
  }

  function describe(shortcut) {
    const parsed = parse(shortcut);
    if (!parsed) {
      return {
        valid: false,
        modifier: null,
        modifierLabel: 'Alt',
        requiredModifiers: ['Alt'],
        keyLabel: 'Q'
      };
    }

    const required = [];
    const labels = [];
    if (parsed.ctrl) {
      required.push('Control');
      labels.push('Ctrl');
    }
    if (parsed.alt) {
      required.push('Alt');
      labels.push('Alt');
    }
    if (parsed.meta) {
      required.push('Meta');
      labels.push('Command');
    }
    if (parsed.shift) {
      required.push('Shift');
      labels.push('Shift');
    }

    return {
      valid: true,
      modifier: required[0] || null,
      modifierLabel: labels.join('+') || 'Alt',
      requiredModifiers: required.length ? required : ['Alt'],
      keyLabel: parsed.label
    };
  }

  function matches(event, parsed) {
    if (!parsed || !event || event.isComposing) {
      return false;
    }
    if (event.ctrlKey !== parsed.ctrl) {
      return false;
    }
    if (event.altKey !== parsed.alt) {
      return false;
    }
    if (event.shiftKey !== parsed.shift) {
      return false;
    }
    if (event.metaKey !== parsed.meta) {
      return false;
    }
    if (parsed.code && event.code) {
      return event.code === parsed.code;
    }
    if (parsed.key.length === 1) {
      return event.key.toLowerCase() === parsed.key.toLowerCase();
    }
    return event.key === parsed.key;
  }

  globalThis.TabSwitcherHotkey = {
    STORAGE_KEY: STORAGE_KEY,
    fromEvent: fromEvent,
    parse: parse,
    normalize: normalize,
    isReserved: isReserved,
    describe: describe,
    matches: matches
  };
})();
