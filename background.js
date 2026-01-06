// background.js
// Service worker for the extension
// We’ll use this later for API calls, caching, or logic

chrome.runtime.onInstalled.addListener(() => {
  console.log("Bad Comment Detector installed.");
});
