# Brave Tab Switcher

A Windows 11-style, most-recently-used (MRU) tab switcher for Brave and other
Chromium browsers. It is designed to feel like the Windows **Alt+Tab** screen —
except the cards are your Brave tabs and the order follows what you used most
recently, not left-to-right browser order.

No frameworks, no build step, no network requests. Plain JavaScript, HTML, CSS,
and Manifest V3.

---

## What it does

- Tracks tab activation and keeps a per-window MRU list.
- Opens a centered, Windows 11-style switcher with a frosted glass panel and a
  responsive grid of large tab cards. The panel width, column count, and card size
  adapt to the number of tabs.
- Normal pages use the in-page overlay from this extension, so it is always
  visible and the page behind it blurs. Protected pages use the same renderer in
  a focused standalone window.
- Every card is a miniature window: a title bar with the site favicon and page
  title sits on top of a 16:10 preview.
- Starts on the most recently used *other* tab, so a quick switch is one gesture.
- Repeatedly cycles through tabs while the modifier is held.
- Activates the selected tab when the modifier is released on ordinary pages.
  Protected pages use sticky `Enter` confirmation because Brave does not deliver
  the keyup to an extension.
- Uses the standalone window on pages where content scripts are not allowed
  (Brave's new-tab page, `brave://` pages, the Web Store, the PDF viewer), and can
  be set to use it everywhere from the options page.
- Survives service-worker restarts and reconciles itself with the real tab list.

---

## Features

| Feature | Behaviour |
| --- | --- |
| MRU ordering | Active tab is always first; the switcher starts on the previous tab |
| Per-window history | Each Brave window has its own independent MRU list |
| Hold-to-switch | Hold `Alt`, tap `Q` to open/advance, release `Alt` to switch |
| Quick tap | `Alt+Q` and release immediately switches to the previous tab |
| Cycling | `Q`, `→` / `↓` move forward; `←` / `↑` move backward |
| Sticky mode | Toolbar icon opens the switcher; `Tab` / `Shift+Tab`, `Enter`, `Esc` |
| Tab thumbnails | Captured when a tab is active, downscaled, cached by tab and URL, and shown on every card |
| Consistent layout | Same renderer in-page and in the standalone window; panel scales with tab count |
| Shortcut fallback | An in-page listener keeps a hotkey working when the global command is unassigned |
| Custom hotkey | Options page records an extra in-page chord (`Alt+\``, `Ctrl+Shift+Q`, …) |
| Backup command | A second browser command (`Ctrl+Shift+Space`) is suggested at install |
| Pinned tabs | Shown with a pin badge and fully selectable |
| Missing favicons | Gradient letter avatar fallback |
| Missing thumbnails | Site favicon on a large tile, with a gradient letter fallback; the switcher remains fully usable |
| Duplicate titles | Tabs are keyed by tab ID; the full title is available on hover |
| Closed tabs | Removed from history immediately |
| Stale tab IDs | Rebuilt against the live tab list; activation is validated |
| Protected pages | Centered standalone window with the same UI |
| Service-worker restart | MRU and session thumbnails are persisted in `chrome.storage.session`; URL-keyed previews are persisted in `chrome.storage.local` |
| Accessibility | Dialog semantics, ARIA selection state, reduced-motion support |
| Visuals | Catppuccin Mocha theme, frosted glass panel, pre-blurred page backdrop, responsive card grid, miniature-window cards with a title bar on top, mauve ring on the selected card, smooth open/close |

---

## Installation in Brave

1. Keep this folder somewhere permanent (for example `D:\brave_tab_switcher`).
2. Open Brave and go to `brave://extensions`.
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. The extension appears as **Brave Tab Switcher**. Pin it from the puzzle-piece
   menu so the toolbar button is easy to reach.
6. Open `brave://extensions/shortcuts` and confirm the shortcuts. The suggested
   defaults are `Alt+Q` and `Ctrl+Shift+Space`.
7. Tabs that were already open when you installed or reloaded the extension get
   the in-page listener injected automatically. A reload is still the surest
   way to guarantee it on a specific tab.

> Optional: on the extension's Details page, enable **Allow access to file URLs**
> if you want the overlay on local `file://` pages.

---

## Shortcuts: what is possible, and what is not

This is the part that matters if a key press seems to do nothing.

### The hard platform limits

- **`Ctrl+Tab` and `Ctrl+Shift+Tab` cannot be bound by an extension.** Brave
  consumes them to move between tabs before the page or the Commands API sees
  them. `preventDefault()` cannot stop it.
- **`Alt+Tab` cannot be bound.** Windows switches applications before Brave sees
  the key.
- **`Alt+Space` cannot be bound.** Windows opens the active window's system menu.
  It is not delivered to Brave, which is why pressing it did nothing.
- `Ctrl+W`, `Ctrl+T`, `Ctrl+N`, `Ctrl+L`, `F5`, and similar browser commands are
  also reserved.

These are browser/OS restrictions, not bugs in this extension. The only way to
intercept `Ctrl+Tab` or `Alt+Tab` is a native Windows companion with a low-level
keyboard hook, which is not included (see **Future improvements**).

### What actually works

| Shortcut | Scope | How to use |
| --- | --- | --- |
| `Alt+Q` | Browser command + in-page fallback | Default. Hold `Alt`, tap `Q`, release `Alt` |
| `Ctrl+Shift+Space` | Browser command | Backup suggested at install |
| Your own chord | In-page hotkey | Set it on the extension's **Options** page |

The options page (right-click the toolbar icon → **Options**, or
`brave://extensions` → **Details** → **Extension options**) shows whether each
browser command is actually assigned, lets you record an in-page hotkey, and
controls whether the standalone windows-style switcher is used on every tab.

### Why a separate in-page hotkey

Brave only auto-assigns a suggested command if the chord is free. If another
extension or the OS already owns `Alt+Q`, the command is left blank. The in-page
listener bypasses that: it sees the key on ordinary web pages and opens the
switcher even when the global command is unassigned. It cannot run on
`brave://` pages or inside cross-origin iframes.

### Changing the browser shortcut

1. Go to `brave://extensions/shortcuts`.
2. Find **Brave Tab Switcher**.
3. Click the edit (pencil) button next to **Open the MRU tab switcher** and press
   the combination.
4. Brave requires the combination to include **Ctrl** or **Alt**.
5. The overlay reads the configured shortcut and shows the correct modifier and
   cycle key in its hint bar.

If the field stays blank, Brave refused the chord. Pick another one, or use the
in-page hotkey from the options page.

### Setting the in-page hotkey

1. Open the extension's **Options** page.
2. Click **Record**.
3. Press the combination, for example `Alt+\`` or `Ctrl+Shift+Q`.
4. It saves immediately. Open a normal website and try it.

The recorder rejects `Tab`, `Ctrl+Tab`, `Alt+Tab`, `Alt+Space`, and the standard
browser commands, because those never reach the page.

---

## Using it

### Hold-to-switch (the Alt+Tab equivalent)

1. Hold **Alt**.
2. Tap **Q**. The overlay opens with the most recent other tab selected.
3. Tap **Q** again to move forward, or press **←** / **→**.
4. Release **Alt**. The selected tab is activated.

A very quick `Alt+Q` tap switches straight back to the previous tab.

### Sticky mode

Click the extension's toolbar icon. The overlay opens and stays open until you
choose:

- `Tab` / `Shift+Tab` or arrow keys to move
- `Enter` or a mouse click to switch
- `Esc` or a click outside the cards to cancel

This mode is also useful if you prefer not to hold a modifier.

### Overlay style

The options page has an **Always use the standalone window** toggle. It is off by
default: normal websites use the in-page overlay, so the switcher is always
visible and the page behind it blurs. Protected pages always use the standalone
window. Turn the toggle on if you want that standalone window on every tab.

Both renderers use the same cards and the same dynamic sizing. The grid adds
columns and rows as tabs are added, then shrinks the cards so the whole window
stays visible — like the Windows Alt+Tab screen, not a horizontal filmstrip.

A browser command keeps **release-to-switch** on ordinary pages: the page
listener catches the real modifier release. Protected pages cannot host that
listener, and Brave does not deliver the keyup to the extension popup either. On
`brave://extensions` the standalone window is therefore **sticky**: `Tab`,
`Shift+Tab`, or arrows move, and `Enter` or a click switches. Toolbar clicks are
sticky everywhere.

### Protected pages

Brave does not allow content scripts on `brave://` pages, the Chrome Web Store,
the PDF viewer, and a few other surfaces. On those pages the extension always
opens a focused standalone window. It uses the same cards, resizes to the tab
count, and supports `Tab`, `Shift+Tab`, arrows, `Enter`, `Esc`, and clicking.
A blurred copy of the last captured page is used as the backdrop when one is
available. Thumbnails already captured for other tabs are still shown.

Literal release-to-switch on protected pages needs a native Windows companion
with a low-level keyboard hook; an MV3 extension cannot see that keyup. See
**Future improvements**.

### Tab previews

The switcher captures a small screenshot when a tab becomes active, then shows it
on that tab's card. The capture happens shortly after the switch, so it reflects
the page you actually saw. Images are downscaled to roughly 480 px wide and
stored as JPEG.

Previews are best-effort:

- A tab that has not been active since the extension was installed has no
  thumbnail yet; its card shows the site's favicon on a large tile (or a
  coloured letter when no favicon is available).
