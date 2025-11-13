/**
 * Background service worker for MailMind
 * Handles API key storage and message passing between components
 */

// Listen for messages from content script and popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getApiKey') {
    chrome.storage.local.get(['geminiApiKey'], (result) => {
      sendResponse({ apiKey: result.geminiApiKey || null });
    });
    return true; // Indicates we will send a response asynchronously
  }

  if (request.action === 'saveApiKey') {
    chrome.storage.local.set({ geminiApiKey: request.apiKey }, () => {
      sendResponse({ success: true });
    });
    return true;
  }

  // Removed unused summarizeEmail action handler
});

// Handle extension installation
chrome.runtime.onInstalled.addListener(() => {
  console.log('MailMind extension installed');
});

