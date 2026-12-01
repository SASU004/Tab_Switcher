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
    get: vi.fn((key: string) =>
      Promise.resolve(data.has(key) ? { [key]: data.get(key) } : {}),
    ),
    set: vi.fn((items: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(items)) {
        data.set(key, value);
      }
      return Promise.resolve();
    }),
    remove: vi.fn((key: string) => {
      data.delete(key);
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

export function installChromeStub() {
  const local = createStorageArea();
  const session = createStorageArea();
  const listeners: RuntimeMessageListener[] = [];

  const chromeStub = {
    storage: { local: local.area, session: session.area },
    commands: {
      getAll: vi.fn((): Promise<chrome.commands.Command[]> => Promise.resolve([])),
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
