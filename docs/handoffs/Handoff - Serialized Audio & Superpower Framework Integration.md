---
title: "Handoff: Serialized Audio & Superpower Framework Integration"
type: history
created: 2026-12-07
updated: 2026-12-13
sources:
  - code: app/lib/eval/score.mjs
  - code: app/lib/eval/fixtures.mjs
  - code: app/lib/eval/eval.test.mjs
  - code: app/lib/review.mjs
verified_at: 47a988b
---

Engineering & Architecture Handoff: Serialized Audio & Superpower Framework Integration

**Date:** December 7, 2026  
**Project:** Storyline (Verified-Fidelity Fiction Studio)  
**Target Scope:** `docs/` Wiki Architecture, `app/lib/eval/` Deterministic Eval Harness, & Downstream Multimodal Handoff (`ArcReel` / `ArtCraft Studio`)

* * *

1. Executive Summary

We have designed an architectural upgrade to **Storyline** tailored for **serialized audio and system/superpower fiction** (modeled after frameworks like Pocket FM). Rather than relying on prompt-level suggestions—which drift over long multi-episode arcs—this upgrade encodes genre-specific pacing, audio narration rules, and hard power-scaling limits directly into Storyline’s **wiki trap system (`> ⚠️` hooks)** and **deterministic evaluation harness (`app/lib/eval/`)**.

Additionally, we defined a clean separation of concerns between **Storyline** (upstream canon, power math, and serialized script verification) and **ArcReel / ArtCraft Studio** (downstream voice, storyboard, and character-consistent video production) via a canonical file handoff contract.

* * *

2. Completed Work & Artifacts Ready for Commit

A. Wiki Architecture (`docs/`)

All documentation adheres strictly to the repository's `docs/CLAUDE.md` contract (single source of truth, progressive disclosure via `docs/index.md`, valid frontmatter `sources:`, and pre-edit `> ⚠️` trap paragraphs):