- Chromium does not allow extensions to screenshot a background tab. activating
  a tab once lets the extension capture it; after that the preview is reused
  even if the tab id changes on the next Brave restart.
- Pages that cannot be captured (browser-internal pages, some protected surfaces,
  local files without file access) keep the favicon/letter tile.
- The capture is skipped while the switcher itself is open, so the switcher never
  appears inside its own previews.
- Session thumbnails are cleared when Brave closes; the URL-keyed previews are
  kept locally so they survive restarts. Nothing is uploaded anywhere.

---

## Architecture

```
brave_tab_switcher/
  manifest.json      Manifest V3 definition, permissions, commands, options page
  background.js      Service worker: MRU state, thumbnails, tab events, command routing
  hotkey.js          Shared shortcut parsing, matching, labels, reserved-key checks
  content.js         In-page overlay controller: shadow DOM, keyboard, focus
  ui.js              Shared UI renderer used by both contexts
  switcher.html      Fallback window host page
  switcher.js        Fallback window controller
  switcher.css       Windows 11 Alt+Tab inspired styles
  options.html       Settings page
  options.css        Settings styles
  options.js         Command status and in-page hotkey recorder
  icons/             16/32/48/128 px PNG icons
  README.md
```

### MRU state

- `background.js` owns the state: a `Map<windowId, tabId[]>`.
- `chrome.tabs.onActivated` moves the tab to the front of its window's list.
- Created, closed, detached, attached, and replaced tabs are handled explicitly.
- The active tab is moved to the front on every snapshot and startup, so the
  switcher always begins on the previous tab.
