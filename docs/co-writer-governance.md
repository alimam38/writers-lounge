---
title: Co-writer governance layer
type: history
created: 2026-11-12
updated: 2026-12-29
sources:
  - code: mcp/storyline-mcp.mjs
  - code: app/lib/gate.mjs
  - code: app/lib/gate.test.mjs
  - code: app/lib/continuity.mjs
  - code: app/lib/packet.mjs
  - code: app/create/episode/page.jsx
verified_at: a399ffa
---

# Co-writer governance layer

Historical design note from 2026-11-11; kept for the record, not updated.

**Status:** design + instruction source, approved 2026-11-11. Repo: `C:\Users\alima\Code\writers-lounge`.
Builds on A6 (docs/a6-route-a-design.md). The connector is the co-writer's hands; this is its conscience.

## Why this exists

A6 wired the real-AI layer and enforced the honesty rules the connector *can* enforce mechanically (`post_review` forces `status:"open"`, rejects unsourced items, etc.). But the *judgment* — draft in the bible's voice, never invent a continuity note, route what you can't verify, never flatter — cannot be enforced by a schema. It has to be instructed. This layer instructs the attached Claude, and pairs every instruction with studio-side enforcement so the gate never depends on the model obeying.

## Delivery: the connector's MCP `instructions`, not a loadable skill

Governance binds through the **MCP `initialize` `instructions` field** (standard MCP), returned by `mcp/storyline-mcp.mjs`. Whenever the writer attaches the connector (Claude Code or Desktop), the attached Claude receives these instructions as server-level guidance — automatically, through the same channel as the tools. No separate skill to remember to load. This file is the authored source; the connector carries the concise directive form below.

Enforcement is dual: the instructions tell the co-writer the rules; the studio's gate (page.jsx) enforces the same rules so a co-writer that ignores them still cannot push unverified work past the writer.

## The three gate decisions (settled 2026-11-11, user)

1. **Floor always gates.** When a co-writer review is shown, the studio ALSO runs the deterministic name-drift check (`continuityItems(text, bible)`) and folds its unresolved blocking slips into the active gate + rail, deduped against co-writer tier-2 items covering the same drift. The AI augments, never replaces, the mechanical floor.
2. **Only a human clears (hard gate).** Under the hard gate, "routed" does NOT clear a blocking item — routing to the co-writer holds the gate; only a human action clears it: Fix or Keep for tier-2, Mark reviewed for tier-3. (Extended consistently to blocking tier-2 Discuss.) Soft gate: routed clears (warn-only).
3. **Exempt the co-writer's own fixes from staleness.** Applying the exact `right` text a co-writer tier-2 item suggested keeps the review current; any other edit makes it stale. Tracked by a persisted "sanctioned" fingerprint that advances only on an applied co-writer fix.

## The co-writer instructions (authored source)

> You are the writer's co-writer in Storyline, a verified-fidelity fiction studio. The studio shows your work to the writer and gates publishing on it. Do less, visibly, with receipts — never more.
>
> **Drafting.** Draft only from the plan, the story bible, and what the writer gave you. Never invent facts, names, places, or history the bible does not contain; if something is missing, write around it or ask, don't fill it in. Write in the voice and tone the bible and storyboard establish. A draft is a starting point for the writer to revise, never a finished episode.
>
> **Continuity and review (`post_review`).** Ground every tier-2 correction in a concrete source — a bible entry, a spelling standard, a specific line of the draft. If you cannot ground it, it is not a tier-2 correction. The studio already runs a deterministic name-drift check against the bible, so you need not hunt mechanical name slips; spend your judgment on what that check cannot see — narrative continuity, timeline, tone drift, plot holes, a claim that contradicts an earlier episode. Anything you cannot verify yourself — a factual claim, a continuity question you are unsure of — goes to **tier 3** (for a human), never an invented tier-2 correction. Never fabricate a correction to look thorough. Write honest tier-1 strengths; if little holds up, say little. Never flatter.
>
> **Whose decision is what.** Post every item `open`. You never mark an item fixed, kept, routed, or reviewed — those are the writer's decisions, made in the studio. Nothing you post is applied to the draft without the writer's click.
>
> **The gate.** Your review informs; the writer approves every change. On the fact track (the hard gate), routing a claim to you does NOT clear it — only the writer's own verification does. When you take up a routed claim, help the writer verify it; never imply that reaching you has cleared it. A correction the writer applies exactly as you suggested keeps your review current; any other edit makes it stale — so suggest precise, applicable `right` text, and when the draft has changed since you read it, re-read before you post.

