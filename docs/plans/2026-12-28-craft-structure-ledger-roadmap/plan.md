---
title: "Plan: Craft, Structure, and Ledger Pipeline Integration (Priorities 1 to 3)"
type: plan
created: 2026-12-28
updated: 2026-12-28
sources:
  - code: package.json
  - code: CONTRIBUTING.md
  - code: HANDOFF.md
  - code: app/lib/shapes.mjs
  - code: app/lib/store-core.mjs
  - code: app/lib/series-doc.mjs
  - code: app/lib/packet.mjs
  - code: app/lib/review.mjs
  - code: app/lib/serial.mjs
  - code: app/lib/gate.mjs
  - code: app/lib/continuity.mjs
  - code: app/lib/prompts.mjs
  - code: app/lib/eval/style-gate.mjs
  - code: mcp/storyline-mcp.mjs
  - code: styles/StorylineAudio/StockEmotional.yml
  - code: styles/StorylineAudio/NotXButY.yml
  - code: prompts/premise.md
verified_at: 924072c
---

# Implementation Plan: Craft, Structure, and Ledger Pipeline Integration (Priorities 1 to 3)

Prepared: 28 December 2026 (revised after multi-model mumo panel review)
Base branch: `main` (after landing `feat/ledger-reconnect-map-pace`)
Owner: Aliman Neal
Audience: Development team, Engineering team
Panel review record: https://mumo.chat/cm/276932e0-7ef5-459e-b769-d8f21810821d?src=mcp

## 1. Goal

Integrate the highest-value craft, dialogue, narrative-structure, and structured-extraction upgrades from the four `Additional Considerations` packages into **Storyline (`writers-lounge`)** without breaking Storyline's core architectural invariants:

- **Route A preserved:** static Next.js export (`out/`), zero API keys and zero model calls in the browser. All model execution stays in the external co-writer client over the localhost MCP connector (`127.0.0.1:4723`).
- **Single-file JSON + snapshots remain the source of truth:** `%USERPROFILE%\.storyline\series.json` (plus `series.bak`, daily snapshots, 20-version history, and pre-restore copies) remains canonical. No PostgreSQL, pgvector, Neo4j, or external vector/graph services in this roadmap.
- **Deterministic floor + ungameable human gate:** every check that can be counted runs deterministically in pure JS (or Vale offline); models may propose reviews or ledger deltas, never silently mutate canon.
- **Small, reviewable PRs:** per `CONTRIBUTING.md` rule 2, each workstream is split into branches from `main` kept under ~500 changed lines, one PR in flight per surface.

## 2. Deliberately Out of Scope (Deferred or Skipped)

| Proposal in `Additional Considerations` | Disposition | Reason |
|---|---|---|
| Direct Python/browser Gemini API calls (`novel_pipeline.py`) | **Out of scope for `app/`** | Violates Route A (`CONTRIBUTING.md` rule 15). External orchestration can call the MCP server if desired. |
| PostgreSQL + pgvector + hosted rerankers + Neo4j | **Deferred** | 75 episodes at 1,800 words is ~135k words (~1 to 2 MB of prose). Revisit only if writes become multi-writer contended or file size/load time crosses operational thresholds. |
| Clotho-4B extraction runtime | **Deferred** | Author-reported 92% schema pass rate, Chinese-first system prompt (`THIN_NOVEL_SYS`), unverified English audio-fiction accuracy, and no native character-knowledge record. Start with prompted JSON extraction evaluated on a 10-episode golden set. |
| 5-chapter batch prose generation | **Adapted to fresh-window rule** | Audio episodes (1,500 to 1,800 words) require per-episode publish-gate review. Keep 1-episode draft/review cycles while recommending a fresh co-writer chat window at least every 5 episodes. |
| Chinese De-AI toolkits (`fanqiecli`, `fiction-humanizer-zh`, etc.) | **Skipped** | Language-specific, unverified third-party repos, and detector-gaming does not equal strong spoken-audio prose. |

---

## 3. Prerequisites: PR 0 & PR 0.5 (Hygiene, Portability, Compatibility & Golden Eval)

