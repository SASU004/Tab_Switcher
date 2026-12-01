import { getBrowser } from '@/core/browserAdapter';
import { SWITCHER_COMMAND } from '@/types/extension';

const browser = getBrowser();

/** The extension icon always opens settings; there is no popup. */
browser.action.onClicked.addListener(() => {
  void browser.runtime.openOptionsPage();
});

/** First install opens the options page so onboarding can run. */
browser.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    void browser.runtime.openOptionsPage();
  }
});

browser.commands.onCommand.addListener((command) => {
  if (command !== SWITCHER_COMMAND) {
    return;
  }

  // Phase 2 adds active-tab resolution, capture, and overlay injection here.
  console.info('[tab-switcher] switcher command received; overlay injection lands in Phase 2.');
});
