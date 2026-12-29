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
  - code: app/lib/gate.mjs
verified_at: 190b0ae
---

Voice-narration constraints for Storyline drafts and publish-gate checks. The browser publish review counts a few of them; Vale still lints exported manuscripts.

## Prose & Dialogue Targets

| Metric                          | Target / Limit                           | Intended Check                                           | Why It Matters for Audio |
|:------------------------------- |:---------------------------------------- |:-------------------------------------------------------- |:------------------------ |
| **Episode Word Count**          | `1,500 – 1,800` words (house target; hard limits `1,000 – 5,000`) | Publish review: holds publishing outside the series range under the hard gate | About 11 to 15 minutes of audio at 120 to 140 words a minute. |
| **Action Sentence Length**      | `<= 20` words in combat/power scenes     | Vale (`StorylineAudio.ActionSentenceLength`, `warning`) | Prevents narrator breathlessness and listener drift during fights. |
| **Exposition Ceiling**          | Max `3` sentences without dialogue or physical action | Not checked yet (house rule) | Keeps scenes kinetic and easy to follow by ear. |
| **System Alert Length**         | `1 – 3` lines max                        | Vale (`StorylineAudio.SystemAlertLength`, `error`)      | Prevents tedious voice-actor readouts of full RPG stat menus. |
| **No Blue-Box Stat Dumps**      | Zero multi-column/ASCII stat tables      | Publish review warns on 4+ pipe-table lines; Vale still errors | A table cannot be read aloud. |
| **Zero-Recap Opening**          | Cold fallout start only                  | Publish review: a recap opener holds publishing under the hard gate; Vale still errors | Listeners are already in the binge. |
| **Engineered hook**             | Last paragraph about 50 words            | Publish review: a last paragraph past 80 words, when the draft is already in range, holds publishing under the hard gate | The cut lands on the hook. |
| **Cliché & Filter Suppression** | Avoid "not X, but Y" & stock emotions    | Vale (`NotXButY`, `StockEmotional`, `warning`)          | Stock phrasing flattens the narrator's read. |

Word count, a recap opening, a last-paragraph hook, and a pipe-delimited stat table are counted in the browser publish review (`app/lib/review.mjs`, helpers in `app/lib/serial.mjs`). A recap opening, a draft outside the series range, and a last paragraph past 80 words (when the draft is in range) are marked "Holds publishing"; a stat table warns. They hold the Publish button only under the hard gate (Story settings), where a person clears each with Keep (`app/lib/gate.mjs` `openBlockersOf`); under the default soft gate they are a warning. Vale still runs on exported manuscripts and does not clear or hold a publish. The house draft target is 1,500 to 1,800 words (about 11 to 15 minutes at 120 to 140 words a minute); the platform hard limits are 1,000 to 5,000. "8 to 12 minutes" is the platform's Gold page figure (about 1,000 to 1,600 words), not the house target.

The browser review does not check sentence length against these limits, exposition runs, stock emotion, or voice drift. Those stay in Vale (and any later editorial tools) and do not block publish.

## System Notification Format

Write system prompts as brief, spoken-friendly callouts rather than ASCII tables (Vale `StorylineAudio.SystemAlertLength` checks `[SYSTEM: ...]` blocks):

```text
[SYSTEM: Skill Activated, Kinetic Pulse (Tier 2). Stamina: 42%.]
```

## Guardrails

> ⚠️ **No Blue-Box Stat Dumps:** Never output full character sheets, multi-column tables, or decorative ASCII borders inside episode prose.

> ⚠️ **Distinct Voice Signatures:** Give each recurring character a distinct sentence rhythm, vocabulary level, or verbal habit so listeners can distinguish speakers without repetitive dialogue tags.

> ⚠️ **Scope `.vale.ini` Strictly to Manuscripts:** Never apply `StorylineAudio` rules to `[*.md]` globally; always scope `.vale.ini` to `[episodes/*.md]` and `[drafts/*.md]` so wiki pages under `docs/` do not trigger false lint failures.