- A snapshot filters the MRU against the live tab list, appends any unknown tabs
  in tab-index order, and drops stale IDs.
- State is persisted in `chrome.storage.session` (in-memory, survives service
  worker termination) and rebuilt from the live tab list when the browser starts.
- Tab IDs are not stable across a full browser restart, so the exact historical
  order cannot be restored after quitting Brave; the extension reconstructs an
  order from the restored tabs. Within a session it is exact.

### Thumbnails

- `chrome.tabs.onActivated` schedules a capture a short moment later, once the
  page has painted. Rapid switching cancels the previous pending capture.
- `chrome.tabs.captureVisibleTab` is serialized to stay inside its quota and is
  skipped while the switcher is open. Failures are expected on protected pages
  and are ignored.
- The JPEG is downscaled with `OffscreenCanvas`/`createImageBitmap` in the service
  worker, then cached in memory and in `chrome.storage.session` under a separate
  key. The cache is trimmed by count and total size so it cannot crowd out the
  MRU record.
- Captures are invalidated on navigation, tab close, and tab replacement. A
  thumbnail is only used when its stored URL still matches the tab's URL.
- A snapshot includes thumbnails in MRU order up to a message-size budget; the
  remaining cards simply show their letter tile.

### Opening the overlay

1. The command (or toolbar click) is queued so rapid presses cannot race. On
   ordinary web pages the content script also watches for the configured
   shortcuts and forwards them to the worker, so the gesture still works when
   the global command is unassigned.
2. The worker finds the active tab and builds an MRU snapshot, including any
   cached thumbnails.
3. It pings the content script. If the script is missing (tab opened before the
   extension was installed/reloaded), it injects `hotkey.js`, `ui.js`, and
   `content.js` with `chrome.scripting.executeScript`.
4. If injection is not allowed, it opens `switcher.html` in a centered popup.
5. While the overlay is open, another command press is sent to the overlay as an
   "advance" message instead of opening a second overlay.

### Overlay internals

- The UI lives in a **closed shadow root** inside a fixed, maximum-z-index host.
- CSS is loaded once and applied as a constructed stylesheet, so page styles do
  not leak in and page CSS cannot easily override the overlay.
