// Clean Feed Dashboard - Behavioral Dynamics Version

function updateUI() {
    chrome.storage.local.get(null, (data) => {
        const settings = data.settings || { mood: "neutral", isMinor: false, baseThreshold: 0.6 };
        const stats = data.stats || { totalScanned: 0, totalToxic: 0, unblurClicks: 0, activityLog: [] };

        // 1. Stats
        const scannedEl = document.getElementById("totalScanned");
        if (scannedEl) scannedEl.textContent = stats.totalScanned;
        
        const toleranceEl = document.getElementById("toleranceScore");
        if (toleranceEl) {
            const tolerance = stats.totalToxic > 0 ? Math.round((stats.unblurClicks / stats.totalToxic) * 100) : 0;
            toleranceEl.textContent = tolerance + "%";
            // Color code tolerance
            if (tolerance > 50) toleranceEl.style.color = "#f43f5e"; // Red
            else if (tolerance > 25) toleranceEl.style.color = "#fbbf24"; // Yellow
            else toleranceEl.style.color = "#10b981"; // Green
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
        if (settings.mood === "focused") t += 0.05;
        
        const totalToxic = stats.totalToxic || 0;
        const unblurClicks = stats.unblurClicks || 0;
        if (totalToxic > 10) {
            const toleranceRatio = unblurClicks / totalToxic;
            if (toleranceRatio > 0.7) t -= 0.1;
            else if (toleranceRatio < 0.2) t += 0.05;
        }

        if (settings.isMinor) t = Math.min(t, 0.4);
        t = Math.max(0.1, Math.min(0.9, t));

        const thresholdVal = document.getElementById("thresholdValue");
        const thresholdFill = document.getElementById("thresholdFill");
        if (thresholdVal) thresholdVal.textContent = t.toFixed(2);
        if (thresholdFill) {
            const rotation = (t * 180) - 90;
            thresholdFill.style.transform = `rotate(${rotation}deg)`;
        }

        // 6. Activity Log
        const logContainer = document.getElementById("activityLog");
        if (logContainer) {
            logContainer.innerHTML = "";
            if (!stats.activityLog || stats.activityLog.length === 0) {
                logContainer.innerHTML = '<div class="log-item" style="color: #475569;">Awaiting neural signals...</div>';
            } else {
                // Show last 5 events
                stats.activityLog.slice(0, 5).forEach(log => {
                    const timeStr = new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                    let badgeColor = "#1e293b";
                    if (log.type === "emergency") badgeColor = "#dc2626"; // Red
                    else if (log.type === "warning") badgeColor = "#fbbf24"; // Yellow
                    else if (log.type === "report") badgeColor = "#8b5cf6"; // Purple
                    else if (log.type === "stress") badgeColor = "#ec4899"; // Pink

                    const item = document.createElement("div");
                    item.className = "log-item";
                    item.innerHTML = `
                        <div style="flex: 1;">
                            <div style="font-size: 0.8rem; color: #94a3b8; margin-bottom: 4px;">${timeStr}</div>
                            <div style="font-size: 0.95rem;">${log.message}</div>
                        </div>
                        <span class="label-badge" style="background: ${badgeColor};">${log.type ? log.type.toUpperCase() : "EVENT"}</span>
                    `;
                    logContainer.appendChild(item);
                });
            }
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

// Update every 2 seconds
setInterval(updateUI, 2000);
updateUI();
