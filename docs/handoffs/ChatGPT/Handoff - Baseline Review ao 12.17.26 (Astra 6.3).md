---
title: "Writer's Lounge engineering review handoff, 16 December 2026 (ChatGPT, Astra 6.3)"
type: handoff
created: 2026-12-16
updated: 2026-12-17
sources:
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/.github/pull_request_template.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/.github/workflows/checks.yml
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/CONTRIBUTING.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/HANDOFF.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/assistant-link.js
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/create/chat/page.jsx
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/create/dashboard/page.jsx
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/create/episode/page.jsx
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/brief-card.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/packet.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/series-doc.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/store-core.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/docs/log.md
verified_at: 365776e
---

> Review by ChatGPT (Astra 6.3); kept for the record, not updated.

# Writer’s Lounge | Engineering review handoff

**16 December 2026** · [GitHub main at 365776e](https://github.com/alimam38/writers-lounge/commit/365776e80796c8faf54b6b8bfd8f61e79afac646) · Prepared for engineering triage

**Review requested:** Confirm the three persistence risks below, assign a regression test to each, and record the two product decisions before changing the data model. The proposed priorities reflect potential loss of writing and inaccurate progress reports. No implementation or release approval is implied.

| Order | Work item | Evidence | Suggested lead |
|---|---|---|---|
| 1 | WL-01 Prevent one tab from silently replacing another tab’s work | Code review, browser reproduction pending | Editor |
| 2 | WL-02 Save a complete episode before showing publishing success | Code review, failure injection pending | Editor |
| 3 | WL-03 Preserve ledger deletions on reconnect | Merge rule reproduced, candidate fix exists locally | Connector |
| 4 | WL-04 Define what a published word counts toward | Reproduced in the series model | Product and editor |
| 5 | WL-05 Clarify what starting a new series does | Traced through chat, storage and dashboard | Product and storage |

## First review pass

Use a disposable browser profile and synthetic manuscripts. For connector rehearsals, point `STORYLINE_DATA` at a separate test directory. Capture the initial and final stored values, the visible result after reload and any recovery copies. Keep real manuscripts out of test artifacts.

### WL-01 | Conflicting edits in two tabs

[Autosave and storage events](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/create/episode/page.jsx#L765-L833) · [Notes used for connector recovery](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/create/episode/page.jsx#L715-L724)

The editor warns about incoming changes while local text is dirty. The warning leaves the pending 900 ms autosave active. Notes also save from each tab’s own copy. A stale tab can therefore replace another tab’s writing, including text the connector preserved in Notes.

**Rehearsal.** Open the same episode in tabs A and B. Type a distinct ending in A, then another in B about 400 ms later. Wait two seconds and reload both. Repeat with a backgrounded tab and with distinct Notes changes. Use controlled timers in the automated test.

**Acceptance criteria**

- [ ] Both versions remain recoverable after a conflict and reload. A queued save or page-hide event cannot silently settle the conflict.
- [ ] The writer can compare, keep or copy either version. The editor shows a pending conflict until resolved.
- [ ] An unrelated edit to another episode does not block saving. A clean tab still adopts a newer version.
- [ ] Notes retain connector recovery text when another tab has stale Notes. Test Notes separately from episode text.

### WL-02 | Publishing can report success before storage succeeds

[Save result](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/create/episode/page.jsx#L138-L140) · [Delayed text save](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/create/episode/page.jsx#L765-L775) · [Publish action](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/create/episode/page.jsx#L997-L1014)

The publish handler sets the badge and opens voice selection without checking the status write. Text and status save separately. A writer can also publish during the delay before the latest text reaches storage. In this preview, publishing records local status. It does not distribute an episode externally.

**Rehearsal.** Use an eligible draft. Make a final edit and immediately publish with the optional hard gate off. Inspect the stored text and status before the timer fires. In a second run, have the test storage adapter refuse the publish write. Reload and compare the badge, stored content and dashboard totals.

**Acceptance criteria**

- [ ] Validate the exact revision being published. Save its text, title and status in one successful series update before showing success or opening voice selection.
- [ ] A failed write leaves the last saved version intact, keeps the draft available and offers a visible retry. No success badge appears for a failed first publish.
- [ ] A stale revision, unresolved conflict or active draft stream cannot be published accidentally. Retest hard and soft review settings.

### WL-03 | Deleted continuity rows can return on reconnect

[Reconnect logic](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/assistant-link.js#L325-L338) · [Missing episode path](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/assistant-link.js#L494-L500) · [Ledger comparison](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/packet.mjs#L214-L218)

A missing open episode triggers a reconnect that clears the previous ledger comparison value. When the writer deleted the last row, the empty ledger then looks unchanged. The connector’s older row can return. The isolated check below confirms the comparison result. A complete browser and connector rehearsal remains outstanding.

**Candidate fix.** Local commit `924072c94bfc1ab5c586fd1ca6f8650178a9dcfe` includes a fix and separate contest-map changes. It is outside the reviewed GitHub revision. Inspect the diff, isolate the ledger change and its tests, and review against the latest main. The candidate has not been validated here.

**Rehearsal.** Sync one state row for an episode that will remain in the series. Disconnect, delete that row locally, and arrange for the connector to lack the open episode while retaining the old row at a newer version. Reconnect and poll twice.

- [ ] Both sides converge on the deletion. Reloading and reconnecting do not restore the row.
- [ ] A blank connector or a genuine rollback still resets the comparison value. Also cover a first connection and removal of the last open thread.
- [ ] Save linked live and browser rehearsal evidence with the PR.

## Decisions for Aliman Neal

### WL-04 | What counts as published after an edit?

[Status and totals](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/series-doc.mjs#L199-L222) · [Contest pace](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/brief-card.mjs#L90-L99)

**Observed.** Replacing 1,100 published words with two draft words kept the published episode count at one and changed published words to two. The contest calculation consumes this total.

**Recommended decision.** Keep the latest published revision separate from current edits. Show “Unpublished changes” and count the last published words until republishing succeeds. The simpler alternative is to return edited episodes to Draft and remove their contribution until republished. Record the chosen rule before changing contest totals.

**Acceptance test.** Publish 1,100 words, edit down to two, then reload, export and restore. Under the recommended rule, the map, dashboard and contest card still count 1,100 published words. The editor retains the two-word draft. A successful republication replaces the prior contribution exactly once. Define how to label older records whose original published text is unavailable.

### WL-05 | Does “new series” replace a storyboard or create a project?

[New idea confirmation](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/create/chat/page.jsx#L107-L143) · [Shared storage keys](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/store-core.mjs#L17-L28) · [Dashboard totals](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/create/dashboard/page.jsx#L39-L54)

The chat archives the storyboard and saves the new idea. The dashboard pairs the active storyboard title with totals from the same stored episode document. The current flow can show series A’s progress under series B’s title.

**Immediate proposal.** If the product remains single-series, label the action “Replace storyboard” and explicitly list the data that stays. Provide a backup option and ensure cancellation leaves the existing story intact.

**Expansion proposal.** If independent projects are approved, plan stable series IDs across episodes, notes, bible, ledger, contest, backups and connector sync. Preserve existing episode IDs. Avoid switching a live connector to a different project without confirming its target.

**Acceptance test.** Seed A with a unique character, note, contest and published episode. Start B. In independent-project mode, B must inherit none of A’s data. Switch back, restore a backup and reconnect. A must remain unchanged. Test pre-migration copy failure before enabling the migration.

## Delivery and review

1. Development should submit small, separate fixes for WL-01 through WL-03. Sequence changes touching the same surface. Engineering should independently reproduce each failure, rerun checks and review the evidence.
2. Record the owner’s WL-04 and WL-05 decisions. For changes beyond fixes, add a plan under `docs/plans/<date>-<slug>/plan.md`. Record hard-to-reverse choices in `docs/decisions/`. Schema changes require a tested pre-change copy and a recovery path.
3. Follow [CONTRIBUTING.md](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/CONTRIBUTING.md) and the [PR template](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/.github/pull_request_template.md). Quote fresh output for every `test:*` script, build and docs-lint. Update affected docs, `docs/log.md` and `HANDOFF.md` when behavior changes. Connector, editor-link, backup and restore changes require independent review plus linked live and browser rehearsals.
4. After these decisions, prioritize revision history and a project library. Evaluate episode-linked continuity search, writing goals and full narration separately. Keep the static browser studio and local MCP workflow usable throughout.

## Verification appendix

The reviewed GitHub head was unchanged when this handoff was prepared. The review used an isolated archive of that commit on Windows, Node 24.22.1 and dependencies copied from the local checkout. The [CI workflow](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/.github/workflows/checks.yml) uses Node 22 and `npm ci`. This was a local baseline, not a clean CI rerun. All 16 script commands exited successfully, with 1,078 reported checks. The production build exited successfully. Docs-lint, full browser workflows, external AI clients and audio production were not verified in this review.

<details>
<summary>Captured suite results and build excerpts</summary>

```text
test:mcp 0 186 passed, 0 failed
test:gate 0 64 passed, 0 failed
test:map 0 56 passed, 0 failed
test:scaffold 0 14 passed, 0 failed
test:eval 0 158 passed, 0 failed
test:style 0 23 passed, 0 failed
test:pack 0 63 passed, 0 failed
test:packet 0 52 passed, 0 failed
test:store 0 68 passed, 0 failed
test:backup 0 60 passed, 0 failed
test:series 0 103 passed, 0 failed
test:contest 0 68 passed, 0 failed
test:schedule 0 58 passed, 0 failed
test:briefcard 0 60 passed, 0 failed
test:clipboard 0 14 passed, 0 failed
test:prompts 0 31 passed, 0 failed
```

```text
✓ Compiled successfully in 4.1s
✓ Generating static pages (10/10)
```

</details>

### Two read-only model checks

Run from the repository root with Node. These checks use synthetic data in memory and exercise the model only.

```sh
node --input-type=module -e "import {patchEpisode,summarize} from './app/lib/series-doc.mjs'; const d={schema:2,currentEpisodeId:'a',episodes:[{id:'a',text:'word '.repeat(1100),status:{status:'published',publishedAt:100}}]}; for (const doc of [d,patchEpisode(d,'a',{text:'new draft'}).doc]) { const s=summarize(doc); console.log(s.published,s.publishedWords) }"
```

Observed pairs of published episodes and published words were `1 1100` and `1 2`.

```sh
node --input-type=module -e "import {ledgerUnsent,EMPTY_LEDGER_JSON as mine} from './app/lib/packet.mjs'; const theirs=JSON.stringify({states:[{id:'a'}],threads:[]}); console.log([undefined,theirs].map(had=>ledgerUnsent({mine,had,theirs})))"
```

Observed `[ false, true ]`. The first value drops the comparison history. The second retains it. A fix in the reconnect caller can leave this helper’s output unchanged.
