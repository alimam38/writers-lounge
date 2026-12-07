---
title: Audio-First Style and System Formatting Rules
type: reference
created: 2026-12-06
updated: 2026-12-06
sources:
  - raw: serialized-audio-framework.md
verified_at: bf06362
---

Voice-narration constraints for Storyline drafts and publish-gate checks.

## Prose & Dialogue Targets

| Metric                     | Target / Limit                                        | Why It Matters for Audio                                           |
|:-------------------------- |:----------------------------------------------------- |:------------------------------------------------------------------ |
| **Episode Word Count**     | `1,200 – 2,000` words                                 | Matches 8–12 minute audio episode runtime.                         |
| **Action Sentence Length** | `<= 20` words                                         | Prevents narrator breathlessness and listener drift during fights. |
| **Exposition Ceiling**     | Max `3` sentences without dialogue or physical action | Keeps scenes kinetic and easy to follow by ear.                    |
| **System Alert Length**    | `1 – 3` lines max                                     | Prevents tedious voice-actor readouts of full RPG stat menus.      |

## System Notification Format

Write system prompts as brief, spoken-friendly callouts rather than ASCII tables:

```text
[SYSTEM: Skill Activated — Kinetic Pulse (Tier 2). Stamina: 42%.]
```

## Guardrails

> ⚠️ **No Blue-Box Stat Dumps:** Never output full character sheets, multi-column tables, or decorative ASCII borders inside episode prose.

> ⚠️ **Distinct Voice Signatures:** Give each recurring character a distinct sentence rhythm, vocabulary level, or verbal habit so listeners can distinguish speakers without repetitive dialogue tags.


