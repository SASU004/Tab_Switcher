import { getBrowser } from '@/core/browserAdapter';
import {
  reconstructMruFromLiveTabs,
  registerTabTracking,
  validatePersistedMru,
} from '@/core/tabManager';
import { SWITCHER_COMMAND } from '@/types/extension';

const browser = getBrowser();

function reportFailure(error: unknown): void {
  console.error('[tab-switcher] MRU persistence failed', error);
}

// Listeners are registered synchronously so Chrome can wake the suspended
// service worker for tab/window events.
registerTabTracking(browser);

// Re-validate the persisted order on every worker start; storage is the source
// of truth across MV3 suspension.
validatePersistedMru().catch(reportFailure);

browser.runtime.onStartup.addListener(() => {
  reconstructMruFromLiveTabs().catch(reportFailure);
});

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

  // Later phases resolve the active tab, capture, and inject the overlay here.
  console.info('[tab-switcher] switcher command received; overlay injection is not implemented yet.');
});
