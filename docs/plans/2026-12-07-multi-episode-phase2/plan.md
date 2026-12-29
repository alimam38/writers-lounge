---
status: phase-2-built
size: Large
branch: feat/multi-episode-phase2
---

# Multi-episode series, Phase 2 (connector, HTTP link, browser link, restore, map)

## Goal

The connector and its HTTP link hold every episode, and the browser link syncs every episode by id, so the assistant
can read and write episode N without ever writing into the wrong one. Phase 1 (`docs/plans/2026-12-02-multi-episode/plan.md`)
built the browser side; this phase removes its "episode 1 only" link rule.

## Decisions (taken before the work; not reopened)

| # | Decision |
|---|---|
| 1 | Connector file: `episodes: [{ id, title, text, plan, aiReview, createdAt, updatedAt }]` + `currentEpisodeId`. board, bible, version, history and draftRequest stay at series level; draftRequest gains `episodeId`. `load()` migrates a flat file into `episodes[0]` idempotently, writing `series.pre-migration-<ts>.json` first. Status stays browser only. |
| 2 | `get_series` and `GET /series` keep `title`, `text`, `plan`, `aiReview` as aliases of the CURRENT episode and add `episodes` (id, n, title, words) and `currentEpisodeId`. |
| 3 | Write tools take `episode` (an id or a 1-based n). With more than one episode and no argument they refuse and list the episodes. Read tools default to the current episode. `write_episode` clears the draft request only when `draftRequest.episodeId` matches. New tools `list_episodes` and `set_current_episode` (versioned): 14 tools. INSTRUCTIONS updated. |
| 4 | The content hash covers board, bible, episodes and draftRequest. History snapshots the whole series; HISTORY stays 20. |
| 5 | HTTP PUT accepts `{ base_version, episodes: [{ id, title, text, plan }], order?, bible, board, draftRequest, currentEpisodeId }` and applies only the episodes present. Unknown ids append, ordered by `order`. An old client's top-level text and title apply to the current episode. A 409 returns the full state. Cap of 2 MB per request. |
| 6 | Browser link: sync the OPEN episode by id. Pure merge function in `app/lib` with tests. Remove the Phase-1 gate and notice. Test-only `storyline-link-url` key in KEYS. |
| 7 | `restore_series` parts gain `episodes` and `episode:<id>`; `file:` sources accept schema 2 backups; `list_restore_points` shows episode counts and words; flat old points read through the migration. |
| 8 | Series map: unpin Episode 1. |

## Choices made while building, with reasons

