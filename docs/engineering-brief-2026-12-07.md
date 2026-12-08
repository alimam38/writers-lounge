---
title: "Engineering brief: state of the repo at 50dfd6c"
type: architecture
created: 2026-12-07
updated: 2026-12-07
sources:
  - code: package.json
  - code: next.config.mjs
  - code: scripts/serve.mjs
  - code: mcp/storyline-mcp.mjs
  - code: mcp/series-file.mjs
  - code: mcp/restore.mjs
  - code: app/assistant-link.js
  - code: app/lib/link-merge.mjs
  - code: app/lib/series-doc.mjs
  - code: app/lib/store-core.mjs
  - code: .claude/scripts/docs-lint.py
  - code: .vale.ini
  - ext: https://github.com/alimam38/writers-lounge/pull/11
  - ext: https://github.com/alimam38/writers-lounge/pull/12
verified_at: 50dfd6c
---

# Engineering brief: state of the repo at 50dfd6c

For the engineering team that reviews, merges and keeps `main` releasable. Owner: Aliman Neal. Every figure below
was read from git, `package.json`, the test runners or the cited page on 7 December 2026; anything not checked says
"not verified". The change-by-change account of the last update is [[2026-12-07-update-handoff]].

## What the product is

Storyline is a studio for writing serialized audio fiction. It is a static Next.js 15 export (`next.config.mjs`:
`output: "export"`, `trailingSlash: true`) built into `out/`, with no server or database; the writer's work lives in
the browser's localStorage. A local MCP connector (`mcp/storyline-mcp.mjs`, no dependencies) gives the co-writer
(Claude, attached over stdio) fourteen tools to read and edit the series, and serves the studio's editor link on
`127.0.0.1:4723`. The studio itself makes no model calls and holds no API keys (`HANDOFF.md`, "Deliberately out").

## Architecture map

| Area | What lives there |
|---|---|
| `app/` pages | Home (`app/page.jsx`), and under `app/create/`: create, chat, dashboard, episode editor, series map. The build exports 7 routes (`/`, `/_not-found`, `/create`, `/create/chat`, `/create/dashboard`, `/create/episode`, `/create/map`) |
| `app/` browser glue | `app/store.js` (every localStorage write), `app/assistant-link.js` (the editor link), components such as `app/seriesmap.jsx`, `app/backup.jsx`, `app/sherpa-export.jsx` |
| `app/lib/` pure modules | `series-doc.mjs` (episodes document), `link-merge.mjs` (per-episode merge), `store-core.mjs` (key registry `KEYS`), `backup.mjs`, `gate.mjs`, `review.mjs`, `continuity.mjs`, `seriesmap.mjs`, `shapes.mjs`, `sherpa-pack.mjs`, `plan.mjs`, `cast.mjs`, `eval/` |
| `mcp/` connector | `storyline-mcp.mjs` (1,022 lines: tools, link server), `series-file.mjs` (pure episode rules), `restore.mjs` (pure restore rules), `test.mjs`, `README.md` |
| `scripts/` | `serve.mjs` (static server, PORT aware), `lint-prose.mjs` (Vale wrapper) |
| `styles/` | `StorylineAudio/` (six Vale rules) |
| `docs/` | The wiki (`docs/CLAUDE.md` contract): `operations/`, `decisions/`, `concepts/`, `reference/`, `plans/`, `raw/`, `log.md` |

Tests, one npm script per file:

| Script | File | Covers |
|---|---|---|
| `test:mcp` | `mcp/test.mjs` | connector tools, link rules, restore, episodes, migration, recovery |
| `test:gate` | `app/lib/gate.test.mjs` | publish-gate rules |
| `test:map` | `app/lib/seriesmap.test.mjs` | series map rules |
| `test:scaffold` | `app/lib/scaffold.test.mjs` | offline scaffold (Node 22.7 or newer) |
| `test:eval` | `app/lib/eval/eval.test.mjs` | eval scorer |
| `test:pack` | `app/lib/sherpa-pack.test.mjs` | Export for Sherpa |
| `test:store` | `app/lib/store.test.mjs` | storage registry and writes |
| `test:backup` | `app/lib/backup.test.mjs` | backup files and restore diff |
| `test:series` | `app/lib/series-doc.test.mjs` | episodes document, migration, link merge |