### PR 0: Branch Hygiene & Cross-Platform Python Probe
1. **Commit and push `feat/ledger-reconnect-map-pace`:** land the 9 modified files currently in the working tree (`HANDOFF.md`, `app/assistant-link.js`, `app/create/contest/page.jsx`, `app/lib/brief-card.mjs`, `app/lib/brief-card.test.mjs`, `docs/concepts/contest-brief.md`, `docs/log.md`, `docs/operations/running.md`, `mcp/storyline-mcp.mjs`). Do not rely on `git stash` as a backup.
2. **Clean untracked scratch artifacts:** move untracked recovery/reference artifacts out of the repo root and `.gitignore` scratch logs (`.craft-anything.tmp-*`, `agent-session.jsonl`, `feed.json`, `transcript.json`, `usage.json`) and `.zip` archives.
3. **Fix Python executable probing in `app/lib/eval/style-gate.mjs`:** line 36 hardcodes `"python3"`, and on Windows `python` can hit the Microsoft Store stub. Probe `STORYLINE_PYTHON`, `py -3`, `python`, then `python3` without a shell, verifying each actually executes `--version` with exit code 0. If none is runnable, report `status: "unavailable"` (never `"PASS"`). Add unit tests in `app/lib/eval/style-gate.test.mjs` covering missing executables and paths with spaces.
4. **Operational check (before Priority 2):** run and document one full backup/restore rehearsal on a clean profile, including a two-tab + pre-restore stale-write race, and note an off-machine backup copy in `docs/operations/recovery.md`.

- **Surface:** tooling / eval / docs
- **Estimated size:** <150 lines

### PR 0.5: Unknown-Field Compatibility & 10-Episode Golden Eval Set
1. **Unknown-field preservation & compatibility guard:** before adding optional fields to `bible`, `plan`, `settings`, or `ledger`, verify that `mcp/storyline-mcp.mjs`, `app/lib/link-merge.mjs`, and `app/lib/store-core.mjs` preserve unknown additive fields on round-trip (or reject writes from incompatible older client versions) so an older open tab cannot silently strip new fields on PUT. Add a regression test simulating an older payload shape.
2. **10-episode golden extraction set:** hand-label expected `states`, `knowledge`, and `threads` deltas for 10 finished episodes (stored in `app/lib/eval/fixtures/` or a local eval fixture). This benchmark gates PR 3A so extraction precision is measured before building MCP proposal infrastructure.

- **Surface:** `app/lib/`, `mcp/`, `app/lib/eval/`
- **Estimated size:** ~200 lines

---

## 4. Priority 1: Craft, Dialogue & Prompt Library

### PR 1A: Deterministic Plastic-Phrase Lint in Pure JS (Plus Vale Mirror)

- **Goal:** Catch stock AI dialogue/reaction clichés deterministically in the browser and connector with **zero external install** (no Vale/Python dependency required for live drafting), while preventing warning fatigue.
- **Implementation:**
  - Add a pure JS phrase-density check in `app/lib/serial.mjs` (surfaced in `app/lib/review.mjs` as non-blocking `blocks: false` warnings).
  - Match curly and straight apostrophes (so *"you think you've won"* and *"you think you’ve won"* both match).
  - **Density threshold:** do not flag a single isolated hit of a common phrase like *"took a deep breath"*; warn when plastic-phrase density crosses a tuned threshold (e.g., >3 total hits in an episode, or repeated hits of the same phrase). Tune against 5 existing episodes before merge.
  - Optionally mirror the same phrases in `styles/StorylineAudio/DialoguePlastic.yml` (`level: warning`) so `npm run lint:prose` stays consistent with the browser check.
- **Files to add/modify:** `app/lib/serial.mjs`, `app/lib/review.mjs`, `styles/StorylineAudio/DialoguePlastic.yml`, `app/lib/gate.test.mjs`, `app/lib/eval/style-gate.test.mjs`, `docs/reference/audio-style-rules.md`, `docs/log.md`.
- **Surface:** `app/lib/`, `styles/`, `docs/`
- **Estimated size:** ~180 lines
- **Gates:** `test:gate`, `test:style`, `test:eval`, `npm run build`, `docs-lint.py`.

### PR 1B: Modular Co-Writer Prompt Library (`prompts/`)

