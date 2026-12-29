---
title: "Writer's Lounge build spec: writing-studio parity and punch list"
type: history
created: 2026-11-12
updated: 2026-12-29
sources:
  - code: app/create/episode/page.jsx
  - code: app/create/chat/page.jsx
  - code: app/create/dashboard/page.jsx
  - code: app/story.js
  - code: app/data.js
  - code: app/journey.jsx
  - code: app/lib/review.mjs
  - code: mcp/storyline-mcp.mjs
  - code: mcp/README.md
  - code: next.config.mjs
  - code: package.json
verified_at: a399ffa
---

# Writer's Lounge — Build Spec: Writing-Studio Parity + Punch List

Historical design note from 2026-11-09; kept for the record, not updated.

**Status:** draft for review
**Date:** 2026-11-09
**Scope:** what to build into writers-lounge to reach parity with the writing-studio prototypes, plus the list of components that exist but are not finished.

**How this doc is grounded.** Part B (unfinished components) is verified against the current code with file:line citations from a read pass on this repo. Part A (missing features) is specified from the two writing-studio prototypes (`studio/fiction-studio.html`, `studio/verified-fidelity-studio.html`) and the design decisions recorded in the writing-studio `CLAUDE.md`. Where a claim comes from an earlier inventory and was not re-read this pass, it says so.

---

## 0. Feasibility verdict

**Question: can this be fixed and made completely functional?**

Short answer: the whole deterministic product can, with no new infrastructure. The one thing that cannot be "completely functional" without a decision from you is **real AI writing and continuity-checking**, because those need live model calls. The decision is which of two routes to take, and it is yours to make.

### Layer 1 — the deterministic shell and features: yes

Everything the writing-studio prototypes do is deterministic UI logic: the publish gate, the journey ladder, the three-tier feedback rail, the continuity check, the settings, the ownership panel. None of it needs a model. It is React state and client-side rules. I can make every control do what it claims, add the missing features (Part A), and close the unfinished ones (Part B). No backend, no API key, no cost per use. This is buildable start to finish.

### Layer 2 — real AI: a fork only you can resolve

The website preview calls **no model at all** today. `app/story.js:1` says "no AI is called"; `app/lib/review.mjs:1-3` says "No AI reads it." The ideas, outline, draft, chat replies and review are all scripted or counted. The one real-write path that exists is the **MCP connector** (`mcp/storyline-mcp.mjs`), a separate Node process on 127.0.0.1 that lets an external agent read and edit the series file. Note that even the connector does not call a model itself; it is a bridge an external Claude drives.

So "make the AI completely functional" is a yes with a fork:

| | Route A — connector-driven (what exists) | Route B — backend-driven |
|---|---|---|
| Where the model runs | An external Claude attached to the MCP connector on localhost | A server the site owns, holding an Anthropic key |
| New infrastructure | None. The connector already works. | A host and a key. Static export (`next.config.mjs:3 output: "export"`) has no server runtime, so this means either dropping static export for Next.js server mode, or standing up a small sibling API. |
| Who gets real AI | You, while the connector is running and Claude is attached | Any visitor to the deployed site |
| Cost | None beyond your own Claude use | Per-call model cost, plus hosting |
| Matches | The current build | `spec/fiction-studio-app-spec.md`'s "real" column (draft + continuity endpoints) |

**The prototypes were never real-AI either** — they are static mockups. So Route A already delivers the thesis as a working control surface: you run the connector, Claude does the real drafting and continuity-checking through the MCP tools, and the website is your editor and gate. Route B is what turns it into a product a stranger can use without attaching an agent.

### Recommendation

Build Layer 1 in full (it needs no decision), wire the real-AI features to **Route A** first (the connector exists, so this is mostly plumbing settings and continuity into the MCP tools), and defer Route B until the UX has proven itself. Decide Route B only when you want public, agent-free use.

---

## Part A — Missing from the writing-studio prototype

Each feature lists what it is in the studio, why it matters, the spec, acceptance criteria, and whether it needs the real-AI layer.

### A1. Published state and publish gate

**In the studio.** `fiction-studio.html` has a soft gate ("Publish now" stays enabled); `verified-fidelity-studio.html` has a hard gate ("Publish without the check" is disabled) so the authority check cannot be skipped. The studio `CLAUDE.md` records this as deliberate: fact-heavy content must not skip the authority check.

