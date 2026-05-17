// Clean Feed Popup Logic

async function initPopup() {
  const openDashBtn = document.getElementById("openDash");
  const statusLabel = document.getElementById("dynamicStatus");
  const moodBtns = {
    neutral: document.getElementById("mood-neutral"),
    stressed: document.getElementById("mood-stressed"),
    focused: document.getElementById("mood-focused")
  };

  // 1. Dashboard Link (Works immediately)
  openDashBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: "dashboard.html" });
  });

  // 2. Sync current state
  try {
    const state = await chrome.runtime.sendMessage({ action: "getSystemState" });
    if (state) {
      if (!state.settings.onboardingComplete) {
        chrome.tabs.create({ url: "onboarding.html" });
        window.close();
        return;
      }
      statusLabel.textContent = `Sensitivity: ${state.dynamicThreshold.toFixed(2)}`;
      if (moodBtns[state.settings.mood]) {
        moodBtns[state.settings.mood].classList.add("active");
      }
    } else {
      statusLabel.textContent = "Offline (Training...)";
    }
  } catch (e) {
    statusLabel.textContent = "Connecting to Brain...";
  }

  // 3. Mood Handlers
  Object.keys(moodBtns).forEach(mood => {
    moodBtns[mood].addEventListener("click", async () => {
      // If Minor, check PIN before changing mood
      const state = await chrome.runtime.sendMessage({ action: "getSystemState" });
      if (state.settings.isMinor) {
        const pin = prompt("Settings are locked. Enter Parent PIN to change mood:");
        const res = await chrome.runtime.sendMessage({ action: "verifyPIN", pin });
        if (!res.success) {
          alert("Incorrect PIN.");
          return;
        }
      }

      // UI Update
      Object.values(moodBtns).forEach(b => b.classList.remove("active"));
      moodBtns[mood].classList.add("active");

      // Save to storage
      const data = await chrome.storage.local.get("settings");
      data.settings.mood = mood;
      await chrome.storage.local.set({ settings: data.settings });

      // Refresh status label
      const newState = await chrome.runtime.sendMessage({ action: "getSystemState" });
      statusLabel.textContent = `Sensitivity: ${newState.dynamicThreshold.toFixed(2)}`;
    });
  });

  // 4. Feedback Handlers
  const reportBtns = {
    toxic: document.getElementById("report-toxic"),
    clean: document.getElementById("report-clean")
  };

  Object.keys(reportBtns).forEach(label => {
    reportBtns[label].addEventListener("click", async () => {
      const { lastComment } = await chrome.storage.local.get("lastComment");
      if (!lastComment) {
        alert("No recent comment found to report.");
        return;
      }

      try {
        const response = await fetch("http://localhost:8000/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: lastComment, label: label })
        });

        if (response.ok) {
          reportBtns[label].style.background = "#10b981";
          reportBtns[label].textContent = "Saved!";
          setTimeout(() => {
            reportBtns[label].style.background = "#1e293b";
            reportBtns[label].textContent = label.charAt(0).toUpperCase() + label.slice(1);
          }, 2000);
        }
      } catch (err) {
        console.error("Feedback failed:", err);
        alert("Backend offline. Cannot save feedback.");
      }
    });
  });
}

initPopup();
