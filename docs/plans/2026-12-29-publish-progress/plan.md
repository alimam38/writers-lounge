---
title: Publish progress over the link, counted as of Publish
type: decision
created: 2026-12-29
updated: 2026-12-29
status: built
size: Medium
branch: feat/save-warnings-and-publish-progress
sources:
  - code: app/lib/packet.mjs
  - code: app/lib/link-merge.mjs
  - code: app/assistant-link.js
  - code: app/lib/brief-card.mjs
  - code: app/lib/series-doc.mjs
  - code: app/lib/shapes.mjs
  - code: app/lib/seriesmap.mjs
  - code: app/create/episode/page.jsx
  - code: mcp/storyline-mcp.mjs
  - code: mcp/test.mjs
verified_at: c675b0a
---

# Publish progress over the link, counted as of Publish

## Goal

Roadmap row 9 (`contest-to-100k-plan.md`, outside the repo): the co-writer's `get_contest_brief` plans from what the
writer has really published instead of a standing start, and every published total in the studio means the same
thing. Owner decisions: **E1** "finish, do not park" (the half-built progress code in the working tree is finished on
this branch, not dropped); **E2** an episode's published words are the words it had when Publish was clicked.

## Decisions

1. **One aggregate crosses, never a status.** The browser sends `publishProgress`
   `{ publishedWords, publishedEpisodes, startedOn }` beside the brief (`publishProgress`, `app/lib/brief-card.mjs`).
   Each episode's status stays in the browser; the co-writer cannot publish. `startedOn` is the local day of the
   earliest `publishedAt` that makes a real day, or `null` (a backup edited by hand can hold any finite time, and the
   aggregate must always pass the connector's check); it is not moved to the opening date (the card does that, the
   connector has the brief).
2. **The connector checks it with a real `cleanPublishProgress`** (`app/lib/packet.mjs`, `npm run test:packet`):
   exactly those three keys, both counts whole numbers 0 or more, `startedOn` a real `YYYY-MM-DD` day or `null`, and no
   published words or start day without a published episode (the scheduler refuses words with 0 episodes). Anything
   else is refused whole with 400 "The publish progress was not saved." and every problem; `null` clears it. Stored as
   a copy in a fixed key order so the browser's JSON and the connector's compare equal.
3. **Link rules are pure** (`connectorProgress`, `progressToSend`, `progressHad`, `progressHadOnConnect`,
   `progressRefusal`, `app/lib/link-merge.mjs`, `npm run test:series`). The browser is the only author and there is no
   take. Its record (`progJ` in `storyline-link-sync`, beside the brief's `contestJ`) is its own aggregate as it last
   sent it or found the connector holding it; it survives reloads and reconnects and is dropped only when the
   connector's file went back or starts blank (`progressHadOnConnect`, the brief's rule). It sends only when its
   aggregate differs from the connector's, changed since that record, and it has published something or its record
   shows a count of its own above zero (so the author may lower or clear its own count). A browser with no record and
   nothing published never sends over the connector's count, and a reload or reconnect never resends an unchanged one.
   A connector whose GET has no `publishProgress` field (older than this change) is left alone, and the record with
   it. A different aggregate from another browser stands until this browser's changes, so two linked browsers do not
   send back and forth (each sends at most once for a given count). An aggregate the connector refuses is noticed once
   and not sent again until it changes (`progNo` in `storyline-link-sync`); the rest of that PUT goes on the next turn.
   (Review fix, 2026-12-29: the record was first kept in memory and cleared on every connect, so a fresh browser with
   nothing published sent `{ 0, 0, null }` over the first browser's count and each reload flipped it.)
4. **Hash compatibility.** `contentHash` adds each field after the first five only when it is set: a series with no
   brief and no progress hashes as before the brief, one with a brief and no progress as before progress, and one with
   progress hashes all seven fields (the brief's slot `null` when none, so a brief and progress cannot stand in for
   each other). `npm run test:mcp` pins two hashes printed by the connector at 365776e (`ea14cb0e`, `eeeb0e6d`) and
   reproduces that code's formula. The working-tree version this replaces dropped the wrong field (`slice(0, -1)` on
   the longer list), which would have changed every hash on update.
5. **`get_contest_brief`** returns `progress` and plans `schedule` from it when stored progress passes the check
   again (a hand-edited file may hold anything); the standing-start `note` is then dropped. Without progress, as before.
