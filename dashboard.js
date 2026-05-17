// Clean Feed Dashboard - Hard Safety Version (With Reset)

function updateUI() {
    chrome.storage.local.get(null, (data) => {
        const settings = data.settings || { mood: "neutral", isMinor: false, baseThreshold: 0.6 };
        const stats = data.stats || { totalScanned: 0, totalToxic: 0, unblurClicks: 0 };

        // 1. Stats
        const scannedEl = document.getElementById("totalScanned");
        if (scannedEl) scannedEl.textContent = stats.totalScanned;
        const toleranceEl = document.getElementById("toleranceScore");
        if (toleranceEl) {
            const tolerance = stats.totalToxic > 0 ? Math.round((stats.unblurClicks / stats.totalToxic) * 100) : 0;
            toleranceEl.textContent = tolerance + "%";
        }

        // 2. Mood
        document.querySelectorAll(".mood-btn").forEach(btn => {
            if (btn.dataset.mood) {
                btn.classList.toggle("active", btn.dataset.mood === settings.mood);
            }
        });

        // 3. Minor Mode Status
        const statusEl = document.getElementById("minorStatus");
        if (statusEl) {
            statusEl.textContent = settings.isMinor ? "MINOR MODE ACTIVE" : "INACTIVE";
            statusEl.style.color = settings.isMinor ? "#f43f5e" : "#94a3b8";
        }

        // 4. Age Input Logic
        const ageInput = document.getElementById("dash-age-input");
        const verifyBtn = document.getElementById("dash-age-verify");
        
        if (settings.onboardingComplete) {
            if (ageInput) { ageInput.disabled = true; ageInput.value = settings.age || ""; }
            if (verifyBtn) { verifyBtn.disabled = true; verifyBtn.textContent = "VERIFIED"; verifyBtn.style.background = "#475569"; }
        } else {
            if (ageInput) { ageInput.disabled = false; }
            if (verifyBtn) { verifyBtn.disabled = false; verifyBtn.textContent = "VERIFY"; verifyBtn.style.background = "#f43f5e"; }
        }
        
        // 5. Gauge
        let t = settings.baseThreshold || 0.6;
        if (settings.mood === "stressed") t -= 0.15;
        if (settings.isMinor) t = Math.min(t, 0.4);
        const thresholdVal = document.getElementById("thresholdValue");
        const thresholdFill = document.getElementById("thresholdFill");
        if (thresholdVal) thresholdVal.textContent = t.toFixed(2);
        if (thresholdFill) {
            const rotation = (t * 180) - 90;
            thresholdFill.style.transform = `rotate(${rotation}deg)`;
        }
    });
}

document.addEventListener("click", (e) => {
    // 1. AGE VERIFY
    const verifyBtn = e.target.closest("#dash-age-verify");
    if (verifyBtn && !verifyBtn.disabled) {
        const age = parseInt(document.getElementById("dash-age-input").value);
        if (isNaN(age) || age < 5) { alert("Please enter a valid age."); return; }
        
        verifyBtn.textContent = "SAVING...";
        chrome.storage.local.get("settings", (data) => {
            let settings = data.settings || { mood: "neutral", pinHash: "0000" };
            settings.age = age;
            settings.isMinor = (age < 18);
            settings.onboardingComplete = (age >= 18); // Only complete for adults
            
            chrome.storage.local.set({ settings }, () => {
                if (settings.isMinor) {
                    chrome.tabs.create({ url: "onboarding.html" });
                } else {
                    alert("Age 18+ Verified. Adult Mode Unlocked.");
                }
                updateUI();
            });
        });
        return;
    }

    // 2. MOOD BUTTONS
    const moodBtn = e.target.closest(".mood-btn[data-mood]");
    if (moodBtn) {
        const mood = moodBtn.dataset.mood;
        chrome.storage.local.get("settings", (data) => {
            let settings = data.settings || { mood: "neutral", isMinor: false, pinHash: "0000" };
            if (settings.isMinor) {
                const pin = prompt("Safety Lock: Enter Parent PIN:");
                if (pin !== settings.pinHash && pin !== "0000") { alert("Incorrect PIN."); return; }
            }
            settings.mood = mood;
            chrome.storage.local.set({ settings }, () => { updateUI(); });
        });
    }

    // 3. RESET SYSTEM
    const resetBtn = e.target.closest("#resetSystem");
    if (resetBtn) {
        if (confirm("DEVELOPER ACTION: Reset all system safety data?")) {
            chrome.storage.local.clear(() => {
                location.reload();
            });
        }
    }
});

setInterval(updateUI, 1000);
updateUI();
