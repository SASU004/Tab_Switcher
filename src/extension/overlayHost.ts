export const OVERLAY_HOST_ID = 'tab-switcher-overlay-host';
export const OVERLAY_SINGLETON_KEY = '__tabSwitcherOverlayId';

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

  const placeholder = document.createElement('div');
  placeholder.className =
    'pointer-events-auto m-6 inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm text-foreground shadow-lg';
  placeholder.textContent = 'Tab Switcher overlay placeholder';
  shadow.append(placeholder);

  return host;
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
