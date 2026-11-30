# REBUILD_PLAN.md — Architecture Plan for Windows-Style Browser Tab Switcher

## Overview

This document outlines the architecture plan for a Chrome Extension that provides a Windows Alt+Tab-inspired tab switcher. The extension is built for Manifest V3, uses React + TypeScript + Vite + Tailwind CSS, and incorporates shadcn/ui components and Framer Motion for animations.

The extension is **not yet implemented**. This document serves as the architecture and roadmap guide only.

---

## A. Directory and File Structure

```
d:/tab_switcher/
├── .vscode/                     # IDE configuration
├── node_modules/                # Dependencies (not committed)
├── src/
│   ├── extension/
│   │   ├── manifest.json        # Manifest V3 configuration
│   │   ├── serviceWorker.ts     # Background service worker
│   │   ├── contentScript.ts     # Injected overlay bootstrap (dynamic)
│   │   └── api/
│   │       ├── tabApi.ts        # Chrome tab API abstraction
│   │       └── windowApi.ts     # Chrome window API abstraction
│   ├── core/
│   │   ├── mruManager.ts        # MRU tracking and persistence
│   │   ├── keyboard.ts          # Shortcut + in-overlay keyboard handling
│   │   ├── tabManager.ts        # Tab lifecycle management
│   │   ├── injection.ts         # chrome.scripting injection + failure handling
│   │   └── storage.ts           # Storage abstraction layer
│   ├── ui/
│   │   ├── components/
│   │   │   ├── Switcher.tsx       # Main switcher component (Framer Motion)
│   │   │   ├── SwitcherEntry.tsx  # Individual tab entry with thumbnail
│   │   │   ├── CloseButton.tsx    # Close button for switcher
│   │   │   ├── NavigateButton.tsx # Prev/Next navigation
│   │   │   ├── ThemeSelector.tsx  # Theme selection dropdown
│   │   │   ├── ShortcutSettings.tsx # Reads current assignment; links to Chrome
│   │   │   ├── Onboarding.tsx     # First-time onboarding screen
│   │   │   ├── GitHubStarCTA.tsx  # GitHub promotion element
│   │   │   └── settings/
│   │   │       ├── SettingsPage.tsx    # Main settings page
│   │   │       ├── ShortcutSettingsPanel.tsx
│   │   │       ├── ThemeSettings.tsx
│   │   │       ├── VisualSettings.tsx
│   │   │       └── AboutSettings.tsx  # About & GitHub CTA
│   │   ├── hooks/
│   │   │   ├── useSwitcher.ts         # Switcher state hook
│   │   │   ├── useKeyboard.ts         # In-overlay keyboard hook
│   │   │   ├── useTheme.ts            # Theme hook
│   │   │   └── useStorage.ts          # Storage hook
│   │   ├── themes/
│   │   │   ├── themeContext.ts        # Theme context provider
│   │   │   ├── baseTheme.ts           # Base theme types and defaults
│   │   │   ├── aeroGlassTheme.ts      # Aero Glass theme
│   │   │   ├── windowsFluentTheme.ts  # Windows Fluent theme
│   │   │   ├── macosFrostTheme.ts     # macOS Frost theme
│   │   │   ├── midnightTheme.ts       # Midnight theme
│   │   │   └── minimalTheme.ts        # Minimal theme
│   │   └── lib/
│   │       ├── utils.ts               # General utilities
│   │       ├── cn.ts                  # Class name utility (tailwind)
│   │       ├── focus-trap.ts          # Focus management
│   │       └── debounce.ts            # Debounce utility
│   ├── options/
│   │   ├── options.html               # Options page entry (settings)
│   │   └── options.tsx                # Options page React root
│   └── types/
│       ├── index.ts                   # Shared type definitions
│       ├── extension.ts               # Extension-specific types
│       ├── mru.ts                     # MRU types
│       ├── keyboard.ts                # Keyboard shortcut types
│       ├── theme.ts                   # Theme types
│       ├── switcher.ts                # Switcher state types
│       └── storage.ts                 # Storage types
├── vite.config.ts             # Vite configuration
├── tsconfig.json              # TypeScript configuration
├── tailwind.config.cjs        # Tailwind CSS configuration
├── postcss.config.js          # PostCSS configuration
├── eslint.config.mjs          # ESLint configuration
├── package.json               # Project dependencies
└── REBUILD_PLAN.md            # This architecture document
```

**Note**: There is intentionally **no `popup/` directory**. The extension icon opens the options page (see Section B and Section I); no popup UI exists.

### Vite Build Outputs and Content-Script Bundling

The project has multiple build targets, and every file referenced by `manifest.json` or `chrome.scripting.executeScript()` must have a predictable, non-hashed filename in `dist/`:

- **Service worker**: `dist/serviceWorker.js` — a self-contained bundle referenced by `manifest.json` (classic script, or an ES module only if the manifest declares `"type": "module"` and the build emits compatible output).
- **Options page**: `dist/options.html` plus its hashed JS/CSS assets (normal Vite HTML entry).
- **Content script**: `dist/contentScript.js` — a **dedicated Vite entry**, emitted as a self-contained classic script.
- **Manifest and static assets**: copied to `dist/` unchanged.

Requirements for the content-script build:

