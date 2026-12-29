---
status: built
size: Medium
branch: fix/two-tab-document-merge
---

# Two tabs of one browser, and a stable migration id (two data-safety fixes)

## Goal

Close the two limits the Phase 2 plan left open (`docs/plans/2026-12-07-multi-episode-phase2/plan.md`, "Known risks";
`HANDOFF.md`, open item 1):

1. Two tabs of one browser no longer lose each other's words. A same-field save over another tab's newer text or title
   keeps that text in Notes; Notes are never written over by another tab.
2. The connector's migration of a file saved before episodes gives the same episode id on every read, also when the
   pre-migration copy can't be written.

## Decisions

| # | Decision |
|---|---|
| 1 | Field-level merge on write. `updateSeriesDoc` (`app/store.js`) already re-read the document before each write; the editor now saves through `mergeEpisodePatch` (`app/lib/doc-merge.mjs`), which applies this tab's field to the fresh copy by episode id and reports a conflict when the stored value is neither this tab's base (what it last stored or took in) nor its value. Only text and title carry a base. |
| 2 | On a conflict this tab's value wins and the other tab's text or title is appended to Notes first (`conflictNote`, `appendToNotes`), through the new `beforeWrite` option of `updateSeriesDoc`: a copy the browser refuses stops the save (NOT SAVED), so the other tab's words are never dropped. |
| 3 | Notes merge on write by appending (`mergeNotes`, `saveNotes`): this tab's addition goes after what is stored; with both tabs changing earlier text, the stored Notes stay whole and this tab's follow as an entry. Entries the page adds (conflict copies, the link's `keepInNotes`) are one write on the stored Notes. |
| 4 | The storage listener takes in Notes (read as stored now, not from the event) and the open episode's title by the existing `shouldAdopt` rule, so a title being typed is no longer replaced by another tab's. Text already followed that rule (`crossTabChange`). |
| 5 | The pure rules live in a new `app/lib/doc-merge.mjs`, tested in `test:series` (as `link-merge.mjs` is); the store wiring is tested in `test:store`. No new npm script. |
| 6 | `migrateFlat` (`mcp/series-file.mjs`) takes the file's text (`raw`) and makes the id `ep-migrated-<FNV-1a of raw>`, with `createdAt` and `updatedAt` from the file's `updated` (null without one), as `recoverStray` does. `load()` passes the text it read. `migratedAt` stays the time of the migration (it is not in the content hash). |
| 7 | Decision record 0006 for 1 to 4 (the rule of truth inside one browser); a dated note in 0001 for both, since the rule between browser and connector is unchanged. |

## Files

New: `app/lib/doc-merge.mjs`, `docs/decisions/0006-two-tab-document-merge.md`, this plan, `rehearsal.md`.

Changed: `app/store.js` (`beforeWrite`, `saveNotes`, `appendToNotes`), `app/create/episode/page.jsx` (`saveField`,
`takeNotes`, `keepNote`, the Notes save, the listener), `mcp/series-file.mjs`, `mcp/storyline-mcp.mjs` (passes `raw`),
`app/lib/series-doc.test.mjs`, `app/lib/store.test.mjs`, `mcp/test.mjs`, `mcp/README.md`,
`docs/decisions/0001-rule-of-truth-for-series-data.md`, `docs/decisions/README.md`, `docs/index.md`,
`docs/operations/running.md`, `docs/plans/2026-12-07-multi-episode-phase2/plan.md` (dated notes on the two known
risks), `HANDOFF.md`, `docs/log.md`.

Left alone: `AGENTS.md` and `CLAUDE.md` still quote `test:mcp` as 186 and 185; they are agent instruction files and
were not edited here (see the report).

## Known risks

- **No lock.** Two saves inside the moment a tab's view of storage lags the other's write can still miss each other
  (decision record 0006, Consequences). Measured for Notes with both tabs typing in the same instant: whole in 2 of 5
  rounds (rehearsal, probe 4). For the document, the review's probe (an episode added in one tab while the other's
  text save lands) undid one of the two changes in 2 of 30 rounds: either the added episode is gone from the list
  (the other tab's text stored, its screen showing the older copy until reload), or, seen once, the text save goes
  back to its earlier text in storage and on screen, which loses that save's words.
- A title typed in one tab while the other tab saves that episode's text (the title saves on every key, and each text
  save writes the whole document as it read it): the review's R2 probe lost a title character in 4 to 5 of 6 rounds,
  and in 1 or 2 rounds one text save's words, on this branch before and after the review fix and after the rebase
  (`rehearsal.md`). Needs both tabs typing in one episode at once.