| Choice | Reason |
|---|---|
| The migrated episode is marked `provisional`; the link PUT takes `rekey: { connectorId: studioId }`, and the studio claims it for its first episode on the first link (`rekeyFor`). | The Phase-1 connector and the Phase-1 studio each held "episode 1" with no shared id. Without a rekey the first link would show two copies of the same episode. |
| The PUT also takes `remove: [id]` (refused for an unknown id and for the last episode). The studio sends it only for an episode it removed on the series map while the connector still holds exactly what the studio last had of it. | Otherwise every episode removed on the map would come back from the connector at the next check. An episode the assistant changed since comes back instead, so no words are lost. |
| An episode the connector dropped (a restore there) is kept in the browser with a notice and sent again only when the writer opens it. | A connector restore must not silently delete browser text; re-sending it at once would undo the restore. |
| On a first link (no record in `storyline-link-sync`) every local episode is pushed (except a blank start, review fix 4); an episode on both sides with differing text takes the connector's copy, the browser's text going to Notes. | Same rule of truth as Phase 1 (connector wins, nothing lost), applied per episode. |
| A closed episode changed in another tab is pushed at the next check (fingerprint against the per-episode baseline). | Decision 6 syncs the open episode; without this, edits made in a second tab would never reach the connector. |
| A closed episode's plan travels only when it is added from the connector, or when the writer next opens it. | Keeps plan sync one-way from the open episode, as in Phase 1; the plan changes only in the open editor. |
| The connect rule gained `heldFp`: the fingerprint the browser last recorded for the open episode (`storyline-link-sync.eps`), so a reload resumes instead of adopting. | Without it every reload after an offline edit copied the writer's text to Notes. |
| A connector without `episodes` in `GET /series` is not linked; the editor says "Your assistant's connector is older than this studio. Restart it (npm run mcp) to link your episodes." | A Phase-1 connector would read the studio's PUT as episode 1 only and could overwrite the wrong episode. |
| Notices name "your assistant" only when the change was the assistant's (`by: "assistant"`); a change by another studio tab reads "Episode N was updated." | Accuracy of the notice. |
| The merge tests live in `test:series` (`app/lib/series-doc.test.mjs` imports `app/lib/link-merge.mjs`). | Keeps nine npm scripts and avoids a `package.json` conflict with the parallel docs branch (`lint:prose`). |
| Connector rules for episodes live in a new pure module `mcp/series-file.mjs`, tested directly in `test:mcp`. | Same pattern as `mcp/restore.mjs`. |
| `replace_passage`'s miss message names the episode ("That passage isn't in the episode (episode N).") | With many episodes the assistant needs to know which one it searched. |
| Review fix 1: a 409 whose series no longer has the open episode reconnects (`openOnRefusal` returns `reconnect`; the connect rule sends the episode back). Test: "a refused send whose open episode is gone on the connector reconnects". | Before, the editor adopted an empty episode: its text went to Notes, its title was lost (when the writer had not changed it since the last send) and the blank was saved over it. A read that finds the open episode gone already reconnected. |
| Review fix 2: a removal the merge sees on a read or a 409 keeps its baseline until the PUT carrying `remove` lands; a baseline for an id neither side has is forgotten. Test: "a removal not yet sent keeps its baseline". | Before, the merge forgot the baseline without the remove being sent, so the next turn read the episode as new and brought a map removal back. No text was lost; the removal was undone. |
| Review fix 3: `storyline-link-sync` records `seen` (the open episode as the document stored it); on a reload the "resumed" rule is skipped when the stored text lagged the last send then and is still exactly that text (`openOnConnect` `heldSeen`). Test: "after a reload, a stored text still exactly what it was when it lagged a send". | The link sends after 700 ms of quiet, the page stores after 900 ms. A page that went away in between left the connector newer than the browser while the record said "resumed", so the reload sent the older stored text over the newer one (kept only in the connector's history). Now the connector's copy is shown and the older text goes to Notes. |
| Review fix 4 (the known defect): `blankStart`. On the first link, a browser whose one episode has no text at all, no plan, the default title and nothing typed in the editor takes the connector's episodes in its order, drops the blank one (the page refuses if it gained text, a plan or a title meanwhile, and `removeEpisode` never drops text) and reopens on the connector's current episode. Tests: "a browser that starts empty takes the connector's episodes", "a local episode with any text ... is never dropped". | The blank episode was pushed and ended up last on both sides. The reload's connect adopts the opened episode, so the connector's storyboard and bible come in too (the old send path did not take the storyboard). |
| Stray words from an older connector are recovered on load (`recoverStray` in `mcp/series-file.mjs`, wired in `load()`): when a file holding episodes carries top-level `text` (non-blank), a `title` other than the default and the current episode's, or a `plan` or `aiReview` object, the connector writes `series.pre-recovery-<time>.json` (byte for byte) first, then appends an episode titled "Recovered from older connector" (or the stray title) holding them, removes the four keys and commits with a history note (`recoveredEpisode`, `preRecovery`), raising the version. If the copy or the save fails, the file stays byte for byte, the episode shows in memory and `save()` refuses with the reason (a link PUT gets it as a 500 body). Tests: "stray text ... is recovered once", "nothing stray at the top ... is read without a write", "when the pre-recovery copy can't be written ...". | The review found a phase-1 process still running leaves words the new connector never shows. The default title, blank text and null plan and review alone are not stray: the phase-1 connector saves them on every write (a storyboard change too), so treating them as stray would add an empty episode each time. A plan or review alone counts, so nothing the old process made is dropped. The episode id is a fingerprint of the words and its times are the file's `updated`, so a read that can't save shows the same episode every time (unlike the migration id, below). The version moves, unlike migration, because the series gained an episode the studio must pick up. |
| Review tests (connector): a stale PUT with `remove` or `rekey` is a 409 before either is read; the content hash changes with an episode's title alone and its plan alone. | The guard (version check at `mcp/storyline-mcp.mjs:972`, before `applyLinkEpisodes`) was only tested for episode text. |

## History size

Each history entry is a copy of the whole series. A 2,000-word episode is about 12 KB of text, so with 20 entries a
series of E such episodes keeps about 240 KB x E in history (10 episodes: about 2.4 MB in `series.json`). The 2 MB PUT
cap is per request and does not limit the file. If series grow past that, store per-entry diffs or only the changed
episodes; not done here.

## Known risks

- (Fixed in review: a browser that starts empty no longer pushes its blank episode; see review fix 4.)
- Order travels from the studio only: the connector has no reorder tool, so the studio's order wins when they differ.
- The browser's episodes document and `storyline-link-sync` are separate keys, written in separate turns; a crash
  between them leaves a stale baseline, which reads as "changed on both sides" at the next check (connector wins,
  browser text to Notes). Loss-free, possibly noisy. The one path where it was not (a send landed, the text not yet
  stored) is review fix 3.
- A connector process still running the phase-1 code (a Claude window open since before the update) writes `title` and
  `text` at the top of a file that holds episodes. Now recovered into a new episode on the next read (choices table);
  each further write from that old process adds another recovered episode, so recovery.md still tells the writer to
  quit old windows.
- If the pre-migration copy can't be written, nothing is written and every write is refused (checked in review with
  file creation denied: the file stayed byte for byte, `write_episode` failed with EPERM). Each read migrates again
  with a new id, so the link reconnects every second and its PUTs fail until the folder is writable. Noisy, loss-free.
  (Fixed 2026-12-29, `docs/plans/2026-12-29-two-tab-merge/plan.md`: the id is now a fingerprint of the file, so every
  read shows the same episode; the PUTs still fail until the folder is writable.)
