---
title: "0001: The rule of truth for series data"
type: decision
created: 2026-11-30
updated: 2026-12-29
sources:
  - code: mcp/storyline-mcp.mjs
  - code: mcp/restore.mjs
  - code: app/store.js
  - code: app/lib/store-core.mjs
  - code: app/lib/backup.mjs
  - code: app/assistant-link.js
  - code: app/lib/doc-merge.mjs
  - code: mcp/series-file.mjs
verified_at: 90c1161
---

# 0001: The rule of truth for series data

## Status

Accepted, 2026-11-30.

Note added 2026-12-13: the Contest Brief, a series-level field the link also syncs, does not follow "version numbers
decide": the browser's copy wins when it changed there ([[0004-contest-brief-through-the-connector]]). This record is
otherwise unchanged.

Note added 2026-12-29, two refinements, the rule itself unchanged:

- **Two tabs of one browser** (link off, the browser is the record): which tab's save is the record is now decided per
  episode and field, the last save winning, with the other tab's text or title copied into Notes first; Notes merge by
  appending and are never written over by another tab ([[0006-two-tab-document-merge]]).
- **The connector's migration of a file saved before episodes** gives the episode an id made from the file's bytes
  (`migrateFlat` in `mcp/series-file.mjs`, as `recoverStray` does for recovered words), and its times from the file's
  `updated`. When the pre-migration copy can't be written, the file is still left as it is and every save refused,
  but every read now shows the same episode with the same content hash, instead of a new id each read, and the
  migration that lands later keeps that id. The Phase 2 plan's known risk ("Each read migrates again with a new id, so
  the link reconnects every second") is closed.

## Context

The writer's series lives in two stores that can disagree. The studio keeps everything in the browser's localStorage
(`storyline-*` keys, `app/lib/store-core.mjs`), and the connector keeps what it syncs in one file,
`~/.storyline/series.json` (`mcp/storyline-mcp.mjs`), which the assistant edits and the studio reads and writes over
the editor link. The data-layer audit (`docs/plans/2026-11-30-data-layer/plan.md`) found the ways work was lost: a
browser write that was refused while the editor still said SAVED; a wiped browser, another browser or another address
with no copy anywhere; a damaged `series.json` read as a blank series and then overwritten by the next save; the
assistant and the writer editing at the same moment, where only the text was kept and a renamed title was lost; a
new chat idea or a link ingest that replaced a storyboard, or a series map Remove, without asking; and a file
restored or edited by hand at the same version, which the editor never noticed. Each fix needs one answer to "which
copy is the record right now?", or the next fix reopens the same loss from the other side.

## Decision

The rule, as `docs/operations/running.md` ("Where your writing lives") states it:

- **Assistant link off: the browser's storage is the record.**
- **Assistant link on: the connector's file is the record for what it syncs, and version numbers decide.** The
  studio shows the connector's copy when the connector is on a lower version, or on the same version with a different
  content hash; an edit sent on an old version is refused (409). When the writer's episode text or title differed,
  that text and title are copied into Notes first.
- **Backups are the recovery path.** The browser's backup file (download and restore on the dashboard) and the
  connector's own copies (`series.bak`, daily snapshots, the file's history, pre-restore copies).
- **Restore through the connector requires the writer's explicit RESTORE.** `restore_series` runs only at the
  current version, after a dry run the writer has seen, with the exact word `RESTORE`; it keeps the series it
  replaces as `series.pre-restore-<time>.json` first, and the assistant never restores on its own initiative.

## Consequences

Good:

- One answer at any moment to which copy wins, so every sync path, conflict and restore follows from it, and the
  docs, the code and the tests say the same thing.
- No silent overwrite: a stale edit is refused, the writer's differing text and title survive in Notes, and every
  restore (browser or connector) keeps the state it replaces and can be undone.
- A wiped browser or a new computer is recoverable from the connector's file (with the link on) or from a backup file.

Bad, accepted:

- **A restore in the browser with the link on is overridden** at the next link, because the connector's version wins.
  The browser's restore panel therefore turns the link off first (ticked by default); a writer who unticks it loses
  the restored bible and storyboard to the connector's.
- **Only one previous storyboard is kept** (`storyline-storyboard-prev`). A second replacement while a fuller copy is
  kept is not kept anywhere.
- **The connector's history is 20 entries.** Older versions live only in the 14 daily snapshots, `series.bak`, the
  pre-restore copies and the writer's own backup files.
- What the link never syncs (notes, settings, ownership, published status, the series map's episodes 2 and up, the
  narrator voice, review decisions) has the browser and its backups as its only record, link on or off.
- A connector restore changes only the five parts it knows (text, title, board, bible, plan) and clears an open draft
  request; the co-writer review stays and reads stale if the text changed.
- Pre-restore copies are never pruned; the folder grows by one file per restore until the writer deletes them.

## Alternatives considered

- **The connector always authoritative.** Rejected: the studio is a static site that must work with no connector at
  all (link off is the default), and everything the link never syncs would have no record.
- **The browser always authoritative.** Rejected: the assistant writes to the file while the studio may be closed;
  making the browser win would throw away the co-writer's work at the next link, and a wiped browser would then wipe
  the file too.
- **Merge, or a CRDT, per field or per character.** Rejected for now: one writer and one assistant on one episode do
  not need concurrent merging, a merged draft can hold sentences neither side wrote together, and it would need a
  history format and a dependency the dependency-free connector does not have. Versions plus a copy into Notes keep
  both sides' words with no merge logic to get wrong.

## Links

- `docs/operations/running.md`, section "Where your writing lives" (the rule as operated).
- [[recovery]] (`docs/operations/recovery.md`), the step-by-step recovery runbook.
- `docs/plans/2026-11-30-data-layer/plan.md` (the audit's fixes) and `docs/plans/2026-11-30-connector-restore/plan.md`
  (restore through the connector).
- Pull request #6, "Fix the data layer" (https://github.com/alimam38/writers-lounge/pull/6).

## Amendment 2026-12-13

The record above is kept as accepted. Two of its consequence bullets no longer match the code at 47a988b, and the browser
has since gained one more thing the link never syncs:

- The link now syncs every episode by id (pull request #12), so the "never syncs" list is now notes, settings,
  ownership, each episode's published status, beat and arc, the narrator voice and review decisions. Episodes 2 and up
  are no longer outside it.
- `mcp/restore.mjs` `PARTS` has six parts (text, title, board, bible, plan, episodes) plus `episode:<id>` for one
  episode, and the default set is the first five. `episodes` and `episode:<id>` are restored only when asked.
- The browser also keeps one Contest Brief (`storyline-contest`, `app/lib/store-core.mjs`; plan
  `docs/plans/2026-12-13-contest-brief-card/plan.md`, decision 1). It is durable, so a backup carries it, and the link
  never syncs it. A browser restore of a backup made before the brief existed leaves a saved brief as it is
  (`KEEP_IF_ABSENT`, `app/lib/backup.mjs`); a backup that holds one replaces it.

Note added 2026-12-13: `PARTS` gains a seventh part, `ledger`, restored only when named; see
[[0005-ledger-restore-part]].
