// src/background/service-worker.ts

const SIDE_PANEL_PATH = "src/sidepanel/index.html";

/**
 * Opens the Socratic Coach UI.
 * - Tries to use chrome.sidePanel when available.
 * - If anything fails, falls back to opening a normal tab with the UI.
 */
async function openCoachPanel(tab?: chrome.tabs.Tab, preferSidePanel = true) {
  const url = chrome.runtime.getURL(SIDE_PANEL_PATH);

  try {
    // Prefer native side panel if available (Chrome 114+)
    if (preferSidePanel && chrome.sidePanel && chrome.sidePanel.open) {
      // Optionally bind the side panel to the current tab
      if (tab?.id != null && chrome.sidePanel.setOptions) {
        await chrome.sidePanel.setOptions({
          tabId: tab.id,
          path: SIDE_PANEL_PATH,
          enabled: true
        });
      }

      const openOptions: chrome.sidePanel.OpenOptions | null =
        tab?.id != null
          ? { tabId: tab.id, ...(tab.windowId != null ? { windowId: tab.windowId } : {}) }
          : tab?.windowId != null
            ? { windowId: tab.windowId }
            : null;

      if (openOptions) {
        await chrome.sidePanel.open(openOptions);
        return;
      }

      console.warn("[SocraticCoach] No tab/window provided for side panel, using tab fallback");
      await chrome.tabs.create({ url });
      return;
    }

    console.warn("[SocraticCoach] chrome.sidePanel not available, using tab fallback");
    await chrome.tabs.create({ url });
  } catch (err) {
    console.error("[SocraticCoach] Failed to open side panel, fallback to tab", err);
    await chrome.tabs.create({ url });
  }
}

// Runs when extension is installed or updated
chrome.runtime.onInstalled.addListener(() => {
  // Context menu for selected text
  chrome.contextMenus.create({
    id: "socratic-solve",
    title: "Solve with Socratic Coach",
    contexts: ["selection"]
  });

  // If supported, make clicking the extension icon open side panel automatically
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }

  console.log("[SocraticCoach] onInstalled: context menu and side panel behavior set");
});

// Click on the extension icon (in the toolbar / puzzle menu)
chrome.action.onClicked.addListener(async (tab) => {
  console.log("[SocraticCoach] action clicked");
  await openCoachPanel(tab);
});

// Click on the context menu entry
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === "socratic-solve") {
      const selectionText = info.selectionText?.trim() ?? "";
      console.log("[SocraticCoach] context menu clicked, selection:", selectionText);

      const setPendingPromise =
        selectionText.length > 0
          ? chrome.storage.local.set({ pending_problem: selectionText })
          : Promise.resolve();

      // Call side panel open immediately to keep user gesture valid
      await openCoachPanel(tab);
      await setPendingPromise;
      return;
    }

    await openCoachPanel(tab);
  } catch (err) {
    console.error("[SocraticCoach] Error handling context menu click", err);
  }
});

// Keyboard shortcut command (manifest commands.open-socratic-coach)
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "open-socratic-coach") return;

  try {
    const [activeTab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    });

    console.log("[SocraticCoach] command open-socratic-coach invoked");
    // Keyboard shortcuts may not count as user gestures; prefer tab fallback to avoid errors
    await openCoachPanel(activeTab, false);
  } catch (err) {
    console.error("[SocraticCoach] Error handling command", err);
  }
});
