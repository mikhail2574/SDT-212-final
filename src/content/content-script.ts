// Reserved for richer future page interaction

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "get-selection") {
    const selection = window.getSelection()?.toString() ?? "";
    sendResponse({ selection });
  }
});