- **Goal:** Provide versioned, tested prompt templates encoding KangJia1221's craft rules, evidence-backed Verification Anchors, four-pass critique, and structured status extraction for any MCP co-writer client.
- **Files to add/modify:**
  - `prompts/craft-rules.md` (new): stable reference block covering behavioral anchors (no trait-label dumping), sensory + physical environment interaction, concrete reward realization, polite/calculating villains, quiet emotion, short/dirty fights, contrast entrances, and late-in/early-out scenes.
  - `prompts/episode-draft.md` (new): constraint-first drafting prompt with 3 mandatory **Verification Anchors** that must cite an actual `episodePacket` row or prior episode passage (with `"unknown"` explicitly allowed, never invented), plus fresh-window guidance (reset chat at least every 5 episodes).
  - `prompts/critique-four-pass.md` (new): four focused checks (1. continuity/knowledge, 2. dialogue/voice "cover the names" + plastic phrases, 3. anti-AI craft, 4. beat & hook compliance) formatted to feed `post_review` without silent rewriting.
  - `prompts/ledger-extract.md` (new): post-approval extraction prompt outputting JSON with verbatim quote evidence for `states`, `knowledge`, and `threads`.
  - `app/lib/prompts.mjs` & `app/lib/prompts.test.mjs`:
    - Preserve `fillPrompt(template, brief)` and its `{{prizes}}` refusal verbatim.
    - Add pure helper `fillEpisodePrompt(template, vars)` using single-pass replacement (so literal `{{...}}` inside manuscript text never triggers a second substitution pass) and strict allowlist validation.
    - Add tests asserting each template **consumes its mandatory anchors** (POV knowledge, active hard rule, hook type), not only that unknown variables are rejected.
- **Surface:** `prompts/`, `app/lib/prompts.mjs`, `docs/`
- **Estimated size:** ~350 lines
- **Gates:** `npm run test:prompts`, full `test:*`, `npm run build`, `docs-lint.py`.

### PR 1C: Structured Voice Cards on Story Bible Entries (With Leak Guards & Pronunciation)

- **Goal:** Add optional Voice Card fields to Story Bible entries so recurring characters have concrete speech signatures and narrator pronunciation references without leaking secrets into earlier episodes.
- **Schema change (additive, backward-compatible):**
  - Existing bible entry: `{ id?, name, aka?, note? }`
  - New optional string fields:
    - `pronunciation`: respelled pronunciation guide for audio narration (e.g. `"SAH-rel"`).
    - `voice`: sentence length, rhythm, vocabulary level.
    - `tics`: habitual phrases or verbal tics.
    - `hidden`: what they will never say out loud (hidden want, fear, or secret).
    - `revealAt`: optional episode id/number when `hidden` becomes public.
    - `testLine`: one signature line only this character would say.
- **Leak & mimicry guardrails:**
  - `get_series` drafting packets include `pronunciation`, `voice`, and `tics` only for characters in the scene/series.
  - `hidden` (unless revealed) and `testLine` are labeled **editor/critique-only** and excluded from default drafting packets (prevents accidental secret leaks and catchphrase mimicry by episode 10).
- **Files to modify:** `app/lib/store-core.mjs`, `app/create/episode/page.jsx`, `mcp/storyline-mcp.mjs`, `app/lib/store.test.mjs`, `mcp/test.mjs`, `docs/log.md`, `HANDOFF.md`.
- **Surface:** `app/` + `mcp/` (data-loss surface)
- **Estimated size:** ~280 lines
- **Rehearsal:** mandatory live + browser round-trip rehearsal verifying older bible entries load untouched and new fields survive link PUT/GET and backup/restore.

---

## 5. Priority 2: Planning, Rolling Hook Rotation, Knowledge Ledger & Retcon Safety

### PR 2A: Plan Metadata (`hookType`, `storyTime`, `arcBeat`) & Rolling Hook-Rotation Warning

- **Goal:** Track cliffhanger types, story-time continuity, and arc beats on episode plans, and detect serial monotony with a rolling window warning (never a gameable hard blocker).
- **Schema change (additive, backward-compatible):**
  - Optional fields on `ep.plan` in `app/lib/shapes.mjs`:
    - `hookType`: `"revelation" | "reversal" | "deadline" | "intrusion" | null`
    - `storyTime`: optional string (e.g., `"Day 3, dusk"` or elapsed marker to catch audio timeline breaks)
    - `arcBeat`: optional string (can hold Save the Cat beats or progression/upgrade milestones; separate `upgradeStep` is deferred to avoid speculative progression-only taxonomy)