- Opening steals keyboard focus (restored on close) so key handling also works
  when focus started inside a text field.
- When closed, the content script only watches for the configured shortcuts and
  passively tracks modifier state. Every other key is left alone, so normal
  browser and page keyboard behaviour is untouched.
- If the global command and the in-page listener both see the same key press, the
  worker de-duplicates the two signals so a single tap never opens and advances
  at once.

### Shortcut handling

- `hotkey.js` parses Chrome's shortcut syntax (`Alt+Q`, `Ctrl+Shift+Space`,
  `Alt+Comma`, …) and the extra punctuation keys the in-page listener supports
  (`Alt+Backquote`, `Ctrl+Slash`, …).
- It reports the modifier label for the footer, the modifier keys to watch for
  release-to-switch, and whether a chord is reserved by Brave or Windows.
- The options page uses the same helper, so the recorder and the overlay cannot
  disagree about what a chord means.

### Fallback window

- `switcher.html` renders the same `ui.js` view in window mode.
- It asks the worker for a snapshot of the originating window (the window ID is
  passed in the URL), so the popup never mixes tabs from its own window.
- Committing focuses the target tab and window, then the worker closes the popup.
- The worker can adopt an orphaned popup after a service-worker restart instead
  of opening a duplicate.

### Development notes

- The extension itself has no build step: load the folder directly.
- `make-icons.js` is an optional Node utility that regenerates the PNG icons
  (`node make-icons.js`). It is not referenced by `manifest.json` and is never
  loaded by the browser. The committed icons are already generated, so running
  it is only necessary if you change the icon artwork.

---

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `tabs` | Read titles, URLs, favicons, pinned/audible state; activate tabs |
| `storage` | Persist the MRU list, session/URL-keyed thumbnail caches, display preference, and the custom in-page hotkey |
| `commands` | Register the browser shortcuts |
| `scripting` | Inject the overlay into tabs that were open before install/reload |
| `favicon` | High-quality favicons via `_favicon` in the standalone window; the in-page overlay uses same-origin page favicons |
| `<all_urls>` host access | Run the in-page overlay on normal web pages and call `captureVisibleTab` for previews |

No additional permission is required for thumbnails; `chrome.tabs.captureVisibleTab`
uses the existing `<all_urls>` host access.

The extension makes **no network requests**, collects no analytics, and stores
only tab IDs, window IDs, and locally rendered screenshots of tabs you have
viewed in browser session storage. It does not read page content.

---

## Known browser API limitations

These are platform restrictions, not unimplemented features:

1. **Native Alt+Tab cannot be captured.** Windows handles `Alt+Tab` before any
   browser or extension sees it. Brave's Commands API also cannot bind bare
   `Alt+Tab`.
2. **`Ctrl+Tab` cannot be captured.** Brave consumes `Ctrl+Tab` and
   `Ctrl+Shift+Tab` for native tab cycling before the page or the Commands API
   sees them. No MV3 extension can turn either chord into a hold-to-cycle
   gesture. A native companion with a low-level keyboard hook is the only path.
3. **`Alt+Space` cannot be captured.** Windows uses it to open the active
   window's system menu, so Brave never receives it.
4. **A global shortcut may be unavailable.** If another extension or the
   operating system already uses `Alt+Q`, Brave leaves the command unassigned.
   On ordinary web pages the in-page fallback still opens the switcher; on
   protected pages assign a different combination or use the backup command.
5. **The in-page fallback cannot see keys typed inside cross-origin iframes.**
   If focus is inside a cross-origin iframe, rely on the global shortcut or use
   the toolbar icon. Once the overlay opens it takes focus, so cycling works.
6. **Modifier release is detected through page key events.** A release that
   happens before the overlay's listener is ready can be missed. The overlay
   remains open in that case; press `Enter` or `Esc`. The common quick tap is
   covered by a recent-release check.
7. **Protected surfaces cannot host content scripts.** `brave://` pages, the Web
   Store, and the PDF viewer use the standalone window. It cannot apply a CSS
   blur to the other window, but it uses the last captured page image as a
   blurred, frosted backdrop. The in-page hotkey is unavailable there; use a
   browser command or the toolbar.
8. **Exact MRU history does not survive quitting Brave.** Tab IDs change across
   browser sessions. The per-session MRU is exact; after a restart the extension
   rebuilds from the restored tab order. Session thumbnails are cleared, but the
   URL-keyed preview cache is kept locally.
