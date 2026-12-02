---
status: phase-1-done
size: Large
branch: feat/multi-episode
---

# Multi-episode series, Phase 1 (browser, backup, map, pack, routing)

## Goal

A series holds many episodes in the browser. The writer can write, edit, mark published, map and export episode N.
Phase 1 is the browser side; the connector and the HTTP link change in Phase 2. In Phase 1 the link keeps working for
Episode 1 and never touches another episode.

## Decisions (taken before the work; not reopened)

| # | Decision |
|---|---|
| 1 | Design B: one key `storyline-series`, schema 2: `{ schema: 2, episodes: [{ id, title, text, status: { status, publishedAt }, plan, beat, arc, aiReview?, createdAt, updatedAt }], currentEpisodeId, migratedAt }`. Order is array order; n = index + 1, never stored. Ids are stable: planned ids are reused, Episode 1 gets a generated id. |
| 2 | One-time migration through the pure `migrateToSeriesDoc(snapshot)` (`app/lib/series-doc.mjs`), applied on first load by `ensureSeriesDoc()` (`app/store.js`; since review round 1, only the editor stores it). The legacy keys stay, read only, for one release. Idempotent; the document is read back before `migratedAt` is set. |
| 3 | The plan is per episode (`storyline-plan` goes into Episode 1). The planned beat and arc are episode fields. `storyline-episodes` is no longer written. |
| 4 | Routing `/create/episode/?n=<number>` read from `window.location.search` in the mount effect; fallback currentEpisodeId, else the first episode. Switching is a full navigation with plain anchors. The editor saves only the open episode: each save re-reads the document and replaces that episode, through `store.write`. |
| 5 | Backups: schema 2 is written; schema 1 restores through the migration; an old studio refuses schema 2 (it refuses any schema above 1); keep-if-absent and rollback are unchanged. |
| 6 | Status stays browser only. The Sherpa pack includes complete or published episodes, in order; drafts are left out unless none is finished, then the current draft goes in with a warning. "Episode 1 ends on / opens like this" uses the right episode's number. |
| 7 | Phase-1 link rule: `app/assistant-link.js` syncs Episode 1 only. With another episode open and the link on, the editor says "The co-writer link syncs episode 1 only until the connector update." and sends nothing; adoption from the connector applies to Episode 1 only. |
| 8 | Review decisions (`storyline-ai-review-status`, `storyline-ai-sanctioned-hash`) are per episode inside the episode (`aiReview: { decisions, sanction }`); the existing ones migrate into Episode 1. |

## Choices made while building, with reasons

| Choice | Reason |
|---|---|
| Backups also carry `legacyView(doc)`: Episode 1's text, title, status, plan, review decisions and the planned list under the older key names. A restore never writes them (`RESTORABLE` excludes legacy keys). | The Phase-1 connector (`mcp/restore.mjs`) reads browser backups by the older names. Without them a schema 2 backup would restore nothing through the connector. |
| `legacyView` leaves out empty parts (no text, no title, a plain draft status). | A backup of a new, empty Episode 1 must not empty the connector's copy. |
| The connector's "ignored" list now includes `storyline-series` (`mcp/test.mjs`). | True in Phase 1: the connector does not read the document yet. |
| Episode 1 is pinned on the series map (no Remove, no Up or Down); the pure functions stay general (`moveIds(..., { pinned })`). | The link syncs Episode 1 by position. Moving another episode into first place would send its text to the connector as Episode 1. |
| A schema 1 file, or one with no document, is migrated when parsed; one with no episode keys gives one empty episode; a damaged document in a file is skipped and the current one kept. | Decision 5, with the backup reader's existing skip-and-name rule. |
| Statuses the map sets (planned, drafting, complete) show as Draft in the editor and are kept until Publish or Clear. | The editor has two states; the map's planning states must survive opening an episode. |
| **Add planned episode** on the map keeps the current episode; **New episode** in the editor makes the new one current. | The map plans; the editor writes. |
| Cross-tab: the editor adopts a change from another tab only for its own episode, and says so when its episode was removed. | Decision 4 (one-episode saves) needs the same rule on read. |
| The dashboard's badge counts published episodes ("1 published"); the journey ladder's first rung stays "Episode 1 published"; a new `.journey-sum` line gives episodes, finished and published words. | Decision E: totals across episodes, without redesigning the ladder. |
| `loadEpisodeStatus` and `saveEpisodeStatus` removed from `app/story.js`. | Nothing reads them, and writes to the legacy key are refused. |

## Known risks

- localStorage read-modify-write across tabs is not atomic. Each save runs in one synchronous turn, so two tabs can
  only interleave between turns; the later save wins for its own episode and keeps the other's.
