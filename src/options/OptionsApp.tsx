export function OptionsApp() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-6 p-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Tab Switcher</h1>
        <p className="text-sm text-muted-foreground">Settings and onboarding arrive in a later phase.</p>
      </header>

      <section className="rounded-lg border border-border bg-card p-5 text-card-foreground shadow-sm">
        <h2 className="text-sm font-medium">Phase 1 placeholder</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The options page is wired up; switcher UI, themes, and shortcuts are not implemented yet.
        </p>
      </section>
    </main>
  );
}
