---
title: Audio-First Style and System Formatting Rules
type: reference
created: 2026-12-06
updated: 2026-12-13
sources:
  - raw: serialized-audio-framework.md
  - code: .vale.ini
  - code: app/lib/review.mjs
  - code: app/lib/serial.mjs
verified_at: 2681cad
---

Voice-narration constraints for Storyline drafts. The browser publish review counts a few of them; Vale still lints exported manuscripts.

## Prose & Dialogue Targets

| Metric                          | Target / Limit                           | Intended Check                                           |
|:------------------------------- |:---------------------------------------- |:-------------------------------------------------------- |
| **Episode Word Count**          | `1,500 – 1,800` words (house target; hard limits `1,000 – 5,000`) | Publish review, blocks outside the series range |
| **System Alert Length**         | `1 – 3` lines max                        | Vale (`StorylineAudio.SystemAlertLength` — `error`)      |
| **No Blue-Box Stat Dumps**      | Zero multi-column/ASCII stat tables      | Publish review warns on 4+ pipe-table lines; Vale still errors |
| **Zero-Recap Opening**          | Cold fallout start only                  | Publish review blocks a recap opener; Vale still errors  |
| **Engineered hook**             | Last paragraph about 50 words            | Publish review blocks a last paragraph past 80 words when the draft is already in range |
| **Action Sentence Length**      | `<= 20` words in combat/power scenes     | Vale (`StorylineAudio.ActionSentenceLength` — `warning`) |
| **Cliché & Filter Suppression** | Avoid "not X, but Y" & stock emotions    | Vale (`NotXButY`, `StockEmotional` — `warning`)          |

Word count, a recap opening, a last-paragraph hook, and a pipe-delimited stat table are counted in the browser publish review (`app/lib/review.mjs`, helpers in `app/lib/serial.mjs`). A recap opening, a draft outside the series range, and a last paragraph past 80 words (when the draft is in range) block; a stat table warns. Vale still runs on exported manuscripts and does not clear or hold a publish. The house draft target is 1,500 to 1,800 words (about 11 to 15 minutes at 120 to 140 words a minute); the platform hard limits are 1,000 to 5,000. "8 to 12 minutes" is the platform's Gold page figure (about 1,000 to 1,600 words), not the house target.

The browser review does not check sentence length, stock emotion, or voice drift. Those stay in Vale (and any later editorial tools) and do not block publish.

## Guardrails

> ⚠️ **Scope `.vale.ini` Strictly to Manuscripts:** Never apply `StorylineAudio` rules to `[*.md]` globally—always scope `.vale.ini` to `[episodes/*.md]` and `[drafts/*.md]` so wiki pages under `docs/` do not trigger false lint failures.
