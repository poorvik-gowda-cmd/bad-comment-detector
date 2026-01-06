import { API_KEY } from "./config.js";

let TOXICITY_THRESHOLD = 0.6;

/* ---------- PLATFORM DETECTION ---------- */

const PLATFORM =
  location.hostname.includes("youtube") ? "youtube" :
  location.hostname.includes("reddit") ? "reddit" :
  location.hostname.includes("twitter") || location.hostname.includes("x.com") ? "twitter" :
  location.hostname.includes("instagram") ? "instagram" :
  "unknown";

console.log("Platform:", PLATFORM);

/* ---------- COMMENT SELECTORS ---------- */

function getCommentNodes() {
  switch (PLATFORM) {
    case "youtube":
      return document.querySelectorAll("#content-text");

    case "reddit":
      return document.querySelectorAll("div[data-testid='comment'] p");

    case "twitter":
      return document.querySelectorAll("article div[lang]");

    case "instagram":
      return document.querySelectorAll("ul div > span");

    default:
      return [];
  }
}

/* ---------- POPUP MESSAGE ---------- */

chrome.runtime.onMessage.addListener((request) => {
  if (request.action === "scan") {
    TOXICITY_THRESHOLD = request.threshold ?? 0.6;
    scanComments();
  }
});

/* ---------- SCAN LOGIC ---------- */

async function scanComments() {
  await new Promise(res => setTimeout(res, 1500));

  const comments = Array.from(getCommentNodes()).slice(0, 15);
  if (!comments.length) {
    console.warn("No comments found");
    return;
  }

  for (const comment of comments) {
    if (comment.dataset.scanned === "true") continue;

    const text = comment.innerText?.trim();
    if (!text) continue;

    try {
      const score = await getToxicityScore(text);

      if (score > TOXICITY_THRESHOLD) {
        const blurAmount = Math.min(10, score * 12);

        comment.dataset.toxic = "true";
        comment.dataset.blurred = "true";
        comment.dataset.toxicityScore = score;

        comment.style.filter = `blur(${blurAmount}px)`;
        comment.style.backgroundColor = "#ffdddd";
        comment.style.cursor = "pointer";
        comment.title = `Detected toxicity (${Math.round(score * 100)}%) — Click to toggle blur`;
      }

      comment.dataset.scanned = "true";
    } catch (err) {
      console.error("Perspective API error:", err);
    }
  }
}

/* ---------- CLICK TO TOGGLE BLUR ---------- */

document.addEventListener("click", (e) => {
  const selector =
    PLATFORM === "youtube" ? "#content-text" :
    PLATFORM === "reddit" ? "div[data-testid='comment'] p" :
    PLATFORM === "twitter" ? "article div[lang]" :
    PLATFORM === "instagram" ? "ul div > span" :
    null;

  if (!selector) return;

  const comment = e.target.closest(selector);
  if (!comment || comment.dataset.toxic !== "true") return;

  if (comment.dataset.blurred === "true") {
    comment.style.filter = "none";
    comment.dataset.blurred = "false";
    comment.title = "";
  } else {
    const score = parseFloat(comment.dataset.toxicityScore) || 0.8;
    const blurAmount = Math.min(10, score * 12);
    comment.style.filter = `blur(${blurAmount}px)`;
    comment.dataset.blurred = "true";
    comment.title = `Detected toxicity (${Math.round(score * 100)}%) — Click to toggle blur`;
  }
});

/* ---------- PERSPECTIVE API ---------- */

async function getToxicityScore(text) {
  const response = await fetch(
    `https://commentanalyzer.googleapis.com/v1alpha1/comments:analyze?key=${API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        comment: { text },
        languages: ["en"],
        requestedAttributes: { TOXICITY: {} }
      })
    }
  );

  const data = await response.json();
  return data?.attributeScores?.TOXICITY?.summaryScore?.value ?? 0;
}


