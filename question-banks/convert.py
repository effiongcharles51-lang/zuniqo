import json
import random
import re
import pyarrow.parquet as pq

INPUT = "question-banks/open-trivia.parquet"
OUTPUT = "question-banks/generated-questions.json"

def clean(value):
    return re.sub(r"\s+", " ", str(value or "")).strip()

def normal(value):
    return clean(value).casefold()

table = pq.read_table(INPUT)
rows = table.to_pylist()

valid = []
seen = set()
rejected = 0

for row in rows:
    question = clean(row.get("question"))
    choices = row.get("choices") or []
    answer = normal(row.get("answer"))
    category = clean(row.get("category")) or "general knowledge"

    if not (8 <= len(question) <= 300) or len(choices) != 4:
        rejected += 1
        continue

    options = [clean(option) for option in choices]

    if any(not option or len(option) > 120 for option in options):
        rejected += 1
        continue

    if len(set(normal(option) for option in options)) != 4:
        rejected += 1
        continue

    matches = [i for i, option in enumerate(options) if normal(option) == answer]

    if len(matches) != 1:
        rejected += 1
        continue

    fingerprint = normal(question) + "|" + "|".join(normal(x) for x in options)

    if fingerprint in seen:
        rejected += 1
        continue

    seen.add(fingerprint)

    valid.append({
        "question": question,
        "options": options,
        "answerIndex": matches[0],
        "topic": category,
        "difficulty": "medium"
    })

random.Random(20261201).shuffle(valid)

practice = valid[:20000]
competitive = valid[20000:]

result = {
    "practice": practice,
    "competitive": competitive
}

with open(OUTPUT, "w", encoding="utf-8") as file:
    json.dump(result, file, ensure_ascii=False)

print("\nCONVERSION COMPLETE")
print("Original records:", len(rows))
print("Valid unique questions:", len(valid))
print("Rejected records:", rejected)
print("Practice questions:", len(practice))
print("Competitive questions:", len(competitive))
print("Saved to:", OUTPUT)