9. **Fullscreen pages can hide the in-page overlay.** While a page is in
   fullscreen mode, elements outside the fullscreen subtree are not rendered.
   Exit fullscreen to use the switcher.
10. **Strict page CSP can block remote favicons.** In that case the card shows the
    gradient letter avatar instead. Cached tab thumbnails are data URLs rendered
    by the extension; if a page policy blocks them, the letter tile is used.
11. **Thumbnails are best-effort.** Only tabs that have been active long enough
    to paint since installation have a preview; protected pages cannot be
    captured; a preview can briefly be stale right after a navigation. The cache
    is bounded and cleared when Brave closes.
12. **Incognito requires explicit opt-in.** Enable the extension for incognito in
    its Details page if desired; incognito windows keep their own MRU and
    separate thumbnails.

---

## Manual test checklist

Use four ordinary web tabs (A, B, C, D) and one pinned tab. The default
shortcut below assumes `Alt+Q`; substitute whatever is configured.

1. **MRU basics** — visit A, B, C, D in that order. Quick-tap `Alt+Q`.
   The previously used tab (C) should activate, not the left-hand neighbour.
2. **Hold gesture** — hold `Alt`, tap `Q`: the switcher appears with C selected.
   Tap `Q` again: B is selected. Release `Alt`: B activates. The page behind the
   overlay should be blurred.
3. **Reverse** — hold `Alt`, tap `Q`, press `←` twice, release `Alt`.
4. **Shortcut, no toolbar** — never click the extension icon. On an ordinary
   web page, press `Alt+Q`. The same centered switcher layout from
   `brave://extensions` must appear with the page blurred behind it. If the
   global command on `brave://extensions/shortcuts` is blank, it should still
   work on web pages via the in-page fallback.
5. **Backup command** — press `Ctrl+Shift+Space` on a normal page. It should
   open the same switcher. If it is unassigned, the options page will say so.
6. **Options status** — open the options page. It must show the actual assigned
   shortcuts, not just the suggested defaults. If a field says **Not assigned**,
   assign one on `brave://extensions/shortcuts`.
7. **Custom hotkey** — on the options page, record `Alt+\``. Open a normal
   website and press `Alt+\``. The switcher opens. The footer should say
   "Release Alt to switch" and show `` ` `` as the cycle key.
8. **Reserved chord** — on the options page, try to record `Ctrl+Tab` or
   `Alt+Space`. The recorder must reject it with an explanation instead of
   saving a key that can never work.
9. **Sticky mode** — click the toolbar icon. Press `Tab` and `Shift+Tab`.
   Press `Enter`; the highlighted tab activates. Reopen and press `Esc`; nothing
   changes. Reopen and click the dark backdrop; nothing changes.
10. **Mouse** — open the overlay, hover a card, click it. It activates.
11. **Pinned tab** — verify the pin badge on the card.
12. **No favicon** — open a page without a favicon; a coloured letter avatar
    appears next to the title.
13. **Thumbnails** — spend a second on each tab, then press `Alt+Q`. Each card
    shows a title bar (favicon + title) above a 16:10 screenshot. The selected
    card is larger and has a Catppuccin Mocha mauve glow. Cards without a
    capture show a large favicon tile (or a letter tile).
14. **Thumbnails not yet captured** — open a brand-new tab, then immediately
    press `Alt+Q`. The new tab has no screenshot yet; after it has painted once,
    reopening shows one. The tab has to be activated once because Chromium does
    not let extensions screenshot background tabs.
15. **Thumbnail invalidation** — on a tab with a screenshot, navigate to a
    different page. The next open shows no stale screenshot until a fresh one
    is captured.
16. **Duplicate titles** — open two tabs with the same title. Both cards remain
    distinct (different favicons/URLs), and hovering shows the full title.
17. **Closed tab** — close a tab, reopen the switcher, and confirm it is gone.
18. **New tab** — open a new tab and activate it. It should be first in MRU, so
    the switcher starts on the tab you came from.
19. **Two windows** — open two Brave windows with different tabs. The switcher
    in each window must list only that window's tabs.
20. **Protected page** — open `brave://extensions` and press the shortcut. The
    centered standalone window should be visible and resize to the tab count.
    Use `Tab` to move and `Enter` (or a click) to switch; modifier release is not
    delivered by Brave on protected pages.
