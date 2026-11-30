---
status: done
size: Large
branch: feat/data-layer
---

# Data layer: one storage registry, backups, a safer connector, sync guards

## Goal

The writer's work survives what used to lose it: a browser that refuses a write, a wiped browser, a damaged
connector file, the assistant changing the story at the same moment, and a click that replaces a storyboard or a
planned episode. Every storage key has one name in one place, and the docs say plainly where the writing lives.

## Decisions, with reasons

| Decision | Reason |
|---|---|
| One registry `app/lib/store-core.mjs` (pure) plus `app/store.js` (browser). `write` returns true or false and never throws. | Writes were scattered `try { localStorage.setItem } catch {}`, so a refused write was silent and the editor still said SAVED. One place to name keys makes the backup list and the docs exact. |
| The editor says NOT SAVED (red, error token) when any write is refused, and flushes text and title on `pagehide` and when hidden, only if this tab holds an unsaved change. | SAVED was printed unconditionally. Flushing only unsaved changes stops a stale tab from writing an old copy back. |
| Durable keys go in backups; the link switch, link bookkeeping, the live draft request and one-time tips do not. | Restoring a live request or a link state from another day would act on stale intent. |
| Backup restore shows a diff, needs the typed word RESTORE, downloads the current state first, and removes durable keys the backup lacks; a key with a bad shape is skipped and named. | A restore is a destructive replace; the pre-restore download makes it reversible. Skipping a damaged key keeps the writer's current one instead of failing the whole restore. |
| A newer schema is refused with nothing changed. | An older studio cannot know what a newer file means. |
| Connector: a damaged `series.json` is renamed `series.corrupt-<time>.json` (with `-` for `:`) and never overwritten; an unreadable one stops saves. | Before, a parse failure loaded a blank series and the next save overwrote the writer's file. `:` is not allowed in Windows file names. |
| Connector keeps `series.bak` on every save and one snapshot per day, newest 14. | A one-step undo and two weeks of recovery points with bounded disk use. |
| History entries carry bible, plan and aiReview, and a save that changes no content adds none. | "Last 20 versions" lost those fields and filled with identical entries. The version still rises, so the base_version rule is unchanged. |
| Unchecked edits answer with a `warning` when the writer changed the series since the assistant's last read. | They still save (the base_version rule is not changed); the assistant learns it wrote over newer work. |
| The link GET carries a content `hash`; 204 only when version and hash match, and the studio reconciles when the connector's version is lower or its hash differs at the same version. | A hand-edited or restored file at the same version was invisible to the editor forever. |
| On a conflict the title is copied to Notes too ("Title before the assistant's change: ..."), except the default "Untitled Episode". | Only the text was kept; a renamed title was lost. The default title is not the writer's words. |
| A new chat idea asks before replacing a storyboard, and the replaced one is kept as `storyline-storyboard-prev`; link ingest does the same for a board that never reached the connector. | Both paths replaced the storyboard silently. |
| "Clear episode" says it also resets the published status; series map Remove asks first. | Both were silent losses. |
| Plan and draft-request shape checks moved to `app/lib/shapes.mjs`, shared by the connector and the backup reader. | One rule, two readers: a backup can't restore a plan the connector would refuse. |

## Files touched

New: `app/store.js`, `app/lib/store-core.mjs`, `app/lib/store.test.mjs`, `app/lib/shapes.mjs`, `app/lib/backup.mjs`,
`app/lib/backup.test.mjs`, `app/backup.jsx`, this plan.

Changed: `app/story.js`, `app/session.js`, `app/assistant-link.js`, `app/assistant.jsx`, `app/create/episode/page.jsx`,
`app/create/chat/page.jsx`, `app/create/map/page.jsx`, `app/create/dashboard/page.jsx`, `app/seriesmap.jsx`,
`app/episode.css`, `app/dashboard.css`, `mcp/storyline-mcp.mjs`, `mcp/test.mjs`, `mcp/README.md`, `package.json`,
`docs/operations/running.md` ("Where your writing lives"), `HANDOFF.md`, `AGENTS.md`, `CLAUDE.md`.

## Review round 1

1. Chat: the new idea leaves the address (`history.replaceState`) as soon as the question is answered, before
   anything is sent, so a reload or Back can't ask again and overwrite the kept copy.
2. `archiveBoard` is checked: if it returns false, the chat replaces nothing and says "Could not keep a copy of your
   storyboard, so nothing changed."; link ingest keeps the writer's board, does not take the assistant's, and says so.
3. `archiveBoard` never writes over a kept previous storyboard with more answers than the incoming board; it returns
   true then (the fuller copy is kept) and gives the reason in `out.reason` (`planArchive` in `store-core.mjs`).
4. `KEEP_IF_ABSENT` (previous storyboard, your name, narrator voice): a restore never removes them when the backup
   lacks them, and the diff lists them as "Kept as they are", not under Removed.
5. Restore is all or nothing: every key it touches is read raw first (`readRawStrict`), and on any refused write
   `applyPlan` puts each changed key back, newest first, with `writeRaw`; the panel says "the restore rolled back;
   nothing changed". A file with warnings needs the extra "Restore anyway" tick.
6. With the link on, the restore panel has "Turn the assistant link off before restoring (recommended)", ticked:
   the link switch is written "0" first (`planRestoreWrites`), the notice says so, and an open editor follows it
   (the episode page now listens for the link key). Unticked, a red warning says the connector will overwrite.
7. NOT SAVED is truthful for every editor write: bible, publish, Clear, plan, review decisions, the review stamp,
   the draft request and the ingested storyboard all go through `track`, which also returns the bar to SAVED once
   every refused key is stored again. The series map and the chat toast on a refused write.
8. No cross-tab echo: text or a title that already matches what the browser holds is not written again
   (`savedText`, new `savedTitle`); the 900 ms debounce stays.
9. The pagehide and hidden flush skips while a draft streams.
10. Connector: the "could not be moved aside" log is printed once until the reason changes.
11. `mcp/test.mjs`: the save-failure comment now says why it fails (an unreadable file is never replaced); new cases
    for `snapshots` being a file (save 200, failure logged) and the new copy failing to write (500, file unchanged).
    A failure of the final rename alone is not simulated: no setup makes only that step fail on every system.
12. `store.test.mjs` scans `app/**/*.js(x)` and asserts every `"storyline-..."` literal is a registered key; the
    last literals now use `KEYS.*`. `shouldAdopt` and `planArchive` (store-core) and `planRestoreWrites` and
    `applyPlan` (backup) are pure and tested.
13. A link ingest with no notice after it clears the "board kept" flag, so a later notice doesn't repeat it.

## Not done

- No screen to restore `storyline-storyboard-prev` or to browse the connector's `history`; both are reachable through
  a backup file or the connector's folder only.
- Reads still use `localStorage.getItem` directly in the pages; only writes go through `app/store.js`.
- One kept copy only: when the kept previous storyboard has more answers than a board being replaced, that board is
  not kept anywhere (review round 1, item 3). A small history of kept boards would close this.
- `changeSettings`, `changeOwnership` and `toggleLink` still write inside a state updater; on a refused write the
  NOT SAVED update is scheduled from there (React warns about that in development).

## Completion command

```bash
npm run test:store && npm run test:backup && npm run test:mcp && npm run test:gate && npm run test:map \
  && npm run test:pack && npm run test:scaffold && npm run test:eval && npm run build
```