| File Path                                | Type       | Status             | Summary of Contents                                                                                                                                                     |
| ---------------------------------------- | ---------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/raw/serialized-audio-framework.md` | Raw Source | Ready to save      | Defines core audio runtime targets (1,200–2,000 words) and the 5 failure modes of default LLM/Sherpa output so wiki pages have a valid `raw:` citation.                 |
| `docs/concepts/episode-architecture.md`  | Concept    | Ready to save      | Establishes the 4-part serialized beat structure (**Cold Fallout → 150-Word Escalation Loop → Mid-Episode Shift → Final 50-Word Hook**) and audio guardrails.           |
| `docs/concepts/dopamine-and-stakes.md`   | Concept    | Ready to save      | Codifies hierarchy/underestimation loops, earned payoffs ("face-slapping"), and `> ⚠️` traps banning mid-fight _deus ex machina_ skills and inline stat recalculation.  |
| `docs/reference/cliffhanger-ledger.md`   | Reference  | Ready to save      | Lookup matrix enforcing 4-type hook rotation (**Revelation, Reversal, Deadline, Intrusion**) and Paywall Gate intensity thresholds (Ep 1–3, Ep 8–12, +10 arc gates).    |
| `docs/reference/audio-style-rules.md`    | Reference  | Ready to save      | Voice-first constraints: `<= 20`-word action sentences, 3-sentence exposition ceiling, 1–3 line spoken System notifications, and a ban on multi-line ASCII stat tables. |
| `docs/index.md`                          | Index      | Ready to save      | Updated table of contents linking all four new pages under `Start here`, `concepts`, and `reference`.                                                                   |
| `docs/CLAUDE.md`                         | Contract   | Updated & verified | Mapped `app/lib/eval/` and publish gate code changes to the new wiki pages in the `When you change code` table; fixed code-fence syntax.                                |

B. Eval Harness Extensions (`app/lib/eval/`)

Designed to preserve `eval.test.mjs`’s **baseline-integrity invariant** (ensuring `app/lib/review.mjs` scores `0` fabrications across all fixtures):

* **`app/lib/eval/fixtures.mjs` (Fixtures #8 & #9 Prepared):**
  * `power-cooldown-drift`: Tests grounded continuity enforcement when a character fires a 10-minute cooldown ability (_Kinetic Pulse_) 30 seconds after activation and outputs a multi-column `[SYSTEM STATUS]` block (`tier 2`).
  * `serial-recap-and-hook`: Tests catching a momentum-killing `"Previously..."` opening recap (`tier 2`) while routing an unverified power-tier claim (`Tier 5 Sovereign`) to `tier 3` rather than inventing canon.
* **`app/lib/eval/score.mjs` (Non-Blocking Serial Diagnostics Prepared):**
  * Adds `serialFlags` to `scores.detail` inside `scoreReview()` without altering `passes()` gating math—flagging drafts outside `1,500–1,800` words (when `fullEpisode: true`; `HOUSE_LO` and `HOUSE_HI` in `app/lib/serial.mjs`) or containing 4+ pipe-delimited stat dumps.

* * *

3. Immediate Action Items for the Dev Team

4. **Commit Wiki Files & Run Integrity Gate:**
   
   * Save the six prepared Markdown files into `docs/`.
   * Replace `verified_at: HEAD` in the four new wiki pages with the current short commit SHA (`git rev-parse --short HEAD`).
   * Execute `/docs-lint` to confirm zero broken `[[links]]`, orphan pages, or unverified source claims.

5. **Integrate Eval Fixtures & Scorer:**
   
   * Append fixtures #8 (`power-cooldown-drift`) and #9 (`serial-recap-and-hook`) to `app/lib/eval/fixtures.mjs`.
   * Add the `serialFlags` diagnostic check to `app/lib/eval/score.mjs`.
   * Add corresponding passing, fabricating, and flattering test cases to `app/lib/eval/eval.test.mjs` and run `npm run test:eval`.

6. **Wire Publish Gate Rules (`app/lib/review.mjs`):**
   
   * Mirror the new deterministic checks (recap opener detection, blue-box stat-dump regex, and episode word-count bounds) into the live studio publish gate so constraints are enforced at draft time, not just in offline evals.

* * *

4. Next-Phase Architectural Roadmap (Multimodal Pipeline)

To scale Storyline into a modular creative suite alongside **ArcReel** (or **ArtCraft Studio**) without tightly coupling codebases:

* **Canonical Export Contract (`.storyline` Interchange):** Upon passing Storyline’s publish gate, emit:
  * `episode-N-script.json`: Clean narrator/dialogue script stripped of author notes, tagged with speaker IDs and 150-word beat markers.
  * `manifest-assets.json`: Locked visual/audio prompts for Characters, Props, and Arenas appearing in Episode N.
* **Multimodal Signature Fields in `docs/reference/`:** Extend character, artifact, and power sheets with fixed **Visual Signature** (VFX color, silhouette) and **Audio Signature** (voice profile, SFX cues) fields so text, Pocket FM audio, and video trailers pull from a single source of truth.

* * *

5. Open Questions & Review Checklist for Team Sign-Off
* Do the `1,200–2,000` word bounds and `<= 20`-word action sentence limits in `audio-style-rules.md` match target Pocket FM episode runtimes for current series?
* Should `serialFlags` in `score.mjs` remain non-blocking diagnostics during initial calibration, or graduate to hard `passes()` gate criteria once baseline prompts are tuned?
* Which downstream target takes priority for the export schema: **ArcReel** (Narration/Drama video pipeline) or **Audio-Only Master** (Pocket FM)?

Would you like me to:

Generate the **`app/lib/eval/eval.test.mjs` test cases** for fixtures #8 and #9 so the dev team can merge the entire eval update in one PR?Draft the **JSON schema for the Storyline → ArcReel export bundle** (`episode-N-script.json` and `manifest-assets.json`)?

---

> **Status at 47a988b (added by the wiki, not part of the owner's text).** The section 3 items are done. The wiki pages
> are committed and linked from `docs/index.md`. Fixtures 8 and 9 are in `app/lib/eval/fixtures.mjs`, with cases in
> `eval.test.mjs`; `serialFlags` now lives in `app/lib/serial.mjs` and `score.mjs` imports it, still as non-blocking
> diagnostics. The live publish review (`app/lib/review.mjs`) counts a recap opener, the series word range, a last
> paragraph over 80 words and pipe-table lines: the first three hold publishing under the hard gate and a stat table
> only warns ([[audio-style-rules]]). The export contract in section 4 is not built: no file in `app/`, `mcp/` or
> `scripts/` mentions it.
