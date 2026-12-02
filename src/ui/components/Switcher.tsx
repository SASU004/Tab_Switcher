import { useEffect, useId, useRef } from 'react';
import { motion } from 'motion/react';
import type { TabSummary, ThumbnailMap } from '@/types/extension';
import { useKeyboard } from '@/ui/hooks/useKeyboard';
import { useSwitcher } from '@/ui/hooks/useSwitcher';
import { getThumbnailForTab } from '@/ui/lib/utils';
import { themeShadow } from '@/ui/themes/baseTheme';
import { getThemeMotion, useTheme } from '@/ui/themes/themeContext';
import { SwitcherEntry } from './SwitcherEntry';

export interface SwitcherProps {
  /** Tabs in MRU order, most recently used first. */
  tabs: readonly TabSummary[];
  /** Session-cached thumbnails supplied by the service worker. */
  thumbnails?: ThumbnailMap;
  onActivate: (tabId: number, windowId: number) => void;
  onCancel: () => void;
}

/**
 * Switcher modal shell: MRU list, selection state, keyboard navigation, focus
 * trap and focus restoration (REBUILD_PLAN.md, Phase 4).
 *
 * The listbox itself is the only focusable element and Tab is intercepted, so
 * focus cannot leave the overlay while it is open. Activation and overlay
 * lifecycle are delegated through `onActivate`/`onCancel`.
 */
export function Switcher({ tabs, thumbnails, onActivate, onCancel }: SwitcherProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const idPrefix = useId();
  const { theme, animationsEnabled } = useTheme();
  const motionTransition = getThemeMotion(theme, animationsEnabled);
  const {
    selectedTabId,
    selectedIndex,
    selectNext,
    selectPrevious,
    selectFirst,
    selectLast,
  } = useSwitcher(tabs);

  const activateSelected = (): void => {
    const tab = tabs.find((candidate) => candidate.tabId === selectedTabId);
    if (tab) {
      onActivate(tab.tabId, tab.windowId);
    }
  };

  useKeyboard({
    onNext: selectNext,
    onPrevious: selectPrevious,
    onFirst: selectFirst,
    onLast: selectLast,
    onConfirm: activateSelected,
    onCancel,
  });

  useEffect(() => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    listRef.current?.focus();

    return () => {
      const target = returnFocusRef.current;
      if (target?.isConnected) {
        target.focus();
      }
    };
  }, []);

  // A hidden tab must not keep a stale overlay or listeners alive.
  useEffect(() => {
    const handleVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        onCancel();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [onCancel]);

  const selectedEntryId =
    selectedTabId === null ? undefined : `${idPrefix}-tab-${selectedTabId}`;

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/20 p-6"
      initial={animationsEnabled ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={motionTransition}
    >
      <motion.div
        ref={listRef}
        role="listbox"
        aria-label="Open tabs"
        aria-activedescendant={selectedEntryId}
        tabIndex={-1}
        className="max-h-[70vh] w-[min(90vw,36rem)] overflow-y-auto rounded-xl border border-border bg-popover p-2 text-popover-foreground outline-none"
        style={{
          backdropFilter: `blur(${theme.blurStrength}px)`,
          backgroundImage: theme.surfaceGradient,
          boxShadow: themeShadow(theme),
        }}
        initial={animationsEnabled ? { opacity: 0, scale: 0.98, y: -6 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={motionTransition}
      >
        <ul role="presentation" className="flex flex-col gap-0.5">
          {tabs.map((tab, index) => (
            <SwitcherEntry
              key={tab.tabId}
              id={`${idPrefix}-tab-${tab.tabId}`}
              tab={tab}
              selected={index === selectedIndex}
              thumbnail={getThumbnailForTab(thumbnails, tab.tabId)}
              onActivate={(tabId) => onActivate(tabId, tab.windowId)}
            />
          ))}
        </ul>
        {tabs.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">No open tabs</p>
        )}
      </motion.div>
    </motion.div>
  );
}
