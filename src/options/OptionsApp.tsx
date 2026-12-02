import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, getSettings, updateSettings } from '@/core/storage';
import { DEFAULT_THEME_NAME, type ThemeName } from '@/types/theme';
import type { Settings, SettingsPatch } from '@/types/storage';
import { ThemeSelector } from '@/ui/components/ThemeSelector';
import { ThemeProvider } from '@/ui/themes/ThemeProvider';

/**
 * Settings shell. Phase 6 owns appearance: theme selection, a live preview,
 * and the reduce-motion preference. Selection saves immediately to
 * `chrome.storage.local` (REBUILD_PLAN.md, Section G).
 */
export function OptionsApp() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // Settings writes are serialized so a second click cannot read stale storage
  // and overwrite the first change.
  const writeQueue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;

    getSettings()
      .then((loaded) => {
        if (!cancelled) {
          setSettings(loaded);
          setStatus('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus('error');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const save = (patch: SettingsPatch): void => {
    setSettings((current) => ({ ...current, ...patch }));
    setStatus('ready');

    writeQueue.current = writeQueue.current
      .then(() => updateSettings(patch))
      .then(() => undefined)
      .catch(() => {
        setStatus('error');
      });
  };

  const themeName = settings.selectedThemeName ?? DEFAULT_THEME_NAME;

  return (
    <ThemeProvider
      themeName={themeName}
      reduceMotion={settings.reduceMotion}
      className="min-h-screen bg-background text-foreground"
    >
      <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-6 p-8">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Tab Switcher</h1>
          <p className="text-sm text-muted-foreground">
            Appearance settings apply to the switcher and this page immediately.
          </p>
        </header>

        <section
          aria-labelledby="appearance-heading"
          className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm"
        >
          <h2 id="appearance-heading" className="text-sm font-medium">
            Appearance
          </h2>

          {status === 'error' && (
            <p role="alert" className="text-sm text-destructive">
              Settings could not be loaded or saved. Changes may not persist.
            </p>
          )}

          <ThemeSelector
            value={themeName}
            onChange={(nextTheme: ThemeName) => save({ selectedThemeName: nextTheme })}
          />

          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={settings.reduceMotion}
              onChange={(event) => save({ reduceMotion: event.target.checked })}
              className="mt-0.5 size-4 accent-primary"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">Reduce motion</span>
              <span className="text-muted-foreground">
                Disables switcher animations. Useful on low-end devices.
              </span>
            </span>
          </label>
        </section>

        <section
          aria-labelledby="preview-heading"
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm"
        >
          <h2 id="preview-heading" className="text-sm font-medium">
            Preview
          </h2>
          <div
            role="listbox"
            aria-label="Theme preview"
            className="rounded-xl border border-border bg-popover p-2 text-popover-foreground"
            style={{ boxShadow: 'var(--theme-shadow)' }}
          >
            <div className="flex items-center gap-3 rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground ring-2 ring-ring">
              <span className="size-4 rounded-sm bg-muted-foreground/20" />
              <span className="min-w-0 flex-1 truncate">Selected tab</span>
            </div>
            <div className="mt-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-popover-foreground">
              <span className="size-4 rounded-sm bg-muted-foreground/20" />
              <span className="min-w-0 flex-1 truncate">Another tab</span>
            </div>
          </div>
        </section>
      </main>
    </ThemeProvider>
  );
}
