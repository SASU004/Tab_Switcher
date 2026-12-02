import { getBrowser } from '@/core/browserAdapter';
import { onSwitcherMessage } from '@/core/messaging';
import {
  reconstructMruFromLiveTabs,
  registerTabTracking,
  validatePersistedMru,
} from '@/core/tabManager';
import { registerThumbnailInvalidation } from '@/extension/api/tabApi';
import { createSwitcherService } from '@/extension/switcherService';
import { SWITCHER_COMMAND } from '@/types/extension';

const browser = getBrowser();
const switcherService = createSwitcherService(browser);

function reportFailure(error: unknown): void {
  console.error('[tab-switcher] service worker operation failed', error);
}

// Listeners are registered synchronously so Chrome can wake the suspended
// service worker for tab/window events.
registerTabTracking(browser);
registerThumbnailInvalidation(browser);

// Overlay session bookkeeping and message routing.
onSwitcherMessage((message, sender) => switcherService.handleMessage(message, sender));
browser.tabs.onActivated.addListener((info) => {
  switcherService.handleTabActivated(info.tabId);
});
browser.tabs.onRemoved.addListener((tabId) => {
  switcherService.handleTabRemoved(tabId);
});
browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  switcherService.handleTabUpdated(tabId, changeInfo);
});

// Re-validate the persisted order on every worker start; storage is the source
// of truth across MV3 suspension.
validatePersistedMru().catch(reportFailure);

browser.runtime.onStartup.addListener(() => {
  reconstructMruFromLiveTabs().catch(reportFailure);
});

/** The extension icon always opens settings; there is no popup. */
browser.action.onClicked.addListener(() => {
  void browser.runtime.openOptionsPage().catch(reportFailure);
});

/** First install opens the options page so onboarding can run. */
browser.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    void browser.runtime.openOptionsPage().catch(reportFailure);
  }
});

browser.commands.onCommand.addListener((command) => {
  if (command !== SWITCHER_COMMAND) {
    return;
  }

  // Capture, injection, reuse, and data delivery are handled by the service
  // so cleanup stays consistent across MV3 suspension.
  void switcherService.handleCommand().catch(reportFailure);
});