- **Deterministic check (warning only, `blocks: false`):**
  - Add pure helper `hookRotationFlags(recentPlans, currentPlan)` in `app/lib/serial.mjs`:
    - Ignores missing/null `hookType` on legacy episodes.
    - Checks a **rolling 4-episode window** of published/prior episodes: warns if any single `hookType` appears >=3 times in 4 episodes, or if 4 consecutive episodes alternate only 2 types (`A -> B -> A -> B`).
  - Surface as an advisory warning in `app/lib/review.mjs` and `app/lib/eval/score.mjs`. Never blocks publish (`blocks: false`), because self-declared metadata must not be gameable to clear the hard gate.
- **Files to modify:** `app/lib/shapes.mjs`, `app/lib/serial.mjs`, `app/lib/review.mjs`, `app/create/episode/page.jsx`, `mcp/storyline-mcp.mjs`, `app/lib/gate.test.mjs`, `app/lib/series-doc.test.mjs`, `app/lib/eval/eval.test.mjs`, `docs/reference/cliffhanger-ledger.md`, `docs/log.md`.
- **Estimated size:** ~300 lines

### PR 2B: Fact-ID Knowledge Ledger (`ledger.knowledge[]`) & As-Of Knowledge Table

- **Goal:** Track accumulating character knowledge without breaking physical-state snapshot semantics or silently dropping earlier facts.
- **Critical design rule (from panel review):**
  - **Do NOT use `(name, kind, asOf)` supersession for knowledge.** Physical state is a snapshot ("latest per character wins"); knowledge **accumulates** (learning Fact B in Episode 7 must not erase Fact A learned in Episode 3).
  - Keep `ledger.states[]` keyed by `(name, asOf)` with `STATE_PER_EPISODE = 6` (fold `power` into `state`).
  - Add a separate additive array `ledger.knowledge[]`:
    - Shape: `{ id, who, fact, stance: "knows" | "suspects" | "false_belief" | "unaware", asOf, endsAsOf? }`
    - Supersession happens at the **fact `id`** level (or via `endsAsOf`), never at the character level.
    - Separate per-episode cap: `KNOWLEDGE_PER_EPISODE = 6`, series cap `KNOWLEDGE_MAX = 400` (independent of `STATE_PER_EPISODE = 6`).
  - Update `episodePacket()` in `app/lib/packet.mjs` to return active `knowledge` as of Episode `n` (every fact with `asOf <= n` and `endsAsOf == null || endsAsOf > n`, taking the latest stance for each `(who, id)`).
  - Render an **as-of knowledge table** ("who knows what as of this episode") in the STATE tab so reviewers see cumulative knowledge, not isolated rows.
  - Include a one-time manual reclassification note for existing ledgers that currently store knowledge facts inside `states[]`.
  - Document in **Decision Record `docs/decisions/0006-ledger-knowledge-facts.md`**.
  - Required pre-merge unit test: *"Mara learns A in Ep 3, learns B in Ep 7, learns A was false in Ep 9"* -> Ep 7 packet contains both A and B; Ep 9 packet shows B + updated stance on A.
- **Files to modify:** `app/lib/packet.mjs`, `app/lib/packet.test.mjs`, `app/lib/store-core.mjs`, `app/lib/store.test.mjs`, `app/create/episode/page.jsx`, `mcp/storyline-mcp.mjs`, `mcp/restore.mjs`, `mcp/test.mjs`, `docs/decisions/0006-ledger-knowledge-facts.md`, `docs/log.md`, `HANDOFF.md`.
- **Estimated size:** ~420 lines (split connector/lib and STATE UI into two PRs if needed to stay under 500 lines)
- **Rehearsal:** mandatory live + browser rehearsal + independent review (ledger sync, two-tab merge, and `restore_series` with `parts: ["ledger"]`).

### PR 2B.5: Retcon Propagation (Stale Ledger Row Flagging)

- **Goal:** Prevent silent false canon when an author edits an earlier published episode (e.g., editing Episode 4 after Episode 12 is already approved).
- **Implementation:**
  - Optional `sourceHash` field stamped on approved `states`, `knowledge`, and `threads` rows referencing the episode's FNV-1a hash when the row was confirmed.
  - Pure helper `staleLedgerRows(series)` in `app/lib/packet.mjs` compares each row's `sourceHash` against the current hash of its `asOf` / `opened` episode and returns affected rows plus later episodes that mention the affected character/thread.
  - Surface stale warnings in the STATE tab and `episodePacket()` for human review (never auto-delete rows).
