---
title: "Handoff: 28 December 2026 Pipeline Integration Review (Additional Considerations vs Storyline)"
type: handoff
created: 2026-12-28
updated: 2026-12-28
sources: []
# The files the review read at 924072c (a local commit, not on GitHub) plus uncommitted changes. Kept as a record
# under reviewed_files, not as code: sources, so this frozen page is never reported stale.
reviewed_files:
  - CONTRIBUTING.md
  - HANDOFF.md
  - CLAUDE.md
  - package.json
  - app/lib/shapes.mjs
  - app/lib/store-core.mjs
  - app/lib/series-doc.mjs
  - app/lib/packet.mjs
  - app/lib/review.mjs
  - app/lib/serial.mjs
  - app/lib/gate.mjs
  - app/lib/continuity.mjs
  - app/lib/prompts.mjs
  - app/lib/eval/style-gate.mjs
  - mcp/storyline-mcp.mjs
  - styles/StorylineAudio/StockEmotional.yml
  - styles/StorylineAudio/NotXButY.yml
  - prompts/premise.md
  - docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md
verified_at: 924072c
---

> Review by Gemini (as filed by the owner); kept for the record, not updated.

# Handoff: Pipeline Integration Review (Additional Considerations vs Storyline)

For the **Engineering team** and **Development team** (people and AI assistants).
Prepared: 28 December 2026 (revised after multi-model mumo panel review).
Owner: Aliman Neal.
Repo state reviewed: branch `feat/ledger-reconnect-map-pace` at `924072c` (on top of `main` at `365776e`, PR #27), plus 9 modified files in the working tree.
Implementation plan: `docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md`.
Multi-model review record: https://mumo.chat/cm/276932e0-7ef5-459e-b769-d8f21810821d?src=mcp

## 1. Purpose of This Handoff

Four external design packages were placed in `Additional Considerations/` for evaluation against the current Storyline (`writers-lounge`) build:

1. `Additional Considerations/Gemini_Novel_Writing_Workflow/Gemini_Novel_Writing_Workflow.md`
2. `Additional Considerations/Complete_Gemini_Novel_Pipeline/Complete_Gemini_Novel_Pipeline.md` and `novel_pipeline.py`
3. `Additional Considerations/Gemini_Pipeline_Team_Review/Gemini_Pipeline_Review_Document.md`
4. `Additional Considerations/Gemini_Novel_Pipeline_Team_Review_English_Final/Gemini_Novel_Pipeline_Team_Review_English_Final.md` plus `prompts/narrative-structure-skill.en.md` and `prompts/dialogue-rules-voice-cards-skill.en.md`

This handoff records the architectural review, the revisions incorporated after an independent multi-model mumo panel (`claude-opus-5-6`, `gpt-6.2-sol`, `muse-wonder-1-0`), and the PR-by-PR roadmap for Engineering and Development execution.

## 2. Repo State & Immediate Hygiene Findings

Before starting new feature branches from `main`:

- **Uncommitted work on `feat/ledger-reconnect-map-pace`:** 9 tracked files have unstaged edits (`HANDOFF.md`, `app/assistant-link.js`, `app/create/contest/page.jsx`, `app/lib/brief-card.mjs`, `app/lib/brief-card.test.mjs`, `docs/concepts/contest-brief.md`, `docs/log.md`, `docs/operations/running.md`, `mcp/storyline-mcp.mjs`). Commit and push this PR cleanly before cutting new branches (do not rely on `git stash`).
- **Untracked files in root:** `.craft-anything.tmp-*`, `agent-session.jsonl`, `feed.json`, `transcript.json`, `usage.json`, `Additional Considerations/` (including four `.zip` archives), and local handoff/capture folders. Do not commit `.zip` archives or session logs into `main`.
- **Windows portability bug in `app/lib/eval/style-gate.mjs`:** line 36 hardcodes `"python3"`, and on Windows `python` can resolve to the Microsoft Store stub. PR 0 probes `STORYLINE_PYTHON`, `py -3`, `python`, then `python3` with an actual `--version` check and reports `"unavailable"` (never `"PASS"`) when missing.
- **Docs-lint reminder:** this handoff and `docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md` are not yet linked from `docs/index.md` so tracked files in the current working tree stay untouched. Link this handoff in `docs/index.md` when committing it and run `PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .`.
- **Test counts:** not re-run for this review (per `CONTRIBUTING.md` rule 19, no counts are invented; the last recorded run in `HANDOFF.md` is 16 `test:*` suites, 1,081 checks).

## 3. Architectural Comparison: Where Storyline Already Leads

The `Additional Considerations` packages describe a standalone Python/backend novel pipeline (Gemini 4 Hydrogen + PostgreSQL/pgvector + rerankers + optional Neo4j + Clotho-4B). Section 12 of `Gemini_Novel_Pipeline_Team_Review_English_Final.md` explicitly borrows governance and recovery patterns **from `writers-lounge`**:

| Capability | Storyline Today | External Pipeline Proposal | Verdict |
|---|---|---|---|
| **Source of truth & versioning** | Localhost MCP connector (`series.json`), optimistic `base_version` + 409 merge, `series.bak`, 14 daily snapshots, 20-version history, dry-run `RESTORE` | Append-only PostgreSQL ledger + outbox projections | **Keep Storyline's JSON + snapshot architecture.** 75 episodes is ~1 to 2 MB of prose. Add off-machine backup guidance and unknown-field compatibility tests. |
| **Temporal "as-of" context** | `episodePacket()` in `app/lib/packet.mjs` returns plan, last 150 words of Episode N-1, latest state `<= N`, and open threads | `valid_from_chapter <= K < valid_to_chapter` SQL/Cypher queries | **Keep `episodePacket()`.** Add fact-ID `ledger.knowledge[]` and retcon stale-row detection; add local `search_canon` only on measured misses. |
| **Publish gate & honesty rules** | Deterministic floor (`review.mjs`, `continuity.mjs`, `serial.mjs`), FNV-1a staleness (`gate.mjs`), human-only blocker clearance | Deterministic checks + human gate with staleness | **Keep Storyline's gate.** Expand pure-JS deterministic floor with density-tuned plastic-phrase lint and rolling 4-episode hook-rotation warning. |
| **Model execution** | Route A: zero API keys in browser; external co-writer drives MCP | Direct Python `google-genai` API calls (`novel_pipeline.py`) | **Do not break Route A.** Keep `app/` model-free. |
| **Craft, dialogue & structure prompts** | Only `prompts/premise.md` exists; craft rules live as prose docs | Concrete craft rules, Verification Anchors, Voice Cards, plastic-phrase ban list, Save the Cat + Upgrade Path | **Adopt & adapt into Storyline** (Priorities 1 and 2). |
| **State extraction** | Manual entry in STATE tab | Prompted JSON extraction and/or Clotho-4B | **Pilot via STATE tab JSON paste importer on 10 golden episodes first**; build sidecar MCP tool only at >=80 to 90% precision. **Defer Clotho-4B.** |

## 4. Key Revisions Incorporated From the Multi-Model Panel Review

Running a pre-build panel review caught five high-impact issues that are now fixed in `plan.md`:

1. **Knowledge accumulation bug in PR 2B:** physical state is a snapshot ("latest per character wins"), whereas character knowledge accumulates. Replacing `(name, asOf)` with `(name, kind, asOf)` would have silently dropped earlier facts (e.g. learning Fact B in Episode 7 would hide Fact A from Episode 3). PR 2B now keeps `ledger.states[]` as `(name, asOf)` and adds a separate **`ledger.knowledge[]`** array with fact IDs, `stance` (`knows | suspects | false_belief | unaware`), `asOf`, `endsAsOf?`, its own per-episode cap, and an as-of knowledge table in the STATE tab.
2. **Sidecar proposals & pilot-first gate for PR 3A:** storing proposals inside `series.json` would bump canonical versions and burn the 20-version history on unapproved model output. PR 3A is now split into **PR 3A-1** (STATE tab "paste JSON" importer piloted on a 10-episode golden set) and **PR 3A-2** (sidecar `proposals.json` keyed by `proposalId` + `episodeId`, stamped with `ledgerVersion` + `episodeHash`, invalidated on restore).
3. **Pure-JS plastic-phrase lint & CLI-only `style-gate.mjs`:** moving the plastic-phrase ban list to pure JS (`app/lib/serial.mjs`) with a density threshold (>3 hits) puts it directly in the browser and connector with zero install, avoiding warning fatigue and keeping Vale/Python strictly CLI/eval-only.
4. **Secret-leak & audio-craft guards:** `hidden` and `testLine` on Voice Cards (PR 1C) and `styleExcerpt` (PR 2C) stay editor/critique-only so drafting packets neither leak unrevealed secrets nor induce catchphrase mimicry. Voice Cards gain `pronunciation` (e.g. `"SAH-rel"`), plans gain `storyTime`, and publish prep gains a 3-question **cold listen-through checklist**.
5. **Retcon propagation & compatibility:** added **PR 0.5** (unknown-field preservation against older open tabs + 10-episode golden set) and **PR 2B.5** (`sourceHash` stale-row flagging when an earlier published episode is edited after later episodes are approved).

## 5. Roadmap Summary (Ordered PR Sequence)

Full schemas, file lists, and verification gates live in `docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md`.

- **PR 0:** Land `feat/ledger-reconnect-map-pace`, clean untracked scratch/zip files, fix Windows Python probing in `app/lib/eval/style-gate.mjs`, run restore + two-tab stale-write rehearsal.
- **PR 0.5:** Unknown-field preservation compatibility guard + 10-episode hand-labeled golden extraction set.
- **PR 1A:** Pure-JS plastic-phrase density lint (`app/lib/serial.mjs`, `app/lib/review.mjs`) + optional Vale mirror (`DialoguePlastic.yml`).
- **PR 1B:** Modular `prompts/` templates (`craft-rules.md`, `episode-draft.md`, `critique-four-pass.md`, `ledger-extract.md`) + single-pass `fillEpisodePrompt` with mandatory-anchor tests.
- **PR 1C:** Story Bible Voice Cards (`pronunciation`, `voice`, `tics`, `hidden`, `revealAt`, `testLine`) with drafting-packet leak guards.
- **PR 2A:** Plan metadata (`hookType`, `storyTime`, `arcBeat`) + rolling 4-episode hook-rotation warning (`blocks: false`).
- **PR 2B:** Fact-ID `ledger.knowledge[]` + separate cap + as-of knowledge table in STATE tab (**Decision Record 0006**).
- **PR 2B.5:** Retcon propagation (`sourceHash` stale-row detection when earlier episodes are edited).
- **PR 2C:** Series `styleBrief` (drafting) + `styleExcerpt` (critique-only) + cold listen-through checklist (keep `style-gate.mjs` CLI-only).
- **PR 3A-1:** STATE tab "Paste JSON" importer with full validation and before/after as-of diff view (pilot against golden set).
- **PR 3A-2 (gated on >=80 to 90% pilot precision):** Sidecar `propose_ledger_delta` MCP tool (**Decision Record 0007**).
- **PR 3B (gated on measured misses across 20 continuity questions):** Local `search_canon` with explicit `episodeNumber < N` filter and unversioned bible exclusion.

## 6. Team Responsibilities & Review Gates

Per `CONTRIBUTING.md`:

- **Development team:**
  - Build each PR on its own branch from `main` (use `git worktree` for parallel PRs 1A, 1B, 1C after PR 0.5 lands).
  - Keep every PR under ~500 changed lines and one PR in flight per surface.
  - Quote full output of every `test:*` script, `npm run build`, and `docs-lint.py` in each PR description.
  - Update `docs/log.md`, `HANDOFF.md`, and affected wiki pages in the same PR.
- **Engineering team:**
  - Review PRs 0.5, 1C, 2A, 2B, 2B.5, 2C, and 3A-2 as **data-loss surface** changes (`CONTRIBUTING.md` rules 10 to 13): require live connector rehearsal, browser rehearsal, and an independent reviewer before merge.
  - Verify additive backward compatibility: existing `series.json` files and schema-2 browser backups must load without migration failures, and older writers must not strip new fields.
  - Enforce house rules: no em dashes in UI copy, no `innerHTML`, CSS tokens only, plain JS, no secrets, no browser model calls.

## 7. Owner Sign-Off Checklist (Aliman Neal)

Confirm these items to greenlight PR 0 and PR 0.5:

1. **Architecture scope:** confirm keeping Route A + single JSON file and deferring Postgres/pgvector, Neo4j, hosted rerankers, and Clotho-4B.
2. **Panel resolutions:** confirm (a) rolling 4-episode `hookType` warning only (`blocks: false`), (b) pure-JS plastic-phrase lint + CLI-only `style-gate.mjs`, (c) separate fact-ID `ledger.knowledge[]` with its own cap, and (d) gating PR 3A-2 on the 10-episode golden pilot and PR 3B on 20-query retrieval misses.
3. **Off-machine backup policy:** decide preferred off-machine copy target for `%USERPROFILE%\.storyline\` to document in `docs/operations/recovery.md`.

## 8. Files Read for This Review

- Repo root: `CONTRIBUTING.md`, `HANDOFF.md`, `CLAUDE.md`, `package.json`
- Studio & pure libs: `app/lib/shapes.mjs`, `app/lib/store-core.mjs`, `app/lib/series-doc.mjs`, `app/lib/packet.mjs`, `app/lib/review.mjs`, `app/lib/serial.mjs`, `app/lib/gate.mjs`, `app/lib/continuity.mjs`, `app/lib/prompts.mjs`, `app/lib/eval/style-gate.mjs`
- Connector, styles & prompts: `mcp/storyline-mcp.mjs`, `styles/StorylineAudio/StockEmotional.yml`, `styles/StorylineAudio/NotXButY.yml`, `prompts/premise.md`
- Docs: `docs/index.md`, `docs/concepts/episode-architecture.md`, `docs/reference/audio-style-rules.md`, `docs/reference/cliffhanger-ledger.md`, `docs/handoffs/2026-12-07-update-handoff.md`
- External review packages: all 8 Markdown/Python files across the four directories in `Additional Considerations/`