**How the browser and the connector talk.** The studio calls `http://127.0.0.1:4723/series` with the header
`x-storyline: 1` (`app/assistant-link.js:46`); the connector refuses a missing header or a non-local origin with 403.
`GET /series?since=<version>&hash=<hash>` answers 204 only when the version matches, and the content hash when the editor sends one (`mcp/storyline-mcp.mjs:952`), so a
file edited by hand at the same version still reaches the editor. The hash is FNV-1a over the board, bible, episodes
and draft request. A PUT carries `base_version`; a mismatch is a 409 whose body is the whole series
(`mcp/storyline-mcp.mjs:972`); over 2 MB is a 413.

## Data model and rule of truth

[[0001-rule-of-truth-for-series-data]] (accepted 2026-11-30):

- **Link off:** the browser's storage is the record.
- **Link on:** the connector's file is the record for what it syncs, and version numbers decide. The studio shows
  the connector's copy when the connector is on a lower version, or the same version with a different hash; the
  writer's differing episode text and title are copied into Notes first. A stale edit is refused (409).
- **Backups are the recovery path:** the dashboard backup, `series.bak`, 14 daily snapshots, 20 history entries,
  pre-restore copies.
- **Restore through the connector needs the writer's typed RESTORE**, at the current version, after a dry run.

Series file (`series.json`, rules in `mcp/series-file.mjs`): `episodes: [{ id, title, text, plan, aiReview,
createdAt, updatedAt }]` and `currentEpisodeId`; board, bible, version, `history` and `draftRequest` (with
`episodeId`) stay at series level. Status, beat and arc stay in the browser. The browser's document is
`storyline-series`, schema 2 (`app/lib/series-doc.mjs`); an episode's number is its place, never stored.

## Quality gates that exist today

Run at 50dfd6c on 7 December 2026 (Windows, Node v24.22.1); each script printed its summary and exited 0:

| Suite | Result | Suite | Result |
|---|---|---|---|
| `test:mcp` | 145 passed, 0 failed | `test:pack` | 63 passed, 0 failed |
| `test:gate` | 64 passed, 0 failed | `test:store` | 62 passed, 0 failed |
| `test:map` | 56 passed, 0 failed | `test:backup` | 56 passed, 0 failed |
| `test:scaffold` | 14 passed, 0 failed | `test:series` | 87 passed, 0 failed |
| `test:eval` | 132 passed, 0 failed | **Total** | **679** |

`npm run build`: exit 0, "Generating static pages (9/9)", "Exporting (2/2)".

**docs-lint** (`PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .`): 12 problems on tracked pages, all
older than this update. Six pages, each "orphan page" and "missing frontmatter":

1. `docs/decisions/README.md` (mentioned from the index as a plain path, not a `[[link]]`)
2. `docs/a6-route-a-design.md`
3. `docs/co-writer-eval.md`
4. `docs/co-writer-governance.md`
5. `docs/site-comparison.md`
6. `docs/writing-studio-parity-spec.md`

