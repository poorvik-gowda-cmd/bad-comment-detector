import os
import pandas as pd
import torch
from torch.utils.data import Dataset, DataLoader
from torch.optim import AdamW
from transformers import DistilBertTokenizer, DistilBertForSequenceClassification
from tqdm import tqdm

# Configuration
FEEDBACK_PATH = "data/user_feedback.csv"
MODEL_PATH = "models/clean_feed_distilbert"
LABELS = ["toxic", "severe_toxic", "obscene", "threat", "insult", "identity_hate"]
BATCH_SIZE = 8
EPOCHS = 2
LEARNING_RATE = 1e-5

class FeedbackDataset(Dataset):
    def __init__(self, texts, labels, tokenizer, max_len=128):
        self.texts = texts
        self.labels = labels
        self.tokenizer = tokenizer
        self.max_len = max_len

    def __len__(self):
        return len(self.texts)

    def __getitem__(self, item):
        text = str(self.texts[item])
        label = self.labels[item]

        encoding = self.tokenizer(
            text,
            add_special_tokens=True,
            max_length=self.max_len,
            padding='max_length',
            truncation=True,
            return_attention_mask=True,
            return_tensors='pt',
        )

        return {
            'input_ids': encoding['input_ids'].flatten(),
            'attention_mask': encoding['attention_mask'].flatten(),
            'labels': torch.tensor(label, dtype=torch.float)
        }

def refine():
    if not os.path.exists(FEEDBACK_PATH):
        print("No feedback data found yet.")
        return

    print("Loading user feedback...")
    df = pd.read_csv(FEEDBACK_PATH)
    
    if len(df) < 1:
        print("Not enough feedback to refine model.")
        return

    # Convert "toxic"/"clean" labels to the multi-label vector
    # If "toxic", set 'toxic' to 1. If "clean", all zeros.
    processed_labels = []
    for _, row in df.iterrows():
        vec = [0.0] * len(LABELS)
        if row['corrected_label'] == 'toxic':
            vec[0] = 1.0  # Set 'toxic' index to 1
        processed_labels.append(vec)

    tokenizer = DistilBertTokenizer.from_pretrained(MODEL_PATH)
    model = DistilBertForSequenceClassification.from_pretrained(MODEL_PATH)
    
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model.to(device)

    dataset = FeedbackDataset(df['text'].values, processed_labels, tokenizer)
    loader = DataLoader(dataset, batch_size=BATCH_SIZE, shuffle=True)

    optimizer = AdamW(model.parameters(), lr=LEARNING_RATE)

    print(f"Refining model on {len(df)} feedback samples...")
    model.train()
    for epoch in range(EPOCHS):
        loop = tqdm(loader)
        for batch in loop:
            optimizer.zero_grad()
            input_ids = batch['input_ids'].to(device)
            attention_mask = batch['attention_mask'].to(device)
            labels = batch['labels'].to(device)

            outputs = model(input_ids, attention_mask=attention_mask, labels=labels)
            loss = outputs.loss
            loss.backward()
            optimizer.step()
            loop.set_description(f"Epoch {epoch+1} Loss: {loss.item():.4f}")

    print("Saving refined model...")
    model.save_pretrained(MODEL_PATH)
    tokenizer.save_pretrained(MODEL_PATH)
    print("Refinement complete.")

if __name__ == "__main__":
    refine()