**In writers-lounge today.** No published state exists at all (verified: no `published`/`status` field in `episode/page.jsx:210-248`; no publish-related localStorage key). "Publish" (`episode/page.jsx:533`) is gated only on `words >= 1000` and opens the voice picker; only the voice choice persists. The dashboard's "episodes" count is derived from word count (`dashboard/page.jsx:36`), not from a real publish event.

**Spec.**
- Add an episode `status` field: `draft` to `review` to `published`, persisted (localStorage key `storyline-episode-1-status`, and in the MCP series file for Route A).
- Publish becomes a real transition that sets `status = published` and a `publishedAt` timestamp, then runs the existing voice flow as a follow-on.
- Gate: an episode may be published only when (a) word count meets the floor, and (b) the feedback rail has been run and its blocking tier (A3 tier 3) is clear. For the fiction track this is a **soft** gate (publishing with open items warns but is allowed). Keep a **hard** variant available as a per-series setting for fact-heavy content, matching verified-fidelity-studio.
- Dashboard reads the real `status`, not word count, to decide "episodes: 1".

**Acceptance.** Publishing an episode sets a durable `published` status visible after reload; the dashboard reflects it; the hard-gate setting disables the publish control while tier-3 items are open.

**Done 2026-11-10:** published state is implemented — the Publish control now persists a `{ status, publishedAt }` via `doPublish` in [app/create/episode/page.jsx](../app/create/episode/page.jsx), gated on `words >= MIN_WORDS` and the feedback gate being clear; the dashboard reads it. B4 (Publish no-op) is resolved by this.

**Real-AI needed?** No.

### A2. Journey ladder (progression spine)

**In the studio.** A rung ladder: Create series to Publish ep1 to milestones at 10K / 30K / 50K / 70K / 90K / 110K words to contract results to earnings. The studio `CLAUDE.md` added it because the product lacked a progression spine.

**In writers-lounge today.** Only a static "50K words to Gold Contract" line on the dashboard; no rungs, no progress.

**Spec.**
- A `JourneyLadder` component on the dashboard with ordered rungs. Each rung has: label, threshold (word count or event), and a state (locked / current / cleared).
- Rungs: Series created, Episode 1 published, then cumulative-word milestones 10K/30K/50K/70K/90K/110K, then Contract, then Earnings.
- State is derived from real data: series existence, episode `status` (A1), and cumulative published word count. No invented figures. The Contract and Earnings rungs are shown as locked placeholders until a real signal exists; do not display fabricated amounts.
- Build DOM via `createElement`/`textContent`, no `innerHTML`, consistent with the studio hook.

**Acceptance.** Each rung lights up from real state; publishing episode 1 clears its rung; word milestones clear as cumulative published words cross them; no placeholder rung shows a fabricated number as if real.

**Done 2026-11-10:** `JourneyLadder` ([app/journey.jsx](../app/journey.jsx)) is on the dashboard — rungs for series created, episode 1 published, and the 10K / 30K / 50K / 70K / 90K / 110K word milestones, each lit from real state; contract and earnings shown as locked placeholders.

**Real-AI needed?** No.

### A3. Three-tier feedback rail with explanation per item

**In the studio.** The studio `CLAUDE.md` names this as the core principle: collaborative review plus explanation on every item, never blind acceptance. Three tiers:
- Tier 1 — "What holds up" (strengths).
- Tier 2 — "Corrections", each as Keep / Fix with the wrong text, the right text, and a source, plus a Discuss affordance that routes to the co-writer, never auto-apply.
- Tier 3 — "Open for a human", action = route to a person, no auto-apply.

**In writers-lounge today.** A flat counted review (`review.mjs`): STRENGTHS / SUGGESTED IMPROVEMENTS / SPELLING. No per-item explanation, no wrong-to-right, no source, no discuss, no human-routing tier. Keep/Fix exists only on spelling.

**Spec.**
- Redesign the right-rail feedback into three tiers with the studio's labels and structure.
- Each tier-2 item is an object: `{ id, span, wrong, right, why, source, status: open|keep|fixed }`. "Why" is required on every item (the never-blind principle). "Source" is required for fact-heavy items; for fiction it is the continuity source (A4) or the craft rule invoked.
- Keep leaves the text; Fix applies the `right` text to the named span; Discuss opens the co-writer thread for that item (Route A: hands the item to the attached Claude via the MCP connector; Route B: the backend).
- Tier 3 items block the hard gate (A1) until resolved or explicitly routed to a human.
- Deterministic source today: tier 1 and tier 2 (spelling, length, repetition, dialogue balance) can be generated by the existing counting engine, restructured into this shape. The *judgment* items (continuity, factual corrections with a real source) need the real-AI layer; until then, show them as "needs review by your co-writer" rather than fabricating a correction.

