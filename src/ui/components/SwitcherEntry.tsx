import { useState, type CSSProperties } from 'react';
import type { TabSummary } from '@/types/extension';
import { cn } from '@/ui/lib/cn';
import { getFaviconUrl, getTitleInitial, normalizeTitle } from '@/ui/lib/utils';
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
 * A single MRU entry rendered as a preview card. The preview area has a fixed
 * aspect ratio whether or not a screenshot is available, so cached thumbnails
 * arriving after first paint never change card geometry.
 *
 * Display falls back in order: thumbnail → favicon → title initial
 * (REBUILD_PLAN.md, Section H).
 */
export function SwitcherEntry({
  id,
  tab,
  selected,
  thumbnail = null,
  onActivate,
}: SwitcherEntryProps) {
  // Remember the exact URL that failed instead of a boolean. A newly cached
  // thumbnail or changed favicon has a different URL, so it is retried without
  // an effect that resets state after the render.
  const [failedThumbnail, setFailedThumbnail] = useState<string | null>(null);
  const [failedFavicon, setFailedFavicon] = useState<string | null>(null);
  const { theme, animationsEnabled } = useTheme();

  const title = normalizeTitle(tab.title);
  const faviconUrl = getFaviconUrl(tab.favIconUrl);
  const showThumbnail = thumbnail !== null && thumbnail !== failedThumbnail;
  const showFavicon =
    !showThumbnail && faviconUrl !== null && faviconUrl !== failedFavicon;

  const cardStyle = {
    '--switcher-card-radius': `${theme.borderRadius + 6}px`,
    '--switcher-card-accent': theme.accentColor,
    '--switcher-card-selection': theme.selectionBackground,
    '--switcher-thumb-duration': animationsEnabled ? `${theme.animationDuration}ms` : '0ms',
    '--switcher-selection-duration': animationsEnabled ? `${theme.animationDuration}ms` : '0ms',
    transitionDuration: animationsEnabled ? `${theme.animationDuration}ms` : '0ms',
    transitionTimingFunction: theme.animationEasing,
  } as CSSProperties;

  return (
    <li
      id={id}
      role="option"
      aria-selected={selected}
      data-selected={selected ? 'true' : 'false'}
      data-has-thumbnail={showThumbnail ? 'true' : 'false'}
      className={cn(
        'tab-switcher-card relative flex min-w-0 cursor-pointer flex-col overflow-hidden text-left outline-none',
        selected && 'ring-2 ring-ring',
      )}
      style={cardStyle}
      onClick={() => onActivate(tab.tabId)}
      title={tab.title}
    >
      <div
        className="tab-switcher-preview relative w-full shrink-0 overflow-hidden"
        style={{ aspectRatio: '16 / 10' }}
        data-switcher-preview=""
      >
        {showThumbnail ? (
          <img
            src={thumbnail}
            alt=""
            draggable={false}
            decoding="async"
            className="tab-switcher-thumbnail absolute inset-0 h-full w-full object-cover object-top"
            onError={() => setFailedThumbnail(thumbnail)}
          />
        ) : (
          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center"
          >
            {showFavicon ? (
              <img
                src={faviconUrl}
                alt=""
                draggable={false}
                className="tab-switcher-favicon object-contain"
                onError={() => setFailedFavicon(faviconUrl)}
              />
            ) : (
              <span className="tab-switcher-initial">{getTitleInitial(tab.title)}</span>
            )}
          </span>
        )}
      </div>
      <div
        className="tab-switcher-title-strip flex items-center px-3"
        data-switcher-title=""
      >
        <span className="tab-switcher-card-title min-w-0 flex-1 text-sm font-medium">
          {title}
        </span>
      </div>
    </li>
  );
}
