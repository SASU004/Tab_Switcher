import { useEffect, useRef } from 'react';

/** Navigation actions produced by a single key press (REBUILD_PLAN.md, Phase 4). */
export type SwitcherKeyAction =
  | 'next'
  | 'previous'
  | 'first'
  | 'last'
  | 'confirm'
  | 'cancel';

type KeyEventShape = Pick<
  KeyboardEvent,
  'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey' | 'isComposing' | 'defaultPrevented'
>;

/**
 * Maps an overlay key press to a switcher action, or `null` when the event is
 * not a navigation key. Browser and system modifiers are left to the browser;
 * `Shift` is only meaningful for `Tab`.
 */
export function mapSwitcherKey(event: KeyEventShape): SwitcherKeyAction | null {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  ) {
    return null;
  }

  switch (event.key) {
    case 'ArrowDown':
      return 'next';
    case 'ArrowUp':
      return 'previous';
    case 'Tab':
      return event.shiftKey ? 'previous' : 'next';
    case 'Home':
      return 'first';
    case 'End':
      return 'last';
    case 'Enter':
      return 'confirm';
    case 'Escape':
    case 'Esc':
      return 'cancel';
    default:
      return null;
  }
}

export interface UseKeyboardOptions {
  enabled?: boolean;
  onNext: () => void;
  onPrevious: () => void;
  onFirst: () => void;
  onLast: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Attaches the switcher's keyboard listener while the overlay is open.
 * Handled keys are captured (`preventDefault`) so the page cannot react to
 * navigation; the listener is removed when the overlay unmounts or `enabled`
 * becomes false (REBUILD_PLAN.md, Phase 4).
 */
export function useKeyboard(options: UseKeyboardOptions): void {
  const enabled = options.enabled ?? true;
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    const listener = (event: KeyboardEvent): void => {
      const action = mapSwitcherKey(event);
      if (action === null) {
        return;
      }

      event.preventDefault();

      const handlers = optionsRef.current;
      switch (action) {
        case 'next':
          handlers.onNext();
          break;
        case 'previous':
          handlers.onPrevious();
          break;
        case 'first':
          handlers.onFirst();
          break;
        case 'last':
          handlers.onLast();
          break;
        case 'confirm':
          handlers.onConfirm();
          break;
        case 'cancel':
          handlers.onCancel();
          break;
      }
    };

    window.addEventListener('keydown', listener, true);

    return () => {
      window.removeEventListener('keydown', listener, true);
    };
  }, [enabled]);
}
