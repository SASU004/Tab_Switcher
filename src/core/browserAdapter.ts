/**
 * Browser adapter. Every privileged extension API call goes through this
 * module so the extension can target Firefox (`browser.*`) later without
 * touching feature code. Chrome 148+ exposes both namespaces and they are the
 * same objects; older Chromium builds only expose `chrome.*`.
 */
export type ExtensionApi = typeof chrome;

interface ExtensionGlobal {
  browser?: ExtensionApi;
  chrome?: ExtensionApi;
}

function getScope(): ExtensionGlobal {
  return globalThis;
}

export function getBrowser(): ExtensionApi {
  const api = getScope().browser ?? getScope().chrome;
  if (!api) {
    throw new Error('Extension APIs are not available in this context.');
  }
  return api;
}

export function hasExtensionApi(): boolean {
  const scope = getScope();
  return Boolean(scope.browser ?? scope.chrome);
}