- Two studio tabs both linked keep separate in-memory baselines and write one `storyline-link-sync` record, and each
  keeps its own Notes in memory. A tab editing an episode that is closed in another can see that tab push, adopt or
  copy it to Notes; the Notes key is written by whichever tab saves last. Pre-existing for Notes; not changed here.
  (Notes fixed 2026-12-29, decision record 0006: Notes merge by appending and each tab takes in the other's. The
  shared link record is unchanged.)
- History growth as above.

## Files

New: `mcp/series-file.mjs`, `app/lib/link-merge.mjs`, this plan. The stray-word recovery also touched
`mcp/restore.mjs` (`PRE_RECOVERY_NAME`, `preRecoveryName`).

Changed: `mcp/storyline-mcp.mjs`, `mcp/restore.mjs`, `mcp/test.mjs`, `mcp/README.md`, `app/assistant-link.js`,
`app/create/episode/page.jsx`, `app/seriesmap.jsx`, `app/lib/seriesmap.mjs`, `app/lib/shapes.mjs`,
`app/lib/store-core.mjs`, `app/lib/series-doc.test.mjs`, `docs/operations/running.md` (Episodes bullets, "Where your
writing lives", section 2), `docs/operations/recovery.md`, `HANDOFF.md`, `AGENTS.md`, `CLAUDE.md`.

Left alone on purpose: `package.json` (the parallel docs branch added `lint:prose`). running.md section 4 (the
test-gate table) was updated after the rebase onto PR #11: mcp 145, series 87. `.smap-row.fixed` in `app/seriesmap.css`
is unused now and left for a cleanup pass.

## Verification (2026-12-07)

| Check | Result |
|---|---|
| `npm run test:mcp` | 140 passed, 0 failed, exit 0 |
| `npm run test:gate` | 64 passed, exit 0 |
| `npm run test:map` | 56 passed, exit 0 |
| `npm run test:scaffold` | 14 passed, exit 0 |
| `npm run test:eval` | 132 passed, exit 0 |
| `npm run test:pack` | 63 passed, exit 0 |
| `npm run test:store` | 62 passed, exit 0 |
| `npm run test:backup` | 56 passed, exit 0 |
| `npm run test:series` | 81 passed, exit 0 |
| `npm run build` | exit 0 |
| Live rehearsal (connector on 4753, temp data folder) | 8 of 8 steps as expected: flat file migrated with a byte-identical pre-migration copy and the version unchanged; episode 2 created over HTTP; `write_episode` without `episode` refused with the list; with `episode: 2` written; GET shows both plus the aliases; `episode:ep-two` dry run; restore points with episode counts |
| Browser rehearsal (studio on 4641, private Chrome on 9333, connector on 4753 through `storyline-link-url`) | 4 passed, 0 failed, 0 console errors: episode 2 linked by id; typing in episode 2 reaches the connector; a change to episode 1 is adopted while episode 2 is open; a conflict on the open episode shows the connector's copy and puts the writer's text in Notes |

Records: `C:\Users\alima\tasks\writers-lounge-studio\multi-episode\phase2\` (rehearsal outputs, screenshots, scratch
scripts).

Review rerun (2026-12-07, after review fixes 1 to 4): series 87, store 62, backup 56, mcp 141, gate 64, map 56, pack
63, scaffold 14, eval 132, each 0 failed and exit 0; build exit 0. No connector code changed in review (only
`mcp/test.mjs`), so the live rehearsal was not rerun. The browser rehearsal was not rerun either: fixes 1, 3 and 4 are
tested as pure functions, and their wiring in `app/assistant-link.js` and the page is untested until it is. Records:
`C:\Users\alima\tasks\writers-lounge-studio\multi-episode\phase2\review\`.

Final run (2026-12-07, after the stray-word recovery and the rebase onto `origin/main` 4fd8b8c): mcp 145, series 87,
store 62, backup 56, gate 64, map 56, scaffold 14, eval 132, pack 63, each 0 failed and exit 0. Records:
`C:\Users\alima\tasks\writers-lounge-studio\multi-episode\phase2\final\`.

## Completion command

```bash
npm run test:series && npm run test:store && npm run test:backup && npm run test:mcp && npm run test:gate && npm run test:map && npm run test:pack && npm run test:scaffold && npm run test:eval && npm run build
```