- **Estimated size:** ~220 lines
- **Gates:** `test:packet`, `test:mcp`, `npm run build`, `docs-lint.py`.

### PR 2C: Series Style Brief, Cold-Listen Checklist & CLI-Only Style Gate

- **Goal:** Provide a compact voice lock in drafting packets without bloating tokens or causing excerpt mimicry, and close the audio-craft listen gap.
- **Implementation:**
  - Add optional `styleBrief` (max ~2,000 chars) and `styleExcerpt` (max ~2,500 chars) to `storyline-settings`.
  - Forward `styleBrief` into `get_series` drafting packets; keep `styleExcerpt` **critique-only** (labeled as an example, never canon) so the drafting model doesn't over-imitate one passage across 40 episodes.
  - **Keep `app/lib/eval/style-gate.mjs` CLI / eval only** (do not expose an MCP tool that returns `{ available: false }` and risks being misread as a pass).
  - Add a lightweight **Cold Listen-Through Checklist** (3 non-blocking pre-publish questions: *Can a listener tell who is speaking within one line? Are returning characters re-anchored? After the final line, can they state what changed and what they want to know next?*) in the publish panel / `docs/operations/running.md`.
- **Estimated size:** ~220 lines
- **Gates:** `test:store`, `test:style`, `test:mcp`, `npm run build`, `docs-lint.py`.

---

## 6. Priority 3: Extraction Pilot, Propose-Only Ledger Tool & Measured-Trigger Local Search

### PR 3A-1 (Pilot First): STATE Tab "Paste JSON" Importer

- **Goal:** Capture the human-gate approval workflow and real precision data before adding a new MCP mutation-adjacent surface.
- **Implementation:**
  - Add a "Paste extraction JSON" action in the STATE tab that accepts output from `prompts/ledger-extract.md`, runs `ledgerProblems()` + cap checks, and renders the **before/after as-of diff table** with Approve / Edit / Dismiss cards.
  - Any Edit re-runs full validation (no weaker bypass path).
  - Run against the 10-episode golden set from PR 0.5. **Gate to PR 3A-2:** proceed to the MCP tool only if >=80 to 90% of proposed rows are accepted unedited with zero missed major reveals (if knowledge precision lags, scope 3A-2 to `states` and `threads` only).
- **Estimated size:** ~250 lines

### PR 3A-2 (Gated by Pilot): Sidecar `propose_ledger_delta` MCP Tool

- **Decision Record:** `docs/decisions/0007-ledger-proposals.md`.
- **Reshaped design (from panel review):**
  - Store pending proposals in a **sidecar file** (`%USERPROFILE%\.storyline\proposals.json`), NOT inside `series.json`, so unapproved model output never bumps canonical `version` or consumes the 20-version history.
  - Key proposals in an array/map by `proposalId` + `episodeId` (capped at e.g. 5 pending; never silently overwrite an unreviewed proposal).
  - Stamp `episodeHash`, `ledgerVersion`, `at`, and `by`. On restore, invalidate pending proposals whose base version/hash no longer matches so old proposals cannot become approvable after a rollback.
  - Verify verbatim `evidence` quotes exist in the episode text and display surrounding context; label evidence explicitly in UI and Decision Record 0007 as a **human audit aid, not proof of truth**.
  - Re-validate atomically against current `ledgerVersion` and row caps when the writer clicks Approve.
- **Estimated size:** ~400 lines (split connector and UI PRs if over 500 lines)
- **Rehearsal:** mandatory live rehearsal + browser rehearsal + independent review (`CONTRIBUTING.md` rules 10 and 11).

### PR 3B: Local Temporal Canon Search (`search_canon`) — Triggered by Measured Retrieval Misses