- A damaged `storyline-series` blocks saves (the editor stays on NOT SAVED and says why) until a backup is restored.
  The legacy keys are still there for one release.

## Review round 1

| # | Finding | What changed |
|---|---|---|
| 1 | New episode could leave unsaved text behind | `beforeLeave` (`app/lib/series-doc.mjs`, tested): pending text is saved first; a refused save, a streaming draft or a removed episode stops the move and says "This episode has unsaved text; copy it first". The pagehide flush now also saves mid-stream: the stream only appends to the writer's text and the editor is read only meanwhile, so the shown text is what Stop keeps. Previous and next stay plain anchors. |
| 2 | Blank planned ids made an unsound document | `cleanPlanned` requires a non-empty text id; `migrateToSeriesDoc` gives a new id to an entry whose id is there but blank (title, beat and arc kept; no id at all is still dropped); `ensureSeriesDoc` runs `validateDoc` before the first write. |
| 3 | The address kept a stale ?n= | `openFromAddress` (tested); the editor puts back `?n=<number>` with `history.replaceState` on load and whenever the open episode moves, and says "Episode <n> was not found; opened episode <k>". |
| 4 | Reading pages made a document in an empty browser | `viewSeriesDoc` (`app/store.js`) migrates in memory and writes nothing; the dashboard, the map and the Sherpa pack read through it. Only the editor stores the migrated document (`ensureSeriesDoc`, unchanged). `buildBackup` migrates only when an older episode key or a document is there, so `buildBackup({}).keys` is `{}` and the panel says "Nothing is saved in this browser yet." again. The map's first change stores the document it showed (`updateSeriesDoc(fn, { fallback })`), so its ids hold. |
| 5 | The map hid why a change was refused | `refusalMessage` (`app/lib/seriesmap.mjs`, tested): the map re-reads the document after a refusal, shows it, and says "That episode changed; the map was refreshed." when another tab changed it, else the refusal's own reason. |
| 6 | Tests | The "returned document is a copy" test now passes a value and checks the input after changing the result. The editor's cross-tab rule is `crossTabChange` (tested: another episode's change, the open episode removed, ids replaced by a schema 1 restore, which reopens the episode at the same number when nothing here is unsaved). |

The browser rehearsal now also checks an empty browser (backup empty state, no document written by the dashboard or
the map), the editor as the page that stores the migration, New episode with a refused write (no move), `?n=9`
corrected, and blank planned ids migrating cleanly.

## Phase split

- **Phase 1 (this branch):** the document and migration, store registry, editor (load, autosave, switcher, New
  episode, publish and clear per episode), series map, dashboard totals, Sherpa pack, backup schema 2, docs.
- **Phase 2 (next):** connector schema for many episodes (`series.json`), HTTP link payload per episode (or by id),
  `assistant-link.js` syncing the open episode, connector restore of schema 2 backups by the document, unpinning
  Episode 1 on the map, removing the legacy keys after one release.

## Files

New: `app/lib/series-doc.mjs`, `app/lib/series-doc.test.mjs`, this plan.

Changed: `app/store.js`, `app/lib/store-core.mjs`, `app/lib/shapes.mjs`, `app/lib/store.test.mjs`,
`app/lib/backup.mjs`, `app/lib/backup.test.mjs`, `app/backup.jsx`, `app/create/episode/page.jsx`, `app/episode.css`,
`app/storyboard.jsx`, `app/lib/seriesmap.mjs`, `app/lib/seriesmap.test.mjs`, `app/seriesmap.jsx`, `app/seriesmap.css`,
`app/create/map/page.jsx`, `app/create/dashboard/page.jsx`, `app/journey.jsx`, `app/dashboard.css`,
`app/sherpa-export.jsx`, `app/lib/sherpa-pack.mjs`, `app/lib/sherpa-pack.test.mjs`, `app/story.js`, `mcp/test.mjs`,
`package.json` (`test:series`), `docs/operations/running.md`, `AGENTS.md`, `CLAUDE.md`, `HANDOFF.md`.

Unchanged on purpose: `app/assistant-link.js` (Phase 2), the connector under `mcp/` except its test expectations.

## Completion command

```bash
npm run test:series && npm run test:store && npm run test:backup && npm run test:mcp && npm run test:gate && npm run test:map && npm run test:pack && npm run test:scaffold && npm run test:eval && npm run build
```

Plus the browser rehearsal (`node rehearsal.mjs <baseUrl> <outDir> <repoRoot>`, kept outside the repo with the task's
records): legacy keys seeded, migration on first load, Episode 1 by default, Episode 2 added and typed, Episode 1
unchanged, switch back, publish Episode 1 only, schema 2 backup downloaded and restored, the map's Open links.
