import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeStub } from '@/test/chromeStub';
import { SWITCHER_COMMAND } from '@/types/extension';
import { UNASSIGNED_SHORTCUT_LABEL, formatShortcut, getSwitcherShortcut } from './keyboard';

let stub: ReturnType<typeof installChromeStub>;

beforeEach(() => {
  stub = installChromeStub();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('formatShortcut', () => {
  it('shows the assignment when Chrome provides one', () => {
    expect(formatShortcut('Alt+Q')).toBe('Alt+Q');
    expect(formatShortcut('  Ctrl+Shift+K  ')).toBe('Ctrl+Shift+K');
  });

  it('falls back to the unassigned label', () => {
    expect(formatShortcut(null)).toBe(UNASSIGNED_SHORTCUT_LABEL);
    expect(formatShortcut(undefined)).toBe(UNASSIGNED_SHORTCUT_LABEL);
    expect(formatShortcut('   ')).toBe(UNASSIGNED_SHORTCUT_LABEL);
  });
});

describe('getSwitcherShortcut', () => {
  it('reads the declared command from chrome.commands.getAll()', async () => {
    stub.chrome.commands.getAll.mockResolvedValue([
      { name: SWITCHER_COMMAND, description: 'Open the tab switcher', shortcut: 'Alt+Q' },
    ]);

    await expect(getSwitcherShortcut()).resolves.toBe('Alt+Q');
  });

  it('returns null when the command is unassigned', async () => {
    stub.chrome.commands.getAll.mockResolvedValue([
      { name: SWITCHER_COMMAND, description: 'Open the tab switcher', shortcut: '' },
    ]);

    await expect(getSwitcherShortcut()).resolves.toBeNull();
  });

  it('returns null when the command is not declared by Chrome', async () => {
    stub.chrome.commands.getAll.mockResolvedValue([]);

    await expect(getSwitcherShortcut()).resolves.toBeNull();
  });
});
