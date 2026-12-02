import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  OVERLAY_HOST_ID,
  OVERLAY_MOUNT_ATTRIBUTE,
  OVERLAY_SINGLETON_KEY,
  createOverlayHost,
  getOverlayMountPoint,
  mountOverlay,
  removeOverlay,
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

  it('exposes an interactive mount point for React', () => {
    const host = createOverlayHost(CSS);
    const mountPoint = getOverlayMountPoint(host);

    expect(host.shadowRoot?.querySelector(`[${OVERLAY_MOUNT_ATTRIBUTE}]`)).toBe(mountPoint);
    expect(mountPoint?.className).toContain('pointer-events-auto');
  });

  it('pins critical host properties against interfering page styles', () => {
    const host = createOverlayHost(CSS);
    const expected: Array<[property: string, value: string]> = [
      ['position', 'fixed'],
      ['inset', '0px'],
      ['display', 'block'],
      ['visibility', 'visible'],
      ['z-index', '2147483647'],
      ['pointer-events', 'none'],
      ['overflow', 'visible'],
      ['transform', 'none'],
      ['filter', 'none'],
      ['isolation', 'isolate'],
    ];

    for (const [property, value] of expected) {
      expect(host.style.getPropertyValue(property)).toBe(value);
      expect(host.style.getPropertyPriority(property)).toBe('important');
    }

    expect(host.style.getPropertyValue('all')).toBe('initial');
    expect(host.style.getPropertyPriority('all')).toBe('important');
    expect(host.style.getPropertyValue('font-family')).toContain('var(--font-sans');
  });

  it('keeps its stylesheet inside the shadow root', () => {
    const headStylesBefore = document.head.querySelectorAll('style').length;
    const host = createOverlayHost(CSS);

    document.body.append(host);

    expect(document.head.querySelectorAll('style').length).toBe(headStylesBefore);
    expect(readShadowCss(host)).toContain('--background');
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

  it('re-adopts a host when the singleton marker was lost', () => {
    const first = mountOverlay(CSS);
    clearSingleton();

    const second = mountOverlay(CSS);

    expect(second).toBe(first);
    expect(document.querySelectorAll(`[data-tab-switcher-host]`)).toHaveLength(1);
  });

  it('re-applies isolation when re-adopting an existing host', () => {
    const first = mountOverlay(CSS);
    first?.removeAttribute('style');
    clearSingleton();

    const second = mountOverlay(CSS);

    expect(second).toBe(first);
    expect(second?.style.getPropertyValue('position')).toBe('fixed');
    expect(second?.style.getPropertyPriority('position')).toBe('important');
  });

  it('replaces an orphaned React container when re-adopting a host', () => {
    const first = mountOverlay(CSS);
    const mountPoint = getOverlayMountPoint(first as HTMLElement);
    const orphan = document.createElement('div');
    orphan.textContent = 'stale overlay';
    mountPoint?.append(orphan);
    clearSingleton();

    const second = mountOverlay(CSS);
    const nextMountPoint = getOverlayMountPoint(second as HTMLElement);

    expect(second).toBe(first);
    expect(nextMountPoint).not.toBe(mountPoint);
    expect(nextMountPoint?.childNodes).toHaveLength(0);
    expect(orphan.isConnected).toBe(false);
  });

  it('refreshes the shadow stylesheet when re-adopting a host', () => {
    const first = mountOverlay(CSS);
    clearSingleton();

    const second = mountOverlay(':host{--background:#000}');

    expect(second).toBe(first);
    expect(readShadowCss(second as HTMLElement)).toMatch(/--background:\s*#000/);
  });

  it('discards a stale host that has no mount point', () => {
    const broken = document.createElement('div');
    broken.setAttribute('data-tab-switcher-host', '');
    document.body.append(broken);
    clearSingleton();

    const mounted = mountOverlay(CSS);

    expect(mounted).not.toBe(broken);
    expect(mounted?.isConnected).toBe(true);
    expect(broken.isConnected).toBe(false);
    expect(document.querySelectorAll(`[data-tab-switcher-host]`)).toHaveLength(1);
  });

  it('removes duplicate stale hosts before mounting', () => {
    const first = createOverlayHost(CSS);
    const duplicate = createOverlayHost(CSS);
    document.body.append(first, duplicate);
    clearSingleton();

    const mounted = mountOverlay(CSS);

    expect(mounted).toBe(first);
    expect(document.querySelectorAll(`[data-tab-switcher-host]`)).toHaveLength(1);
    expect(duplicate.isConnected).toBe(false);
  });

  it('recreates the host when the previous one was removed', () => {
    const first = mountOverlay(CSS);
    first?.remove();

    const second = mountOverlay(CSS);

    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(document.querySelectorAll(`#${OVERLAY_HOST_ID}`)).toHaveLength(1);
  });

  it('removes every overlay host and clears the singleton marker', () => {
    const host = mountOverlay(CSS);
    const duplicate = createOverlayHost(CSS);
    document.body.append(duplicate);

    removeOverlay(host);

    expect(document.querySelectorAll(`[data-tab-switcher-host]`)).toHaveLength(0);
    expect(
      (globalThis as unknown as Record<string, unknown>)[OVERLAY_SINGLETON_KEY],
    ).toBeUndefined();
  });
});
