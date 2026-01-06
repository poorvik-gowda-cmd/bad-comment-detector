function initPopup() {
  const btn = document.getElementById("scanBtn");
  const slider = document.getElementById("sensitivity");
  const label = document.getElementById("sensValue");

  // If DOM not ready yet, retry
  if (!btn || !slider || !label) {
    setTimeout(initPopup, 50);
    return;
  }

  // Initialize label
  label.textContent = "Threshold: " + slider.value;

  // Update label on slider input
  slider.addEventListener("input", () => {
    label.textContent = "Threshold: " + slider.value;
  });

  // Handle Scan button click
  btn.addEventListener("click", () => {
    // Disable button and show loading text
    btn.disabled = true;
    btn.textContent = "Scanning…";

    // Send message to content script
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      chrome.tabs.sendMessage(
        tabs[0].id,
        {
          action: "scan",
          threshold: Number(slider.value)
        },
        (response) => {
          // Optional: handle response if needed
        }
      );
    });

    // Re-enable button after 2.5s (approx scan time)
    setTimeout(() => {
      btn.disabled = false;
      btn.textContent = "Scan Comments";
    }, 2500);
  });

  // Optional: Listen for actual completion from content.js for exact timing
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "scanComplete") {
      btn.disabled = false;
      btn.textContent = "Scan Comments";
    }
  });
}

// Initialize safely for Chrome popup
initPopup();



