/*
 * Brave Tab Switcher - shared UI renderer.
 *
 * Loaded as a classic script by the content script and by switcher.html.
 * It exposes a tiny factory on globalThis so both contexts render exactly the
 * same Windows 11 Alt+Tab inspired screen without any framework or build step.
 */
(function () {
  'use strict';

  if (globalThis.TabSwitcherUI) {
    return;
  }

  const PIN_SVG =
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M9.6 1.1a1 1 0 0 1 1.4 0l3.9 3.9a1 1 0 0 1-.5 1.7l-2.2.5-3.3 3.3.1 1.8a1 1 0 0 1-1.7.8L4.5 10.2l-2.8 2.8a1 1 0 1 1-1.4-1.4l2.8-2.8L.2 5.9a1 1 0 0 1 .8-1.7l1.8.1 3.3-3.3.5-2.2a1 1 0 0 1 .3-.6Z"/>' +
    '</svg>';

  const TAB_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 2v3h16V6H4Zm3 1.5h5v1.4H7V7.5Z"/>' +
    '</svg>';

  // Catppuccin Mocha accents used for letter/favicon placeholders.
  const ACCENTS = [
    '#cba6f7', // mauve
    '#89b4fa', // blue
    '#94e2d5', // teal
    '#a6e3a1', // green
    '#f9e2af', // yellow
    '#fab387', // peach
    '#f38ba8' // red
  ];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function hashHue(value) {
    let hash = 0;
    const input = String(value || '');
    for (let i = 0; i < input.length; i += 1) {
      hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
    }
    return hash;
  }

  function accentGradient(value) {
    const color = ACCENTS[hashHue(value) % ACCENTS.length];
    return 'linear-gradient(135deg, ' + color + ', #313244)';
  }

  function safeUrl(url) {
    try {
      return new URL(url);
    } catch (error) {
      return null;
    }
  }

  function titleFor(tab) {
    const title = (tab.title || '').trim();
    if (title) {
      return title;
    }
    const subtitle = shortUrl(tab.url);
    return subtitle || 'Untitled tab';
  }

  function shortUrl(url) {
    if (!url) {
      return '';
    }
    const parsed = safeUrl(url);
    if (!parsed) {
      return '';
    }
    const protocol = parsed.protocol.replace(':', '');
    if (protocol === 'http' || protocol === 'https') {
      const host = parsed.hostname.replace(/^www\./i, '');
      const path = parsed.pathname === '/' ? '' : parsed.pathname;
      return host + path;
    }
    if (protocol === 'file') {
      return 'Local file';
    }
    if (protocol === 'data' || protocol === 'blob') {
      return 'Embedded content';
    }
    if (protocol === 'chrome-extension' || protocol === 'moz-extension') {
      return 'Extension page';
    }
    if (protocol === 'chrome' || protocol === 'brave' || protocol === 'edge' || protocol === 'about') {
      return url.replace(/\/+$/, '');
    }
    return url;
  }

  function domainFor(url) {
    const parsed = safeUrl(url);
    if (!parsed) {
      return '';
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.hostname.replace(/^www\./i, '');
    }
    if (parsed.protocol === 'file:') {
      return 'Local file';
    }
    if (
      parsed.protocol === 'chrome:' ||
      parsed.protocol === 'brave:' ||
      parsed.protocol === 'edge:' ||
      parsed.protocol === 'about:'
    ) {
      return 'Browser page';
    }
    if (parsed.protocol === 'chrome-extension:' || parsed.protocol === 'moz-extension:') {
      return 'Extension';
    }
    return parsed.protocol.replace(':', '');
  }

  // The _favicon endpoint is extension-origin. It works in switcher.html but a
  // page-context shadow root cannot load chrome-extension:// images: Brave
  // blocks them as cross-origin. Keep the endpoint for the standalone window
  // only, and use the tab's own favicon everywhere else.
  const IS_EXTENSION_PAGE =
    typeof location !== 'undefined' &&
    /^(chrome-extension|moz-extension):$/i.test(String(location.protocol || ''));

  function faviconSource(tab) {
    const url = tab.url || '';
    const usableForFaviconApi = /^(https?|file|ftp|chrome|brave|edge|about):/i.test(url);
    if (IS_EXTENSION_PAGE && usableForFaviconApi) {
      try {
        const endpoint = new URL(chrome.runtime.getURL('/_favicon/'));
        endpoint.searchParams.set('pageUrl', url);
        endpoint.searchParams.set('size', '64');
        return endpoint.toString();
      } catch (error) {
        /* Fall through to the tab's own favicon. */
      }
    }
    const favicon = tab.favIconUrl || '';
    // chrome://, brave:// and file:// icons are also blocked from page context.
    // The letter tile is quieter than a console full of refused image loads.
    if (!IS_EXTENSION_PAGE && favicon && !/^(https?:|data:image\/)/i.test(favicon)) {
      return '';
    }
    return favicon;
  }

  function makeFavicon(tab, className) {
    const wrap = el('span', 'ts-favicon ' + (className || ''));
    const cleanedTitle = titleFor(tab).replace(/^[\s"'([{]+/, '');
    const initial = (Array.from(cleanedTitle)[0] || '?').toUpperCase();
    const fallback = el('span', 'ts-favicon-fallback', initial);
    fallback.style.background = accentGradient((tab.title || '') + (tab.url || ''));
    wrap.append(fallback);

    const primary = faviconSource(tab);
    if (!primary) {
      return wrap;
    }

    const image = new Image();
    image.className = 'ts-favicon-img';
    image.alt = '';
    image.decoding = 'async';
    image.draggable = false;
    image.referrerPolicy = 'no-referrer';

    let triedFallback = false;
    image.addEventListener('load', function () {
      wrap.classList.add('has-image');
    });
    image.addEventListener('error', function () {
      if (!triedFallback && tab.favIconUrl && tab.favIconUrl !== image.src) {
        triedFallback = true;
        image.src = tab.favIconUrl;
        return;
      }
      image.remove();
    });
    image.src = primary;
    wrap.append(image);
    return wrap;
  }

  function isThumbnail(value) {
    return typeof value === 'string' && /^data:image\//i.test(value);
  }

  function makeThumbLetter(tab) {
    const cleanedTitle = titleFor(tab).replace(/^[\s"'([{]+/, '');
    const initial = (Array.from(cleanedTitle)[0] || '?').toUpperCase();
    const letter = el('span', 'ts-thumb-letter', initial);
    letter.style.background = accentGradient((tab.title || '') + (tab.url || ''));
    return letter;
  }

  function makeThumb(tab) {
    const wrap = el('span', 'ts-thumb');
    const placeholder = el('span', 'ts-thumb-placeholder');
    placeholder.append(makeThumbLetter(tab));

    // No screenshot yet: show the site's real icon at a large size instead of
    // only a letter. The letter stays as the fallback when no favicon exists.
    const source = faviconSource(tab);
    if (source) {
      const favicon = new Image();
      favicon.className = 'ts-thumb-favicon';
      favicon.alt = '';
      favicon.decoding = 'async';
      favicon.draggable = false;
      favicon.referrerPolicy = 'no-referrer';
      favicon.addEventListener('load', function () {
        placeholder.classList.add('has-favicon');
      });
      favicon.addEventListener('error', function () {
        favicon.remove();
      });
      favicon.src = source;
      placeholder.append(favicon);
    }
    wrap.append(placeholder);

    if (isThumbnail(tab.thumbnail)) {
      const image = new Image();
      image.className = 'ts-thumb-img';
      image.alt = '';
      image.decoding = 'async';
      image.draggable = false;
      image.referrerPolicy = 'no-referrer';

      image.addEventListener('load', function () {
        wrap.classList.add('has-thumb');
      });

      image.addEventListener('error', function () {
        wrap.classList.remove('has-thumb');
        image.remove();
      });

      image.src = tab.thumbnail;
      wrap.append(image);
    }

    return wrap;
  }

  function makePinBadge() {
    const badge = el('span', 'ts-pin');
    badge.title = 'Pinned tab';
    badge.innerHTML = PIN_SVG;
    return badge;
  }

  function makeHint(parts) {
    const item = el('span', 'ts-hint-item');
    parts.forEach(function (part) {
      if (typeof part === 'string') {
        item.append(document.createTextNode(part));
      } else {
        item.append(el('kbd', null, part));
      }
    });
    return item;
  }

  function applyDynamicLayout(overlay, stage, count) {
    const viewportWidth = Math.max(320, window.innerWidth || 1280);
    const viewportHeight = Math.max(360, window.innerHeight || 800);
    const narrow = viewportWidth < 700;
    const outerPad = narrow ? 12 : 24;
    const maxStageW = Math.min(1280, viewportWidth - outerPad * 2);
    const maxStageH = Math.max(280, viewportHeight - (narrow ? 110 : 150));
    const stagePadding = narrow ? 12 : 18;
    const cardsPadX = narrow ? 4 : 28;
    const cardsPadY = narrow ? 4 : 24;
    const maxCols = narrow ? 3 : 6;

    if (!count) {
      overlay.style.setProperty('--ts-card-w', (narrow ? 150 : 220) + 'px');
      overlay.style.setProperty('--ts-gap', '14px');
      overlay.style.setProperty('--ts-cols', '1');
      overlay.style.setProperty('--ts-stage-w', 'auto');
      overlay.dataset.density = 'empty';
      return { cols: 1, rows: 0 };
    }

    // Windows 11 Alt+Tab is a grid, not a filmstrip. Try every column count
    // and keep the one that gives the largest cards while still fitting the
    // viewport height. This keeps 12 tabs on screen as a 4x3 board instead of
    // shrinking them into an unreadable belt.
    const targetCols = Math.min(maxCols, Math.max(1, Math.ceil(Math.sqrt(count * 1.8))));
    const targetRows = Math.ceil(count / targetCols);
    const minCard = count > 30 ? 78 : narrow ? 74 : 92;
    let best = null;

    for (let cols = 1; cols <= Math.min(maxCols, count); cols += 1) {
      const rows = Math.ceil(count / cols);
      const gap = cols >= 6 ? 8 : cols >= 4 ? 10 : 14;
      const widthForCols =
        (maxStageW - stagePadding * 2 - cardsPadX - (cols - 1) * gap) / cols;
      const heightForRows =
        ((maxStageH - stagePadding * 2 - cardsPadY - (rows - 1) * gap) / rows - 30) /
        0.625;
      const fitted = Math.floor(Math.min(widthForCols, heightForRows));
      if (fitted < minCard) {
        continue;
      }
      const cap =
        count <= 2
          ? narrow ? 300 : 420
          : count <= 4
            ? narrow ? 240 : 340
            : count <= 8
              ? narrow ? 210 : 300
              : narrow ? 180 : 270;
      const width = Math.min(fitted, cap);
      const score =
        width - Math.abs(rows - targetRows) * 12 - Math.abs(cols - targetCols) * 10;
      if (!best || score > best.score) {
        best = { cols, rows, gap, width, score };
      }
    }

    if (!best) {
      const cols = Math.min(maxCols, count);
      best = { cols, rows: Math.ceil(count / cols), gap: 8, width: minCard, score: 0 };
    }

    const stageWidth = Math.min(
      maxStageW,
      best.cols * best.width +
        (best.cols - 1) * best.gap +
        stagePadding * 2 +
        cardsPadX
    );

    overlay.style.setProperty('--ts-card-w', best.width + 'px');
    overlay.style.setProperty('--ts-gap', best.gap + 'px');
    overlay.style.setProperty('--ts-cols', String(best.cols));
    overlay.style.setProperty('--ts-stage-w', Math.round(stageWidth) + 'px');
    overlay.dataset.density =
      best.width < 130 ? 'compact' : best.width < 190 ? 'medium' : 'roomy';
    return { cols: best.cols, rows: best.rows };
  }

  function buildFooter(meta, totalTabs) {
    const footer = el('div', 'ts-footer');
    const hints = el('div', 'ts-hints');
    const counter = el('div', 'ts-counter');

    if (meta.trigger === 'command') {
      hints.append(makeHint(['Release ', meta.modifierLabel || 'Alt', ' to switch']));
      hints.append(el('span', 'ts-dot', '·'));
      const cycle = makeHint([meta.cycleKeyLabel || 'Q', ' / arrows to cycle']);
      cycle.classList.add('ts-hint-secondary');
      hints.append(cycle);
      hints.append(el('span', 'ts-dot', '·'));
      hints.append(makeHint(['Esc', ' to cancel']));
    } else {
      hints.append(makeHint(['arrows to move']));
      hints.append(el('span', 'ts-dot', '·'));
      hints.append(makeHint(['Enter', ' to switch']));
      hints.append(el('span', 'ts-dot', '·'));
      hints.append(makeHint(['Esc', ' to cancel']));
    }

    counter.textContent = totalTabs ? '1 / ' + totalTabs : '0 tabs';
    footer.append(hints, counter);
    return { footer: footer, counter: counter };
  }

  function createView(options) {
    const mount = options.mount;
    const tabs = Array.isArray(options.tabs) ? options.tabs.slice() : [];
    const meta = options.meta || {};
    const onActivate = typeof options.onActivate === 'function' ? options.onActivate : null;
    const onCancel = typeof options.onCancel === 'function' ? options.onCancel : null;

    const overlay = el('div', 'ts-overlay');
    overlay.dataset.mode = meta.mode === 'window' ? 'window' : 'overlay';
    overlay.setAttribute('role', 'presentation');

    const stage = el('div', 'ts-stage');
    stage.setAttribute('role', 'dialog');
    stage.setAttribute('aria-modal', 'true');
    stage.setAttribute('aria-label', 'Tab switcher');

    let gridCols = 1;
    const applyLayout = function () {
      const layout = applyDynamicLayout(overlay, stage, tabs.length);
      gridCols = layout.cols;
    };
    const onResize = function () {
      applyLayout();
    };
    applyLayout();
    window.addEventListener('resize', onResize);

    const cards = el('div', 'ts-cards');
    cards.setAttribute('role', 'listbox');
    cards.setAttribute('aria-label', 'Recently used tabs');

    const empty = el('div', 'ts-empty');
    empty.append(el('div', 'ts-empty-icon'));
    empty.lastChild.innerHTML = TAB_SVG;
    empty.append(el('div', 'ts-empty-title', 'No other tabs'));
    empty.append(el('div', 'ts-empty-text', 'This window only has the tab you are looking at.'));

    const built = buildFooter(meta, tabs.length);
    const footer = built.footer;
    const counter = built.counter;

    stage.append(cards, empty);
    overlay.append(stage, footer);

    let selected = 0;
    let closed = false;
    let closeTimer = null;
    const cardEls = [];
    let wheelDelta = 0;

    function buildCard(tab, index) {
      const card = el('button', 'ts-card');
      card.type = 'button';
      card.tabIndex = -1;
      card.dataset.index = String(index);
      card.setAttribute('role', 'option');
      card.setAttribute('aria-selected', 'false');
      card.setAttribute('aria-label', titleFor(tab));

      // Windows 11 Alt+Tab style: a title bar sits on top of the live preview,
      // so each card reads like a miniature browser window.
      const frame = el('span', 'ts-card-frame');
      const header = el('span', 'ts-card-header');
      header.append(makeFavicon(tab, 'ts-favicon-card'));
      header.append(el('span', 'ts-card-title', titleFor(tab)));

      if (tab.pinned) {
        const pin = makePinBadge();
        pin.classList.add('ts-pin-card');
        header.append(pin);
      }

      frame.append(header, makeThumb(tab));
      card.append(frame);

      card.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        select(index, { scroll: false });
        activate();
      });

      card.addEventListener('mousemove', function () {
        if (selected !== index) {
          select(index, { scroll: false });
        }
      });

      return card;
    }

    if (tabs.length === 0) {
      cards.hidden = true;
      empty.hidden = false;
      footer.hidden = true;
      counter.textContent = '0 tabs';
    } else {
      empty.hidden = true;
      tabs.forEach(function (tab, index) {
        const card = buildCard(tab, index);
        cardEls.push(card);
        cards.append(card);
      });
    }

    function updateCounter() {
      if (!tabs.length) {
        counter.textContent = '0 tabs';
        return;
      }
      counter.textContent = String(selected + 1) + ' / ' + String(tabs.length);
    }

    function select(index) {
      if (!tabs.length) {
        return;
      }
      const count = tabs.length;
      const next = ((index % count) + count) % count;
      if (next === selected && cardEls[next] && cardEls[next].classList.contains('is-selected')) {
        updateCounter();
        return;
      }
      const previous = selected;
      selected = next;
      if (previous !== selected && cardEls[previous]) {
        cardEls[previous].classList.remove('is-selected');
        cardEls[previous].setAttribute('aria-selected', 'false');
      }
      if (cardEls[selected]) {
        cardEls[selected].classList.add('is-selected');
        cardEls[selected].setAttribute('aria-selected', 'true');
      }
      updateCounter();
    }

    function advance(delta) {
      if (!tabs.length) {
        return;
      }
      select(selected + (delta < 0 ? -1 : 1));
    }

    function advanceRow(delta) {
      if (!tabs.length) {
        return;
      }
      const next = selected + (delta < 0 ? -1 : 1) * gridCols;
      if (next < 0) {
        select(0);
      } else if (next >= tabs.length) {
        select(tabs.length - 1);
      } else {
        select(next);
      }
    }

    function activate() {
      if (!onActivate || !tabs[selected]) {
        return;
      }
      onActivate(tabs[selected]);
    }

    function close(settings) {
      if (closed) {
        return;
      }
      closed = true;
      overlay.classList.remove('is-open');
      overlay.classList.add('is-closing');
      const immediate = settings && settings.immediate;
      const delay = immediate ? 0 : 120;
      closeTimer = window.setTimeout(function () {
        window.removeEventListener('resize', onResize);
        overlay.remove();
        if (settings && typeof settings.onDone === 'function') {
          settings.onDone();
        }
      }, delay);
    }

    overlay.addEventListener('mousedown', function (event) {
      if (event.target === overlay && onCancel) {
        onCancel();
      }
    });

    cards.addEventListener(
      'wheel',
      function (event) {
        if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
          return;
        }
        event.preventDefault();
        wheelDelta += event.deltaY;
        if (Math.abs(wheelDelta) < 24) {
          return;
        }
        advance(wheelDelta > 0 ? 1 : -1);
        wheelDelta = 0;
      },
      { passive: false }
    );

    mount.append(overlay);
    select(0);
    window.requestAnimationFrame(function () {
      overlay.classList.add('is-open');
    });

    return {
      overlay: overlay,
      panel: stage,
      tabs: tabs,
      advance: advance,
      advanceRow: advanceRow,
      select: select,
      getSelected: function () {
        return tabs[selected] || null;
      },
      getSelectedIndex: function () {
        return selected;
      },
      activate: activate,
      close: close,
      isClosed: function () {
        return closed;
      },
      destroy: function () {
        if (closeTimer) {
          window.clearTimeout(closeTimer);
        }
        window.removeEventListener('resize', onResize);
        overlay.remove();
        closed = true;
      }
    };
  }

  globalThis.TabSwitcherUI = {
    createView: createView,
    faviconSource: faviconSource,
    shortUrl: shortUrl,
    domainFor: domainFor,
    titleFor: titleFor
  };
})();
