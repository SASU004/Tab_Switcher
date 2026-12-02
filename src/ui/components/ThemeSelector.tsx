import type { ThemeName } from '@/types/theme';
import { cn } from '@/ui/lib/cn';
import { themeShadow, toRgba } from '@/ui/themes/baseTheme';
import { THEME_LABELS, THEMES } from '@/ui/themes';

export interface ThemeSelectorProps {
  value: ThemeName;
  onChange: (themeName: ThemeName) => void;
}

/**
 * Radio-card theme picker. Each card renders a live preview from the theme
 * definition so the five identities are distinguishable before selection
 * (REBUILD_PLAN.md, Section G).
 */
export function ThemeSelector({ value, onChange }: ThemeSelectorProps) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-medium">Theme</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {THEMES.map((theme) => {
          const selected = theme.name === value;
          const previewBackground = toRgba(
            theme.surfaceColor,
            Math.max(theme.surfaceOpacity, 0.55),
          );

          return (
            <label
              key={theme.name}
              className={cn(
                'flex cursor-pointer flex-col gap-3 rounded-lg border p-3 text-sm transition-colors',
                selected
                  ? 'border-primary ring-2 ring-ring'
                  : 'border-border hover:border-muted-foreground/50',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-medium">{THEME_LABELS[theme.name]}</span>
                <input
                  type="radio"
                  name="theme"
                  value={theme.name}
                  checked={selected}
                  onChange={() => onChange(theme.name)}
                  className="size-4 accent-primary"
                />
              </span>

              <span
                aria-hidden="true"
                data-theme-preview={theme.name}
                className="flex items-center gap-2 rounded-md border px-3 py-2"
                style={{
                  backgroundColor: previewBackground,
                  borderColor: theme.borderColor,
                  boxShadow: themeShadow(theme),
                  color: theme.primaryTextColor,
                  backdropFilter: `blur(${theme.blurStrength}px)`,
                  backgroundImage: theme.surfaceGradient,
                }}
              >
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: theme.accentColor }}
                />
                <span className="min-w-0 flex-1 truncate">Preview tab</span>
                <span
                  className="rounded px-2 py-0.5 text-xs"
                  style={{
                    backgroundColor: theme.selectionBackground,
                    color: theme.selectionTextColor,
                  }}
                >
                  Selected
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
