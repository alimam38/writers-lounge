---
title: Serialized Episode Architecture
type: concept
created: 2026-12-06
updated: 2026-12-13
sources:
  - raw: serialized-audio-framework.md
  - code: app/lib/review.mjs
  - code: app/lib/serial.mjs
  - ext: https://sherpa.pocketfm.com/academy/getting-started/content-guidelines-and-episode-norms
  - ext: https://sherpa.pocketfm.com/academy/earn/how-to-apply-for-a-gold-contract
verified_at: 63f33bb
---

Every episode is engineered for **about 11 to 15 minutes of audio narration (1,500 to 1,800 words)**, the platform's advice at 120 to 140 words a minute; the hard limits are 1,000 to 5,000 words. "8 to 12 minutes" is the figure on the platform's Gold application page and corresponds to about 1,000 to 1,600 words. Source: the Pocket FM / Sherpa Writer Academy norms and Gold pages (read 2026-11-26, recorded in the task notes `academy-teaching-points.md`, outside this repo). The academy gives 1,500 to 1,800 words in its norms article and 1,500 to 2,000 in its craft article. The house draft target is 1,500 to 1,800 words (locked 2026-12-13). That lock is a house rule, not a listener-science cliff. Episodes are never standalone short stories; they are continuous pressure chambers designed to compel immediate next-episode playback.

## Mandatory Episode Beat Structure

1. **The Cold Fallout (Words 1–150):** Pick up at the exact physical, verbal, or emotional second the previous episode ended.
2. **The Escalation Loop (Every 150–200 Words):** Introduce a new micro-turn—an obstacle, status challenge, hidden timer, or power complication. Never allow two consecutive beats of pure exposition.
3. **The Mid-Episode Shift (Words 700–1,100):** Flip the local power dynamic. Either the protagonist reveals a calculated edge, or an antagonist raises the stakes unexpectedly.
4. **The Engineered Hook (Final 50 Words):** Cut the scene at peak tension using the assigned type from [[cliffhanger-ledger]] (**Revelation**, **Reversal**, **Deadline**, or **Intrusion**).

## Audio & System Guardrails

> ⚠️ **Zero-Recap Rule:** Never summarize previous episodes in the opening lines. Listeners are bingeing back-to-back; recaps kill momentum immediately. The counted review (`app/lib/review.mjs`) blocks an opener that matches the recap phrases in `app/lib/serial.mjs`. Vale still errors on exported manuscripts and does not hold a publish.

> ⚠️ **Hook length vs hook type:** The counted review blocks a last paragraph past 80 words when the draft is already inside the series range. It does not check cliffhanger *type*. Rotation of Revelation, Reversal, Deadline, Intrusion is still the house rule on [[cliffhanger-ledger]], not implemented.

> ⚠️ **Audio-First Cadence:** Write for the ear, not the eye. Keep sentences under 20 words during action or confrontation. Use visceral sensory verbs and spoken dialogue instead of internal monologue walls.

> ⚠️ **No Stat-Sheet Dumps:** Never read out full character sheets or multi-line RPG menus. System notifications must be 1–3 punchy lines showing only the active skill, cost, or stat delta (`+2 Strength`).

> ⚠️ **Cliffhanger Rotation:** Check [[cliffhanger-ledger]] before drafting. Never use the same cliffhanger category in two consecutive episodes, and reserve **Revelation** or **Reversal** hooks for Paywall Gate episodes.
