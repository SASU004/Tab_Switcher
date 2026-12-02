export const OVERLAY_HOST_ID = 'tab-switcher-overlay-host';
export const OVERLAY_SINGLETON_KEY = '__tabSwitcherOverlayId';
export const OVERLAY_MOUNT_ATTRIBUTE = 'data-tab-switcher-root';

type OverlayGlobal = { [OVERLAY_SINGLETON_KEY]?: string };
type OverlayScope = typeof globalThis & OverlayGlobal;

function applyShadowStyles(shadow: ShadowRoot, css: string): void {
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    // Fallback for environments without constructable stylesheets.
    const style = document.createElement('style');
    style.textContent = css;
    shadow.append(style);
  }
}

export function createOverlayHost(css: string): HTMLElement {
  const host = document.createElement('div');
  host.id = OVERLAY_HOST_ID;
  host.setAttribute('data-tab-switcher-host', '');
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.zIndex = '2147483647';
  host.style.pointerEvents = 'none';

  const shadow = host.attachShadow({ mode: 'open' });
  applyShadowStyles(shadow, css);

  const mountPoint = document.createElement('div');
  mountPoint.setAttribute(OVERLAY_MOUNT_ATTRIBUTE, '');
  mountPoint.className = 'pointer-events-auto';
  shadow.append(mountPoint);

  return host;
}

export function getOverlayMountPoint(host: HTMLElement): HTMLElement | null {
  return host.shadowRoot?.querySelector<HTMLElement>(`[${OVERLAY_MOUNT_ATTRIBUTE}]`) ?? null;
}

/**
 * Idempotent mount: repeated injection or invocation reuses the existing host
 * instead of creating a second overlay root (REBUILD_PLAN.md, Section B).
 */
export function mountOverlay(css: string): HTMLElement | null {
  const scope = globalThis as OverlayScope;
  const existingId = scope[OVERLAY_SINGLETON_KEY];
  if (existingId) {
    const existing = document.getElementById(existingId);
    if (existing) {
      return existing;
    }
  }

  const container = document.body ?? document.documentElement;
  if (!container) {
    return null;
  }

  const host = createOverlayHost(css);
  container.append(host);
  scope[OVERLAY_SINGLETON_KEY] = host.id;

  return host;
}

/** Removes the host and clears the singleton marker before the next mount. */
export function removeOverlay(host: HTMLElement | null): void {
  const scope = globalThis as OverlayScope;

  host?.remove();

  if (!scope[OVERLAY_SINGLETON_KEY] || !document.getElementById(scope[OVERLAY_SINGLETON_KEY])) {
    delete scope[OVERLAY_SINGLETON_KEY];
  }
}
