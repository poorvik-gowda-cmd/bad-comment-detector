from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import torch
from transformers import DistilBertTokenizer, DistilBertForSequenceClassification
import os
import csv
from datetime import datetime

app = FastAPI(title="Clean Feed Model API")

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
    
    with open(feedback_file, mode='a', newline='', encoding='utf-8') as f:
        writer = csv.writer(f)
        if not file_exists:
            writer.writerow(["timestamp", "text", "corrected_label"])
        writer.writerow([datetime.now().isoformat(), request.text, request.label])
    
    return {"status": "Feedback recorded", "count": "Check data/user_feedback.csv"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
