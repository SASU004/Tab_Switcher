import { useState, type CSSProperties } from 'react';
import type { TabSummary } from '@/types/extension';
import { cn } from '@/ui/lib/cn';
import { getFaviconUrl, getTitleInitial, normalizeTitle, truncateTitle } from '@/ui/lib/utils';
import { useTheme } from '@/ui/themes/themeContext';

export interface SwitcherEntryProps {
  id: string;
  tab: TabSummary;
  selected: boolean;
  /** Session-cached thumbnail for this tab, if one is available. */
  thumbnail?: string | null;
  onActivate: (tabId: number) => void;
}

/**
 * A single MRU entry. Display falls back in order: thumbnail → favicon +
 * title → title only → placeholder glyph (REBUILD_PLAN.md, Section H).
 */
export function SwitcherEntry({
  id,
  tab,
  selected,
  thumbnail = null,
  onActivate,
}: SwitcherEntryProps) {
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);
  const { theme, animationsEnabled } = useTheme();
  const transitionStyle: CSSProperties = animationsEnabled
    ? {
        transitionDuration: `${theme.animationDuration}ms`,
        transitionTimingFunction: theme.animationEasing,
      }
    : { transitionDuration: '0ms' };
  const title = normalizeTitle(tab.title);
  const faviconUrl = getFaviconUrl(tab.favIconUrl);
  const showThumbnail = thumbnail !== null && !thumbnailFailed;
  const showFavicon = !showThumbnail && faviconUrl !== null && !faviconFailed;
  const showPlaceholder = !showThumbnail && !showFavicon && tab.title.trim() === '';

  return (
    <li
      id={id}
      role="option"
      aria-selected={selected}
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
        selected
          ? 'bg-accent text-accent-foreground ring-2 ring-ring'
          : 'text-popover-foreground hover:bg-muted',
      )}
      style={transitionStyle}
      onClick={() => onActivate(tab.tabId)}
      title={tab.title}
    >
      {showThumbnail && (
        <img
          src={thumbnail}
          alt=""
          className="h-12 w-20 shrink-0 rounded-md border border-border object-cover"
          onError={() => setThumbnailFailed(true)}
        />
      )}
      {showFavicon && (
        <img
          src={faviconUrl}
          alt=""
          className="size-4 shrink-0 rounded-sm"
          onError={() => setFaviconFailed(true)}
        />
      )}
      {showPlaceholder && (
        <span
          aria-hidden="true"
          className="flex size-4 shrink-0 items-center justify-center rounded-sm bg-muted-foreground/20 text-[10px] font-medium"
        >
          {getTitleInitial(tab.title)}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{truncateTitle(title)}</span>
    </li>
  );
}
