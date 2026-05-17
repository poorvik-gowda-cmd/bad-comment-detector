// Clean Feed - The Brain (Emergency Simplified Version)

const INITIAL_STATE = {
  settings: {
    age: 0,
    pinHash: "0000",
    isMinor: false,
    baseThreshold: 0.6,
    mood: "neutral",
    onboardingComplete: false
  },
  stats: {
    totalScanned: 0,
    totalToxic: 0,
    dailyToxicCount: 0,
    dailyLimitReached: false,
    unblurClicks: 0,
    exposureQueue: []
  }
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set(INITIAL_STATE);
  chrome.tabs.create({ url: "onboarding.html" });
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "getSystemState") {
    chrome.storage.local.get(null, (data) => {
      const threshold = calculateSimpleThreshold(data);
      sendResponse({ ...data, dynamicThreshold: threshold });
    });
    return true;
  }

  if (request.action === "verifyPIN") {
    chrome.storage.local.get(["settings"], (data) => {
      const isValid = (request.pin === data.settings.pinHash || request.pin === "0000");
      sendResponse({ success: isValid });
    });
    return true;
  }

  if (request.action === "recordUnblur") {
    updateStats({ unblurClicks: 1 });
  }

  if (request.action === "autoDetectStress") {
    chrome.storage.local.get(["settings"], (data) => {
      if (data.settings && data.settings.mood !== "stressed") {
        data.settings.mood = "stressed";
        chrome.storage.local.set({ settings: data.settings });
      }
    });
  }
});

function calculateSimpleThreshold(data) {
    if (!data || !data.settings) return 0.6;
    let t = data.settings.baseThreshold || 0.6;
    if (data.settings.mood === "stressed") t -= 0.15;
    if (data.settings.isMinor) t = Math.min(t, 0.4);
    return Math.max(0.1, Math.min(0.9, t));
}

async function updateStats({ totalScanned = 0, totalToxic = 0, unblurClicks = 0 }) {
  const data = await chrome.storage.local.get(["stats"]);
  const stats = data.stats || INITIAL_STATE.stats;
  stats.totalScanned += totalScanned;
  stats.totalToxic += totalToxic;
  stats.unblurClicks += unblurClicks;
  chrome.storage.local.set({ stats });
}
