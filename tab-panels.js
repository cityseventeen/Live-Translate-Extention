// Registering a contextual entry makes Chrome's "Open side panel" command
// available. Chrome tracks its actual visibility separately for each tab.
function enableTabPanel(tabId) {
  if (!Number.isInteger(tabId) || tabId < 0) return;
  return chrome.sidePanel.setOptions({ tabId, path: 'panel.html', enabled: true });
}

function closeTabPanel(tabId) {
  // A tab can disappear or navigate before its entry has been registered.
  return chrome.sidePanel.close({ tabId }).catch(() => {});
}

export function initTabPanels() {
  const closingByWindow = new Map();
  function clearClosing({ tabId, windowId }) {
    if (closingByWindow.get(windowId) === tabId) closingByWindow.delete(windowId);
  }
  if (chrome.sidePanel.close) {
    // Switching to another open panel can cancel Chrome's closing animation.
    // Finish the close on the now-inactive tab so it stays closed on return.
    chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
      const closing = closingByWindow.get(windowId);
      if (closing == null || closing === tabId) return;
      closingByWindow.delete(windowId);
      return closeTabPanel(closing);
    });
    chrome.sidePanel.onOpened.addListener(clearClosing);
    chrome.sidePanel.onClosed?.addListener(clearClosing);
    chrome.windows.onRemoved.addListener(windowId => closingByWindow.delete(windowId));
  }

  async function registerExistingTabs() {
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs.map(tab => enableTabPanel(tab.id)));
  }
  chrome.runtime.onInstalled.addListener(registerExistingTabs);
  chrome.runtime.onStartup.addListener(registerExistingTabs);
  chrome.tabs.onCreated.addListener(tab => enableTabPanel(tab.id));
  chrome.tabs.onReplaced.addListener(addedTabId => enableTabPanel(addedTabId));
  chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
    // URL changes include same-document navigation (e.g. the next YouTube
    // video). Without access to the URL, treat a new load as a new visit.
    if (!change.url && !(change.status === 'loading' && !tab.url)) return;
    if (chrome.sidePanel.close) {
      if (tab.active) closingByWindow.set(tab.windowId, tabId);
      await closeTabPanel(tabId);
    } else {
      // Chrome 140: removing the contextual entry clears its open state.
      await chrome.sidePanel.setOptions({ tabId, enabled: false });
      await enableTabPanel(tabId);
    }
  });

  return function openTabPanel({ id: tabId, windowId }) {
    clearClosing({ tabId, windowId });
    // A newly created tab may still be registering. Queue registration first
    // and call open in the same turn, while the menu's user gesture is valid.
    return Promise.all([enableTabPanel(tabId), chrome.sidePanel.open({ tabId })]);
  };
}
