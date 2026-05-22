// Clean Feed - Interaction Layer (Content Script)

let CONFIG = {
  dynamicThreshold: 0.6,
  isMinor: false,
  dailyLimitReached: false
};

let lastScrollTime = Date.now();
let lastScrollPos = window.scrollY;
let scrollAgitationPoints = 0;

/* ---------- PLATFORM DETECTION & SELECTORS ---------- */

const PLATFORM =
  location.hostname.includes("youtube") ? "youtube" :
  location.hostname.includes("reddit") ? "reddit" :
  location.hostname.includes("twitter") || location.hostname.includes("x.com") ? "twitter" :
  location.hostname.includes("instagram") ? "instagram" :
  "unknown";

const SELECTORS = {
  youtube: "#content-text",
  reddit: "div[data-testid='comment'] p",
  twitter: "article div[lang]",
  instagram: "ul div > span"
};

// Add CSS for report dropdown
const style = document.createElement('style');
style.textContent = `
.cf-report-dropdown {
  position: absolute;
  background: #0a0a0a;
  border: 2px solid #fff;
  box-shadow: 6px 6px 0px #6366f1;
  padding: 8px 0;
  z-index: 99999;
  font-family: 'Outfit', sans-serif;
  min-width: 220px;
  animation: cfSlideIn 0.2s ease;
}

.cf-report-option {
  padding: 10px 16px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 700;
  color: #e2e8f0;
  border-bottom: 1px solid #1e293b;
  transition: background 0.15s;
}

.cf-report-option:hover {
  background: #6366f1;
  color: white;
}

.cf-report-btn {
  font-size: 11px;
  color: #94a3b8;
  cursor: pointer;
  margin-left: 10px;
  transition: 0.1s;
  user-select: none;
}

.cf-report-btn:hover {
  color: #f43f5e;
}

@keyframes cfSlideIn {
  from { opacity: 0; transform: translateY(-5px); }
  to { opacity: 1; transform: translateY(0); }
}
`;
document.head.appendChild(style);

/* ---------- INITIALIZE CONFIG ---------- */

async function syncConfig() {
  const state = await chrome.runtime.sendMessage({ action: "getSystemState" });
  if (state) {
    CONFIG.dynamicThreshold = state.dynamicThreshold;
    CONFIG.isMinor = state.settings.isMinor;
    CONFIG.dailyLimitReached = state.stats.dailyLimitReached || false;
  }
}

// --- Scroll Agitation Detection ---
window.addEventListener("scroll", () => {
  const now = Date.now();
  const pos = window.scrollY;
  const speed = Math.abs(pos - lastScrollPos) / (now - lastScrollTime);
  
  if (speed > 2.5) { // Rapid scrolling
    scrollAgitationPoints++;
    if (scrollAgitationPoints > 15) {
      chrome.runtime.sendMessage({ action: "autoDetectStress" });
      scrollAgitationPoints = 0;
    }
  } else {
    scrollAgitationPoints = Math.max(0, scrollAgitationPoints - 0.1);
  }

  lastScrollTime = now;
  lastScrollPos = pos;
});

/* ---------- OBSERVER LOGIC ---------- */

// Scan comments periodically or on scroll
const observer = new MutationObserver(() => {
  scanComments();
});

observer.observe(document.body, { childList: true, subtree: true });

async function scanComments() {
  await syncConfig();
  const selector = SELECTORS[PLATFORM];
  if (!selector) return;

  if (CONFIG.dailyLimitReached) {
    document.querySelectorAll(selector).forEach(n => {
      n.innerHTML = "<div style='padding: 10px; background: #1e293b; color: #94a3b8; border-radius: 8px;'>[MindShield: Daily Exposure Limit Reached. Take a break.]</div>";
      n.style.pointerEvents = "none";
    });
    return;
  }

  const nodes = document.querySelectorAll(selector);
  
  nodes.forEach(async (node) => {
    if (node.dataset.cleanFeedScanned) return;
    node.dataset.cleanFeedScanned = "true";

    const text = node.innerText?.trim();
    if (!text || text.length < 5) return;

    // Call Background Brain for Inference
    chrome.runtime.sendMessage({ action: "analyzeText", text }, (response) => {
      if (response && response.success) {
        applyFiltering(node, response.scores);
      }
    });
  });
}

/* ---------- FILTERING & UI LAYERS ---------- */

function applyFiltering(node, scores) {
  const score = scores.weighted_score;
  const threshold = CONFIG.dynamicThreshold;

  // 1. Positive Reinforcement
  if (score < 0.1) {
    node.style.borderLeft = "4px solid #10b981";
    node.style.backgroundColor = "rgba(16, 185, 129, 0.05)";
    node.title = "Clean Feed: Positive Interaction Detected";
    return;
  }

  // 2. High Risk / Minor Mode Hiding
  if (score > 0.85 || (CONFIG.isMinor && score > threshold)) {
    if (CONFIG.isMinor && score > 0.8) {
      node.innerHTML = "<i style='color: #64748b;'>[Content Shielded for Safety]</i>";
      node.style.pointerEvents = "none";
    } else {
      applyBlur(node, score, true);
    }
    return;
  }

  // 3. Standard Blurring
  if (score > threshold) {
    applyBlur(node, score, false);
  }
}