**Acceptance.** Every shown item carries a "why"; tier-2 items show wrong-to-right with a source and support Keep/Fix/Discuss; tier 3 blocks the hard gate; nothing is auto-applied without a click.

**Real-AI needed?** Partly. The counted items do not; the judgment items (continuity, sourced factual corrections) do.

### A4. Continuity check against a story bible

**In the studio.** The fiction analog of verified fidelity: the draft is checked against a canon (the story bible), and mismatches surface as tier-2/tier-3 feedback. The studio `CLAUDE.md` frames the fact-heavy gate as the same idea for nonfiction.

**In writers-lounge today.** None. The storyboard is templated from chat answers (`story.js:90`), and there is no canon source to check against.

**Spec.**
- Introduce a **story bible** as a real, editable artifact: characters, world facts, timeline, names, established details. Persist it (localStorage `storyline-bible`, and the MCP series file for Route A). Seed it from the existing storyboard answers, then let the writer edit it.
- A continuity check compares the draft against the bible and emits tier-2 items (`wrong` = what the draft says, `right` = what the bible says, `source` = the bible entry, `why` = the contradiction).
- Deterministic first pass: name and established-fact mismatches can be caught by string/rule checks against the bible (no model). Narrative continuity (tone drift, character-voice drift, timeline logic) is the real-AI part.

**Acceptance.** Editing the bible is durable; a draft that contradicts a bible entry produces a tier-2 item citing that entry; clearing or routing the item is required before a hard-gate publish.

**Real-AI needed?** Partly. Fact/name mismatches do not; narrative continuity does.

### A5. Ownership / IP panel

**In the studio.** `fiction-studio.html` carried ownership settings (your IP, your control).

**In writers-lounge today.** Not present as a panel; HANDOFF notes writing is saved locally and sign-in is pretend.

**Spec.**
- An Ownership panel in settings stating, in the writer's own terms, what is theirs: the series, the bible, the drafts. Persist the writer's declared license/ownership choice with the series.
- Keep your entity distinctions intact: do not collapse the methodology, the IP holder, and the operating entity into one line. This panel is about the writer's work, not about the platform's entities.

**Acceptance.** The panel persists an ownership choice with the series and is readable after reload; copy does not conflate distinct entities.

**Real-AI needed?** No.

### A6. (Optional) Real-AI layer — draft and continuity endpoints

**In the studio spec.** `spec/fiction-studio-app-spec.md` marks editable editor / draft endpoint / continuity-check endpoint / model client as the "real" column. writers-lounge built the editor but stubbed the model calls.

**Spec — Route A (recommended first).**
- Extend the MCP connector so the attached Claude performs: (1) real drafting from the outline and bible, (2) the continuity check against the bible, (3) the tier-2/tier-3 judgment items. Most of the tools exist (`write_episode`, `replace_passage`, `review_episode`); add a `check_continuity` tool that takes the draft and bible and returns structured items in the A3 shape. **Done (deterministic) 2026-11-10:** `check_continuity` is in the connector; it runs the deterministic name check against a passed-in bible and returns tier-2 items in the A3 shape. Real-AI drafting and the judgment items remain for Route A.
- The website sends the draft, bible, and settings to the connector and renders what comes back. The human still approves every apply.

**Spec — Route B (defer).**
- Stand up a server with an Anthropic key and endpoints `/draft`, `/review`, `/check-continuity`. Requires dropping static export or adding a sibling API. Same request/response shapes as Route A so the UI does not change.

**Acceptance.** With the connector running (A) or the backend deployed (B), "Write" produces a model-written draft, and the feedback rail shows real continuity and correction items with sources; with neither, the app falls back to the scripted demo and says so.

**Real-AI needed?** This *is* the real-AI layer.

---

## Part B — Unfinished components (verified against current code)

Each row: current state (file:line), what is needed, acceptance.

### B1. Settings word-range is not wired to drafting

