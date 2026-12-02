import { useState } from 'react';
import type { TabSummary } from '@/types/extension';
import { cn } from '@/ui/lib/cn';

export interface SwitcherEntryProps {
  id: string;
  tab: TabSummary;
  selected: boolean;
  onActivate: (tabId: number) => void;
}

/**
 * A single MRU entry with favicon, title fallback, hover and selected styling
 * (REBUILD_PLAN.md, Phase 4).
 */
export function SwitcherEntry({ id, tab, selected, onActivate }: SwitcherEntryProps) {
  const [faviconFailed, setFaviconFailed] = useState(false);
  const title = tab.title.trim() || 'Untitled tab';
  const initial = title.charAt(0).toUpperCase();

  return (
    <li
      id={id}
      role="option"
      aria-selected={selected}
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm',
        selected
          ? 'bg-accent text-accent-foreground ring-2 ring-ring'
          : 'text-popover-foreground hover:bg-muted',
      )}
      onClick={() => onActivate(tab.tabId)}
      title={tab.title}
    >
      {tab.favIconUrl !== null && !faviconFailed ? (
        <img
          src={tab.favIconUrl}
          alt=""
          className="size-4 shrink-0 rounded-sm"
          onError={() => setFaviconFailed(true)}
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-4 shrink-0 items-center justify-center rounded-sm bg-muted-foreground/20 text-[10px] font-medium"
        >
          {initial}
        </span>
      )}
      <span className="truncate">{title}</span>
    </li>
  );
}
