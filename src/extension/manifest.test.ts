import { describe, expect, it } from 'vitest';
import manifestJson from './manifest.json';

interface ManifestShape {
  manifest_version: number;
  minimum_chrome_version?: string;
  incognito?: string;
  permissions: string[];
  host_permissions?: unknown;
  content_scripts?: unknown;
  background?: { service_worker?: string; type?: string };
  action?: { default_popup?: string };
  options_ui?: { page?: string; open_in_tab?: boolean };
  commands?: Record<string, { suggested_key?: { default?: string } }>;
}

const manifest = manifestJson as ManifestShape;

describe('extension manifest', () => {
  it('declares Manifest V3', () => {
    expect(manifest.manifest_version).toBe(3);
  });

  it('requests only the permissions the runtime uses', () => {
    expect([...manifest.permissions].sort()).toEqual([
      'activeTab',
      'scripting',
      'storage',
      'tabs',
    ]);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.content_scripts).toBeUndefined();
  });

  it('uses a classic service worker and the packaged options page', () => {
    expect(manifest.background).toEqual({ service_worker: 'serviceWorker.js' });
    expect(manifest.options_ui).toEqual({ page: 'options.html', open_in_tab: true });
    expect(manifest.action?.default_popup).toBeUndefined();
  });

  it('declares the Alt+Q switcher command', () => {
    expect(manifest.commands?.['open-switcher']?.suggested_key?.default).toBe('Alt+Q');
  });

  it('keeps incognito disabled and documents the Chromium floor', () => {
    expect(manifest.incognito).toBe('not_allowed');
    expect(Number.parseInt(manifest.minimum_chrome_version ?? '', 10)).toBeGreaterThanOrEqual(
      112,
    );
  });
});
