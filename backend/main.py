from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import torch
from transformers import DistilBertTokenizer, DistilBertForSequenceClassification
import os
import csv
from datetime import datetime

app = FastAPI(title="Clean Feed Model API")

# CORS: Allow Chrome extension and any origin to reach the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MODEL_PATH = "models/clean_feed_distilbert"
LABELS = ["toxic", "severe_toxic", "obscene", "threat", "insult", "identity_hate"]

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

# Load model and tokenizer
if os.path.exists(MODEL_PATH):
    print("Loading fine-tuned model...")
    tokenizer = DistilBertTokenizer.from_pretrained(MODEL_PATH)
    model = DistilBertForSequenceClassification.from_pretrained(MODEL_PATH)
    model.to(device)
    model.eval()
    MODEL_READY = True
else:
    print("WARNING: Fine-tuned model not found. Please run train_model.py first.")
    MODEL_READY = False

class CommentRequest(BaseModel):
    text: str

class FeedbackRequest(BaseModel):
    text: str
    label: str  # e.g., "toxic" or "clean"

class ReportRequest(BaseModel):
    text: str
    reason: str        # e.g., "child_threat", "violence", "harassment"
    platform: str      # e.g., "youtube", "reddit"
    url: str           # page URL where comment was found

@app.get("/")
def read_root():
    return {"status": "Clean Feed API is running", "model_ready": MODEL_READY}

@app.post("/analyze")
async def analyze_comment(request: CommentRequest):
    if not MODEL_READY:
        raise HTTPException(status_code=503, detail="Model not loaded. Please train the model first.")

    inputs = tokenizer(request.text, return_tensors="pt", truncation=True, padding=True, max_length=128).to(device)
    
    with torch.no_grad():
        outputs = model(**inputs)
        logits = outputs.logits
        # Sigmoid because it's multi-label classification
        probs = torch.sigmoid(logits).cpu().numpy()[0]

    results = {LABELS[i]: float(probs[i]) for i in range(len(LABELS))}
    
    # Calculate Weighted Risk score
    # score = (0.5 * toxic) + (0.3 * insult) + (0.9 * threat)
    weighted_score = (0.5 * results["toxic"]) + (0.3 * results["insult"]) + (0.9 * results["threat"])
    
    results["weighted_score"] = weighted_score
    
    return results

@app.post("/feedback")
async def collect_feedback(request: FeedbackRequest):
    feedback_file = "data/user_feedback.csv"
    file_exists = os.path.isfile(feedback_file)
    
    os.makedirs("data", exist_ok=True)
    with open(feedback_file, mode='a', newline='', encoding='utf-8') as f:
        writer = csv.writer(f)
        if not file_exists:
            writer.writerow(["timestamp", "text", "corrected_label"])
        writer.writerow([datetime.now().isoformat(), request.text, request.label])
    
    return {"status": "Feedback recorded", "count": "Check data/user_feedback.csv"}

@app.post("/feedback-report")
async def report_comment(request: ReportRequest):
    """
    Receives categorized reports from the in-page feedback system.
    Users can report revealed comments as toxic with a specific reason.
    """
    report_file = "data/user_reports.csv"
    file_exists = os.path.isfile(report_file)
    
    os.makedirs("data", exist_ok=True)
    with open(report_file, mode='a', newline='', encoding='utf-8') as f:
        writer = csv.writer(f)
        if not file_exists:
            writer.writerow(["timestamp", "text", "reason", "platform", "url"])
        writer.writerow([
            datetime.now().isoformat(),
            request.text,
            request.reason,
            request.platform,
            request.url
        ])
    
    return {
        "status": "Report recorded",
        "reason": request.reason,
        "message": "Thank you. This feedback will improve our model."
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
