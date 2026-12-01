import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBrowser, hasExtensionApi, type ExtensionApi } from './browserAdapter';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browserAdapter', () => {
  it('prefers the browser namespace when both exist', () => {
    const chromeApi = { runtime: { id: 'chrome' } } as unknown as ExtensionApi;
    const browserApi = { runtime: { id: 'browser' } } as unknown as ExtensionApi;
    vi.stubGlobal('chrome', chromeApi);
    vi.stubGlobal('browser', browserApi);

    expect(getBrowser()).toBe(browserApi);
  });

  it('falls back to the chrome namespace', () => {
    const chromeApi = { runtime: { id: 'chrome' } } as unknown as ExtensionApi;
    vi.stubGlobal('chrome', chromeApi);
    vi.stubGlobal('browser', undefined);

    expect(getBrowser()).toBe(chromeApi);
    expect(hasExtensionApi()).toBe(true);
  });

  it('throws when no extension APIs are available', () => {
    vi.stubGlobal('chrome', undefined);
    vi.stubGlobal('browser', undefined);

    expect(hasExtensionApi()).toBe(false);
    expect(() => getBrowser()).toThrow(/Extension APIs are not available/);
  });
});
