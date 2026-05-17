// Clean Feed Onboarding Logic (Ultimate Stability Version)

var userAge = 0;

function nextStep(n) {
    document.querySelectorAll('.step').forEach(function(s) { s.classList.remove('active'); });
    var targetStep = document.getElementById('step-' + n);
    if (targetStep) targetStep.classList.add('active');
}

// 1. Check for existing age data on load
chrome.storage.local.get("settings", function(data) {
    if (data.settings && data.settings.age > 0 && data.settings.age < 18) {
        userAge = data.settings.age;
        nextStep(3);
    }
});

// 2. Global Button Listener (Event Delegation)
document.addEventListener("click", function(e) {
    // INITIALIZE Button
    if (e.target.textContent === "Initialize") {
        nextStep(2);
        return;
    }

    // VERIFY AGE Button
    if (e.target.textContent === "Verify Age") {
        var ageInput = document.getElementById('age-input');
        if (!ageInput || !ageInput.value) {
            alert("Please enter your age.");
            return;
        }
        userAge = parseInt(ageInput.value);
        if (userAge < 18) {
            nextStep(3);
        } else {
            finalizeSetup(true);
        }
        return;
    }

    // FINALIZE Button
    if (e.target.textContent === "Finalize") {
        finalizeSetup(false, e.target);
        return;
    }
});

function finalizeSetup(isAdult, btn) {
    var pin = "0000";
    if (!isAdult) {
        var pinInput = document.getElementById('pin-input');
        pin = pinInput ? pinInput.value : "0000";
        if (!pin || pin.length < 4) {
            alert("Please enter a 4-digit Parent PIN.");
            return;
        }
    }

    if (btn) {
        btn.textContent = "SAVING...";
        btn.disabled = true;
    }

    chrome.storage.local.get("settings", function(data) {
        var settings = data.settings || { mood: "neutral" };
        settings.age = userAge || settings.age || 25;
        settings.isMinor = (settings.age < 18);
        settings.pinHash = pin;
        settings.onboardingComplete = true;
        
        if (settings.isMinor) {
            settings.baseThreshold = 0.4;
        }

        chrome.storage.local.set({ "settings": settings }, function() {
            alert("Success: Setup Finalized!");
            window.close();
        });
    });
}