- A copy into Notes can repeat when a save is retried after the browser refused the episodes and something was added
  to Notes in between (otherwise the retry sees Notes end with the text and skips it).
- The last save wins; the losing tab's text is in Notes, to be moved back by hand.
- Status, plan, beat, arc and review decisions carry no base and go to the last save with no copy. The series map and
  the link's writes into closed episodes carry no base either.
- Notes can repeat lines when both tabs changed earlier Notes text at once.
- Two linked tabs still share one `storyline-link-sync` record (unchanged from Phase 2).
- A file already migrated with a random id keeps it; only migrations from now on use the fingerprint.

## Verification

Final run (2026-12-29, the worktree at the code of the first commit on this branch), quoted:

```text
npm run test:mcp: 188 passed, 0 failed, exit 0
npm run test:gate: 64 passed, 0 failed, exit 0
npm run test:map: 56 passed, 0 failed, exit 0
npm run test:scaffold: 14 passed, 0 failed, exit 0
npm run test:eval: 158 passed, 0 failed, exit 0
npm run test:style: 23 passed, 0 failed, exit 0
npm run test:pack: 63 passed, 0 failed, exit 0
npm run test:packet: 52 passed, 0 failed, exit 0
npm run test:store: 75 passed, 0 failed, exit 0
npm run test:backup: 60 passed, 0 failed, exit 0
npm run test:series: 115 passed, 0 failed, exit 0
npm run test:contest: 68 passed, 0 failed, exit 0
npm run test:schedule: 58 passed, 0 failed, exit 0
npm run test:briefcard: 60 passed, 0 failed, exit 0
npm run test:clipboard: 14 passed, 0 failed, exit 0
npm run test:prompts: 31 passed, 0 failed, exit 0
npm run build: exit 0 (Generating static pages (10/10), Exporting (2/2))

ok - no broken links, orphans, broken sources, frontmatter or citation problems
```

Sixteen suites, 1,099 checks, each 0 failed. `test:mcp` printed no SKIP here: this account can't create files in a
folder that denies it, so both denied-folder checks ran (the recovery one and the new migration one). Em dashes in the
added lines: 0 (`git diff | grep '^+' | grep -c` for the em dash character).

Mutations, each reverted after: the conflict check in `mergeEpisodePatch` off and the append rule in `mergeNotes` off
fail 4 checks in `test:series` and 5 in `test:store`; a random migration id fails 2 in `test:mcp` (the pure check and
the denied-folder one).

Browser rehearsal (rule 10): `rehearsal.md` here, verbatim; fixed 4 passed, 0 failed; control (`main` at 365776e) 2
passed, 2 failed; probe 4 whole in 2 of 5 rounds (0 of 5 on `main`).

Fix pass after the review (2026-12-29, 0162df2): the Notes save that ran for Notes the screen no longer showed (Medium)
and the same shape in the title save now check `pendingSave`; `takeTitle` and `copyBeforeWrite` moved into
`app/lib/doc-merge.mjs` so the title rule and the copy before a write are tested (`test:series` 115 to 127, `test:store`
75 to 76). Mutations on a copy, each reverted: `copyBeforeWrite` answering true without the copy fails 3 checks in
`test:series` and 3 in `test:store`; `takeTitle` always taking the other title, 3; `pendingSave` never stale, 3; the
skip of a text Notes already end with turned off, 2 and 1. The review's r4 probe went from whole in 0 of 6 rounds at
0 ms to 6 of 6 (`rehearsal.md`, "Fix pass after the review").

After the rebase onto `main` at b182b6f (2026-12-29, Windows, Node v24.22.1): `npm ci`; `npm run lint:js` exit 0;
nineteen `test:*` suites, 1,349 checks, 0 failed (`test:mcp` 218, `test:series` 151, `test:store` 78, the others as
on `main`); `npm run build` exit 0; docs-lint ok with no stale pages. The r4 and passive probes repeated on the
rebased build with the same results (`rehearsal.md`). No live connector rehearsal: the connector change
is the migration id alone, exercised against a running connector by the denied-folder check in `test:mcp`.
