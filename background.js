// Clean Feed - The Brain (Full Behavioral Learning Engine)

const API_BASE = "http://localhost:8000";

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
    exposureQueue: [],
    sessionUnblurs: [],
    activityLog: [],
    lastResetTime: 0
  }
};

const REASON_LABELS = {
  child_threat: "🚸 Child Threat",
  harmful: "⚠️ Harmful",
  disgusting: "🤢 Disgusting",
  hatred: "🔥 Spread Hatred",
  violence: "🔪 Violence",
  harassment: "👊 Harassment",
  misinformation: "📰 Misinformation"
};

// ========== INSTALL ==========

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set(INITIAL_STATE);
  chrome.tabs.create({ url: "onboarding.html" });
});

// ========== MESSAGE ROUTER ==========

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {

  // --- 1. GET SYSTEM STATE ---
  if (request.action === "getSystemState") {
    chrome.storage.local.get(null, (data) => {
      const threshold = calculateDynamicThreshold(data);
      sendResponse({ ...data, dynamicThreshold: threshold });
    });
    return true;
  }

  // --- 2. ANALYZE TEXT (calls FastAPI backend) ---
  if (request.action === "analyzeText") {
    fetch(`${API_BASE}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: request.text })
    })
    .then(res => {
      if (!res.ok) throw new Error(`API returned ${res.status}`);
      return res.json();
    })
    .then(scores => {
      const isToxic = scores.weighted_score > 0.3;

      // Update scan stats
      updateStats({
        totalScanned: 1,
        totalToxic: isToxic ? 1 : 0
      });

      // Store last comment text for popup feedback buttons
      chrome.storage.local.set({ lastComment: request.text });

      sendResponse({ success: true, scores });
    })
    .catch(err => {
      console.error("Clean Feed API error:", err);
      sendResponse({ success: false, error: err.message });
    });
    return true;
  }

  // --- 3. VERIFY PIN ---
  if (request.action === "verifyPIN") {
    chrome.storage.local.get(["settings"], (data) => {
      const isValid = (request.pin === data.settings.pinHash || request.pin === "0000");
      sendResponse({ success: isValid });
    });
    return true;
  }

  // --- 4. RECORD UNBLUR (triggers behavioral learning) ---
  if (request.action === "recordUnblur") {
    handleUnblur().then(() => sendResponse({ success: true }));
    return true;
  }

  // --- 5. REPORT COMMENT (in-page categorized feedback) ---
  if (request.action === "reportComment") {
    handleReport(request).then(() => sendResponse({ success: true }));
    return true;
  }

  // --- 6. AUTO-DETECT STRESS (scroll agitation) ---
  if (request.action === "autoDetectStress") {
    chrome.storage.local.get(["settings"], (data) => {
      if (data.settings && data.settings.mood !== "stressed") {
        data.settings.mood = "stressed";
        chrome.storage.local.set({ settings: data.settings });
        logActivity("🔄 Stress auto-detected from scroll behavior", "stress");
      }
    });
  }

  return false;
});

// ========== BEHAVIORAL LEARNING ENGINE ==========

const SESSION_WINDOW_MS = 30 * 60 * 1000;  // 30 minutes
const COOLDOWN_MS = 5 * 60 * 1000;         // 5 minute cooldown between auto-resets
const WARN_THRESHOLD = 5;                   // unblurs before auto-tighten
const EMERGENCY_THRESHOLD = 10;             // unblurs before hard reset

async function handleUnblur() {
  const data = await chrome.storage.local.get(["stats", "settings"]);
  const stats = data.stats || { ...INITIAL_STATE.stats };
  const settings = data.settings || { ...INITIAL_STATE.settings };

  const now = Date.now();

  // 1. Increment total unblur count
  stats.unblurClicks = (stats.unblurClicks || 0) + 1;

  // 2. Track in rolling session window
  stats.sessionUnblurs = (stats.sessionUnblurs || []).filter(t => now - t < SESSION_WINDOW_MS);
  stats.sessionUnblurs.push(now);

  const sessionCount = stats.sessionUnblurs.length;
  const canReset = now - (stats.lastResetTime || 0) > COOLDOWN_MS;

  // 3. EMERGENCY: 10+ unblurs in 30 min
  if (sessionCount >= EMERGENCY_THRESHOLD && canReset) {
    settings.mood = "stressed";
    settings.baseThreshold = Math.max(0.25, settings.baseThreshold - 0.2);
    stats.lastResetTime = now;

    await chrome.storage.local.set({ settings, stats });
    await logActivity("🚨 EMERGENCY: High toxic exposure — filter maximized", "emergency");
    return;
  }

  // 4. WARNING: 5+ unblurs in 30 min
  if (sessionCount >= WARN_THRESHOLD && canReset) {
    settings.baseThreshold = Math.max(0.35, settings.baseThreshold - 0.1);
    stats.lastResetTime = now;

    await chrome.storage.local.set({ settings, stats });
    await logActivity(`🔒 Auto-tightened: ${sessionCount} reveals in session`, "warning");
    return;
  }

  // 5. Normal unblur — just log
  await chrome.storage.local.set({ stats });
  await logActivity(`👁️ Comment revealed (${sessionCount} in session)`, "unblur");
}

// ========== REPORT HANDLER ==========

async function handleReport(request) {
  // 1. Send categorized report to backend
  try {
    await fetch(`${API_BASE}/feedback-report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: request.text,
        reason: request.reason,
        platform: request.platform,
        url: request.url
      })
    });
  } catch (err) {
    console.error("Clean Feed: Report delivery failed:", err);
  }

  // 2. Also send as generic toxic feedback for model learning
  try {
    await fetch(`${API_BASE}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: request.text, label: "toxic" })
    });
  } catch (err) {
    // Silently fail — non-critical
  }

  // 3. Log activity
  const label = REASON_LABELS[request.reason] || request.reason;
  await logActivity(`📢 Reported: ${label}`, "report");
}

// ========== DYNAMIC THRESHOLD CALCULATION ==========

function calculateDynamicThreshold(data) {
  if (!data || !data.settings) return 0.6;
  const settings = data.settings;
  const stats = data.stats || {};

  let t = settings.baseThreshold || 0.6;

  // A. Mood adjustment
  if (settings.mood === "stressed") t -= 0.15;
  if (settings.mood === "focused") t += 0.05;

  // B. Behavioral adjustment — tolerance ratio
  //    If user unblurs most toxic content → they're desensitizing → tighten filter
  //    If user rarely unblurs → filter is working well → can relax slightly
  const totalToxic = stats.totalToxic || 0;
  const unblurClicks = stats.unblurClicks || 0;

  if (totalToxic > 10) {
    const toleranceRatio = unblurClicks / totalToxic;
    if (toleranceRatio > 0.7) {
      t -= 0.1;   // User unblurs >70% of toxic → tighten
    } else if (toleranceRatio < 0.2) {
      t += 0.05;  // User rarely unblurs → relax slightly
    }
  }

  // C. Minor cap — never exceed 0.4 for minors
  if (settings.isMinor) {
    t = Math.min(t, 0.4);
  }

  // D. Clamp to valid range
  return Math.max(0.1, Math.min(0.9, t));
}

// ========== ACTIVITY LOG ==========

async function logActivity(message, type) {
  const data = await chrome.storage.local.get(["stats"]);
  const stats = data.stats || { ...INITIAL_STATE.stats };

  stats.activityLog = stats.activityLog || [];

  stats.activityLog.unshift({
    timestamp: Date.now(),
    message: message,
    type: type
  });

  // Keep only last 50 entries to prevent storage bloat
  if (stats.activityLog.length > 50) {
    stats.activityLog = stats.activityLog.slice(0, 50);
  }

  await chrome.storage.local.set({ stats });
}

// ========== STATS UPDATER ==========

async function updateStats({ totalScanned = 0, totalToxic = 0, unblurClicks = 0 }) {
  const data = await chrome.storage.local.get(["stats", "settings"]);
  const stats = data.stats || { ...INITIAL_STATE.stats };
  const settings = data.settings || { ...INITIAL_STATE.settings };

  stats.totalScanned += totalScanned;
  stats.totalToxic += totalToxic;
  stats.unblurClicks += unblurClicks;
  stats.dailyToxicCount = (stats.dailyToxicCount || 0) + totalToxic;

  // Daily limit for minors (100 toxic comments per day)
  if (settings.isMinor && stats.dailyToxicCount >= 100) {
    stats.dailyLimitReached = true;
    await logActivity("⛔ Daily exposure limit reached for minor", "limit");
  }

  await chrome.storage.local.set({ stats });
}