function applyBlur(node, score, isLocked) {
  node.dataset.isToxic = "true";
  node.dataset.isLocked = isLocked ? "true" : "false";
  node.dataset.score = score;
  node.dataset.originalText = node.innerText; // Store for reporting

  const blurAmount = Math.min(12, score * 15);
  node.style.filter = `blur(${blurAmount}px)`;
  node.style.transition = "filter 0.5s ease";
  node.style.cursor = "pointer";
  node.style.backgroundColor = "rgba(244, 63, 94, 0.05)";

  if (isLocked) {
    node.title = "⚠️ High Toxicity Locked. PIN Required.";
  } else {
    node.title = `Toxicity Detected (${Math.round(score * 100)}%). Click to reveal.`;
  }
}

/* ---------- INTERACTION HANDLING ---------- */

document.addEventListener("click", async (e) => {
  // Check if clicking the report button
  if (e.target.classList.contains("cf-report-btn")) {
      e.stopPropagation();
      showReportDropdown(e, e.target.parentElement.parentElement);
      return;
  }
  
  // Close any open dropdowns if clicking outside
  const existingDropdown = document.querySelector(".cf-report-dropdown");
  if (existingDropdown && !existingDropdown.contains(e.target)) {
      existingDropdown.remove();
  }

  const selector = SELECTORS[PLATFORM];
  const node = e.target.closest(selector);

  if (!node || node.dataset.isToxic !== "true") return;

  if (node.style.filter !== "none") {
    const data = await chrome.storage.local.get("settings");
    const isMinor = data.settings && data.settings.isMinor;

    // IF MINOR: Force PIN for EVERYTHING toxic
    if (isMinor || node.dataset.isLocked === "true") {
      const pin = prompt("Safety Lock: This content is restricted. Enter Parent PIN to reveal:");
      chrome.runtime.sendMessage({ action: "verifyPIN", pin }, (res) => {
        if (res && res.success) {
          revealContent(node);
        } else {
          alert("Access Denied: Incorrect Parent PIN.");
        }
      });
      return;
    }

    // ADULT MODE: Just a warning
    const confirmReveal = confirm("MindShield Warning: This content contains harmful language. Do you wish to proceed?");
    if (!confirmReveal) return;

    revealContent(node);
  }
});

// Also support right-click reporting
document.addEventListener("contextmenu", (e) => {
    const selector = SELECTORS[PLATFORM];
    const node = e.target.closest(selector);
    
    // Only allow right-click reporting if the comment was toxic AND has been unblurred
    if (node && node.dataset.isToxic === "true" && node.style.filter === "none") {
        e.preventDefault();
        showReportDropdown(e, node);
    }
});

function revealContent(node) {
    // Delay unblurring to allow user to reconsider
    node.style.filter = `blur(${parseFloat(node.style.filter.replace("blur(", "")) / 2}px)`;
    setTimeout(() => {
      node.style.filter = "none";
      node.style.backgroundColor = "transparent";
      
      // Inject Score UI and Report Button
      const uiContainer = document.createElement("span");
      
      const scoreTag = document.createElement("span");
      scoreTag.style.fontSize = "10px";
      scoreTag.style.color = "#f43f5e";
      scoreTag.style.marginLeft = "10px";
      scoreTag.innerText = `[Clean Feed: ${Math.round(node.dataset.score * 100)}% Risk]`;
      
      const reportBtn = document.createElement("span");
      reportBtn.className = "cf-report-btn";
      reportBtn.innerText = "🚩 Report";
      reportBtn.title = "Report this comment for specific toxic behavior";

      uiContainer.appendChild(scoreTag);
      uiContainer.appendChild(reportBtn);
      node.appendChild(uiContainer);

      // Record Unblur for Behavioral Learning
      chrome.runtime.sendMessage({ action: "recordUnblur" });
    }, 1500); // 1.5s delay
}

/* ---------- IN-PAGE FEEDBACK REPORTING ---------- */

const REPORT_REASONS = [
    { id: "child_threat", label: "🚸 Child Threat" },
    { id: "harmful", label: "⚠️ Harmful" },
    { id: "disgusting", label: "🤢 Disgusting" },
    { id: "hatred", label: "🔥 Spread Hatred" },
    { id: "violence", label: "🔪 Violence" },
    { id: "harassment", label: "👊 Harassment" },
    { id: "misinformation", label: "📰 Misinformation" }
];

function showReportDropdown(e, node) {
    // Remove existing
    const existing = document.querySelector(".cf-report-dropdown");
    if (existing) existing.remove();

    const dropdown = document.createElement("div");
    dropdown.className = "cf-report-dropdown";
    
    // Position near click
    dropdown.style.top = `${e.pageY + 10}px`;
    dropdown.style.left = `${e.pageX}px`;

    REPORT_REASONS.forEach(reason => {
        const option = document.createElement("div");
        option.className = "cf-report-option";
        option.innerText = reason.label;
        option.onclick = (event) => {
            event.stopPropagation();
            
            // Send report to background
            chrome.runtime.sendMessage({
                action: "reportComment",
                text: node.dataset.originalText || node.innerText,
                reason: reason.id,
                platform: PLATFORM,
                url: window.location.href
            });

            // Show confirmation
            dropdown.innerHTML = `<div class="cf-report-option" style="color: #10b981; font-weight: 900; text-align: center;">✓ Reported</div>`;
            setTimeout(() => dropdown.remove(), 1500);
        };
        dropdown.appendChild(option);
    });

    document.body.appendChild(dropdown);
}

// Start
scanComments();
