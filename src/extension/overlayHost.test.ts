import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  OVERLAY_HOST_ID,
  OVERLAY_SINGLETON_KEY,
  createOverlayHost,
  mountOverlay,
} from './overlayHost';

const CSS = ':host{--background:#fff}.rounded-lg{border-radius:0.5rem}';

function readShadowCss(host: HTMLElement): string {
  const shadow = host.shadowRoot;
  if (!shadow) {
    return '';
  }

  const sheets = shadow.adoptedStyleSheets;
  const adopted =
    sheets && sheets.length > 0
      ? Array.from(sheets)
          .map((sheet) =>
            Array.from(sheet.cssRules)
              .map((rule) => rule.cssText)
              .join(''),
          )
          .join('')
      : '';
  const inline = shadow.querySelector('style')?.textContent ?? '';

  return `${adopted}${inline}`;
}

function clearSingleton(): void {
  delete (globalThis as unknown as Record<string, unknown>)[OVERLAY_SINGLETON_KEY];
}

beforeEach(() => {
  clearSingleton();
});

afterEach(() => {
  document.body.innerHTML = '';
  clearSingleton();
});

describe('createOverlayHost', () => {
  it('attaches a shadow root and applies the stylesheet', () => {
    const host = createOverlayHost(CSS);

    expect(host.id).toBe(OVERLAY_HOST_ID);
    expect(host.getAttribute('data-tab-switcher-host')).toBe('');
    expect(host.shadowRoot).not.toBeNull();
    expect(readShadowCss(host)).toContain('--background');
  });

  it('renders the placeholder with compiled Tailwind classes', () => {
    const host = createOverlayHost(CSS);
    const placeholder = host.shadowRoot?.querySelector('div');

    expect(placeholder?.className).toContain('rounded-lg');
    expect(placeholder?.className).toContain('bg-background');
  });
});

describe('mountOverlay', () => {
  it('appends a single host to the document', () => {
    const host = mountOverlay(CSS);

    expect(host).not.toBeNull();
    expect(document.querySelectorAll(`#${OVERLAY_HOST_ID}`)).toHaveLength(1);
  });

  it('reuses the existing host on repeated mounts', () => {
    const first = mountOverlay(CSS);
    const second = mountOverlay(CSS);

    expect(second).toBe(first);
    expect(document.querySelectorAll(`#${OVERLAY_HOST_ID}`)).toHaveLength(1);
  });

  it('recreates the host when the previous one was removed', () => {
    const first = mountOverlay(CSS);
    first?.remove();

    const second = mountOverlay(CSS);

    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(document.querySelectorAll(`#${OVERLAY_HOST_ID}`)).toHaveLength(1);
  });
});
