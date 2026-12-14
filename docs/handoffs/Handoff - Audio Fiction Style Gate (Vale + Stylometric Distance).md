---
title: "Handoff: Audio Fiction Style Gate (Vale + Stylometric Distance)"
type: history
created: 2026-12-07
updated: 2026-12-13
sources:
  - code: app/lib/eval/style-gate.mjs
  - code: scripts/stylometric_distance.py
  - code: styles/gold/function_words.txt
  - code: .vale.ini
  - code: app/lib/eval/score.mjs
verified_at: 47a988b
---

**Handoff Document: Audio Fiction Style Gate (Vale + Stylometric Distance)**  
**Prepared for Development Team Review**  
**Date:** 2026-12-07  

---

### 1. Purpose & Context

We are adding a dual-layer style quality gate to the Storyline / writers-lounge system to support high-volume, high-retention serialized audio fiction.

**Goals**

- Catch specific harmful patterns (audio-breaking constructions, common model tells, format violations) deterministically.
- Detect broader stylistic drift from an approved “house style.”
- Keep the human / co-writer in the loop (report → confirm → minimal rewrite).
- Integrate cleanly with the existing deterministic publish gate and eval harness.

This work draws from:

- Lieflat-style empirical “detect then report” methodology
- Vale (deterministic prose linting)
- Burrows’ Delta / stylometric frequency distance (lightweight implementation first)

---

### 2. Deliverables Ready for Implementation

#### A. Project Structure

```text
project-root/
├── .vale.ini
├── styles/
│   ├── StorylineAudio/               # Vale rules
│   │   ├── SystemAlertLength.yml
│   │   ├── NoBlueBox.yml
│   │   ├── RecapOpening.yml
│   │   ├── ActionSentenceLength.yml
│   │   ├── NotXButY.yml
│   │   └── StockEmotional.yml
│   └── gold/                         # Approved episodes + word list
│       ├── function_words.txt
│       └── *.md                      # 5–10 strong approved episodes
└── scripts/
    └── stylometric_distance.py
```

#### B. `.vale.ini` (project root)

```ini
StylesPath = styles
MinAlertLevel = suggestion

[*.md]
BasedOnStyles = StorylineAudio
```

#### C. Vale Rules (StorylineAudio)

Six high-value rules have been drafted:

| File                       | Level   | Purpose                                                            |
| -------------------------- | ------- | ------------------------------------------------------------------ |
| `SystemAlertLength.yml`    | error   | Caps `[SYSTEM: …]` blocks at 1–3 lines; blocks table-like content  |
| `NoBlueBox.yml`            | error   | Detects multi-line stat dumps, markdown tables, decorative borders |
| `RecapOpening.yml`         | error   | Flags recap-style openings that kill audio momentum                |
| `ActionSentenceLength.yml` | warning | Encourages shorter sentences in action/power moments               |
| `NotXButY.yml`             | warning | Flags overused “not X, but Y” constructions                        |
| `StockEmotional.yml`       | warning | Catches common stock emotional / filter phrases                    |

Full YAML content is available in the conversation history (ready to copy).

#### D. Stylometric Distance Script

- File: `scripts/stylometric_distance.py`
- Method: Cosine distance on relative frequencies of a fixed function-word list against a gold corpus average.
- Outputs: distance score, status (OK / WARNING / STRONG WARNING), and closest gold episodes.
- Configurable thresholds (currently 0.25 warning / 0.35 strong).
- Starter word list provided (`function_words.txt`).

This is intentionally a minimal, interpretable first version. A full Burrows’ Delta (z-scored) implementation can replace the distance function later without changing the surrounding pipeline.

---

### 3. Integration Points with Existing System

1. **Publish Gate / Eval Harness** (`app/lib/eval/`)
   
   - Run Vale on the episode Markdown.
   - Run `stylometric_distance.py`.
   - Surface both results in the same structured report that already handles honesty / fabrication / grounding checks.
   - Suggested treatment:
     - Vale **error** → hard fail or strong block
     - Vale **warning** + stylometric WARNING → soft fail / require review
     - Stylometric STRONG WARNING → elevated review flag

2. **Series Record & Episode Architecture**
   
   - The style gate is complementary to the existing series-record single-source-of-truth and cliffhanger / stakes rules.
   - No conflict expected; style checks operate on the finished prose surface.

3. **Report Format**
   
   - Extend the existing co-writer / publish report to include:
     - Vale findings (rule, location, message)
     - Stylometric distance + status + nearest gold episodes

---

### 4. Recommended Implementation Sequence

1. Create the folder structure and drop in the six Vale YAML files + `.vale.ini`.
2. Add 5–10 strong approved episodes to `styles/gold/` and the `function_words.txt` list.
3. Implement / test the Python stylometric script.
4. Wire both checks into the publish-gate / scoring pipeline and the human-readable report.
5. Start with warnings for stylometric distance; promote to stronger enforcement only after real data.
6. (Later) Upgrade the distance metric to a proper Burrows’ Delta variant and expand the Vale rule set.

---

### 5. Open Decisions for the Team

- Exact word-count band and whether it should be a Vale rule, a custom script, or both.
- Whether stylometric distance should ever become a hard fail, or remain advisory.
- Location of the gold corpus (and how new episodes are promoted into it).
- Whether to emit JSON from the stylometric script for easier consumption by `score.mjs`.
- Priority of additional Vale rules (voice distinctiveness proxies, consecutive cliffhanger type, etc.).

---

### 6. Related Future Work (Out of Scope for This Handoff)

- Contest-prompt → series-bible + episode-blueprint generation pipeline.
- Full integration of dopamine/stakes, cliffhanger ledger, and audio-style rules into the deterministic scorers.
- Character voice signature storage and checking.

---

**Artifacts Status**  
All YAML rules, `.vale.ini`, Python script, and starter word list are drafted and ready for copy-paste into the repository. No external dependencies beyond a standard Python 3 environment and the Vale binary are required for the first version.

Please review and flag any preferred changes to thresholds, rule severity, folder layout, or integration approach before implementation begins.

---

> **Status at 47a988b (added by the wiki, not part of the owner's text).** The six Vale rules, `.vale.ini`,
> `scripts/stylometric_distance.py` and `styles/gold/function_words.txt` are committed. The committed `.vale.ini` scopes
> the rules to `episodes/*.md` and `drafts/*.md`, not to `[*.md]` as drafted in section 2.B; `styles/gold/` holds the
> word list only, no approved episodes yet. The script prints JSON by default (`--human` for text), which answers the
> JSON question in section 5. `runAudioStyleGate` in `app/lib/eval/style-gate.mjs` runs Vale and the script and returns
> BLOCK (a Vale error), REVIEW (a Vale warning, or a stylometric WARNING or STRONG WARNING) or PASS; `npm run test:style`
> covers it. Nothing in the publish gate or the eval calls it yet. Usage: [[running]], section 6.
