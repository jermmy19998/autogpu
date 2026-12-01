// Recover read-only connections on tabs opened before the extension was loaded.
(() => {
  async function request(tabId, msg) {
    try {
      await chrome.tabs.sendMessage(tabId, { type: 'ping' });
    } catch {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['rules.js', 'adapter.js', 'content.js'] });
    }
    // Never retry start or other operations that can have side effects.
    return chrome.tabs.sendMessage(tabId, msg);
  }
  globalThis.AutoGPUPage = { request };
})();