1. **Dedicated entry**: `src/extension/contentScript.ts` is declared as an explicit Rollup input in `vite.config.ts`. It is not an incidental import of the options page and must not rely on being tree-shaken into another bundle.
2. **Predictable output path**: Vite's default hashed filename is **not** acceptable. The build must configure `build.rollupOptions.output.entryFileNames` (or an equivalent per-entry rule) so the content script is emitted at exactly `dist/contentScript.js`. The packaged extension root is `dist/`, so that file is addressed as `files: ["contentScript.js"]` in `chrome.scripting.executeScript()`. The manifest's service-worker path must be fixed the same way.
3. **Self-contained bundle**: `chrome.scripting.executeScript({ files: [...] })` injects a classic script; it does not resolve ES module imports at runtime. The content-script build must bundle React, the switcher UI, theme code, and utilities into that single file (IIFE/classic format, no external imports, no runtime `import()` that requires module resolution). If the multi-entry build would emit shared chunks for other targets, the content script must be built in isolation (separate Rollup output/config or inlined dynamic imports) so it never imports sibling chunk files at runtime.
4. **CSS loading is explicit**: the switcher renders inside a Shadow DOM, so document-level CSS does not reach it. The build must inline the switcher CSS into the JS bundle (for example, via Vite's `?inline` CSS import) and the bootstrap must adopt it into the shadow root using a constructable stylesheet or a `<style>` element. If a non-Shadow-DOM container is chosen instead, the build emits `dist/contentScript.css` and the service worker calls `chrome.scripting.insertCSS()` and `chrome.scripting.removeCSS()` around the overlay lifecycle. The two approaches must not be mixed; the chosen approach is part of the build contract.
5. **External assets**: fonts, images, and icons used by the injected UI must be resolved at runtime with `chrome.runtime.getURL()` and emitted under a stable path. Only assets that the **page context** must fetch (for example, an `<img src>` or a `@font-face` URL resolved by the page) need `web_accessible_resources` entries. A file injected via `chrome.scripting.executeScript()` does **not** automatically need to be listed in `web_accessible_resources`; listing is required only when the page/DOM must load it by URL.
6. **Manifest V3 compliance**: no remote code, no `eval()`, no runtime module loading. The manifest and every referenced filename must match the emitted `dist/` layout exactly.

Section M and Phase 7 must validate these filenames and bundling properties instead of assuming Vite's defaults.

---

## B. Extension Architecture

### Component Communication Flow

1. **Manifest V3 `action`**: The extension icon is configured without `default_popup` or `default_page`. Clicking the icon fires `chrome.action.onClicked`, which opens the settings options page via `chrome.runtime.openOptionsPage()`. This guarantees that the icon **always** opens settings and can never activate the switcher.

2. **Service Worker (`src/extension/serviceWorker.ts`)**:
   - Listens for `chrome.tabs` and `chrome.windows` events (activation, creation, removal, update, focus change)
   - Maintains MRU order in `chrome.storage.local`
   - Handles `chrome.commands.onCommand` (the configured shortcut)
   - Injects or reuses the switcher overlay via `chrome.scripting.executeScript` / message-first reuse
   - Handles message passing between the injected UI and the background script
   - Handles `chrome.runtime.onInstalled` to open onboarding on first install
   - Suspends/resumes per Manifest V3 lifecycle

3. **Content Script** (`src/extension/contentScript.ts` — injected on demand):
   - Injected by the service worker **only when the switcher is invoked**, via `chrome.scripting.executeScript` targeting the active tab.
   - Creates a Shadow-DOM host (or a high-z-index fixed container) over the current viewport and renders the switcher UI into it.
   - **Idempotent bootstrap**: uses a singleton marker on the isolated-world global. Repeated injection or repeated invocation must reuse the existing instance, never create a second overlay root, and never register duplicate keyboard listeners.
   - Owns overlay cleanup: removes the host, unmounts React, removes `keydown`/`keyup` listeners, revokes object URLs, and resets the singleton before another tab is activated.
   - Also closes when the tab becomes hidden (`visibilitychange` → `document.visibilityState === "hidden"`), so switching away by any means (clicking another tab, `Ctrl+Tab`, window change) does not leave a stale overlay or listeners in a background tab.
   - Does not modify the host page's DOM outside its own container; does not read page content.
   - Communicates with the service worker via `runtime.sendMessage` / `runtime.onMessage`.
   - Cannot be injected into restricted pages (`chrome://*`, `about:*`, the Chrome Web Store, and other protected URLs); see Section C and Section L for the graceful failure path. This is an **injection** restriction only; it does not imply that screenshot capture of such a tab is impossible (see Section H).

4. **Injection and invocation flow (service worker → content script)**:
   1. `chrome.commands.onCommand` fires when the registered command is activated.
   2. The service worker resolves the active window/tab (`chrome.windows.getLastFocused`, `chrome.tabs.query`).
   3. If the switcher is not already open for this tab, the service worker **attempts** `chrome.tabs.captureVisibleTab(windowId, options)` for the active tab and caches the result in `chrome.storage.session`. This attempt is independent of injection: it may succeed on a sensitive page even when the overlay cannot be injected, and it may fail for runtime reasons. If the switcher is already open, capture is skipped so the overlay itself is not captured; the existing cached thumbnail is reused.
   4. The service worker then tries `chrome.tabs.sendMessage(tabId, { type: "switcher-invoke" })`. If a live content-script instance answers, it is reused.
   5. If no receiver exists (first invocation, or the content-script context was destroyed), the service worker calls `chrome.scripting.executeScript({ target: { tabId, allFrames: false }, files: ["contentScript.js"] })`, then sends `switcher-invoke`.
   6. The bootstrap checks its singleton marker. If no instance exists it creates the Shadow-DOM host, mounts React, and registers keyboard listeners **once**. If an instance already exists it reuses the existing root and only updates state — no second host, no duplicate listeners.
   7. The instance reports `switcher-ready` on first mount or acknowledges `switcher-invoke` on reuse. The service worker replies with MRU-ordered tab metadata and cached thumbnails, including any fresh capture from step 3.
   8. On selection, the content script performs local cleanup **first** (unmount UI, remove host, remove keyboard listeners, revoke object URLs, reset singleton) and then sends `activate-tab { tabId, windowId }`. The service worker calls `chrome.tabs.update(tabId, { active: true })` and `chrome.windows.update(windowId, { focused: true })`.
   9. On `Esc`, cancel, or the tab becoming hidden, the content script performs the same local cleanup and reports `switcher-closed`; no tab is activated.

   **Repeated invocation**: A second activation while the switcher is open is deterministic. The existing instance is reused, its data is refreshed, and the selection advances by one MRU entry. No second overlay root and no duplicate listeners are created. If the instance is already in a `closing` state, the service worker waits for cleanup or re-injects only after the old context is gone, rather than racing it.

5. **Message Passing**:
   - **Injected UI → Service Worker**: `switcher-ready`, `switcher-ack`, `activate-tab`, `cancel-switcher`, `switcher-closed`
   - **Service Worker → Injected UI**: `switcher-invoke`, `switcher-state`, `tab-data`, `thumbnail`
   - **Injected UI internal**: keyboard events (`keydown`/`keyup`) are handled locally within the overlay for navigation only; the original shortcut's key-release event is never exposed by the Commands API (see Section D).

6. **React UI** never directly accesses Chrome APIs from the overlay context except `runtime.sendMessage`. All privileged operations happen in the service worker.

### Module Responsibilities

| Module | Responsibility |
|---|---|
| `manifest.json` | Extension metadata, permissions (`tabs`, `storage`, `scripting`, `activeTab`), `action`, `commands`, `options_ui` |
| `serviceWorker.ts` | Tab/window lifecycle, MRU persistence, command handling, overlay injection, message routing |
| `core/mruManager.ts` | MRU ordering, persistence, session-start reconstruction |
| `core/keyboard.ts` | Shortcut read-back, in-overlay navigation keys |
| `core/tabManager.ts` | Tab creation/removal tracking, window focus handling |
| `core/injection.ts` | Idempotent invocation wrapper: message-first reuse, `chrome.scripting.executeScript` fallback, injection-failure detection |
| `core/storage.ts` | Abstraction over `chrome.storage.local` / `chrome.storage.session` |
| `ui/Switcher.tsx` | Switcher rendering, animation, selection state |
| `ui/ShortcutSettings.tsx` | Displays current shortcut from `chrome.commands.getAll()`; links to Chrome settings |
| `ui/ThemeSelector.tsx` | Theme selection and persistence |
| `ui/Onboarding.tsx` | First-time user onboarding |
| `ui/GitHubStarCTA.tsx` | GitHub star promotion element |
| `ui/components/*` | Reusable UI building blocks |
| `extension/contentScript.ts` | Singleton bootstrap, overlay host creation, in-overlay keyboard capture, UI mounting, cleanup |
| `types/index.ts` | Shared TypeScript types |

---

## C. Background Service Worker

### Tab and Window Lifecycle Event Handling

The service worker subscribes to the following Chrome events:

- `chrome.tabs.onActivated`: Updates MRU order when a tab becomes active; clears any recorded overlay state for the previously active tab
- `chrome.tabs.onCreated`: New tab added to MRU at the end
- `chrome.tabs.onRemoved`: Removes tab from MRU; reorders remaining tabs
- `chrome.tabs.onUpdated`: Tab title/favicon changes; invalidates cached thumbnail
- `chrome.windows.onCreated` / `chrome.windows.onRemoved`: Window-level MRU tracking
- `chrome.windows.onFocusChanged`: Updates MRU ordering when window focus moves (see below)

#### Window focus and global MRU

`chrome.windows.onFocusChanged` fires when the focused window changes. When the user focuses a different window, the extension treats the newly focused window's active tab as the most recently used tab (moving it to the front of the global MRU). There is **no** `chrome.windows.onFocus` event — the correct API is `chrome.windows.onFocusChanged`. Window focus changes therefore influence the global MRU order without inventing any additional API events.

### MRU Persistence

- MRU order stored in `chrome.storage.local` as an array of tab IDs: `[tabId1, tabId2, ...]`
- Most recently used tab is at index 0
- On every tab activation, the tab moves to the front of the array
- On tab removal, the entry is removed; the array is compacted
- On service worker restart, the stored MRU is loaded and validated (stale tab IDs removed)

### Message Handling

- Receives `switcher-ready`, `switcher-ack`, `activate-tab`, `cancel-switcher`, and `switcher-closed` from the injected UI
- Sends `switcher-invoke`, the current MRU-ordered tab list, favicons, titles, and cached thumbnails to the injected UI
- Handles `chrome.commands.onCommand` to trigger or reuse the overlay
- Handles `chrome.action.onClicked` to open the options page
- Catches `runtime.lastError` / rejected `tabs.sendMessage` calls when a content-script context has disappeared (tab navigated, closed, or extension reloaded) and clears the corresponding transient switcher state

### Switcher Activation and Idempotent Reuse

- On `chrome.commands.onCommand`:
  1. Resolve the active window and tab.
  2. If the switcher is not already open for this tab, **attempt** `chrome.tabs.captureVisibleTab(windowId, options)` for the active tab and cache the result in `chrome.storage.session`. This is independent of injection: capture may succeed on a sensitive page even if the overlay cannot be injected, and may fail for runtime reasons. If the switcher is already open, skip capture to avoid capturing the overlay; reuse the cached thumbnail.
  3. Try `chrome.tabs.sendMessage(tabId, { type: "switcher-invoke" })`. If an existing instance answers, reuse it (refresh data, advance selection) and skip re-injection.
  4. If no receiver exists, inject the content script via `chrome.scripting.executeScript` and send `switcher-invoke`.
  5. Send the current MRU-ordered tab list and cached thumbnails (including any fresh capture from step 2).
  6. If injection fails, follow the graceful-failure path below; the capture attempt from step 2 may still have succeeded and remains cached for future switcher views.
- The content script's singleton guard makes repeated injection safe; the service worker never creates a second overlay.
- The service worker does **not** keep the switcher open; it provides data on demand.

### Overlay Lifecycle and Cleanup (service-worker side)

The content script owns DOM and listener cleanup, but the service worker owns the transient session record and must stay consistent:

- On `switcher-closed`, `activate-tab`, or `cancel-switcher`, clear the per-tab switcher session state after the content script confirms cleanup.
- On `chrome.tabs.onActivated`, if a different tab becomes active while an overlay is recorded for the previously active tab, clear that record and send a best-effort `switcher-close` message. The content script also self-closes on `visibilitychange`, so a stale overlay cannot remain in a background tab even if the message is missed.
- On `chrome.tabs.onRemoved`, drop all state for that tab (overlay, pending capture, cached thumbnail entry).
- On `chrome.tabs.onUpdated` with `status: "loading"` (navigation/reload), treat the overlay as destroyed: clear the per-tab switcher session state and stop waiting for messages from the old context. The browser discards the old content-script context; the singleton dies with it.
- On any `tabs.sendMessage` rejection, assume the context is gone, clear the record, and do not retry against the stale context.
- Before activating a different tab, the content script closes the overlay and removes its listeners; the service worker activates the tab only after receiving `activate-tab`, which is sent after local cleanup.
- No stale overlay, keyboard listener, or pending timer may remain in a background tab.

### Protected pages and graceful failure

Dynamic content-script injection via `chrome.scripting.executeScript` is **not available** on restricted pages, including:

- `chrome://*` pages
- `about:*` pages (for example, `about:blank` may work, but `about:` internal pages generally do not)
- The Chrome Web Store (`https://chromewebstore.google.com/*` and legacy `https://chrome.google.com/webstore/*`)
- Other extension pages and browser-internal surfaces

On these pages the overlay **cannot be guaranteed** and must not be claimed to work. The service worker must:

1. Attempt injection; catch the resulting error (or pre-check the tab URL against known restricted schemes).
2. If injection is unavailable, **do not render any overlay** and do not claim the switcher is visible.
3. Apply the defined graceful fallback: no in-page UI is shown. Optionally, the extension may perform a "blind" MRU switch (activate the next tab in MRU order) if that behavior is enabled, or simply no-op. The default MVP behavior is a **silent no-op** with a console diagnostic.
4. Keep the extension icon and options page fully functional regardless.

**Three distinct categories must not be conflated:**

| Category | What is restricted | Consequence |
|---|---|---|
| **Script injection** | `chrome://*`, `about:*`, Chrome Web Store, other protected surfaces | Overlay cannot be injected; no in-page switcher UI |
| **Screenshot capture** | Only the active tab of a window; requires `activeTab` or `<all_urls>`; file URLs require file access | With `activeTab`, capture of sensitive pages (including `chrome:` pages, extension pages, and data URLs) is allowed; inactive tabs cannot be captured |
| **Actual capture failure** | Runtime error, missing permission, minimized/no visible window, OS-level restriction | Use the thumbnail fallback for that entry; do not assume every protected page fails |

A page may allow injection but not capture, or capture but not injection. The overlay and thumbnail pipelines handle their own outcomes independently. The implementation attempts capture whenever permitted and falls back only when capture actually fails or no cached thumbnail exists.

### Service Worker Suspension and Restart Recovery

Per Manifest V3, the service worker suspends when idle and restarts on demand.

- **Suspension**: When no messages are being processed and no tab/window events are firing, the service worker suspends after a brief delay.
- **Restart Recovery**: On restart, the service worker:
  1. Loads persisted state (theme, onboarding, preferences) from `chrome.storage.local`.
  2. Loads the thumbnail cache from `chrome.storage.session` (still valid because it is the same browser session; cleared on browser restart/reload/disable/update).
  3. Reads the stored MRU array and validates entries against currently open tabs.
  4. Reconstructs the working MRU order from currently available tabs (see Section E — exact restoration across browser restarts is not possible).
  5. Re-subscribes to tab and window events.
  6. Does not assume the switcher overlay is still open; the overlay is re-injected on the next command.

### Storage Responsibilities

| Data | Storage | Persistence |
|---|---|---|
| MRU order | `chrome.storage.local` | Survives browser restart (order reconstructed; see Section E) |
| Shortcut assignment | **Chrome** (via `chrome.commands.getAll()`) | Managed by Chrome; not stored by the extension |
| Selected theme | `chrome.storage.local` | Survives browser restart |
| Visual customization prefs | `chrome.storage.local` | Survives browser restart |
| Onboarding completion | `chrome.storage.local` | Survives browser restart |
| Temporary switcher state | Service worker memory / `chrome.storage.session` | SW memory lost on suspension; session copy cleared on browser restart/reload/disable/update |
| Thumbnail cache | `chrome.storage.session` | Same browser session only; cleared on browser restart, extension reload/disable/update |

---

## D. Keyboard Shortcut Architecture

### Chrome Commands API Usage

- The extension declares its keyboard command in `manifest.json` under `commands`.
- Chrome owns shortcut assignment. The extension **cannot** record, validate, dynamically register, or reset arbitrary shortcuts.
- The user assigns or changes the shortcut through Chrome's UI at `chrome://extensions/shortcuts`.
- `chrome.commands.onCommand` fires when a registered command is **activated** (normally because the user pressed the assigned shortcut). The API does **not** expose the original shortcut's key-release event and does **not** provide a complete keydown/keyup stream to the extension. This document does not assume undocumented key-event semantics.
- The extension reads the current assignment at runtime using `chrome.commands.getAll()`.
- The extension must not claim it can override browser-reserved shortcuts such as `Ctrl+Tab`, `Ctrl+W`, `Cmd+Tab`, etc.

### Shortcut Configuration

1. The command is declared in `manifest.json` under `commands`. A suggested default may be declared, but the actual binding is always owned and editable by Chrome.
2. The extension **does not** implement an in-app key-combination recorder. There is no place where the user "presses their desired combination" inside the extension UI.
3. The settings/onboarding UI provides a button: **"Configure Shortcut in Chrome"**, which opens `chrome://extensions/shortcuts` in a new browser tab.
4. The extension reads the current assignment via `chrome.commands.getAll()` and displays it.
5. If no shortcut is assigned, the UI displays **"Not configured"** and prompts the user to set one via Chrome's shortcut settings.
6. A "Reset" action may only **open Chrome's shortcut settings** (`chrome://extensions/shortcuts`). It does not dynamically reset, re-register, or overwrite the binding — Chrome remains the sole owner of the assignment.
7. A link to `chrome://extensions/shortcuts` is always available in settings.

**The extension icon must ALWAYS open settings, never activate the switcher.** There is no scenario in which clicking the extension icon triggers the keyboard shortcut handler.

### Hold-to-Switch Behavior — Feasibility Classification

`chrome.commands.onCommand` is a **command-activation event**, not a raw keyboard stream. It does not expose the original shortcut's key-release event and does not provide a continuous keydown/keyup sequence. Because the extension cannot observe when the original shortcut is released, **true hold-to-switch (press and hold to preview, release to switch) is classified as NOT POSSIBLE with the extension-only architecture.**

#### Realistic Alternative Model

Instead of hold-to-switch, use a single-press model:

- **Single activation** of the configured shortcut: Opens the switcher overlay over the current tab.
- **Subsequent activations while open**: Reuse the existing overlay and advance the selection by one MRU entry. This is deterministic and never creates a second overlay.
- **Arrow keys** (`Up`, `Down`): Navigate between tab entries in the switcher.
- **`Tab` / `Shift+Tab`**: Move selection forward/backward.
- **`Enter`**: Switch to the selected tab (close the switcher and activate the tab).
- **`Esc`**: Close the switcher without switching.

This model is supported because:
- The service worker receives the command-activation event.
- The injected overlay captures its own navigation keys locally.
- No detection of the original shortcut's key release is required.

### Key Release Detection

- Not available for the original shortcut (see classification above).
- Within the switcher overlay, the injected content script listens for `keydown`/`keyup` on navigation keys (Arrow, Tab, Enter), but these events are unrelated to the original command shortcut.

### Keyboard Navigation

Within the switcher, the following keys are supported:

- `ArrowUp` / `ArrowDown`: Move selection up/down between tab entries.
- `LeftArrow` / `RightArrow`: Navigate between windows (if configured) or cycle within current window.
- `Tab`: Move selection forward; `Shift+Tab` backward.
- `Enter`: Switch to the selected tab and close the switcher.
- `Esc`: Close the switcher without switching.
- `Home/End`: Jump to first/last tab in MRU order.

### Browser-Reserved Shortcut Limitations

- **`Ctrl+Tab` / `Ctrl+Shift+Tab`**: Reserved by Chrome for tab cycling. The extension cannot override these.
- **`Cmd+Tab` / `Cmd+Shift+Tab`**: macOS system shortcut. Not applicable for Chromium extensions on Windows.
- **`Ctrl+W` / `Cmd+W`**: Close tab/window. Must not be overridden.
- **`Ctrl+Shift+W` / `Cmd+Shift+W`**: Close window. Must not be overridden.

Chrome validates assignments on `chrome://extensions/shortcuts`; the extension cannot enforce or predict every conflict. The extension should document the recommended non-conflicting default and direct users to Chrome's shortcut settings.

### Behavior When No Shortcut Is Configured

- If no shortcut is assigned in Chrome, the switcher cannot be activated via keyboard.
- The extension icon remains functional (opens settings).
- The settings page displays "Not configured" and provides a button/link to `chrome://extensions/shortcuts`.
- The onboarding screen explains how to assign a shortcut through Chrome.

---

## E. MRU Tracking

### How Tab Activation History Is Maintained

The MRU (Most Recently Used) order is an ordered list of tab IDs that reflects recency of tab usage within the current browser session.

- **Structure**: `TabID[]` stored in `chrome.storage.local`, index 0 = most recently used
- **On tab activation** (`chrome.tabs.onActivated`): The activated tab's ID is moved to index 0; other tabs shift down
- **On tab creation** (`chrome.tabs.onCreated`): New tab is appended to the end of the array
- **On tab removal** (`chrome.tabs.onRemoved`): The removed tab's ID is filtered out; the array is compacted
- **On window focus change** (`chrome.windows.onFocusChanged`): The active tab of the newly focused window is treated as most recently used

### Tab Creation and Removal

- **Creation**: New tab gets the last position in MRU order. If the array is full (configurable max, e.g., 50), the least-recently used tab may be evicted.
- **Removal**: When a tab is closed, its ID is removed from the array. If the closed tab was most recently used, the next tab in order becomes most recently used.

### Tab Movement Between Windows

- MRU tracks tabs **across windows**. A tab's position depends on when it was last activated, regardless of window.
- When a window is closed, all tabs in that window are removed from the MRU array.
- When a new window is created, its tabs start at the bottom of the MRU order.

### Browser Restart Recovery

- Chrome tab IDs are unique **within a browser session**. They are not stable identifiers across browser restarts.
- **Exact MRU restoration across browser restarts is not possible**, because persisted tab IDs cannot be reliably mapped to the new session's tab IDs (there is no defined mapping mechanism).
- For the MVP, on session start the extension **reconstructs an initial order from currently available tabs**: it queries `chrome.tabs.query` for all open tabs and seeds the MRU array from that live set (for example, ordered by the current window/tab order returned by Chrome).
- During the new session, the MRU is maintained accurately through `chrome.tabs.onActivated`, `chrome.tabs.onCreated`, `chrome.tabs.onRemoved`, and `chrome.windows.onFocusChanged`.
- Stored MRU history is not treated as a guarantee of post-restart ordering; it may be discarded or used only as a weak hint that is re-validated against the live tab set.

### Duplicate and Stale Tab IDs

- **Duplicates**: Prevented by filtering out existing entries before adding a tab ID to the front of the array.
- **Stale IDs**: IDs of tabs that no longer exist (closed, or left over from a previous session). These are cleaned up on:
  - MRU load on service worker restart (validated against `chrome.tabs.query`)
  - Periodic validation (e.g., every time a tab activation event fires)
  - Before displaying the switcher

### Multiple Browser Windows

- The MRU order is **global** across all windows, not per-window.
- This mirrors Windows Alt+Tab behavior, adapted to tabs.
- `chrome.windows.onFocusChanged` is used to update MRU when a different window becomes active.

---

## F. UI and Animation Architecture

### React Component Structure

```
ui/components/
├── Switcher.tsx           # Switcher modal container, blur overlay, header, list, footer
├── SwitcherEntry.tsx      # Individual tab entry: thumbnail, favicon, title, selection indicator
├── CloseButton.tsx        # Close button for the switcher
├── NavigateButton.tsx     # Prev/Next navigation buttons
├── ThemeSelector.tsx      # Theme selection dropdown
├── ShortcutSettings.tsx   # Current shortcut display + link to Chrome settings
├── Onboarding.tsx         # First-time onboarding screen
├── GitHubStarCTA.tsx      # GitHub promotion element
└── settings/              # Settings sub-pages (see Section A)
```

### Switcher Rendering

- The switcher is a modal overlay rendered inside a Shadow DOM (or isolated high-z-index container) injected into the active tab.
- It is styled with glassmorphism (blurred background, translucent cards).
- It displays a horizontally-scrollable or vertically-listable grid of tab entries.
- Each entry shows: a thumbnail when available, otherwise a favicon + title, title-only, or a placeholder (see Section H).
- The currently selected tab is highlighted with the active theme's accent color.
- Pagination or virtual scrolling may be used for many tabs.

### Settings Rendering

- Settings are rendered on the dedicated options page (`src/options/options.html`), opened by the extension icon.
- Each settings sub-page (Shortcuts, Themes, Visual, About) is a separate React component.
- The settings page uses the same glassmorphism styling as the switcher, maintaining visual consistency.

### Glassmorphism Effects

- **Background blur**: `backdrop-filter: blur(12px)` or `20px` depending on the theme.
- **Surface translucency**: `background: rgba(255, 255, 255, 0.3)` or theme-appropriate values.
- **Border**: `border: 1px solid rgba(255, 255, 255, 0.2)` or theme-appropriate.
- A CSS custom property (`--glass-blur`) is defined in the theme context and applied consistently.

### Background Blur Considerations

- `backdrop-filter` is supported in modern browsers but may not work in incognito mode or on older systems.
- Fallback: if `backdrop-filter` is not supported, the switcher falls back to a solid background with a subtle border.
- The theme context detects fallback mode and adjusts styling accordingly.

### Selection Animations

- **Framer Motion** is used for all animations within the switcher:
  - Fade-in/out of the switcher modal
  - Tab entries slide in as they become visible
  - Selection indicator animates smoothly to the newly selected tab
  - Hover/lift effects on tab entries (scale + shadow)
- **Performance**: Use `transform` and `opacity` only for animations (no `left`/`top` changes that trigger layout thrashing).
- Use `will-change: transform, opacity` on animated elements.

### Keyboard Navigation Feedback

- The currently focused tab entry has a visible focus ring (theme-colored).
- Arrow key navigation wraps at the boundaries (or stops at first/last, depending on preference).
- The selected tab's title is announced via ARIA live region for accessibility.
- Focus is trapped within the switcher modal while it is open.

### Performance Considerations

- Thumbnails are session-cached and reused; a capture is attempted only when the switcher is invoked.
- The switcher opens with a limited number of tabs visible (e.g., 10–20) depending on screen size.
- Virtual scrolling is considered for very many tabs (beyond the initial MVP scope).
- All animations use `transform`/`opacity` only.
- The service worker captures a thumbnail only when the switcher is invoked, not continuously.
- Memory is freed when the switcher closes (thumbnails are cleared from the DOM).

---

## G. Theme Architecture

### Centralized Theme Design

All five themes share a common architecture but define different visual systems. The theme system is built on:

1. **Theme Context** (`ThemeContextProvider`): Wraps the React application, provides the current theme and theming functions.
2. **Base Theme Types** (`baseTheme.ts`): Defines the shared interface all themes must implement.
3. **Theme Persistence**: Selected theme stored in `chrome.storage.local`, loaded on startup and service worker restart.
4. **CSS Variables**: Core theme values (colors, radii, shadows) are exposed as CSS custom properties for easy theming.
5. **Tailwind Configuration**: Extended with theme-specific utility classes.

### Base Theme Types

```typescript
interface BaseTheme {
  name: string;
  // Background
  surfaceColor: string;
  surfaceOpacity: number;
  surfaceGradient?: string;
  // Blur
  blurStrength: number;
  // Borders
  borderColor: string;
  borderRadius: number;
  // Shadows
  shadowColor: string;
  shadowOpacity: number;
  shadowOffset: [number, number];
  // Accents
  accentColor: string;
  accentHoverColor: string;
  // Text
  primaryTextColor: string;
  secondaryTextColor: string;
  // Selection
  selectionBackground: string;
  selectionTextColor: string;
  // Animation
  animationDuration: number;
  animationEasing: string;
}
```

### Theme Definitions

#### 1. Aero Glass

- **Inspiration**: Windows Aero (Vista/7 era)
- **Surface**: Highly translucent white with subtle blue tint
- **Blur**: Strong `backdrop-filter: blur(20px)`
- **Border**: `1px solid rgba(255, 255, 255, 0.3)`
- **Accent**: Sky blue (`#87CEEB`) with subtle animation
- **Selection**: Sky blue overlay at 30% opacity
- **Animation**: Slower, easing-based transitions (duration 300ms)

#### 2. Windows Fluent

- **Inspiration**: Windows 11 Fluent/Mica design
- **Surface**: Acrylic with dark tint, stronger shadows
- **Blur**: Moderate `backdrop-filter: blur(12px)`
- **Border**: `1px solid rgba(255, 255, 255, 0.15)`
- **Accent**: Fluent system teal (`#00A8E8`)
- **Selection**: Teal overlay at 25% opacity
- **Animation**: Standard duration (250ms), slightly snappy

#### 3. macOS Frost

- **Inspiration**: macOS Ventura+ frosted glass
- **Surface**: Subtle gray tint, elegant and minimal
- **Blur**: Strong `backdrop-filter: blur(25px)` with backdrop saturation
- **Border**: `1px solid rgba(0, 0, 0, 0.1)`
- **Accent**: Apple-like accent (`#3B82F6` or system blue)
- **Selection**: Blue highlight at 35% opacity
- **Animation**: Gentle ease-in-out (350ms), similar to macOS motion

#### 4. Midnight

- **Inspiration**: Dark theme with neon accents
- **Surface**: Very dark (`#0a0a0f`) with subtle gradient
- **Blur**: Moderate `backdrop-filter: blur(10px)`
- **Border**: `1px solid rgba(255, 255, 255, 0.05)`
- **Accent**: Neon cyan (`#00FFC6`) or magenta (`#FF00FF`)
- **Selection**: Neon accent at 40% opacity
- **Animation**: Faster (200ms), with subtle glow effects on hover

#### 5. Minimal

- **Inspiration**: Clean, lightweight, no-nonsense
- **Surface**: Near-opaque white or light gray
- **Blur**: Weak or no `backdrop-filter` (for compatibility)
- **Border**: `1px solid rgba(0, 0, 0, 0.1)` or theme-colored
- **Accent**: Subtle currentColor-based accent
- **Selection**: Subtle inverse video or underline
- **Animation**: Fastest (150ms), minimal or no motion for entry-level devices

### Adding Future Themes

To add a new theme:

1. Create a new file in `ui/themes/` that exports a `BaseTheme` object.
2. Register the theme name in the ThemeSelector UI.
3. The theme is automatically available in the settings and switcher.
4. No CSS overrides are needed if using CSS variables consistently.

### Theme Persistence

- Selected theme stored in `chrome.storage.local` under `selectedThemeName`.
- On load, the theme name is read and the `ThemeContextProvider` sets the current theme.
- The theme context applies CSS custom properties to the `:root` or a `.theme-` prefix element.
- Theme change triggers a React re-render with the new theme values.

---

## H. Thumbnail Architecture

### `chrome.tabs.captureVisibleTab` — Signature, Permissions, and Limits

**Signature**: `chrome.tabs.captureVisibleTab(windowId?, options?)`

- `windowId` (optional): The **window ID** (not a tab ID) whose currently active tab should be captured. If omitted, the current window is used.
- `options` (optional):
  - `format`: `"png"` or `"jpeg"` (default `"png"`)
  - `quality`: 0–100 (for JPEG, ignored for PNG)
- Returns (via callback or Promise): a `string` data URL (`data:image/png;base64,...`).

**Permission requirement**: the extension must have either the `activeTab` permission or the `<all_urls>` host permission. This architecture uses `activeTab`, granted when the user activates the extension's command.

**What can be captured**:

- Only the **currently active tab of the specified window**. There is no API to screenshot an inactive, hidden, or arbitrary tab by ID.
- With `activeTab`, Chrome permits capture of the active tab even when it is a sensitive page, including `chrome:` pages, other extension pages, and `data:` URLs.
- File URLs require the user to enable **"Allow access to file URLs"** for the extension. Without that grant, capture of `file://` tabs fails.
- Capture can still fail for runtime reasons unrelated to page type: missing/expired permission, a minimized or otherwise non-visible window, no active tab, or an OS-level restriction.

**Capture is not the same as injection**: a page on which `chrome.scripting.executeScript` is blocked can still be captured, and a page that can be captured may still reject injection. Do not treat "protected page" as synonymous with "capture failure."

### Thumbnail Capture Trigger

- Thumbnails are **not** captured on `chrome.tabs.onActivated` and **not** captured automatically on tab changes.
- A capture is **attempted when the user activates the command and the switcher is not already open for that tab** — before injection is attempted. Repeated activations while the overlay is already open reuse the cached thumbnail and do not recapture, so the overlay itself is never captured.
- At that moment, the service worker determines the active window ID and calls `chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 60 })` for that window's active tab.
- The attempt is made **independently of injection**. If the overlay cannot be injected (for example, on a `chrome://` page), a successful capture is still cached and can be displayed the next time the switcher opens from an injectable page. Injection failure does not retroactively invalidate a successful capture.
- The service worker **attempts** capture whenever the permission and window state allow it; it does not pre-classify a page as uncapturable merely because it is a `chrome://`, `about:`, extension, or `data:` URL.
- If capture succeeds, the data URL is cached in `chrome.storage.session` keyed by `tabId` (see cache lifetime below). If it fails, the fallback chain applies.

### Thumbnail Strategy — Realistic Classification

| Source | Description | Availability |
|---|---|---|
| **Currently visible tab screenshot** | Captured via `captureVisibleTab(windowId)` when the command is activated for the window's active tab. | Available for the active tab when the switcher opens; if injection is unavailable, a successful capture is cached for a future view. Sensitive pages may be captured with `activeTab`. |
| **Previously cached screenshots** | Data URLs in `chrome.storage.session` from earlier switcher invocations in this browser session. | Available for tabs captured earlier in the same session; may be stale; cleared on browser restart/reload. |
| **Favicon + title fallback** | Tab's `favIconUrl` (best-effort) plus truncated title text. | Usually available, but not guaranteed; `favIconUrl` may be empty, missing, or inaccessible. |
| **Title-only fallback** | Truncated tab title. | Best-effort; a tab may have an empty or not-yet-loaded title. |
| **Placeholder** | Neutral tile with a generic icon or first available glyph. | Always renderable. |
| **Inactive tabs** | Tabs that are not the active tab in their window. | **Not possible** to capture live; use a cached thumbnail if one exists, otherwise the fallback chain. |
| **Incognito tabs** | Behavior depends on the extension's incognito mode. | Attempt capture; if it fails, fall back. The MVP does not promise incognito support. |

### Thumbnail Caching (Session-Scoped)

- Captured thumbnails are cached in **`chrome.storage.session`**, keyed by `tabId`.
- **Why session storage**: tab IDs are only meaningful within a browser session. A thumbnail keyed by a tab ID from a previous session cannot be reliably matched to a new tab, so persisting thumbnails in `chrome.storage.local` would create stale, unmatchable entries. `chrome.storage.session` is cleared automatically on browser restart, extension reload, disable, or update, which matches the lifetime of the tab IDs.
- Cache key: `thumbnail:tabId` → data URL.
- Cache expiration / invalidation:
  - **On tab update**: When `chrome.tabs.onUpdated` fires with `status: "complete"`, the cached thumbnail for that tab ID is invalidated.
  - **On tab removal**: The entry is deleted when `chrome.tabs.onRemoved` fires.
  - **On favicon/title change**: If the tab's favicon URL or title changes, the entry may be invalidated.
  - **TTL**: Optional short TTL within the session.
- The cache is size-limited (e.g., max 100–200 entries) with LRU eviction when the session-storage quota is approached.
- **Maximum 1 active capture at a time**: captures are serialized.
- If a future version wants thumbnails across restarts, it must key them by a stable identity (for example, URL) and explicitly discard old tab-ID-keyed entries at session start. The MVP does not attempt this.

### Storage Quotas

- `chrome.storage.session` is in-memory and has a quota (typically ~10MB in current Chrome, but this can vary). Thumbnail data URLs consume most of it.
- Each thumbnail data URL is ~20KB–100KB depending on tab complexity.
- Max cached thumbnails: roughly 100–200 before oldest entries are evicted.
- The architecture logs a diagnostic when approaching the quota and purges least-recently-used thumbnails first.
- The existing "disable thumbnails" setting remains available for users who want no capture at all.

### Memory Usage

- Thumbnails are data URLs held in `chrome.storage.session`; the UI renders them as `img` elements with `src` set to the data URL.
- When the switcher closes, the UI removes all thumbnail `img` elements and clears their `src`.
- The service worker does not retain bitmap data beyond an in-flight capture.
- `window.URL.revokeObjectURL()` is not needed for data URLs; if object URLs are used for performance, they must be revoked on switcher close.

### Fallback Behavior

Capture is attempted first. The fallback chain is used only when a thumbnail is unavailable (no successful capture and no valid cached entry):

1. **Available thumbnail** — a fresh capture for the active tab or a valid session-cached thumbnail.
2. **Available favicon + title** — render `favIconUrl` if it exists and loads, alongside the title.
3. **Title only** — render the truncated title if no usable favicon exists.
4. **Placeholder** — render a neutral tile when neither a usable image nor a title is available.

Additional behavior:

- Favicons are **best-effort**: `favIconUrl` may be empty, may point to a resource that fails to load, or may be a special URL. The UI handles image `error`/empty states and moves to the next fallback.
- Titles are **best-effort**: a tab may have an empty title while loading or on certain pages.
- A user setting ("Show thumbnails only when available") can disable capture entirely.
- The extension must **not** promise live previews or screenshots of inactive tabs. Thumbnails are point-in-time captures from when the tab was active and the switcher was invoked; the UI distinguishes thumbnails from favicons/titles.

**Important**: Do not classify every protected page as a screenshot failure. Capture is attempted when permitted; the fallback is chosen from actual capture results and actual asset availability.

---

## I. Settings and Onboarding

### Extension Icon Behavior

- **Manifest V3 `action` configuration**: The action has no `default_popup` and no `default_page`. Clicking the icon fires `chrome.action.onClicked` in the service worker, which unconditionally calls `chrome.runtime.openOptionsPage()` to open the dedicated settings page.
- **Guarantee**: Because there is no `default_popup` and the `onClicked` handler always opens options, clicking the extension icon **always** opens settings and can never activate the switcher.
- **Service worker handler**: `chrome.action.onClicked.addListener(() => { chrome.runtime.openOptionsPage(); });`
- There is no popup UI implementation.

### First-Time Onboarding

- **Trigger on install**: The service worker registers `chrome.runtime.onInstalled`. When `details.reason === "install"` and `onboardingCompleted` is not set in `chrome.storage.local`, it calls `chrome.runtime.openOptionsPage()`. The options page then renders the onboarding screen instead of the full settings. (If Chrome blocks auto-opening, the user can still reach onboarding by clicking the extension icon.)
- **On first launch** (no `onboardingCompleted` in `chrome.storage.local`):
  - The options page opens showing the onboarding screen instead of the full settings.
  - Onboarding covers:
    1. **Shortcut configuration**: explains that Chrome owns shortcut assignment and provides a button labeled **"Configure Shortcut in Chrome"** that opens `chrome://extensions/shortcuts` in a new tab. It displays the current assignment or "Not configured".
    2. Theme selection: "Choose your preferred visual style"
    3. Brief overview of features
- **Onboarding state** stored in `chrome.storage.local` (`onboardingCompleted: true`).
- After onboarding, the full settings page is shown on subsequent opens.

### Shortcut Configuration

- The command is declared in `manifest.json` under the `commands` key. A suggested default may be provided, but the actual binding is owned by Chrome.
- The settings/onboarding UI provides a button: **"Configure Shortcut in Chrome"** — clicking it opens `chrome://extensions/shortcuts` in a new browser tab.
- The current assignment (if any) is displayed via `chrome.commands.getAll()`.
- If no shortcut is assigned, the UI displays **"Not configured"** and prompts the user to configure it in Chrome.
- The extension does **not** record, validate, or register shortcuts itself.
- A "Reset" action only **opens Chrome's shortcut settings**; it does not dynamically reset or re-register the binding.
- The extension icon **always** opens settings, never activates the switcher.

### Theme Selection

- `ThemeSelector.tsx` presents radio buttons or pills for each of the five themes.
- Preview of the current theme's styling is shown.
- Selection is saved immediately to `chrome.storage.local`.
- The switcher and settings update their appearance immediately.

### Visual Customization

- Sub-options within the Visual settings section:
  - Blur strength slider (3–50px, theme-dependent)
  - Accent color picker (for themes that support custom accents)
  - Show thumbnails toggle
  - Reduce motion toggle (disables Framer Motion animations)
- All visual preferences are stored in `chrome.storage.local`.

### General Preferences

- General section contains:
  - "Maximum tabs in switcher" (number input, 5–50)
  - "Switcher scope" (dropdown: current window / all windows)
  - "GitHub Star CTA visibility" (toggle)

### Persistent Preferences

| Preference | Storage | Survives Restart? |
|---|---|---|
| MRU order | `chrome.storage.local` | Yes, but order is reconstructed from live tabs (see Section E) |
| Shortcut assignment | Chrome (`chrome.commands.getAll()`) | Managed by Chrome |
| Selected theme | `chrome.storage.local` | Yes |
| Visual customization (blur, motion) | `chrome.storage.local` | Yes |
| Onboarding completion | `chrome.storage.local` | Yes |
| Thumbnail cache | `chrome.storage.session` | No — same browser session only; cleared on restart/reload/disable/update |
| Switcher open/closed state | Service worker memory / `chrome.storage.session` | No — SW memory lost on suspension; session copy cleared on browser restart/reload |

### Settings Accessibility After Configuration

- Even after a shortcut is configured, the extension icon **always** opens the settings page.
- There is no scenario where clicking the icon activates the switcher.
- The settings page is accessible at all times, regardless of shortcut configuration status.
- Keyboard navigation within settings uses standard Tab/Shift+Tab order.

### GitHub Star CTA Component

- **Location**: `ui/components/settings/AboutSettings.tsx` (About section of settings).
- **GitHub icon**: Simplified official GitHub mark SVG, ~16–20px.
- **Cat illustration**: Small custom SVG of a cute cat, ~20–30px wide, placed alongside the GitHub mark.
- **Wording**: "Enjoying the extension? Give it a star!"
- **Button**: "Star on GitHub" — click opens `https://github.com/SASU004/Tab_Switcher` in a new browser tab.
- **Accessibility**:
  - `aria-label="Star Tab Switcher on GitHub"`
  - Rendered as a real `<a>` element (with `href`, `target="_blank"`, `rel="noopener noreferrer"`) so it is natively focusable and activatable.
- **Theme compatibility**: The CTA inherits the current theme's colors. The GitHub mark and cat SVG use `currentColor`.
- **Safe external link handling**:
  - Uses an `<a href=... target="_blank" rel="noopener noreferrer">`.
  - No `chrome.tabs.create` needed.

---

## J. GitHub Star CTA

### Component Structure

```
ui/components/settings/AboutSettings.tsx
```

### GitHub Icon

- A simplified SVG GitHub mark using the theme's foreground color (`currentColor`).
- Size: 16–24px width/height.

### Small Cat Illustration

- A custom, small SVG illustration of a cute cat.
- ~20–30px in size, placed next to the GitHub mark.
- The cat uses `currentColor` for its fill so it inherits the theme's primary text color.
- Hand-written SVG; **no icon library** is added for this element.

### Button/Link Behavior

```jsx
<a
  href="https://github.com/SASU004/Tab_Switcher"
  target="_blank"
  rel="noopener noreferrer"
  aria-label="Star Tab Switcher on GitHub"
  className="inline-flex items-center gap-1 px-3 py-1 text-sm rounded transition-opacity"
>
  <GitHubMark /> {/* 16–20px, currentColor */}
  <CatIcon />     {/* 20–30px, currentColor */}
  Enjoying the extension? Give it a star!
</a>
```

- Clicking opens the repository in a new tab.
- `rel="noopener noreferrer"` is always set for `_blank` links.
- The CTA is a normal anchor; it does not trigger any keyboard shortcut handlers or switcher activation.

### Repository URL

- `https://github.com/SASU004/Tab_Switcher`

### Accessibility

- Native `<a>` is keyboard-focusable and activatable with Enter.
- `aria-label` clearly describes the action: "Star Tab Switcher on GitHub".
- Sufficient color contrast against the background (theme-aware).
- SVG icons use `aria-hidden="true"` / `focusable="false"`.

### Theme Compatibility

- The GitHub mark and cat SVG use `fill="currentColor"`.
- The element's background/border follow the current theme.
- On theme change, the CTA updates automatically via the ThemeContext.

### Safe External-Link Handling

- Uses `<a href="https://github.com/SASU004/Tab_Switcher" target="_blank" rel="noopener noreferrer">`.
- No `chrome.tabs.create` is used.

---

## K. Storage Architecture

### `chrome.storage.local`

**Used for**:

- MRU order (array of tab IDs), re-validated at session start
- Selected theme name and visual customization preferences
- Onboarding completion status
- General preferences (max tabs, switcher scope, CTA visibility)

**Not used for thumbnails**: thumbnails are keyed by session-scoped tab IDs, so they belong in `chrome.storage.session` (see below). Keeping them out of local storage avoids stale, unmatchable tab-ID entries after a restart.

**Quota considerations**: ~10MB total. This architecture keeps large binary data (thumbnails) out of local storage, so the quota is used for small preference/state records.

### `chrome.storage.session`

- `chrome.storage.session` is **in-memory storage for the extension's browser session**. It is **not** tied to an individual tab's lifetime.
- It is cleared when the browser restarts, or when the extension is reloaded, disabled, or updated.
- **Thumbnail cache lives here** (`thumbnail:tabId` → data URL) because tab IDs are only valid within the current browser session. Clearing on restart/reload is the desired behavior: there is no attempt to match stale thumbnails to new tabs.
- It also holds transient extension-wide state (the current switcher session record, ephemeral UI flags).
- By default, session storage is accessible only to trusted extension contexts (service worker/options page). The injected content script receives thumbnails through messages rather than reading session storage directly. If direct access were ever needed, `chrome.storage.session.setAccessLevel()` would have to be configured explicitly; this architecture does not require it.
- Session storage has its own quota (typically ~10MB in current Chrome); LRU eviction applies to thumbnails.

### Service Worker Memory

**Transient data only**:

- Current switcher open/closed state (mirrored to `chrome.storage.session` when needed)
- In-progress thumbnail capture
- MRU order cache (in-memory copy)
- Active tab/window reference

**Discarded on suspension**:

- All service worker memory is lost when the service worker suspends.
- Upon restart, the service worker reloads persisted state from `chrome.storage.local` and, where applicable, `chrome.storage.session`.
- The injected overlay does not survive suspension; it is re-injected on the next command.

### What Survives Browser Restarts

Stored in `chrome.storage.local`:

- Selected theme (re-applied)
- Visual customization preferences
- Onboarding completion (skips onboarding on future launches)
- General preferences
- A persisted MRU array, which is **re-validated and reconstructed** against the new session's live tabs (exact restoration is not guaranteed; see Section E)

Managed by Chrome:

- Shortcut assignment (read via `chrome.commands.getAll()`)

### What Is Discarded on Restart

- `chrome.storage.session` (cleared on browser restart / extension reload / disable / update), **including the thumbnail cache**
- Service worker in-memory state
- Any open switcher overlay (re-injected on next command)
- Any pending capture request from the previous session

Thumbnails are never carried across a browser restart; a new session starts with an empty thumbnail cache.

---

## L. Chrome Web Store Considerations

### Required Permissions

| Permission | Justification |
|---|---|
| `storage` | MRU, theme, onboarding, and general preferences in `chrome.storage.local`; transient switcher state and the session-scoped thumbnail cache in `chrome.storage.session` |
| `tabs` | Read tab metadata (title, favicon, window ID) and observe tab lifecycle events for MRU tracking |
| `scripting` | Dynamically inject the switcher overlay into the active tab via `chrome.scripting.executeScript` |
| `activeTab` | Temporary grant that allows (a) injection into the active tab and (b) `captureVisibleTab` of the active tab when the user invokes the extension command. It is granted for a qualifying user action (such as activating the registered keyboard command) and lasts only for that tab until navigation; it does **not** require persistent host permissions. With `activeTab`, Chrome permits capture of sensitive active pages such as `chrome:` pages, other extension pages, and `data:` URLs. |

**Manifest key (not a permission)**:

- `commands` — declared as a manifest key to define the keyboard command. It is not listed under `permissions`.

**Host permissions**: None required. The extension does **not** request `<all_urls>` or any broad host permission. Both overlay injection and screenshot capture of the active tab rely on the temporary `activeTab` grant. If a future feature needs injection or capture outside the active tab, that would require justified host permissions — not part of the current MVP.

### Content Script and Injection Restrictions

- The switcher overlay is injected **dynamically** via `chrome.scripting.executeScript`, not declared as a static `content_scripts` entry.
- Injection is **not available** on restricted pages: `chrome://*`, `about:*`, the Chrome Web Store, and other protected surfaces. On these pages the overlay is not shown and the graceful-failure path applies (Section C).
- **Injection restriction is not capture restriction.** With `activeTab`, `captureVisibleTab` can still capture the active tab on several of these pages (including `chrome:` pages, extension pages, and `data:` URLs). Conversely, a page that allows capture may still reject injection. The two pipelines fail independently.
- The injected script renders only its own overlay container; it does not read or modify host-page content beyond that container.
- It communicates with the service worker via `runtime.sendMessage`.
- The bootstrap is idempotent (singleton guard) and performs full cleanup on close (Section B).

### Content-Script Build and Assets

- The content script is a **dedicated Vite entry** emitted at a fixed path (`dist/contentScript.js`) that exactly matches the `files` value passed to `chrome.scripting.executeScript()`. Vite's default hashed filename is not used for this entry.
- The injected bundle is self-contained: React, UI, theme code, and utilities are bundled as a classic script with no runtime module imports. CSS is inlined into the shadow root (or, if a non-Shadow-DOM container is used, emitted as `contentScript.css` and managed with `chrome.scripting.insertCSS`/`removeCSS`).
- External fonts/images used by the injected UI are resolved with `chrome.runtime.getURL()`.
- Files injected through `chrome.scripting.executeScript()` do **not** automatically require `web_accessible_resources` entries. Only resources that the page/DOM must fetch by URL (for example, `<img src>` or `@font-face` URLs) need appropriate `web_accessible_resources` declarations.

### Manifest V3 Compliance

- **Service worker**: Uses a Manifest V3 service worker (no `background.persistent`).
- **`web_accessible_resources`**: Limited to assets the page context must fetch (if any) and icons; the injected script itself does not need to be listed merely because it is injected via `executeScript`. No broad exposure.
- **Modern APIs**: Uses MV3-compliant APIs (`chrome.scripting`, `chrome.action`, `chrome.commands`).
- **No deprecated APIs**.
- **No remote code**: The content-script bundle and all UI assets are packaged with the extension; no runtime downloads or `eval()`.

### Security

- **Content Security Policy (CSP)**: Extension pages use the default MV3 CSP; no remote code, no `eval()`.
- **No inline styles** from untrusted sources.
- **Sanitized inputs**: Theme names and preference values are validated before storage.
- **Injected UI isolation**: The overlay is rendered in a Shadow DOM to reduce style collisions with the host page.

### Privacy

- **Thumbnail data**: Captured images may contain sensitive content. The extension must:
  - Store thumbnails only in `chrome.storage.session` (in-memory, cleared on browser restart/reload/disable/update).
  - Provide a user option to disable thumbnail capture.
  - Not send thumbnails to any external server.
- **Tab metadata**: Read only to populate the switcher; never transmitted externally.
- **Shortcut**: Read from Chrome; never transmitted.
- **MRU/preferences**: Stored in `chrome.storage.local` on the user's device; never transmitted.

### Incognito Behavior

Manifest `incognito` accepts only: `"spanning"`, `"split"`, or `"not_allowed"`.

- **`"not_allowed"`** (recommended default for the MVP): the extension does not run in incognito windows. No incognito behavior is promised.
- **`"spanning"`**: a single extension instance spans normal and incognito windows; MRU and caches are shared. This risks mixing incognito and normal tab metadata and is **not recommended** for privacy.
- **`"split"`**: a separate extension instance runs in incognito; state is isolated. Capture may still fail and injection may be unavailable depending on the page and Chrome's incognito restrictions.

The MVP uses `"not_allowed"` and makes no incognito-support promises. Any future incognito support must define its behavior and permission implications explicitly.

### Store Listing and Packaging

- **Extension icon**: 128px icon, required for the Chrome Web Store.
- **Screenshots**: Show the switcher in action with thumbnails and the selected theme.
- **Description**: Clearly state the features: MRU switching, keyboard navigation, glassmorphism UI, five themes, and the limitation that the overlay cannot be injected into protected pages. Do **not** claim that screenshot capture of every protected page fails; describe capture limitations separately (active tab only, permission-dependent).
- **Privacy policy**: Recommended. The extension stores preferences locally and thumbnails only in session memory; it does not transmit data.
- **Packaging**: The extension folder is zipped (excluding `node_modules`) and uploaded to the Chrome Developer Dashboard.

---

## M. Testing Strategy

### Unit Tests

- **MRU Manager**: Tab addition, removal, activation reordering, duplicate prevention, stale ID cleanup, session-start reconstruction.
- **Keyboard Handler**: Command-activation handling, in-overlay keyboard navigation.
- **Theme System**: Theme object shape, CSS variable application, theme switch persistence.
- **Storage**: `chrome.storage.local` / `chrome.storage.session` get/set round-trips (mocked), including session-only thumbnail entries.
- **Injection**: Message-first reuse, `executeScript` fallback, restricted-page failure, idempotent singleton behavior (mocked `chrome.scripting` / `chrome.tabs.sendMessage`).
- **Overlay lifecycle**: Cleanup removes the host, unmounts React, removes `keydown`/`keyup` listeners, revokes object URLs, and resets the singleton.
- **Utility functions**: debounce, cn (class name merging), focus trap.

### Integration Tests

- **Switcher activation**: The command reuses an existing instance or injects one, then the switcher opens; Esc closes it.
- **Repeated invocation**: Two or more activations produce exactly one overlay root and one set of keyboard listeners; while open, selection advances deterministically.
- **Cleanup on selection**: The overlay and listeners are removed before the target tab is activated.
- **Cleanup on cancel**: Esc/cancel removes the overlay and listeners and leaves the active tab unchanged.
- **Background-tab cleanup**: Switching away via another tab or `Ctrl+Tab` closes the overlay and removes its listeners; no stale UI remains in the background tab.
- **Navigation/reload**: Reloading the original tab destroys the content-script context; the service worker clears its session record and the next command re-injects cleanly.
- **MRU session reconstruction**: On simulated restart, MRU is rebuilt from live tabs (not from stale IDs).
- **Theme switching**: Changing the theme updates CSS variables and the switcher appearance.
- **Shortcut read-back**: `chrome.commands.getAll()` result is displayed correctly ("Not configured" when unassigned).
- **Capture attempt**: On switcher invocation, capture is attempted for the active tab; a sensitive page is not pre-classified as a failure, and the attempt is independent of whether injection succeeds.

### Keyboard Behavior Tests

- Test all supported navigation keys (ArrowUp/Down, Tab, Shift+Tab, Enter, Esc, Home, End).
- Test command activation opens the switcher; Esc closes and cleans up.
- Test that the implementation does not assume a key-release event for the original command.
- Test behavior when no shortcut is configured (switcher cannot be activated via keyboard).
- Test that browser-reserved shortcuts are not claimable (the extension cannot override `Ctrl+Tab`).

### MRU Ordering Tests

- Test MRU order after: tab activation, tab creation, tab removal.
- Test window focus change (`chrome.windows.onFocusChanged`) updates MRU.
- Test multiple windows: tabs from different windows interleave correctly in MRU.
- Test duplicate tab ID prevention.
- Test stale tab ID cleanup on restart.
- Test that post-restart order is reconstructed from live tabs, not from stale IDs.

### Thumbnail Tests

- Test `captureVisibleTab(windowId)` success and failure cases.
- Test capture is attempted for the active tab regardless of page class; with a mocked `activeTab` grant, a `chrome:`/extension/`data:` active tab can succeed.
- Test file URLs fail without file access and succeed when access is granted (mocked).
- Test fallback is used only when capture actually fails/returns empty or no valid cached thumbnail exists.
- Test fallback order: thumbnail → favicon + title → title only → placeholder.
- Test missing/empty/failed favicon moves to title-only; empty title moves to placeholder.
- Test capture is triggered only on switcher invocation, not on tab activation.
- Test repeated activation while the overlay is open does not recapture, so the thumbnail never contains the overlay.
- Test thumbnails are cached in `chrome.storage.session`, not `chrome.storage.local`.
- Test the session cache is empty after a simulated browser restart/reload.
- Test cache invalidation on tab update and removal.
- Test LRU cache eviction when the session quota is exceeded.
- Test that thumbnails are removed from the DOM when the switcher closes.

### Theme Tests

- Test all five themes render correctly.
- Test theme persistence across reloads.
- Test that the GitHub CTA inherits theme colors.
- Test reduce-motion toggle disables animations.

### Multiple-Window Tests

- Test MRU across multiple windows.
- Test window focus change events and MRU updates.
- Test window close and MRU cleanup.

### Chrome Runtime Testing

- Test the extension loads and the icon opens settings.
- Test the switcher activates via the configured shortcut.
- Test thumbnail capture on normal tabs and, where `activeTab` permits, on sensitive active pages.
- Test fallback on actual capture failure (for example, minimized window or missing permission), not merely because a page is `chrome://` or an extension page.
- Test graceful injection failure on `chrome://` and Chrome Web Store pages (no overlay, no crash) while confirming capture behavior is evaluated independently.
- Test incognito behavior under the configured mode.

### Build Validation

- `npm run build` produces no errors.
- TypeScript compilation passes (`tsc --noEmit`).
- Linting passes (`eslint`).
- Tailwind CSS generates correctly.
- The build emits fixed filenames: `dist/serviceWorker.js`, `dist/contentScript.js`, and `dist/options.html`.
- `dist/contentScript.js` exists at the exact path passed to `chrome.scripting.executeScript()` and is not a Vite-hashed filename.
- The content script is a self-contained classic/IIFE bundle with no unresolved external imports or runtime module loading.
- The switcher CSS is present in the shadow root (or the emitted `contentScript.css` is applied via `insertCSS`/`removeCSS`, per the chosen build contract).
- `web_accessible_resources` lists only assets the page context must fetch; the injected script itself is not unnecessarily exposed.
- The extension loads in Chrome without "manifest error" warnings and every manifest-referenced file exists in `dist/`.

---

## N. Known Limitations

### Actual Browser API Limitations

| Limitation | Workaround / Behavior |
|---|---|
| `chrome.commands.onCommand` is a command-activation event; it does not expose the shortcut's key release or a complete keydown/keyup stream | Single-press model: each activation opens/reuses the switcher; holding has no additional effect because release is unobservable. |
| Cannot override browser-reserved shortcuts (`Ctrl+Tab`, `Ctrl+W`, `Cmd+Tab`) | Document recommended non-conflicting default; direct users to Chrome's shortcut settings. |
| `captureVisibleTab` captures only the active tab of the specified window (not arbitrary/inactive tabs) | Capture on switcher invocation for the active window; use cached/favicon/title fallbacks for other tabs. |
| Capture requires `activeTab` or `<all_urls>`; file URLs require file access | Architecture uses `activeTab` (granted by command activation). File URL capture is unavailable unless the user enables "Allow access to file URLs". |
| Capture can fail at runtime (minimized/non-visible window, missing permission, OS restriction) | Attempt capture; fall back only when the capture actually fails or no valid cached thumbnail exists. |
| Dynamic injection (`chrome.scripting.executeScript`) is unavailable on restricted pages | Graceful failure: no overlay shown; optional blind MRU switch or silent no-op. |
| Incognito behavior is restricted and mode-dependent | MVP uses `"not_allowed"`; no incognito support promised. |
| Service worker suspends when idle (Manifest V3) | Reload persisted state on demand; re-inject overlay on each command. |
| No persistent content-script context | Inject on demand; the overlay does not survive suspension/navigation. |
| `chrome.storage.session` quota (~10MB) limits thumbnail count | LRU cache eviction; optional thumbnail disable. |
| Cannot capture inactive tabs | Use session-cached thumbnails from when the tab was last active, or the fallback chain. |
| Cannot detect the content of a protected site (e.g., banking pages) | Respect API restrictions; no workaround. |

**Not a limitation**: protected pages are **not** automatically screenshot failures. With `activeTab`, `captureVisibleTab` may succeed on `chrome:` pages, extension pages, and `data:` URLs. The limitation is that only the active tab of a window can be captured and that permission/window state must allow it.

### Feasibility Classification

| Feature | Classification | Description |
|---|---|---|
| **Global keyboard shortcut activation** | Supported with limitations | `chrome.commands.onCommand` fires on command activation; it does not expose key release or a continuous key stream; browser-reserved shortcuts cannot be overridden. |
| **Arbitrary shortcut configuration** | Not possible (by extension) | Chrome owns assignment via `chrome://extensions/shortcuts`; the extension only reads it with `chrome.commands.getAll()`. |
| **Hold-to-switch** | Not possible | No key-release event or continuous key stream is exposed. |
| **Key-release detection** | Not possible | The original shortcut's key release is not accessible. |
| **Cross-window MRU** | Fully supported | Tracked via `chrome.tabs.onActivated` and `chrome.windows.onFocusChanged`. |
| **Screenshot of the active tab (including sensitive pages)** | Supported with limitations | Requires `activeTab` or `<all_urls>`; file URLs need file access; only the active tab of a window can be captured. |
| **Inactive-tab thumbnails** | Not possible | `captureVisibleTab` cannot screenshot inactive tabs. |
| **Live previews** | Not possible | Extension APIs do not support live preview of inactive tabs. |
| **Glassmorphism overlay** | Supported with limitations | `backdrop-filter` may be unsupported (incognito, older systems); falls back to solid background. Performance may degrade on low-end devices. |
| **Overlay on restricted pages** | Not possible | Injection unavailable on `chrome://`, `about:`, Chrome Web Store; graceful failure only. Capture behavior is independent. |
| **Settings access through extension icon** | Fully supported | `chrome.action.onClicked` always opens options page; no popup. |

### Realistic Workarounds

- **Single-press model**: Activation opens the switcher; repeated activation while open advances selection; holding has no extra effect.
- **Thumbnail limitations**: Attempt capture first. When it actually fails or no session-cached thumbnail exists, fall back in order: favicon + title → title only → placeholder. Favicons and titles are best-effort, not guaranteed.
- **Shortcut limitations**: Direct users to `chrome://extensions/shortcuts`; display current assignment or "Not configured".

---

## O. Incremental Implementation Roadmap

The roadmap prioritizes technical feasibility over visual polish. Core product requirements must be proven before visual or animation work proceeds.

### Phase 1: Foundation and Shortcut Activation (Weeks 1–3)

**Scope**: Manifest V3 setup, service worker, command declaration, onboarding, options page, shortcut read-back.

**Files/modules involved**:
- `manifest.json` — declare `commands`, permissions `"tabs"`, `"storage"`, `"scripting"`, `"activeTab"`; `action` with no `default_popup`; `options_ui`
- `src/extension/serviceWorker.ts` — `chrome.commands.onCommand`, `chrome.action.onClicked`, `chrome.runtime.onInstalled`
- `src/options/options.html` + `src/options/options.tsx` — settings/onboarding root
- `src/core/storage.ts` — `chrome.storage.local` / `chrome.storage.session` get/set
- `src/core/keyboard.ts` — read assignment via `chrome.commands.getAll()`
- `src/ui/components/Onboarding.tsx` — explains Chrome-owned shortcut assignment; button to open `chrome://extensions/shortcuts`
- `src/types/index.ts` — extension, shortcut, MRU types

**Dependencies**: None.

**Acceptance criteria**:
- Extension loads in Chrome without errors.
- Extension icon opens the options page via `chrome.runtime.openOptionsPage()`.
- Onboarding screen shown on first launch (opened via `chrome.runtime.onInstalled`); it displays the current shortcut assignment (from `chrome.commands.getAll()`) or "Not configured", and provides a button that opens `chrome://extensions/shortcuts`.
- The extension does **not** implement an in-app shortcut recorder and does not claim to register shortcuts.
- The declared command fires `chrome.commands.onCommand` in the service worker when the user activates the registered command via the shortcut assigned in Chrome.

**Testing requirements**:
- Manual: Load extension, verify icon opens options, complete onboarding, verify command fires after assignment in Chrome.
- Unit: Storage round-trips, `chrome.commands.getAll()` display mapping.

---

### Phase 2: Switcher UI Rendering Over Webpages (Weeks 4–5)

**Scope**: Dynamic overlay injection, idempotent bootstrap, switcher DOM over the active tab, tab data rendering, cleanup lifecycle, restricted-page graceful failure, and the content-script build output.

**Files/modules involved**:
- `vite.config.ts` — dedicated content-script entry, fixed `dist/contentScript.js` output, self-contained classic bundle, CSS handling
- `src/extension/contentScript.ts` — singleton bootstrap, Shadow DOM mounting, cleanup
- `src/core/injection.ts` — message-first reuse, `chrome.scripting.executeScript` fallback, restricted-page failure detection
- `src/ui/components/Switcher.tsx` — switcher modal structure
- `src/ui/components/SwitcherEntry.tsx` — tab entry (thumbnail/favicon/title/fallback)
- `src/extension/api/tabApi.ts` — request tab data from service worker
- `src/ui/lib/utils.ts` — favicon extraction, title truncation

**Dependencies on Phase 1**: Command activation, service worker communication.

**Acceptance criteria**:
- The build emits `dist/contentScript.js` at the exact path passed to `chrome.scripting.executeScript()`; the bundle is self-contained and the CSS is applied inside the shadow root (or via the documented `insertCSS` alternative).
- On first command invocation, the service worker injects the overlay into the active tab and the switcher appears over the page.
- Repeated command invocation reuses the existing instance: exactly one overlay root and one set of keyboard listeners exist, and selection advances deterministically.
- Overlay renders above webpage content within its own isolated container.
- Switcher displays tab list with favicons and titles from MRU order.
- `Esc`/cancel removes the host, unmounts the UI, and removes all keyboard listeners.
- Selecting a tab removes the overlay and listeners **before** the target tab is activated.
- Reloading/navigating the original tab destroys the content-script context; the service worker clears its session record and the next invocation re-injects cleanly with no stale UI.
- On restricted pages (`chrome://`, `about:`, Chrome Web Store), injection is detected as unavailable and **no overlay is claimed**; the graceful failure path runs without crashing.
- Switcher can be reopened after closing.

**Testing requirements**:
- Manual: Open switcher on normal and restricted pages; invoke repeatedly and confirm only one overlay exists; reload while open and confirm the next invocation is clean.
- Unit: Injection wrapper success/failure, singleton reuse, cleanup, favicon extraction, title truncation.
- Build: Assert `dist/contentScript.js` exists at the fixed path and is a self-contained bundle.

---

### Phase 3: Tab Selection and MRU Correctness (Weeks 6–7)

**Scope**: Tab selection, MRU ordering, session-start reconstruction, window focus handling.

**Files/modules involved**:
- `src/core/mruManager.ts` — MRU operations (activate, create, remove, session-start reconstruction)
- `src/core/tabManager.ts` — lifecycle tracking (`onActivated`, `onCreated`, `onRemoved`, `onUpdated`, `windows.onFocusChanged`)
- `src/core/storage.ts` — persist MRU to `chrome.storage.local`
- `src/extension/serviceWorker.ts` — MRU updates on events; send updated MRU to overlay
- `src/ui/hooks/useSwitcher.ts` — selection state, focus management

**Dependencies on Phase 2**: Overlay rendering, ability to open/close switcher.

**Acceptance criteria**:
- Activating a different tab updates MRU order correctly.
- Closing a tab removes it from MRU; remaining tabs shift appropriately.
- Window focus change (`chrome.windows.onFocusChanged`) updates MRU.
- On session start, the initial MRU order is reconstructed from currently open tabs (exact restoration from stale IDs is not attempted).
- MRU is global across windows.
- No duplicate tab IDs in the MRU array.
- Switcher reflects the current MRU order during the session.

**Testing requirements**:
- Unit: MRU operations (add, remove, activate, duplicate prevention, stale cleanup, reconstruction).
- Integration: Tab create/remove/focus → MRU update → switcher reflects new order.
- Chrome runtime: Simulate restart; verify reconstruction from live tabs.

---

### Phase 4: Keyboard Navigation Within Switcher (Weeks 8–9)

**Scope**: Arrow key navigation, Tab/Shift+Tab, Enter to select, Esc to close, focus management.

**Files/modules involved**:
- `src/ui/hooks/useKeyboard.ts` — in-overlay keyboard handling, prevent default for nav keys
- `src/ui/components/Switcher.tsx` — focus trapping, focus ring, Esc handling
- `src/ui/components/SwitcherEntry.tsx` — hover/focus styling, selection highlight
- `src/extension/contentScript.ts` — capture keydown/keyup within overlay

**Dependencies on Phase 3**: MRU correctness, switcher open.

**Acceptance criteria**:
- `ArrowUp`/`ArrowDown` moves selection through MRU-ordered entries.
- `Tab`/`Shift+Tab` moves selection forward/backward.
- `Enter` switches to the selected tab (closes overlay, removes listeners, activates tab, updates MRU).
- `Esc` closes the switcher without activating any tab and removes listeners.
- Repeated command activation while open advances selection by one entry without creating a duplicate overlay.
- If the tab becomes hidden while the switcher is open, the overlay closes and all listeners are removed.
- Focus returns to the original webpage after the switcher closes.
- Focus ring is visible and theme-appropriate.

**Testing requirements**:
- Unit: Key mapping, event prevention, focus management, idempotent repeated activation.
- Integration: Open → navigate → Enter → cleanup → MRU update → close.
- Integration: Open → repeated command → single overlay, advanced selection.
- Accessibility: Focus trapping, ARIA labels, focus-ring contrast.

---

### Phase 5: Thumbnail Capture and Caching (Weeks 10–11)

**Scope**: `captureVisibleTab(windowId)` attempted on switcher invocation, session-scoped data-URI caching, LRU eviction, and best-effort fallbacks.

**Files/modules involved**:
- `src/extension/serviceWorker.ts` — attempt `chrome.tabs.captureVisibleTab(windowId, options)` **when the switcher is invoked**
- `src/core/storage.ts` — cache data URLs in `chrome.storage.session`, quota monitoring, LRU eviction
- `src/extension/api/tabApi.ts` — serve cached thumbnails; request fresh capture for the active tab
- `src/ui/lib/utils.ts` — thumbnail display, fallback rendering
- `src/ui/components/SwitcherEntry.tsx` — thumbnail or fallback

**Dependencies on Phase 4**: Stable switcher UI.

**Acceptance criteria**:
- On command activation when the switcher is not already open, capture is **attempted** for the active window's active tab via `chrome.tabs.captureVisibleTab(windowId, options)`; the page is not pre-classified as uncapturable.
- The capture attempt is independent of injection: a successful capture on a non-injectable page is cached for future switcher views.
- With an `activeTab` grant, capture can succeed on sensitive active pages (`chrome:` pages, extension pages, `data:` URLs).
- File URLs require the user's "Allow access to file URLs" grant; without it, capture fails and the fallback applies.
- The captured data URL is cached in `chrome.storage.session` and, when the overlay is available, displayed for the active tab.
- Previously cached thumbnails from the same browser session are reused for other tabs (may be stale).
- No capture is attempted on `chrome.tabs.onActivated`.
- Repeated activation while the overlay is open does not recapture; the cached thumbnail is reused and never contains the overlay UI.
- Fallback is used only when capture actually fails/returns empty or no valid cached thumbnail exists; order is thumbnail → favicon + title → title only → placeholder.
- Favicon and title are treated as best-effort; missing/failed assets move to the next fallback.
- The session cache is empty after a simulated browser restart/reload.
- Cache stays within the session quota; LRU eviction works.
- Thumbnails are removed from the DOM when the switcher closes.

**Testing requirements**:
- Unit: Session cache get/set, LRU eviction, quota threshold, fallback order.
- Integration: Capture attempt on invocation; success on a sensitive active page with mocked `activeTab`; fallback on actual failure.
- Chrome runtime: Capture on normal and permitted sensitive pages; fallback on failure; confirm cache does not survive restart.

---

### Phase 6: Themes and Visual Customization (Weeks 12–14)

**Scope**: Five theme definitions, CSS variable application, theme persistence, reduce-motion toggle.

**Files/modules involved**:
- `src/ui/themes/baseTheme.ts` — base types, default theme
- `src/ui/themes/aeroGlassTheme.ts`, `windowsFluentTheme.ts`, `macosFrostTheme.ts`, `midnightTheme.ts`, `minimalTheme.ts`
- `src/ui/themes/themeContext.ts` — theme provider, CSS variable application
- `src/ui/components/SwitcherEntry.tsx` — theme-aware selection styling

**Dependencies on Phases 1–5**: Core functionality proven first.

**Acceptance criteria**:
- All five themes are selectable in settings.
- Switcher appearance changes immediately when the theme is switched.
- Each theme has a distinct visual identity.
- Reduce-motion toggle disables Framer Motion animations.
- Theme persistence survives reload (loaded from `chrome.storage.local`).

**Testing requirements**:
- Unit: Theme shape, CSS variable application, persistence.
- Visual: Each theme's distinct styling.
- Performance: Frame rates with reduce-motion on/off.

---

### Phase 7: Polish and Store Preparation (Weeks 15–16)

**Scope**: Final refinements, build validation, store listing, packaging.

**Files/modules involved**:
- All source files
- `README.md` or documentation
- Store listing screenshots and description
- Privacy policy

**Dependencies on Phases 1–6**: All core functionality complete and tested.

**Acceptance criteria**:
- `npm run build` passes (TypeScript, ESLint, Tailwind).
- The build emits fixed, manifest-referenced filenames: `dist/serviceWorker.js`, `dist/contentScript.js`, and `dist/options.html`.
- The content script is a self-contained classic/IIFE bundle at the exact `executeScript` path; CSS is applied in the shadow root (or via the documented `insertCSS` path); only page-fetched assets are in `web_accessible_resources`.
- All unit and integration tests pass.
- Extension installs and runs in Chrome without errors.
- Shortcut activation, idempotent overlay reuse, overlay injection, tab selection, cleanup, MRU correctness, keyboard navigation, thumbnail capture, and theme switching all work end-to-end.
- Repeated invocation creates exactly one overlay and one listener set.
- Cleanup works on Esc, selection, cancel, and tab navigation/reload; no stale UI or listeners remain.
- Restricted-page injection failure works (no overlay, no crash) without incorrectly classifying every protected page as a capture failure.
- Store listing materials are ready.
- No CSP or security warnings.

**Testing requirements**:
- Full test suite.
- Chrome runtime manual testing of all features, including repeated invocation and cleanup.
- Build artifact verification: fixed filenames, self-contained content script, CSS delivery, manifest path validity.
- Manual store review checklist.

---

## Conclusion

This architecture plan provides a foundation for building a Windows-style browser tab switcher extension. The design is modular, theme-aware, and respects the limitations of the Chrome Extension APIs.

Key technical decisions:

1. **Manifest V3 with service worker** — store compliance and modern best practices.
2. **Options page only, no popup** — the extension icon always opens settings via `chrome.action.onClicked` + `chrome.runtime.openOptionsPage()`.
3. **Chrome-owned shortcuts** — the command is declared in the manifest; assignment is managed by Chrome (`chrome://extensions/shortcuts`); the extension only reads it via `chrome.commands.getAll()`.
4. **On-demand, idempotent overlay injection** — `chrome.scripting.executeScript` injects the switcher into the active tab, requiring `scripting` + `activeTab` (temporary grant from command activation) plus `tabs` for metadata and `storage` for persistence. A singleton bootstrap guarantees one overlay root and one listener set; cleanup runs before tab activation and on navigation/reload.
5. **Capture attempt on switcher invocation** — `chrome.tabs.captureVisibleTab(windowId, options)` captures only the active tab of a window. With `activeTab`, sensitive active pages (including `chrome:` pages, extension pages, and `data:` URLs) may be captured; file URLs require file access. Fallbacks are used only on actual capture failure or missing cached data.
6. **Session-scoped thumbnail cache** — thumbnails are keyed by session-only tab IDs and therefore live in `chrome.storage.session`; they are cleared on browser restart/reload/disable/update and are never matched across sessions.
7. **Global MRU with session-start reconstruction** — exact restoration across restarts is not possible; MRU is rebuilt from live tabs and maintained through events.
8. **Explicit content-script build contract** — a dedicated Vite entry emits a fixed `dist/contentScript.js` self-contained classic bundle, with CSS handled inside the shadow root (or via a documented `insertCSS` alternative) and only page-fetched assets exposed through `web_accessible_resources`.

Major trade-offs:

- **Single-press shortcut only**: `chrome.commands.onCommand` is a command-activation event; it exposes neither key release nor a continuous key stream, so hold-to-switch is not possible.
- **Thumbnail staleness**: Captured thumbnails are static; inactive tabs have no live preview.
- **No thumbnails across restarts**: the session cache is intentionally discarded when the browser session ends.
- **Restricted pages**: no overlay injection on `chrome://`, `about:`, or the Chrome Web Store; graceful failure only. Screenshot capture is a separate pipeline and may still succeed on some of those pages with `activeTab`.
- **No `Ctrl+Tab` override**: Platform limitation.
- **MRU across windows**: Global MRU may show tabs from windows the user does not expect.

**Unresolved technical questions** (to be answered during implementation):

1. How many thumbnails can realistically be cached before the `chrome.storage.session` quota is impacted?
2. What is the best fallback when `captureVisibleTab` fails for reasons other than page type (for example, a minimized window or a canvas-heavy page)?
3. How does the extension behave with many hundreds of open tabs (performance)?
4. What is the optimal keyboard navigation timing for switcher selection?
5. How frequently should repeated command activation advance selection before refreshing captured data?

**Confirmation**: No existing source files were modified (the repository was empty). No dependencies were installed. This is an architecture-only task.

---