- **Now.** The dialog says "Storyline aims for this range when writing an episode draft" (`episode/page.jsx:166`), but drafting (`draftScenes(outline, answers)`, `story.js:180`; `writeEpisode`/`startWriting`/`finishWriting`, `episode/page.jsx:403-426`) never reads `settings.range`. The range feeds only review wording (`:319`) and a label (`:686`). `scenes` and `autoFeedback` *are* wired (`:290`, `:437`).
- **Needed.** Either make `draftScenes` honor the target range (expand/compress scene text toward it) or correct the dialog copy to say the range guides review, not drafting. If the real-AI layer lands, pass the range into the draft call.
- **Acceptance.** The dialog's claim matches behavior: changing the range changes the draft length (or the copy no longer claims it does).

### B2. Chat "Stop" drops the pending answer

- **Now.** Stop clears the reply timer (`chat/page.jsx:150`); the callbacks that set `answers` and advance `step` live inside that timer (`:44-51`, `:60`, `:68`), so they never run. The interview does not advance. Nuance: the typed answer is kept in state under its key until the next message overwrites it.
- **Needed.** Move the state commit (set answer, advance step, append next question) out of the timer, or have Stop finalize the pending answer before cancelling. Decide the intended semantics: Stop = cancel the bot's "thinking" animation but keep my answer, vs Stop = discard. The studio reply style and the "collaborative" principle argue for keep.
- **Acceptance.** Pressing Stop leaves the interview in a consistent state (answer saved, step advanced, next question shown) or clearly discards with a visible cue; no silent dead-end.

### B3. Chat page does not load the saved storyboard (data loss)

- **Now.** `chat/page.jsx` omits `loadBoard` from its imports (`:6`), starts `answers` empty (`:23`), and saves whatever `answers` holds once `answers.idea` is set (`:91`). After a reload, the next idea overwrites the stored board (`story.js:55-58`).
- **Needed.** Load the saved board on mount and merge, so returning to chat continues the existing series instead of silently replacing it.
- **Acceptance.** Reloading the chat page and typing does not destroy an existing storyboard; prior answers are present.

### B4. Publish is a no-op

- Covered by A1. Listed here too because it is an *unfinished* control, not only a missing feature: the button exists and implies a publish but performs none.

### B5. MCP connector: constraints not enforced, missing args become "undefined", no token

- **Now.** The advertised input-schema constraints (required fields, minLength, maxLength, enum) are not enforced in `callTool` (`storyline-mcp.mjs:149-182`). Verified by running the tools against a scratch data folder: `set_episode_title({})` wrote the title `"undefined"`; `write_episode({mode:"append"})` appended `"undefined"`; `replace_passage({find:"..."})` replaced with `"undefined"`; `write_episode({mode:"replace"})` turned the whole episode into `"undefined"`; empty title accepted (no minLength). What *is* enforced: the `mode` enum, and `expected_version` for replaces (`:135-142`, `:165-166`). `set_episode_title` also ignores `maxLength 120` (`:161`) while the HTTP PUT path truncates to 120 (`:292`). The link has host, loopback and origin checks plus a fixed `x-storyline: 1` header (`:245-272`) but **no token** (grep `token|secret|auth`: 0 hits).
- **Needed.** Validate args against the declared schema before mutating (reject missing required fields with a clear error instead of coercing to the string `"undefined"`); apply minLength/maxLength consistently with the HTTP path; decide whether a per-session token is wanted on top of the loopback checks (loopback-only is defensible for a localhost tool, but say so deliberately).
- **Acceptance.** A call with missing required args is refused with a readable message and writes nothing; title length is bounded the same way on both paths; the auth posture is a stated decision, not an accident.

### B6. Editor "Stop" does nothing during the pre-stream delay

- **Now.** During the 1.3s delay before streaming (`episode/page.jsx:418-424`), `stop()` (`:444-447`) finds `stream` null and `ideasDone` true, so it returns without cancelling; the stream still starts. The `later()` timers are only cleared on unmount (`:255-256`).
- **Needed.** Make Stop cancel the pending pre-stream timers too, so an early Stop actually stops.
- **Acceptance.** Pressing Stop during the delay prevents the stream from starting.

### B7. Stale docs and identity

