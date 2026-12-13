#!/usr/bin/env python3
"""
Lightweight stylometric cosine-distance scorer for Storyline audio episodes.
Compares a target draft's function-word profile against an approved gold corpus.
Uses Python 3 standard library only.
"""

import argparse
import json
import math
import re
import sys
from pathlib import Path

WORD_RE = re.compile(r"[a-z]+(?:'[a-z]+)?")


def load_function_words(path: Path) -> list[str]:
    if not path.exists():
        raise FileNotFoundError(f"Function word list not found: {path}")
    words = []
    for line in path.read_text(encoding="utf-8").splitlines():
        w = line.strip().lower()
        if w and not w.startswith("#"):
            words.append(w)
    return list(dict.fromkeys(words))


def strip_frontmatter(text: str) -> str:
    if text.startswith("---"):
        parts = text.split("---", 2)
        if len(parts) == 3:
            return parts[2]
    return text


def relative_frequencies(text: str, vocab: list[str]) -> tuple[list[float], int]:
    cleaned = strip_frontmatter(text).lower()
    tokens = WORD_RE.findall(cleaned)
    total = len(tokens)
    if total == 0:
        return [0.0] * len(vocab), 0
    counts = {w: 0 for w in vocab}
    for tok in tokens:
        if tok in counts:
            counts[tok] += 1
    return [counts[w] / total for w in vocab], total


def cosine_distance(vec_a: list[float], vec_b: list[float]) -> float:
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 1.0
    similarity = max(-1.0, min(1.0, dot / (norm_a * norm_b)))
    return round(1.0 - similarity, 4)


def top_drifting_words(
    draft_vec: list[float], gold_centroid: list[float], vocab: list[str], top_k: int = 5
) -> list[dict]:
    diffs = []
    for word, d_val, g_val in zip(vocab, draft_vec, gold_centroid):
        delta = d_val - g_val
        diffs.append((abs(delta), word, delta))
    diffs.sort(reverse=True)
    results = []
    for _, word, delta in diffs[:top_k]:
        if abs(delta) > 0.0005:
            direction = "overused" if delta > 0 else "underused"
            results.append({"word": word, "direction": direction, "delta": round(delta, 4)})
    return results


def evaluate_draft(
    draft_path: Path,
    gold_dir: Path,
    words_file: Path,
    warn_threshold: float = 0.25,
    strong_threshold: float = 0.35,
) -> dict:
    vocab = load_function_words(words_file)
    gold_files = sorted(p for p in gold_dir.glob("*.md") if p.is_file())
    if not gold_files:
        return {
            "distance": None,
            "status": "SKIPPED",
            "reason": f"No gold corpus .md files found in {gold_dir}",
            "closest_gold": [],
            "top_drift_words": [],
        }

    draft_vec, token_count = relative_frequencies(
        draft_path.read_text(encoding="utf-8"), vocab
    )
    if token_count == 0:
        return {
            "distance": 1.0,
            "status": "STRONG WARNING",
            "reason": "Draft contains zero word tokens.",
            "closest_gold": [],
            "top_drift_words": [],
        }

    gold_vecs = []
    per_file_scores = []
    for gf in gold_files:
        g_vec, _ = relative_frequencies(gf.read_text(encoding="utf-8"), vocab)
        gold_vecs.append(g_vec)
        per_file_scores.append((cosine_distance(draft_vec, g_vec), gf.name))

    centroid = [
        sum(vec[i] for vec in gold_vecs) / len(gold_vecs) for i in range(len(vocab))
    ]
    distance = cosine_distance(draft_vec, centroid)

    if distance >= strong_threshold:
        status = "STRONG WARNING"
    elif distance >= warn_threshold:
        status = "WARNING"
    else:
        status = "OK"

    per_file_scores.sort(key=lambda item: item[0])
    closest = [{"file": name, "distance": dist} for dist, name in per_file_scores[:3]]

    return {
        "distance": distance,
        "status": status,
        "word_count": token_count,
        "closest_gold": closest,
        "top_drift_words": top_drifting_words(draft_vec, centroid, vocab),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Compute stylometric distance against gold corpus.")
    parser.add_argument("draft", type=Path, help="Path to target episode .md file")
    parser.add_argument("--gold-dir", type=Path, default=Path("styles/gold"), help="Gold corpus directory")
    parser.add_argument("--words", type=Path, default=Path("styles/gold/function_words.txt"), help="Function word list")
    parser.add_argument("--warn", type=float, default=0.25, help="Warning distance threshold")
    parser.add_argument("--strong", type=float, default=0.35, help="Strong warning threshold")
    parser.add_argument("--human", action="store_true", help="Print human-readable summary instead of JSON")
    args = parser.parse_args()

    result = evaluate_draft(args.draft, args.gold_dir, args.words, args.warn, args.strong)

    if args.human:
        print(f"Stylometric Distance: {result['distance']} [{result['status']}]")
        if result.get("closest_gold"):
            closest_str = ", ".join(f"{c['file']} ({c['distance']})" for c in result["closest_gold"])
            print(f"Closest Gold Episodes: {closest_str}")
        if result.get("top_drift_words"):
            drift_str = ", ".join(f"{d['word']} ({d['direction']})" for d in result["top_drift_words"])
            print(f"Top Drift Words: {drift_str}")
    else:
        print(json.dumps(result, indent=2))

    return 0


if __name__ == "__main__":
    sys.exit(main())