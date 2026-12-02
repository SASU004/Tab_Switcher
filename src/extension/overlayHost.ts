export const OVERLAY_HOST_ID = 'tab-switcher-overlay-host';
export const OVERLAY_SINGLETON_KEY = '__tabSwitcherOverlayId';
export const OVERLAY_MOUNT_ATTRIBUTE = 'data-tab-switcher-root';

type OverlayGlobal = { [OVERLAY_SINGLETON_KEY]?: string };
type OverlayScope = typeof globalThis & OverlayGlobal;

/**
 * Critical host properties are written inline with `!important`. Inline
 * important declarations outrank both normal page styles and page
 * `!important` rules, so generic host selectors such as `div { display:
 * none }` cannot hide or move the overlay. `all: initial` resets everything
 * else (transforms, filters, animations, inheritance) without touching the
 * shadow tree's custom properties.
 */
const HOST_ISOLATION_PROPERTIES: ReadonlyArray<readonly [property: string, value: string]> = [
  ['position', 'fixed'],
  ['inset', '0'],
  ['display', 'block'],
  ['visibility', 'visible'],
  ['opacity', '1'],
  ['z-index', '2147483647'],
  ['pointer-events', 'none'],
  ['width', 'auto'],
  ['height', 'auto'],
  ['min-width', '0'],
  ['min-height', '0'],
  ['max-width', 'none'],
  ['max-height', 'none'],
  ['margin', '0'],
  ['padding', '0'],
  ['border', '0'],
  ['box-sizing', 'border-box'],
  ['overflow', 'visible'],
  ['background', 'transparent'],
  ['box-shadow', 'none'],
  ['outline', 'none'],
  ['transform', 'none'],
  ['filter', 'none'],
  ['clip-path', 'none'],
  ['animation', 'none'],
  ['transition', 'none'],
  ['isolation', 'isolate'],
  ['direction', 'ltr'],
  ['unicode-bidi', 'normal'],
  ['writing-mode', 'horizontal-tb'],
  ['text-align', 'start'],
  ['white-space', 'normal'],
  ['font-family', 'var(--font-sans, system-ui, sans-serif)'],
  ['line-height', '1.5'],
  ['letter-spacing', 'normal'],
  ['word-spacing', 'normal'],
];

function applyHostIsolation(host: HTMLElement): void {
  host.style.setProperty('all', 'initial', 'important');
  for (const [property, value] of HOST_ISOLATION_PROPERTIES) {
    host.style.setProperty(property, value, 'important');
  }
}

function isOverlayHost(node: Element | null): node is HTMLElement {
  return node instanceof HTMLElement && node.hasAttribute('data-tab-switcher-host');
}

function findOverlayHosts(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-tab-switcher-host]'));
}

function findTrackedHost(scope: OverlayScope): HTMLElement | null {
  const trackedId = scope[OVERLAY_SINGLETON_KEY];
  if (!trackedId) {
    return null;
  }

  const tracked = document.getElementById(trackedId);
  return isOverlayHost(tracked) ? tracked : null;
}

const SHADOW_STYLE_ATTRIBUTE = 'data-tab-switcher-styles';

function applyShadowStyles(shadow: ShadowRoot, css: string): void {
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
    // Drop a fallback <style> left by an older run so it cannot override the
    // refreshed sheet after an extension reload.
    for (const stale of shadow.querySelectorAll(`style[${SHADOW_STYLE_ATTRIBUTE}]`)) {
      stale.remove();
    }
  } catch {
    // Fallback for environments without constructable stylesheets.
    const existing = shadow.querySelector<HTMLStyleElement>(
      `style[${SHADOW_STYLE_ATTRIBUTE}]`,
    );
    if (existing) {
      existing.textContent = css;
      return;
    }

    const style = document.createElement('style');
    style.setAttribute(SHADOW_STYLE_ATTRIBUTE, '');
    style.textContent = css;
    shadow.append(style);
  }
}

function createMountPoint(): HTMLElement {
  const mountPoint = document.createElement('div');
  mountPoint.setAttribute(OVERLAY_MOUNT_ATTRIBUTE, '');
  mountPoint.className = 'pointer-events-auto';
  return mountPoint;
}

export function createOverlayHost(css: string): HTMLElement {
  const host = document.createElement('div');
  host.id = OVERLAY_HOST_ID;
  host.setAttribute('data-tab-switcher-host', '');
  applyHostIsolation(host);

  const shadow = host.attachShadow({ mode: 'open' });
  applyShadowStyles(shadow, css);
  shadow.append(createMountPoint());

  return host;
}

export function getOverlayMountPoint(host: HTMLElement): HTMLElement | null {
  return host.shadowRoot?.querySelector<HTMLElement>(`[${OVERLAY_MOUNT_ATTRIBUTE}]`) ?? null;
}

/**
 * Idempotent mount: repeated injection or invocation reuses the existing host
 * instead of creating a second overlay root (REBUILD_PLAN.md, Section B).
 * A host found by its private attribute is re-adopted if the singleton marker
 * was lost, its isolation is re-applied, and any duplicate hosts left by an
 * interrupted session are removed. Hosts without a mount point are discarded
 * instead of being reused, so a broken root can never block the overlay.
 */
export function mountOverlay(css: string): HTMLElement | null {
  const scope = globalThis as OverlayScope;
  const hosts = findOverlayHosts();
  const existing = findTrackedHost(scope) ?? hosts[0] ?? null;
  const existingMountPoint = existing ? getOverlayMountPoint(existing) : null;

  if (existing && existingMountPoint) {
    for (const host of hosts) {
      if (host !== existing) {
        host.remove();
      }
    }

    applyHostIsolation(existing);
    if (existing.shadowRoot) {
      applyShadowStyles(existing.shadowRoot, css);
    }

    // An orphaned React tree (interrupted session, extension reload) must not
    // be reused: always replace the container so createRoot starts from a clean
    // node without another root's internal markers.
    existingMountPoint.replaceWith(createMountPoint());

    if (existing.id !== OVERLAY_HOST_ID) {
      existing.id = OVERLAY_HOST_ID;
    }
    scope[OVERLAY_SINGLETON_KEY] = existing.id;

    return existing;
  }

  for (const host of hosts) {
    host.remove();
  }
  delete scope[OVERLAY_SINGLETON_KEY];

  const container = document.body ?? document.documentElement;
  if (!container) {
    return null;
  }

  const host = createOverlayHost(css);
  container.append(host);
  scope[OVERLAY_SINGLETON_KEY] = host.id;

  return host;
}

/** Removes every overlay host and clears the singleton marker. */
export function removeOverlay(host: HTMLElement | null): void {
  host?.remove();
  for (const stale of findOverlayHosts()) {
    stale.remove();
  }

  const scope = globalThis as OverlayScope;
  if (findOverlayHosts().length === 0) {
    delete scope[OVERLAY_SINGLETON_KEY];
  }
}
