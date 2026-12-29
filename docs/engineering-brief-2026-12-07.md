---
title: "Engineering brief: state of the repo (update at a399ffa, snapshot at 50dfd6c)"
type: architecture
created: 2026-12-07
updated: 2026-12-29
sources:
  - code: package.json
  - code: next.config.mjs
  - code: .github/workflows/checks.yml
  - code: eslint.config.mjs
  - code: scripts/serve-core.mjs
  - code: scripts/harness.mjs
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
  - ext: https://github.com/alimam38/writers-lounge/pull/14
  - ext: https://github.com/alimam38/writers-lounge/pull/16
  - code: app/lib/serial.mjs
  - code: app/lib/packet.mjs
  - code: docs/decisions/0002-publish-gate-ledger.md
verified_at: a399ffa
---

# Engineering brief: state of the repo (update at a399ffa, snapshot at 50dfd6c)

## Update 29 December 2026 (from `main` at a399ffa)

PRs #28 to #35 merged on 29 December (#28 was opened on 16 December). Figures were read on 29 December on `main` at
a399ffa (Windows, Node 24.22.1, after `npm ci`): `npm run lint:js` exit 0, `npm run build` exit 0, docs-lint 0 problems
and 0 stale. The sections below this one are as they were written on 13 December, with their recommendation status and
their "on branch" lines brought up to date.

- **What merged.** #28: the connector guide and config files for Gemini CLI, Kimi Code CLI, Grok Build and Codex CLI.
  #29: the STATE ledger's link record survives a reconnect, and the Contest brief card is on the series map. #30:
  `post_review` requires `base_version`. #31: hygiene and gates (ESLint, the browser harness, server hardening, docs-lint
  blocking in CI, a root `README.md`, `engines` `>=22.13`, the December review handoffs). #32: editor safety (Publish
  checks its save, guarded Back, Previous, Next and episode menu, Unicode-aware Fix, "Replace storyboard"). #33:
  save-time warnings on the contest page, publish progress over the link, published words counted as of Publish.
  #34: the connector at scale ([[0008-history-as-changes]]). #35: the two-tab document merge
  ([[0006-two-tab-document-merge]]) and a stable migration id.
- **Suites: nineteen, 1,349 checks.** `test:mcp` 218, `test:history` 23, `test:gate` 93, `test:map` 58,
  `test:scaffold` 14, `test:eval` 158, `test:style` 23, `test:pack` 63, `test:packet` 61, `test:store` 78,
  `test:backup` 60, `test:series` 151, `test:contest` 68, `test:schedule` 58, `test:briefcard` 81, `test:clipboard` 14,
  `test:prompts` 31, `test:serve` 68, `test:harness` 29. `test:mcp` is 217 with no non-loopback network address (one
  SKIP), and 215 and 214 off Windows, where the three checks that hold `series.json` or `series.bak` open from another
  process are one SKIP. Compared with the 13 December table (fourteen suites, 951
  checks): five suites are new (`test:clipboard`, `test:prompts`, `test:serve`, `test:harness`, `test:history`), and
  `test:series` went from 87 to 151, `test:gate` from 64 to 93 and `test:mcp` from 151 to 218.
- **Scale, measured.** A 60-episode, 100,000-word series with a full ledger and 20 history entries is 1,882,943 bytes
  with the history kept as changes, against 19,816,111 with every entry whole, so the 20 MiB restore limit is no longer
  close ([[0008-history-as-changes]]).
- **Branch protection.** `main` is protected on GitHub (read from the API): the `checks` status must pass and the branch
  must be up to date; no review is required and administrators are not bound.
