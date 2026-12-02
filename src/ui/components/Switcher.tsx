import { useCallback, useEffect, useId, useRef, useState } from 'react';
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
  /** Initial selection; the content script supplies the next MRU tab. */
  initialSelectedTabId?: number | null;
  /** Increment to advance the selection when the command is repeated. */
  advanceSignal?: number;
  /** Increment when the content script observes Alt release. */
  releaseSignal?: number;
  /** Called when a commit animation starts, so lifecycle cleanup waits for it. */
  onCommitStart?: () => void;
  onActivate: (tabId: number, windowId: number) => void;
}

/**
 * Switcher modal shell: MRU list, selection state, keyboard navigation, focus
 * trap and focus restoration (REBUILD_PLAN.md, Phase 4).
 *
 * Releasing Alt is the confirmation path: the content script increments
 * `releaseSignal`, the selected tab animates out, and only then is `onActivate`
 * called so the service worker switches tabs after local cleanup.
 */
export function Switcher({
  tabs,
  thumbnails,
  initialSelectedTabId = null,
  advanceSignal = 0,
  releaseSignal = 0,
  onCommitStart,
  onActivate,
}: SwitcherProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const lastAdvanceRef = useRef(0);
  const lastReleaseRef = useRef(0);
  const closingRef = useRef(false);
  const targetRef = useRef<{ tabId: number; windowId: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const idPrefix = useId();
  const { theme, animationsEnabled } = useTheme();
  const motionTransition = getThemeMotion(theme, animationsEnabled);
  const {
    selectedTabId,
    selectedIndex,
    selectNext,
    selectNextCircularBy,
    selectPrevious,
    selectFirst,
    selectLast,
  } = useSwitcher(tabs, initialSelectedTabId);

  const finishActivation = useCallback(() => {
    const target = targetRef.current;
    targetRef.current = null;

    if (target) {
      onActivate(target.tabId, target.windowId);
    }
  }, [onActivate]);

  const requestActivation = useCallback(
    (tabId: number, windowId: number) => {
      if (closingRef.current) {
        return;
      }

      closingRef.current = true;
      targetRef.current = { tabId, windowId };
      onCommitStart?.();

      if (animationsEnabled) {
        setClosing(true);
      } else {
        // Leave React's current render/effect phase before unmounting the root.
        queueMicrotask(finishActivation);
      }
    },
    [animationsEnabled, finishActivation, onCommitStart],
  );

  const activateSelected = useCallback(() => {
    const tab = tabs.find((candidate) => candidate.tabId === selectedTabId);
    if (tab) {
      requestActivation(tab.tabId, tab.windowId);
    }
  }, [requestActivation, selectedTabId, tabs]);

  useEffect(() => {
    const pendingAdvances = advanceSignal - lastAdvanceRef.current;

    if (pendingAdvances <= 0) {
      if (advanceSignal < lastAdvanceRef.current) {
        lastAdvanceRef.current = advanceSignal;
      }
      return;
    }

    lastAdvanceRef.current = advanceSignal;
    if (!closingRef.current) {
      // A signal that arrived before the first render is still applied here.
      selectNextCircularBy(pendingAdvances);
    }
  }, [advanceSignal, selectNextCircularBy]);

  // A release can arrive before the tab list is rendered (especially while the
  // first command is being injected), so keep the signal until a tab exists.
  useEffect(() => {
    if (releaseSignal <= 0 || releaseSignal === lastReleaseRef.current || closingRef.current) {
      return;
    }

    const tab = tabs.find((candidate) => candidate.tabId === selectedTabId);
    if (!tab) {
      return;
    }

    lastReleaseRef.current = releaseSignal;
    // Defer the state change out of the effect body; the guard inside
    // requestActivation still rejects a second release.
    queueMicrotask(() => {
      if (!closingRef.current) {
        requestActivation(tab.tabId, tab.windowId);
      }
    });
  }, [releaseSignal, requestActivation, selectedTabId, tabs]);

  useKeyboard({
    enabled: !closing,
    onNext: selectNext,
    onPrevious: selectPrevious,
    onFirst: selectFirst,
    onLast: selectLast,
    onConfirm: activateSelected,
  });

  useEffect(() => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    listRef.current?.focus();

    return () => {
      targetRef.current = null;
      const target = returnFocusRef.current;
      if (target?.isConnected) {
        target.focus();
      }
    };
  }, []);

  const selectedEntryId =
    selectedTabId === null ? undefined : `${idPrefix}-tab-${selectedTabId}`;

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/20 p-6"
      initial={animationsEnabled ? { opacity: 0 } : false}
      animate={{ opacity: closing ? 0 : 1 }}
      transition={motionTransition}
      onAnimationComplete={() => {
        if (closingRef.current && animationsEnabled) {
          finishActivation();
        }
      }}
    >
      <motion.div
        ref={listRef}
        role="listbox"
        aria-label="Open tabs"
        aria-activedescendant={selectedEntryId}
        tabIndex={-1}
        className={`max-h-[70vh] w-[min(90vw,36rem)] overflow-y-auto rounded-xl border border-border bg-popover p-2 text-popover-foreground outline-none ${
          closing ? 'pointer-events-none' : ''
        }`}
        style={{
          backdropFilter: `blur(${theme.blurStrength}px)`,
          backgroundImage: theme.surfaceGradient,
          boxShadow: themeShadow(theme),
        }}
        initial={animationsEnabled ? { opacity: 0, scale: 0.98, y: -6 } : false}
        animate={
          closing
            ? { opacity: 0, scale: 0.98, y: -6 }
            : { opacity: 1, scale: 1, y: 0 }
        }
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
              onActivate={(tabId) => requestActivation(tabId, tab.windowId)}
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
