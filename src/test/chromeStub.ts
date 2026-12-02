import { vi } from 'vitest';

export interface StorageAreaStub {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  clear: ReturnType<typeof vi.fn>;
}

export interface StorageArea {
  area: StorageAreaStub;
  data: Map<string, unknown>;
}

export function createStorageArea(): StorageArea {
  const data = new Map<string, unknown>();

  const area: StorageAreaStub = {
    get: vi.fn((keys: string | string[]) => {
      const requested = Array.isArray(keys) ? keys : [keys];
      const result: Record<string, unknown> = {};
      for (const key of requested) {
        if (data.has(key)) {
          result[key] = data.get(key);
        }
      }
      return Promise.resolve(result);
    }),
    set: vi.fn((items: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(items)) {
        data.set(key, value);
      }
      return Promise.resolve();
    }),
    remove: vi.fn((keys: string | string[]) => {
      const requested = Array.isArray(keys) ? keys : [keys];
      for (const key of requested) {
        data.delete(key);
      }
      return Promise.resolve();
    }),
    clear: vi.fn(() => {
      data.clear();
      return Promise.resolve();
    }),
  };

  return { area, data };
}

export type RuntimeMessageListener = (
  message: unknown,
  sender: unknown,
  sendResponse: (response?: unknown) => void,
) => unknown;

export interface EventStub<TArgs extends unknown[]> {
  listeners: Array<(...args: TArgs) => void>;
  addListener: ReturnType<typeof vi.fn>;
  removeListener: ReturnType<typeof vi.fn>;
  emit: (...args: TArgs) => void;
}

export function createEventStub<TArgs extends unknown[]>(): EventStub<TArgs> {
  const listeners: Array<(...args: TArgs) => void> = [];

  return {
    listeners,
    addListener: vi.fn((listener: (...args: TArgs) => void) => {
      listeners.push(listener);
    }),
    removeListener: vi.fn((listener: (...args: TArgs) => void) => {
      const index = listeners.indexOf(listener);
      if (index >= 0) {
        listeners.splice(index, 1);
      }
    }),
    emit: (...args: TArgs) => {
      for (const listener of [...listeners]) {
        listener(...args);
      }
    },
  };
}

export function installChromeStub() {
  const local = createStorageArea();
  const session = createStorageArea();
  const listeners: RuntimeMessageListener[] = [];

  const chromeStub = {
    storage: { local: local.area, session: session.area },
    commands: {
      getAll: vi.fn((): Promise<chrome.commands.Command[]> => Promise.resolve([])),
    },
    tabs: {
      query: vi.fn(
        (_queryInfo?: chrome.tabs.QueryInfo): Promise<chrome.tabs.Tab[]> => Promise.resolve([]),
      ),
      captureVisibleTab: vi.fn((): Promise<string> => Promise.resolve('')),
      onActivated: createEventStub<[chrome.tabs.OnActivatedInfo]>(),
      onCreated: createEventStub<[chrome.tabs.Tab]>(),
      onRemoved: createEventStub<[number, chrome.tabs.OnRemovedInfo]>(),
      onUpdated: createEventStub<[number, chrome.tabs.OnUpdatedInfo, chrome.tabs.Tab]>(),
    },
    windows: {
      WINDOW_ID_NONE: -1,
      getLastFocused: vi.fn(
        (): Promise<chrome.windows.Window> =>
          Promise.resolve({ id: 1, focused: true, alwaysOnTop: false, incognito: false }),
      ),
      onFocusChanged: createEventStub<[number]>(),
    },
    runtime: {
      id: 'test-extension-id',
      sendMessage: vi.fn((): Promise<unknown> => Promise.resolve(undefined)),
      onMessage: {
        addListener: vi.fn((listener: RuntimeMessageListener) => {
          listeners.push(listener);
        }),
        removeListener: vi.fn((listener: RuntimeMessageListener) => {
          const index = listeners.indexOf(listener);
          if (index >= 0) {
            listeners.splice(index, 1);
          }
        }),
      },
    },
  };

  vi.stubGlobal('chrome', chromeStub);
  vi.stubGlobal('browser', undefined);

  return { chrome: chromeStub, local, session, listeners };
}