- **Still open.** A connector-side reorder tool (recommendation 5); the GoDaddy deploy; the PostCSS advisory under
  `next` (2 issues, fixed only by Next 16); the title-typing race between two tabs (0006, the review's R2); the
  episode map for 30 to 74 episodes and the store card; the style-gate mode; the contest roadmap beyond progress; the
  craft roadmap PRs after the owner's sign-off. Publish status still does not cross the link, so the progress is only
  as current as the last linked editor.

## Update 13 December 2026 (from `main` at e0d698e)

PRs #14, #15 and #16 merged on 13 December. This section replaces the facts below that changed; everything after
the line "7 December snapshot" is the original text, kept as written at 50dfd6c. Figures here were read from the
test runners, `package.json`, `vale --version` and the docs-lint run on 13 December 2026 (Windows, from `main` at
e0d698e); the suites table was then re-run on branch `feat/contest-brief-card` (the new `test:briefcard`, and
`test:store` and `test:backup` after the contest key); nothing else was re-measured.

### Suites: fourteen, 951 checks

| Suite | Result | Suite | Result |
|---|---|---|---|
| `test:mcp` | 151 passed, 0 failed | `test:packet` | 25 passed, 0 failed |
| `test:gate` | 64 passed, 0 failed | `test:store` | 68 passed, 0 failed |
| `test:map` | 56 passed, 0 failed | `test:backup` | 60 passed, 0 failed |
| `test:scaffold` | 14 passed, 0 failed | `test:series` | 87 passed, 0 failed |
| `test:eval` | 158 passed, 0 failed | `test:contest` | 64 passed, 0 failed |
| `test:style` | 23 passed, 0 failed | `test:schedule` | 58 passed, 0 failed |
| `test:pack` | 63 passed, 0 failed | `test:briefcard` | 60 passed, 0 failed |
| | | **Total** | **951** |

`test:mcp` is machine-conditional: 151 here, 150 on a machine with no non-loopback network address (one SKIP in
`mcp/test.mjs`), and one fewer again where the account can create files in a denied folder (a second SKIP). Five
suites are new since 7 December (`test:style`, `test:packet`, `test:contest`, `test:schedule`, `test:briefcard`);
`test:eval` went from 132 to 158, `test:store` from 62 to 68 and `test:backup` from 56 (at e0d698e) to 60. `npm run build` exits 0 ("Generating static pages (9/9)", "Exporting
(2/2)"). Vale 3.30.0 is installed (`vale --version`), which retires the 7 December note that Vale was missing; no
manuscript folder exists, so the rules still have not been run on a real episode (not verified).

### Recommendations, status

| # | Recommendation | Status (at e0d698e, brought up to date on 29 December) |
|---|---|---|
| 1 | GitHub Actions workflow on every PR | Done in PR #24 (abf331a): `.github/workflows/checks.yml` runs every `test:*` script on Node 22, the build, docs-lint and the em dash diff check. Done in PR #31 (09b59f2): a blocking `lint:js` step, the build before the tests, Chromium for `test:harness`, and docs-lint blocking |
| 2 | PR template | Done in PR #24, merged (abf331a): `.github/pull_request_template.md` |
| 3 | Clean the docs-lint problems | Done in PR #18: docs-lint now reports 0 problems, 0 stale, a handful of unverified pages (weak-verification notes, not failures) (see "docs-lint" under quality gates below). It had been 12 problems on six pages |
| 4 | Stable migration id | Done in PR #35 (a399ffa, 2026-12-29): the id is `ep-migrated-<FNV-1a of the file>` (`mcp/series-file.mjs` `migrateFlat`); [[0001-rule-of-truth-for-series-data]], note of 2026-12-29 |
| 5 | Connector-side reorder tool | Open |
| 6 | History stored as differences | Done in PR #34 (b182b6f): the newest entry whole, each older one as changes, a lock shared by every connector process ([[0008-history-as-changes]]) |
| 7 | Browser rehearsal script in `scripts/` | Done in PR #31: `scripts/harness.mjs` and `scripts/harness.smoke.mjs`, `npm run test:harness` |
| 8 | Contest brief and scheduler modules | Step 1 done in PR #16 (`app/lib/contest.mjs`, `app/lib/schedule.mjs`); the Brief card and the contest page done in PR #21 (`app/lib/brief-card.mjs`); the connector tool and prompts done in PR #27; the pace card on the series map done in PR #29; the save-time warnings on the contest page and the publish progress over the link done in PR #33 |

PR #24 merged on 14 December, so "No CI" in the snapshot below no longer holds: the Checks workflow runs on every PR and every push to `main`.

### New facts

- **The ledger field** ([[0002-publish-gate-ledger]]). The STATE tab's character and power state and open threads live
  in one additive, series-level `ledger` field (`series.json`; `storyline-ledger` in the browser). It rides the
  version and the content hash, every history entry carries it, and `get_series` returns it through `packet`
  (`app/lib/packet.mjs`). It is not a restore part: `restore_series` leaves it as it is. Accepted debts: a restore
  cannot bring an older ledger back, and a restore part is not built (`HANDOFF.md`, open item 10). The row cap is
  merged in PR #20 ([[0003-ledger-row-cap]]).
- **The hard gate, in short.** Under the hard gate (Story settings) an episode waits for a person's Keep when it is
  outside the series word range (house default 1,500 to 1,800), opens with a recap phrase (`RECAP` in
  `app/lib/serial.mjs`: "Previously", "As he remembered", "As she remembered", "Last time", "In the previous", "When we
  last", "The events of"; "Earlier", "It had been" and "It was only" were dropped because they also start ordinary cold
  opens), or ends on a last paragraph over 80 words while in range. Four or more pipe-table lines only warn. Name drift
  already blocked. Under the default soft gate these are warnings. Source: plan
  `docs/plans/2026-12-13-gate-packet-ledger/plan.md`.
- **The Vale mirror.** `styles/StorylineAudio/RecapOpening.yml` mirrors that `RECAP` list; the two now agree
  ([[running]], section 6).
- **PR #14 lessons.** During PR #14 an agent ran a rehearsal against the live connector and worked in the main tree.
  `CONTRIBUTING.md` rules 4 (parallel work in a `git worktree`, never the owner's main tree) and 10 (a live rehearsal
  and a browser rehearsal, outputs saved) now matter in practice: run rehearsals on a temporary data folder and a spare
  port (the PR #14 review's rehearsal used a temporary folder and port 4753, recorded in `docs/log.md`), and keep the
  live `~/.storyline` untouched (`HANDOFF.md`, open item 9, tracks a staged cleanup).
- **docs-lint at e0d698e was unchanged at 12 problems** (the same six pages), with 11 stale pages by its own count (12
  before this update re-verified this brief) and 1 unverified page with no code sources. Now 0 problems, 0
  stale, a handful of unverified pages (weak-verification notes, not failures) since PR #18; see "docs-lint" under quality gates below. `HANDOFF.md` no longer calls PR #11 or #12 unmerged.

### Later on 13 December

PRs #18, #20 and #21 merged after the figures above were read (`main` at 5e014af). #18: docs-lint cleanup (recommendation
3 in the table above). #20: the ledger row cap ([[0003-ledger-row-cap]]). #21: the Contest Brief card, the contest page and
the `storyline-contest` key. Suites are now fourteen, 983 checks, re-run on `main` at 5e014af: `test:mcp` 157 (was 151),
`test:packet` 51 (was 25), `test:store` 68, `test:backup` 60, `test:briefcard` 60; the other nine are unchanged from the
table. docs-lint reports 0 problems and 0 stale on `main` after this docs refresh.

In PR #26 (merged; code at bc27b2b): the ledger becomes a seventh restore part, restored only when
named ([[0005-ledger-restore-part]]); the "not a restore part" debt above is paid there. A source whose ledger is null
or absent restores an empty ledger (a series that never had one is keyless in every copy, so the undo works there too), and half-typed cards in a browser
backup are left out and counted instead of refusing the part. `test:mcp` 172, `test:packet` 52; with `test:clipboard`
(PR #25), fifteen suites, 1013 checks.

Then, on branch `feat/contest-brief-connector` (a1a62b4 to 6516812, merged as PR #27): the connector's fifteenth tool,
`get_contest_brief` (no published counts: the connector holds no publish status), and the `contest` field over the link ([[0004-contest-brief-through-the-connector]]); a sixteenth
suite, `test:prompts` (31). `test:mcp` 186 (172 on `main` with the ledger restore part), `test:series` 103, `test:contest` 68; the others unchanged. Sixteen suites, 1,078 checks. After the
branch's independent review (6516812): `test:series` 103, for the two link fixes recorded in 0004's Consequences.

That branch merged as PR #27 (365776e). Then PR #29 (code at 924072c): the STATE ledger's link record survives a
reconnect for a missing open episode, as the brief's does, and the series map shows the Contest brief card
(`ledgerHadOnConnect`, `app/lib/packet.mjs`; plan `docs/plans/2026-12-14-ledger-reconnect-and-map-pace/plan.md`).
`test:packet` 55; sixteen suites, 1,081 checks.

On branch `chore/hygiene-and-gates` (merged as PR #31, 09b59f2; based on `main` at 3b4dde7, after PRs #28 and #29): a minimal ESLint gate (`npm run lint:js`,
`eslint.config.mjs`: `no-undef` and `no-unused-vars` only), the static server's headers and directory redirect as pure
rules (`scripts/serve-core.mjs`, `npm run test:serve`, 68), and the browser harness (`npm run test:harness`, 29: the
server's headers, then headless Chrome on the home page, the dashboard, the contest page and the editor). Eighteen
suites, 1,184 checks. `engines` asks for Node `>=22.13`. See [[running]], section 4.

Then PR #32 (`fix/editor-safety`, merged as 994cc11): the editor's Publish checks its save, Back, Previous, Next and the episode menu are guarded, the Fix on a span is Unicode-aware, and "New series" is "Replace storyboard" (`app/lib/gate.mjs`, `app/create/episode/page.jsx`, `app/create/dashboard/page.jsx`, `app/store.js`; plan `docs/plans/2026-12-29-editor-safety/plan.md`). `test:gate` 93 (was 64), `test:store` 70 (was 68); eighteen suites, 1,215 checks.

Then PR #34 (`feat/connector-scale`, merged as b182b6f; code at e8ac0e2 and its review fixes 1291bad and 256acaa, rebased onto `main` at 0168955 with 4ca4396 and cc16c1e; before the rebase 27d257b, 8896bbd and 668f238): recommendation 6 below,
the history stored as changes, with a write lock shared by every connector process, a poll cache on `GET /series` and a
413 that keeps the connection ([[0008-history-as-changes]]; plan `docs/plans/2026-12-29-connector-scale/plan.md`). On
a 60-episode, 100,000-word series with a full ledger and 20 history entries, `series.json` is 1,882,943 bytes instead
of 19,816,111 (measured). `test:mcp` 216 (on Windows), and a nineteenth suite, `test:history` (23); nineteen suites,
1,315 checks.

## 7 December snapshot (state at 50dfd6c)

For the engineering team that reviews, merges and keeps `main` releasable. Owner: Aliman Neal. Every figure below
was read from git, `package.json`, the test runners or the cited page on 7 December 2026; anything not checked says
"not verified". The change-by-change account of the last update is [[2026-12-07-update-handoff]].

## What the product is

Storyline is a studio for writing serialized audio fiction. It is a static Next.js 15 export (`next.config.mjs`:
`output: "export"`, `trailingSlash: true`) built into `out/`, with no server or database; the writer's work lives in
the browser's localStorage. A local MCP connector (`mcp/storyline-mcp.mjs`, no dependencies) gives the co-writer
(Claude, attached over stdio) fifteen tools to read and edit the series, and serves the studio's editor link on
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
`x-storyline: 1` (`app/assistant-link.js:50`); the connector refuses a missing header or a non-local origin with 403.
`GET /series?since=<version>&hash=<hash>` answers 204 only when the version matches, and the content hash when the editor sends one (`mcp/storyline-mcp.mjs:1170`), so a
file edited by hand at the same version still reaches the editor. The hash is FNV-1a over the board, bible, episodes
and draft request. A PUT carries `base_version`; a mismatch is a 409 whose body is the whole series
(`mcp/storyline-mcp.mjs:1199`); over 2 MB is a 413.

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

**docs-lint** (`PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .`): on `main` since PR #18, exit 0 with 0 problems, 0
stale, a handful of unverified pages. The "unverified" lines are weak-verification notes (no `code:` sources, or the sha moved
past code commits with no body change), not failures, and the 34 notes are cited files it cannot find. Before PR #18
the same run reported 12 problems: six pages, each an orphan page and missing frontmatter.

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
| History size grows with episodes | measured for PR #34: 19,816,111 bytes for a 60-episode, 100,000-word series with a full ledger and 20 entries, 1,155,409 under the 20 MiB restore limit; 1,882,943 bytes with the history stored as changes ([[0008-history-as-changes]], merged in PR #34) | slower saves and link reads as series grow; past 20 MiB, `series.bak`, snapshots and pre-restore copies stop being restore points |
| 12 docs-lint problems | lint run above | the linter always fails, so a new problem is easy to miss |
| Stale docs | lint: `running` 9 commits behind its `verified_at` d9a737e; `HANDOFF.md` still says Phase 2 is "awaiting review and merge" | readers act on outdated state |
| Two linked tabs share one sync record | plan, "Known risks"; PR #12 "Known limits" | Notes overwritten by the last tab to save (Notes fixed 2026-12-29 in PR #35: they merge by appending, [[0006-two-tab-document-merge]]; the shared sync record stays) |
| Migration id not stable when the pre-migration copy fails | plan, "Known risks" | link reconnects every second; loss-free, noisy (fixed 2026-12-29 in PR #35) |
| Phase-1 connectors can still write top-level fields | [[recovery]]: an old Claude window keeps writing `title` and `text`; each write adds a recovered episode | extra episodes the writer must clean up |
| Co-author lines name different assistant models | trailers: f8adf4e "Claude Sonnet 5.5", 682269b "Claude Opus 5.5", ffad94a and b08339c "Claude Fable 5.1" | provenance and "independent review" claims are hard to audit |
| No CI | no `.github/` | a PR can merge without the nine suites, the build or docs-lint having run |
| Large PRs | PR #12: 2,239 insertions, 443 deletions in one commit | harder review; PRs 11 and 12 overlapped on `running.md` and `mcp/README.md` (PR #11 "Merge note") |
| npm audit findings | `HANDOFF.md` open item 6: 3 issues (1 moderate, 2 high) | as `HANDOFF.md` records; not re-run for this brief |

## Recommendations, ranked by payoff over risk

1. **Done in PR #24.** **A GitHub Actions workflow on every PR** running every `test:*` script, `npm run build` and docs-lint.
   Highest payoff, lowest risk: it changes no product code. Use Node 22.7 or newer, since `test:scaffold` needs it.
   docs-lint needs a Python 3 interpreter (minimum version not verified) and exits 0 on `main` since PR #18 (0
   problems, 0 stale, a handful of unverified pages (weak-verification notes, not failures)), so it could run as a blocking check; the workflow keeps it advisory (`continue-on-error`) for now. On a runner where the account can still create
   files in a denied folder (root, for example), the recovery check that denies file creation is skipped
   (`mcp/README.md`, "Check it works"), so expect fewer than 145 passes there (not verified).
2. **Done in PR #24.** **A PR template** (`.github/pull_request_template.md`) with Summary, Checks, Rehearsals and Known limits, the
   sections PRs 11 and 12 used by hand. No code risk.
3. **Clean the 12 docs-lint problems**: done in PR #18 (frontmatter on the six pages, linked
   from `docs/index.md` with `[[links]]`, the eleven stale pages re-verified). Docs only.
4. **Done in PR #35.** **A stable migration id**: derive it from the file's bytes, as `recoverStray` already does for recovered
   episodes (plan, choices table). Connector change: needs a test and a live rehearsal.
5. **A connector-side reorder tool**, so order no longer flows from the studio only. Touches the data-loss surface.
6. **Done in PR #34 ([[0008-history-as-changes]]).** **History stored as differences** (or only the changed episodes), as the plan's "History size" section suggests.
   Highest payoff at scale, highest risk: it changes the file format, so it needs a migration with a pre-change copy,
   a decision record and updates to `restore.mjs`.
7. **Done in PR #31 (`scripts/harness.mjs`, `npm run test:harness`).** **A browser rehearsal script in `scripts/`**, so the manual rehearsals become repeatable. Today the harness is
   outside the repo (`AGENTS.md` names `scratchpad/harness/serve.mjs`) and records sit under
   `C:\Users\alima\tasks\` (not verified: not opened).
8. **Done in PRs #16, #21, #27, #29 and #33.** **The contest brief and scheduler modules** from the owner's roadmap notes (`HANDOFF.md` open item 4: brief
   schema, scheduler, pace card; not started). New surface, no figures carried here; plan it in `docs/plans/` first.

How the teams divide this work: `CONTRIBUTING.md` at the repo root.