- **Now.** `mcp/README.md:16` and `:25` point node at `C:\...\Dropbox\...\Writer's Lounge\app\mcp\storyline-mcp.mjs`, a path that does not exist in this layout (the connector here is `mcp/storyline-mcp.mjs`). `README.md:53` says "From the `app` folder: `npm run test:mcp`", but there is no `app/package.json`; the script is at the repo-root `package.json:8`. `package.json:2` name is `"story-studio-landing"`, not the brand. `HANDOFF.md:62` notes the project card claims TypeScript though the app is plain JS (no tsconfig, no .ts files).
- **Needed.** Fix the README paths to the real `mcp/storyline-mcp.mjs` and root scripts; rename the package to the brand (`writers-lounge` or `storyline`); correct or remove the TypeScript claim.
- **Acceptance.** Following the README verbatim connects the MCP server and runs `npm run test:mcp` without path edits; package name matches the product.

**Resolved 2026-11-10:** run-location wording now reads 'from the project root' in both `mcp/README.md` and `HANDOFF.md`; `test:mcp` is a root-`package.json` script, with no `app/package.json`. (Run-location part only; the Dropbox paths, the `story-studio-landing` package name, and the TypeScript card claim remain open.)

**Resolved 2026-12-29 (branch `chore/hygiene-and-gates`):** the `package.json` name is now `writers-lounge-storyline`; a root `README.md` exists.

### B8. Placeholder UI copy shown as real (from earlier inventory, not re-read this pass)

- **Earlier finding.** Prize pool, per-invite earnings, and testimonial copy are placeholder sample content (`data.js` marked them as samples). Fine for a demo, but must not ship as real figures. **Not re-verified in this pass** — confirm the exact strings before relying on this.
- **Needed.** Gate placeholder figures behind a clear "sample" treatment, or replace with real numbers, before any public deploy.
- **Acceptance.** No fabricated figure is presented as a real offer.

### B9. Repo sprawl

- **Now.** Three copies exist: the Dropbox "Writer's Lounge", `C:\Users\alima\Projects\writers-lounge` (`HANDOFF.md:57`), and this `C:\Users\alima\Code\writers-lounge` (now the GitHub source). HANDOFF even directs work to a different copy than the one pushed.
- **Needed.** Declare this repo the single source of truth, archive or delete the others, and update HANDOFF to stop pointing elsewhere.
- **Acceptance.** One canonical working copy; docs point only to it.

### B10. npm audit (from HANDOFF, not re-run)

- **Earlier finding.** HANDOFF reported 3 issues (1 moderate PostCSS, 2 high sharp), build-time only. **Not re-run this pass.**
- **Needed.** Re-run `npm audit`, update the affected dev deps, confirm the static `out/` is unaffected.
- **Acceptance.** `npm audit` is clean or the remaining items are documented as build-time-only and accepted.

---

## Suggested build order

1. **B-track correctness first** (B1, B2, B3, B6): fix the claim-vs-behavior and data-loss bugs before adding features on top. B3 is data loss and should go first.
2. **A1 + A2** (published state, journey ladder): the progression spine, all deterministic.
3. **A3 + A4 deterministic pass**: restructure the feedback rail into three tiers and add the story bible with fact/name continuity checks. No model needed for this slice.
4. **A5** (ownership panel).
5. **B5, B7, B9, B10** (connector hardening, docs, repo, audit): housekeeping, can run in parallel.
6. **A6 Route A**: wire the real-AI judgment items through the MCP connector once the UI shape is stable.
7. **A6 Route B**: only if and when public agent-free use is wanted.

---

## Open decisions for you

1. **Real-AI route.** Route A (connector-driven, no new infra, recommended first) or Route B (backend, public use)? This sets whether A6 is plumbing or new infrastructure. **Resolved 2026-11-09: Route A.** Build the connector-driven path first; defer Route B until public, agent-free use is wanted.
2. **Gate posture for fiction.** Soft gate (publish with open items, warn) or offer the hard gate per series? The studio fiction track was soft; the fact track was hard. **Resolved 2026-11-10: offer the hard gate per series, default soft.** Implemented in A3 as a `hardGate` Story setting. Off (default): publishing with open tier-3 items warns on a confirm but is allowed. On: the Publish control is disabled until the review has run and every tier-3 item is routed to a person or marked reviewed. Verified live across all four states.
3. **Stop semantics (B2).** Keep the pending answer, or discard on Stop? **Resolved: keep.** Implemented and verified: chat Stop finalizes the pending reply, keeps the typed answer, shows the next question, and advances the step.
4. **Canonical repo (B9).** Confirm this repo is the one source of truth so the other two can be archived.