21. **Rapid presses** — hold `Alt` and tap `Q` quickly 5–6 times. Only one
    overlay should exist, and it should cycle cleanly.
22. **Service-worker restart** — open `brave://extensions`, open the extension's
    service worker DevTools, and stop the worker (or wait for it to idle). Press
    the shortcut again. The switcher should still open with a sensible MRU and
    any cached thumbnails.
23. **Normal keyboard behaviour** — with the overlay closed, verify normal
    browser shortcuts (`Ctrl+Tab`, `Ctrl+L`, `Ctrl+W`), page typing, and
    `Tab` focus navigation all behave normally. Only the configured shortcuts
    are intercepted.
24. **Overlay isolation** — open the switcher on a site with strong global
    keyboard shortcuts (for example Gmail or YouTube). While the overlay is
    open, typing should not trigger the site's shortcuts.

---

## Troubleshooting

- **I pressed `Alt+Space` and nothing happened.** `Alt+Space` opens the Windows
  system menu. Brave never receives it. Use `Alt+Q`, `Ctrl+Shift+Space`, the
  toolbar icon, or an in-page hotkey from the options page.
- **I want `Ctrl+Tab`.** Brave owns `Ctrl+Tab` and switches tabs natively before
  any extension sees the key. It cannot be rebound by an MV3 extension. Use
  `Alt+Q` / `Alt+\`` or the toolbar icon. A native companion with a low-level
  keyboard hook is the only way to capture it; see **Future improvements**.
- **The shortcut does nothing.** Open the extension's options page. It shows the
  real assigned shortcuts. If both say **Not assigned**, open
  `brave://extensions/shortcuts` and assign one. On ordinary web pages the
  in-page fallback should still open the switcher even if the global command is
  blank.
- **The shortcut works on web pages but not on `brave://`.** Content scripts
  cannot run on protected pages, so a browser command should open the focused
  standalone window there. It is sticky: use `Enter` to switch. Releasing the
  modifier cannot be detected by an MV3 extension on these pages.
- **No thumbnail for a tab.** The tab has not been active long enough to paint
  since installation, it cannot be captured (a protected page, or a local file
  without file access), the page just navigated, or the bounded cache evicted
  it. The large favicon/letter tile is intentional and harmless.
- **The overlay appears on one page but not another.** The page may be a
  protected surface or a page loaded before installation. Try reloading it. The
  worker also attempts on-demand injection.
- **The favicon is a letter instead of an icon.** The page has no favicon or its
  CSP blocks the favicon request. This is only cosmetic.
- **The standalone window stays open after releasing the modifier.** It is
  focused, so it should receive the keyup itself. If the release happened before
  the window finished loading, press `Enter` to switch or `Esc` to cancel. On
  ordinary pages, reload the tab once if the in-page listener is missed.
- **After reloading the extension, the first shortcut press seems slow.** The
  worker is starting and injecting the content script. Subsequent presses are
  fast.
- **A standalone window opens instead of the in-page overlay.** Protected pages
  always use the standalone window. On normal websites this means **Always use
  the standalone window** is enabled on the options page; turn it off for the
  blurred in-page overlay.

---

## Future improvements

- **Genuine Ctrl+Tab / Alt+Tab integration via a native Windows companion.** A
  small companion app using a low-level keyboard hook (`WH_KEYBOARD_LL`) or
  `RegisterHotKey` could capture `Ctrl+Tab`, talk to the extension through
  Native Messaging, and drive the same MRU switcher. The current worker/message
  boundary is deliberately small (open, advance, commit, cancel), so the
  companion would only need to send those actions. This is the only way to
  satisfy a literal `Ctrl+Tab` binding.
- More options: MRU scope (current window vs. all windows), card size,
  thumbnail on/off, a browser-command cycle key, and alternate Catppuccin
  flavours.
- Higher-resolution / lazy-refreshed thumbnails, and a manual "refresh previews"
  action.
- Search/filter within the switcher for users with very many tabs.
- Better session restoration by correlating restored tabs with `chrome.sessions`.
- Firefox port (the same content-script overlay design works with small API
  shims).

---

## Privacy

Everything is local. The extension reads tab metadata only to render the
switcher, stores the per-window MRU in browser session storage, keeps small
screenshots of tabs you have viewed in session storage, also caches previews by
page URL in local browser storage so they survive restarts, and never transmits
data anywhere.