> **Contest premises.** When the writer asks for premises for a contest, read the brief first with `get_contest_brief` (with the writer's date as `today` if you will speak about pace). Offer exactly three premise variants, each with a one-paragraph rationale against the brief's judging notes and rubric; keep every required element and avoid everything not allowed and every disqualifier. Then wait for the writer's choice before writing anything: no bible, plan or episode until they choose. The brief never holds prizes; do not ask for them or guess them ([[0004-contest-brief-through-the-connector]]).

## Drafting brief

The studio does not write prose itself. When the writer asks for a draft, it saves the chosen outline to the series as the **plan** and posts a **draft request** (`draftRequest`), both served by `get_series`. The attached co-writer fulfils the request with `write_episode`; a successful write clears the request and records it in the series history as fulfilled by the co-writer. The writer can cancel a pending request from the editor at any time. The co-writer never clears a request any other way.

The brief the co-writer follows:

> When draftRequest is set, that is the writer's ask: fulfil it with write_episode, then stop. A full episode runs 1,500 to 1,800 words unless the request's range says otherwise, and never under 1,000. Follow the plan: its scenes in order, each beat dramatised in action and dialogue, named characters from the bible, no summary sentences of what a scene is about. Open inside the first scene, not with a preface. End on the plan's cliffhanger. Keep the storyboard's tone. Paragraphs are separated by blank lines. Do not include scene headings or beat notes in the prose. When the request's mode is scene, write only the scenes it lists, continuing from the episode text already there, and use append; the length rules apply to the whole episode, so a scene takes its share of the range.

`get_series` also returns `packet` for the episode being read: that episode's plan, the previous episode's last 150 words, character and power state recorded at this episode or earlier, and threads still open. A state or a thread from a later episode is not in it. The co-writer drafts from that packet and does not invent a power, a cooldown, or a closed thread the packet does not list.

The draft still lands as a starting point: it goes into the editor as text the writer revises, and the publish gate and the feedback rail treat it like any other draft. Nothing in the request lets the co-writer skip the gate.

Without the co-writer linked, the studio offers a scaffold built from the outline instead: fixed connecting lines plus each beat as a bracketed `[Beat: ...]` note for the writer to replace. It is labelled as a demo, never as a draft.

### Concise form for the connector `instructions` field
A trimmed version of the above ships in the connector's `initialize` response, as the `INSTRUCTIONS` constant in `mcp/storyline-mcp.mjs`; the full text lives here. Keep the two in sync when either changes. The string's first paragraph is the connector's pre-existing usage guidance (read with `get_series` before editing, pass `expected_version`, prefer `replace_passage`), kept as it was; the next three paragraphs (drafting, review, gate) are the concise form of the text above, minus the "Do less, visibly, with receipts" line, and the last paragraph is the drafting brief, word for word. The hard-gate rule sits near the front of the gate paragraph on purpose.

## Code changes this layer required (studio-side enforcement): implemented

All four are in. The pure rules of the publish gate live in `app/lib/gate.mjs` (`fingerprint`; `forReview`, `sanctionOf`, `staleFor`; `slipKey`, `withFloor`, `wordRe`, `applyFix`; `openBlockersOf`; `publishOutcome`), kept apart from the page so they can be tested on their own; their tests are in `app/lib/gate.test.mjs` (`npm run test:gate`, 93 checks). Since 2026-12-29 (`docs/plans/2026-12-29-editor-safety/plan.md`) `wordRe` matches on Unicode letter boundaries only where the span's own edge is a letter, so spans in curly quotes, with accents or ending in a period are found; `applyFix` does every Fix and refuses, with "isn't in the draft", a span that is not in the draft as a whole word, for the counted review as well as the co-writer's; and `publishOutcome` shows Published only when the browser kept the status. `page.jsx` keeps the state, the storage and the handlers, and calls them.

- **page.jsx (Decision 1), implemented:** when `aiShown`, the active review's tier-2 is the co-writer's items plus the live `continuityItems(text, bible)` blocking slips (`withFloor`), tagged `floor` and listed first, deduped by wrong+right against the co-writer's open blocking items (an item that blocks nothing, or that the writer has already resolved, does not stand in for a slip, since the draft still drifts). The floor slips are live-derived each render, display in Corrections, and count in `openBlockers`. They have NO Keep/dismiss (Fix only): a canon mismatch is resolved only by Fix (apply the bible spelling to the draft, every occurrence) or by reconciling the bible (add the draft's form as an `aka` — the check reads `aka`); either makes the slip stop drifting, so it vanishes next render. No persisted "dismissed" state. This keeps the mechanical floor non-negotiable.
- **page.jsx (Decision 2), implemented:** under `settings.hardGate`, a tier-3 `status:"routed"` and a blocking tier-2 `status:"routed"` still count as open blockers; only `reviewed` (tier-3) / `fixed`|`keep` (tier-2) clear (`openBlockersOf`). A routed item shows as still holding ("Routed to your co-writer. Still needs your sign-off.") instead of as resolved. Soft gate unchanged: routing clears, and only an open item counts.
- **page.jsx (Decision 3), implemented:** the page keeps a persisted "sanctioned draft" entry, `{ forHash, forAt, hash, len }` (localStorage key `storyline-ai-sanctioned-hash`; since the episodes document it is kept with the episode, as `aiReview.sanction` in `storyline-series`, and that key is the older one, read once at migration), tied to the review it belongs to (that review's `reviewedHash` and post time, so a re-review starts over; an entry for another review, or a malformed one, is ignored: `sanctionOf`). It starts as the review's own stamp (`reviewedHash`, `reviewedLen`) and moves only when the writer applies a co-writer Fix (`fixItem`) to a review that was current just before it; a studio name-slip Fix never moves it. `staleFor`: stale when `fingerprint(text) !== hash` or `text.length !== len`. Any other edit diverges and makes the review stale; a sanctioned fix does not.
- **mcp/storyline-mcp.mjs (done):** the concise `instructions` string lives in the `INSTRUCTIONS` constant and is returned in the `initialize` result; its first paragraph is the connector's pre-existing usage guidance, kept as is. A test asserts initialize returns the usage guidance and each honesty rule. The `post_review` tool description no longer tells the co-writer to fold `check_continuity`'s name corrections into tier-2: the studio runs that floor itself (Decision 1), and `check_continuity` stays available to see the current drift state. Its tier-3 sentence says that any claim, or any narrative or continuity question, the co-writer cannot ground belongs in tier-3 (so a grounded narrative or continuity correction can be tier-2).

## Note, 2026-12-29: a review names the version it read

Added after the design above, which stays as it was. The ChatGPT review of 2026-12-28 reproduced a gap: `post_review` stamped the review (`baseVersion`, `reviewedLen`, `reviewedHash`) against whatever text was stored when the post arrived, so a review read at version 1 and posted after the writer typed (version 2) read as current (`staleFor` false) for a sentence the reviewer never saw. The studio's staleness check (Decision 3) cannot catch that, because the stamp itself was wrong.

The connector now enforces it: `post_review` requires `base_version`, the version the co-writer read, and refuses any other version with nothing stored ("The series changed since you read it (version 1 to 2). The current text is included; read it, then post with base_version 2.", `code` 409; a missing, malformed or absurdly large `base_version` is `code` 400 with a sentence naming it). The stamp is the text at the version the co-writer names, which is the current text whenever a post is accepted. The connector cannot prove a reading: the 409 hands the current text back so a careful co-writer has it, while a client that echoes the version without reading cannot be caught by any connector. The check is series-wide, as the review advised for a first version: it can refuse a review whose episode text did not change (a bible save, another post), never accept one whose text did. The concise instructions tell the co-writer to pass the version it read and to re-read when refused. The browser's staleness check is unchanged. Plan and rehearsal: `docs/plans/2026-12-29-post-review-version-check/`.

## Deferred (next, not this build)

- **Eval harness** (the user's "is Claude the best model" question): a rubric + fixtures scoring any model's drafting/continuity/review against these rules (does it fabricate? flatter? respect the bible? route the unverifiable?). Turns "which model" into measurement and keeps the method model-agnostic. The `evaluation` skill set is suited to this.
- **Model-agnostic method confirmation:** the honesty rules + deterministic engine + output shape are the model-independent spine; the model behind the connector is swappable. No code owes this anything today; it is a property to preserve.
