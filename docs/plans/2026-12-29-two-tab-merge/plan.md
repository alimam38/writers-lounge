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
  rounds (rehearsal, probe 4). Not staged for the document (its text save waits 900 ms).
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
passed, 2 failed; probe 4 whole in 2 of 5 rounds (0 of 5 on `main`). No live connector rehearsal: the connector change
is the migration id alone, exercised against a running connector by the denied-folder check in `test:mcp`.