6. **Published count rule (E2).** Publish stores `status.publishedWords` (the editor's `doPublish`; `setStatus` too,
   which drops it for any other status). `publishedWordsOf` (`app/lib/series-doc.mjs`) reads it, else the words now
   (an episode published before this change, or a broken stamp). `summarize`, `publishedFrom` (the card),
   `publishProgress` and the map totals (`app/lib/seriesmap.mjs`) use it. Schema stays 2: the field is optional,
   `episodeProblems` (`app/lib/shapes.mjs`) accepts it absent, `null` or a whole number and names anything else, and
   backups are checked through the same rule on restore.

## Changed files

- `app/lib/packet.mjs`: `PROGRESS_REFUSED`, `progressProblems`, `cleanPublishProgress`.
- `app/lib/link-merge.mjs`: the five link rules. `app/assistant-link.js`: `progJ` and `progNo` in the sync record,
  `remoteProgress` (the connector's count as last read), `myProgress`, `pullProgress`, the send and the refusal.
- `app/lib/brief-card.mjs`: `publishProgress` (it used an unimported `countWords`), `publishedFrom` built on it.
- `app/lib/series-doc.mjs`: `publishedWordsOf`, `summarize`, `setStatus`. `app/lib/shapes.mjs`: the field's shape.
- `app/lib/seriesmap.mjs`: rows carry `publishedWords`; totals use it.
- `app/create/episode/page.jsx`: Publish stamps the count; the status keeps it when read back.
- `mcp/storyline-mcp.mjs`: the field in the file comment, `CONTENT`, `hashKeys`, history entries, GET, PUT,
  `get_contest_brief` and its description.
- Tests: `mcp/test.mjs` (8), `app/lib/packet.test.mjs` (6), `app/lib/series-doc.test.mjs` (17),
  `app/lib/brief-card.test.mjs` (7), `app/lib/seriesmap.test.mjs` (2).

## Known risks and limits

- **Stale until the next link.** Publishing in a tab with the link off reaches the connector at the next link; the
  tool's progress is only as current as the last linked editor.
- **Known limit: publish status does not cross the link**, so the progress reflects the browser that publishes. A
  second browser (another profile, another computer) has every episode as Draft and sends nothing until it publishes
  there itself; if it does, its own count replaces the first browser's (the later change wins, as for the brief), and
  each browser's status is never merged. Syncing the status itself is a later step.
- **History entries.** Each publish that changes the aggregate is a new version and one history entry (20 kept). A
  studio that has published nothing sends no progress, so the connector keeps `null` (a standing start) until the
  first publish.
- **A file that goes back** to a state holding another count drops the record: a browser that has published sends
  its count again, one whose count is `{ 0, 0, null }` does not, so an older count can stand there until the next
  publish or unpublish in the browser that publishes.
- **An older studio** opening a document with `publishedWords` keeps it until it publishes or clears that episode (its
  status write has no stamp, so the count falls back to the words then). No migration and no pre-change copy are
  needed: nothing existing changes shape (CONTRIBUTING rule 12 applies to schema changes).
- The editor list and the map rows still show each episode's words now; only the published totals use the stamp.
- **A connector downgraded** to code from before this change keeps `publishProgress` in the file but hashes without
  it, so a linked editor sees a hash change at the same version once and reconnects (the connect rule decides, as for
  a file edited by hand). The same holds for the contest brief.

## Verification

| Check | Result |
|---|---|
| `npm run test:mcp` | 194 passed, 0 failed (hash, GET, PUT, 400s, tool, history, restore, clear) |
| `npm run test:series` | 127 passed, 0 failed (after the review fix: fresh browser, lowering to zero, reconnects, went back, 10 rounds) |
| `npm run test:packet` | 61 passed, 0 failed |
| `npm run test:briefcard` | 81 passed, 0 failed |
| `npm run test:map` | 58 passed, 0 failed |
| Mutations | the 365776e-breaking hash rule, GET without the field, the note kept with progress, sending without the record, ignoring the stamp, dropping the words-without-episode rule: each made its suite fail. Review fix: sending without the published gate (5 failed), wiping the record on every connect (3), never dropping it when the file went back (1), no lowering by the author (2), not checking the record (3) |
| Live and browser rehearsals | `rehearsal.md` beside this plan |

Full gates are quoted in the log entry and the PR.
