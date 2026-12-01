import { SWITCHER_COMMAND } from '@/types/extension';
import { getBrowser } from './browserAdapter';

/** Label shown when Chrome has no shortcut assigned to the command. */
export const UNASSIGNED_SHORTCUT_LABEL = 'Not configured';

/**
 * Chrome owns shortcut assignment, so the extension can only read and display
 * the current binding (REBUILD_PLAN.md, Section D).
 */
export function formatShortcut(shortcut: string | null | undefined): string {
  const trimmed = shortcut?.trim();
  return trimmed ? trimmed : UNASSIGNED_SHORTCUT_LABEL;
}

export async function getSwitcherShortcut(): Promise<string | null> {
  const commands = await getBrowser().commands.getAll();
  const command = commands.find((entry) => entry.name === SWITCHER_COMMAND);
  const shortcut = command?.shortcut?.trim();
  return shortcut ? shortcut : null;
}