The owner's two untracked pages in `docs/handoffs/` add 4 more locally (16 in all). The same run reports 4 stale
pages (commit counts are docs-lint's own output, not recounted here: `running` 9 commits, `recovery` 3, `0001-rule-of-truth-for-series-data` 3, `audio-style-rules` 2), 3
unverified pages with no code sources, and 34 notes.

**`npm run lint:prose`:** Vale over `episodes/` and `drafts/` only (`.vale.ini`). Editorial, not part of the publish gate.

**Repo rules:**

- No em dashes: `AGENTS.md` line 10 (UI copy); `test:pack` checks "no em dashes in the pack or in the source".
- No `innerHTML` (JSX or `createElement` only) and CSS tokens on `:root`: `AGENTS.md` line 10.
- Plain JavaScript: `git ls-files` lists no `.ts` or `.tsx` file and no `tsconfig`.
- Tests behind npm scripts: each of the nine test files above has a `test:*` script.
- Docs change with code: the "When you change code" table in `docs/CLAUDE.md`.

**Not automated:**

- **No CI.** There is no `.github/` folder, so no workflow runs on a PR. The gates run only when someone runs them.
  (`docs/operations/running.md` section 3 calls `npm run test:eval` "the CI gate"; there is no CI to run it.)
- **Vale is not installed** on the owner's machine (`vale: command not found` on 7 December 2026), so
  `lint:prose` prints the install link and exits 0. The rules have not been run against a manuscript (not verified).
- **No PR template and no CONTRIBUTING file** existed before this branch (none found in the repo).

## Hosting path

`npm start` runs `scripts/serve.mjs`. When a host sets `PORT`, it binds `0.0.0.0` on exactly that port and never
opens a browser (`scripts/serve.mjs`, lines 89 to 93); without it, `127.0.0.1:3000`, then 3001, 3002. `package.json`
`engines` asks for Node `>=20`. The hosting choice is GoDaddy Node.js Hosting, from PR #4 (21 Nov), recorded in
`HANDOFF.md` and [[running]] ("Putting the studio online"), not as a decision record. The host runs `npm run build`,
then `npm start`; updates are manual (Pull from GitHub, then Publish Now). The deploy is pending on the owner's side
(`HANDOFF.md`, open item 5). The editor link stays on the owner's computer, so hosted visitors get no live drafting.

## Risks and debt

| Risk | Evidence | Effect |
|---|---|---|
| History size grows with episodes | plan, "History size": about 12 KB per 2,000-word episode per entry, 20 entries; about 2.4 MB at 10 episodes (estimated in the phase-2 plan, not measured) | slower saves and link reads as series grow |
| 12 docs-lint problems | lint run above | the linter always fails, so a new problem is easy to miss |
| Stale docs | lint: `running` 9 commits behind its `verified_at` d9a737e; `HANDOFF.md` still says Phase 2 is "awaiting review and merge" | readers act on outdated state |
| Two linked tabs share one sync record | plan, "Known risks"; PR #12 "Known limits" | Notes overwritten by the last tab to save |
| Migration id not stable when the pre-migration copy fails | plan, "Known risks" | link reconnects every second; loss-free, noisy |
| Phase-1 connectors can still write top-level fields | [[recovery]]: an old Claude window keeps writing `title` and `text`; each write adds a recovered episode | extra episodes the writer must clean up |
| Co-author lines name different assistant models | trailers: f8adf4e "Claude Sonnet 5.5", 682269b "Claude Opus 5.5", ffad94a and b08339c "Claude Fable 5.1" | provenance and "independent review" claims are hard to audit |
| No CI | no `.github/` | a PR can merge without the nine suites, the build or docs-lint having run |
| Large PRs | PR #12: 2,239 insertions, 443 deletions in one commit | harder review; PRs 11 and 12 overlapped on `running.md` and `mcp/README.md` (PR #11 "Merge note") |
| npm audit findings | `HANDOFF.md` open item 6: 3 issues (1 moderate, 2 high) | as `HANDOFF.md` records; not re-run for this brief |

## Recommendations, ranked by payoff over risk

1. **A GitHub Actions workflow on every PR** running the nine `test:*` scripts, `npm run build` and docs-lint.
   Highest payoff, lowest risk: it changes no product code. Use Node 22.7 or newer, since `test:scaffold` needs it.
   docs-lint needs a Python 3 interpreter (minimum version not verified) and today exits 1 on the 12 problems, so
   land item 3 first or run docs-lint as non-blocking until then. On a runner where the account can still create
   files in a denied folder (root, for example), the recovery check that denies file creation is skipped
   (`mcp/README.md`, "Check it works"), so expect fewer than 145 passes there (not verified).
2. **A PR template** (`.github/pull_request_template.md`) with Summary, Checks, Rehearsals and Known limits, the
   sections PRs 11 and 12 used by hand. No code risk.
3. **Clean the 12 docs-lint problems**: add frontmatter to the six pages and link them from `docs/index.md` with
   `[[links]]`, or move the five design notes into `docs/raw/` (excluded by the linter). Small, docs only.
4. **A stable migration id**: derive it from the file's bytes, as `recoverStray` already does for recovered
   episodes (plan, choices table). Connector change: needs a test and a live rehearsal.
5. **A connector-side reorder tool**, so order no longer flows from the studio only. Touches the data-loss surface.
6. **History stored as differences** (or only the changed episodes), as the plan's "History size" section suggests.
   Highest payoff at scale, highest risk: it changes the file format, so it needs a migration with a pre-change copy,
   a decision record and updates to `restore.mjs`.
7. **A browser rehearsal script in `scripts/`**, so the manual rehearsals become repeatable. Today the harness is
   outside the repo (`AGENTS.md` names `scratchpad/harness/serve.mjs`) and records sit under
   `C:\Users\alima\tasks\` (not verified: not opened).
8. **The contest brief and scheduler modules** from the owner's roadmap notes (`HANDOFF.md` open item 4: brief
   schema, scheduler, pace card; not started). New surface, no figures carried here; plan it in `docs/plans/` first.

How the teams divide this work: `CONTRIBUTING.md` at the repo root.