- **Trigger:** Build a 20-question continuity test set (aliases, unresolved threads, who knew what before Episode `N`). Start with exact phrase/name search if needed; add BM25 scoring only when `episodePacket()` + simple search misses >2 of the 20 questions.
- **Design (Zero External DB):**
  - Pure local module `mcp/search.mjs` over `series.json` episodes (chunked by scene/paragraph).
  - **Explicit temporal filter (mandatory):** filter on published/approved revisions with `episodeNumber < N` (1-based explicit episode number, tested at the `N - 1` boundary so the previous episode is included and the current draft `N` is excluded).
  - **No future-canon leaks:** exclude unversioned `bible` entries from `as_of_episode` queries (and filter threads by `opened <= N - 1`). Any future-canon leak is a hard test failure regardless of recall.
  - Exposed as read-only MCP tool `search_canon(query, { as_of_episode, entities?, threads?, limit? })`.
- **Estimated size:** ~300 to 400 lines
- **Gates:** new `test:search` npm script, `test:mcp`, `npm run build`, `docs-lint.py`.

---

## 7. Dependency Order & Verification Matrix

| Order | PR | Depends On | Data-Loss Surface? | Rehearsal Required? | New/Updated Test Gates |
|---|---|---|---|---|---|
| 0 | PR 0: Hygiene + Python probe + restore drill | `feat/ledger-reconnect-map-pace` | No (drill verifies existing) | Restore + race drill | `test:style` |
| 0.5 | PR 0.5: Unknown-field compat + 10-ep golden set | PR 0 | Yes (link round-trip) | Live + Browser | `test:series`, `test:store`, `test:mcp` |
| 1 | PR 1A: Pure-JS plastic-phrase lint (+ Vale) | PR 0 | No | No | `test:gate`, `test:style`, `test:eval` |
| 2 | PR 1B: `prompts/` craft/draft/critique/extract | PR 0 | No | No | `test:prompts` |
| 3 | PR 1C: Bible Voice Cards + `pronunciation` + leak guards | PR 0.5 | Yes (link PUT + backup) | Live + Browser | `test:store`, `test:backup`, `test:mcp` |
| 4 | PR 2A: Plan `hookType` + `storyTime` + 4-ep window | PR 0.5 | Minor (plan shape) | Live + Browser | `test:gate`, `test:series`, `test:eval`, `test:mcp` |
| 5 | PR 2B: Fact-ID `ledger.knowledge[]` + as-of table | PR 0.5 | Yes (ledger + restore) | Live + Browser + Review | `test:packet`, `test:store`, `test:mcp` |
| 6 | PR 2B.5: Retcon propagation (`sourceHash` stale check) | PR 2B | Minor (ledger metadata) | Live + Browser | `test:packet`, `test:mcp` |
| 7 | PR 2C: `styleBrief` + cold-listen checklist (CLI style-gate) | PR 0.5 | Minor (settings link) | Live + Browser | `test:store`, `test:style`, `test:mcp` |
| 8 | PR 3A-1: STATE tab "Paste JSON" importer (pilot) | PR 2B + PR 0.5 eval | Minor (STATE UI) | Browser | `test:packet` |
| 9 | PR 3A-2: Sidecar `propose_ledger_delta` (if pilot >=80–90%) | PR 3A-1 | Yes (sidecar + STATE UI) | Live + Browser + Review | `test:packet`, `test:mcp` |
| 10 | PR 3B: Local `search_canon` (on measured misses) | 20-query miss trigger | No (read-only) | Live | `test:search` (new), `test:mcp` |

Note: PRs 1A, 1B, and 1C touch disjoint surfaces and can be developed in parallel using `git worktree` (`CONTRIBUTING.md` rule 4) once PR 0.5 lands.

## 8. Resolved Decisions & Remaining Owner Sign-Offs

Decisions resolved by panel consensus (awaiting final owner approval):
1. **Hook rotation severity (PR 2A):** warning (`blocks: false`) on a rolling 4-episode window; never a hard-gate blocker.
2. **Style-gate wiring (PR 2C):** CLI / eval only; plastic-phrase lint moves to pure JS so browser + connector run it with zero install.
3. **Ledger knowledge model (PR 2B):** keep `states[]` keyed by `(name, asOf)` (folding `power` into `state`); add separate `knowledge[]` with fact IDs, `stance`, and its own per-episode cap.
4. **PR 3A & 3B gating:** pilot PR 3A via STATE tab JSON paste importer against a 10-episode golden set before building the sidecar MCP tool; trigger PR 3B on measured misses across 20 continuity questions rather than episode count.
