/*
 * Brave Tab Switcher - options page controller.
 *
 * Shows the real state of the browser commands and records an additional
 * in-page hotkey. The recorder rejects combinations that Brave or Windows
 * consume before an extension can see them.
 */
(function () {
  'use strict';

  const HOTKEY = globalThis.TabSwitcherHotkey;
  const STORAGE_KEY = HOTKEY ? HOTKEY.STORAGE_KEY : 'tabSwitcher.customHotkey';
  const FORCE_WINDOW_KEY = 'tabSwitcher.forceWindow';
  const FORCE_WINDOW_MIGRATED_KEY = 'tabSwitcher.forceWindow.migrated.v2';
  const COMMAND_PRIMARY = 'open-tab-switcher';
  const COMMAND_BACKUP = 'open-tab-switcher-backup';
  const SHORTCUTS_URL = 'brave://extensions/shortcuts';

  const primaryEl = document.getElementById('primary-shortcut');
  const backupEl = document.getElementById('backup-shortcut');
  const commandNote = document.getElementById('command-note');
  const hotkeyEl = document.getElementById('hotkey-value');
  const recordBtn = document.getElementById('record');
  const clearBtn = document.getElementById('clear');
  const copyBtn = document.getElementById('copy-url');
  const testBtn = document.getElementById('test');
  const testResult = document.getElementById('test-result');
  const recordHint = document.getElementById('record-hint');
  const versionEl = document.getElementById('version');
  const forceWindowEl = document.getElementById('force-window');

  let recording = false;
  let customShortcut = '';

  function setKbd(element, value, emptyLabel) {
    element.textContent = value || emptyLabel;
    element.classList.toggle('is-empty', !value);
    element.classList.toggle('is-ok', Boolean(value));
  }

  function showRecordHint(text, isError) {
    recordHint.textContent = text;
    recordHint.classList.toggle('is-error', Boolean(isError));
    recordHint.classList.remove('is-ok');
  }

  async function refreshCommands() {
    try {
      const commands = await chrome.commands.getAll();
      const primary = commands.find(function (item) {
        return item.name === COMMAND_PRIMARY;
      });
      const backup = commands.find(function (item) {
        return item.name === COMMAND_BACKUP;
      });

      setKbd(primaryEl, primary && primary.shortcut, 'Not assigned');
      setKbd(backupEl, backup && backup.shortcut, 'Not assigned');

      const assigned = Boolean((primary && primary.shortcut) || (backup && backup.shortcut));
      commandNote.classList.toggle('is-error', !assigned);
      commandNote.classList.toggle('is-ok', assigned);
      commandNote.textContent = assigned
        ? 'Assigned. The browser shortcut works on every page, including brave:// pages.'
        : 'Neither browser shortcut is assigned. Assign one below, or use the in-page hotkey on normal websites.';
    } catch (error) {
      setKbd(primaryEl, '', 'Unavailable');
      setKbd(backupEl, '', 'Unavailable');
      commandNote.classList.add('is-error');
      commandNote.textContent = 'Could not read the browser shortcuts: ' + String(error);
    }
  }

  function renderHotkey() {
    hotkeyEl.textContent = customShortcut || 'Not set';
    hotkeyEl.classList.toggle('is-empty', !customShortcut);
    hotkeyEl.classList.toggle('is-ok', Boolean(customShortcut));
  }

  async function refreshDisplayPref() {
    try {
      const data = await chrome.storage.local.get([
        FORCE_WINDOW_KEY,
        FORCE_WINDOW_MIGRATED_KEY
      ]);
      const hasPref = Object.prototype.hasOwnProperty.call(data || {}, FORCE_WINDOW_KEY);
      forceWindowEl.checked = Boolean(data && data[FORCE_WINDOW_MIGRATED_KEY] && hasPref)
        ? Boolean(data[FORCE_WINDOW_KEY])
        : false;
    } catch (error) {
      forceWindowEl.checked = false;
    }
  }

  forceWindowEl.addEventListener('change', async function () {
    const payload = {};
    payload[FORCE_WINDOW_KEY] = forceWindowEl.checked;
    payload[FORCE_WINDOW_MIGRATED_KEY] = true;
    try {
      await chrome.storage.local.set(payload);
    } catch (error) {
      forceWindowEl.checked = !forceWindowEl.checked;
    }
  });

  async function refreshHotkey() {
    try {
      const data = await chrome.storage.local.get(STORAGE_KEY);
      const value = data && data[STORAGE_KEY];
      customShortcut = typeof value === 'string' ? value : '';
    } catch (error) {
      customShortcut = '';
    }
    renderHotkey();
  }

  function startRecording() {
    recording = true;
    recordBtn.textContent = 'Press keys…';
    recordBtn.classList.add('is-recording');
    showRecordHint('Listening… press the combination, or Esc to cancel.', false);
  }

  function stopRecording(message, isError) {
    recording = false;
    recordBtn.textContent = 'Record';
    recordBtn.classList.remove('is-recording');
    showRecordHint(message, isError);
  }

  async function saveHotkey(combo) {
    try {
      const payload = {};
      payload[STORAGE_KEY] = combo;
      await chrome.storage.local.set(payload);
      customShortcut = combo;
      renderHotkey();
      stopRecording(combo + ' saved. Open a normal website and try it.', false);
      recordHint.classList.add('is-ok');
    } catch (error) {
      showRecordHint('Could not save the hotkey: ' + String(error), true);
    }
  }

  function onKeyDown(event) {
    if (!recording) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    if (event.key === 'Escape') {
      stopRecording('Recording cancelled.', false);
      return;
    }

    if (!HOTKEY) {
      stopRecording('Shortcut helper did not load. Reload the extension.', true);
      return;
    }

    const combo = HOTKEY.fromEvent(event);
    if (!combo) {
      showRecordHint('Hold Ctrl, Alt, or Command and press a key.', true);
      return;
    }
    if (HOTKEY.isReserved(combo)) {
      showRecordHint(
        combo + ' is reserved by Brave or Windows. Try Alt+Q, Alt+`, or Ctrl+Shift+Q.',
        true
      );
      return;
    }
    void saveHotkey(combo);
  }

  recordBtn.addEventListener('click', function () {
    if (recording) {
      stopRecording('Recording cancelled.', false);
    } else {
      startRecording();
    }
  });

  clearBtn.addEventListener('click', async function () {
    try {
      await chrome.storage.local.remove(STORAGE_KEY);
      customShortcut = '';
      renderHotkey();
      stopRecording('In-page hotkey cleared.', false);
    } catch (error) {
      showRecordHint('Could not clear the hotkey: ' + String(error), true);
    }
  });

  copyBtn.addEventListener('click', async function () {
    try {
      await navigator.clipboard.writeText(SHORTCUTS_URL);
      copyBtn.textContent = 'Copied';
      window.setTimeout(function () {
        copyBtn.textContent = 'Copy shortcut settings URL';
      }, 1400);
    } catch (error) {
      copyBtn.textContent = 'Copy failed';
      window.setTimeout(function () {
        copyBtn.textContent = 'Copy shortcut settings URL';
      }, 1400);
    }
  });

  testBtn.addEventListener('click', async function () {
    const chord = customShortcut || 'Alt+Q';
    testBtn.disabled = true;
    testResult.textContent = 'Sending…';
    try {
      const response = await chrome.runtime.sendMessage({ type: 'ts:trigger', shortcut: chord });
      testResult.textContent =
        response && response.ok
          ? 'Trigger delivered. From this page the fallback window should appear.'
          : 'The background worker rejected the trigger.';
    } catch (error) {
      testResult.textContent = 'Trigger failed: ' + String(error);
    }
    window.setTimeout(function () {
      testBtn.disabled = false;
    }, 700);
  });

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('focus', function () {
    void refreshCommands();
  });
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== 'local') {
      return;
    }
    if (changes[STORAGE_KEY]) {
      const next = changes[STORAGE_KEY].newValue;
      customShortcut = typeof next === 'string' ? next : '';
      renderHotkey();
    }
    if (changes[FORCE_WINDOW_KEY]) {
      forceWindowEl.checked = Boolean(changes[FORCE_WINDOW_KEY].newValue);
    }
  });

  versionEl.textContent = chrome.runtime.getManifest().version;
  void refreshCommands();
  void refreshHotkey();
  void refreshDisplayPref();
})();
