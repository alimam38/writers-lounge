---
title: Running Storyline
type: operation
created: 2026-11-13
updated: 2026-12-29
sources:
  - code: package.json
  - code: eslint.config.mjs
  - code: scripts/serve-core.mjs
  - code: scripts/harness.mjs
  - code: scripts/harness.smoke.mjs
  - code: app/create/contest/page.jsx
  - code: app/lib/clipboard.test.mjs
  - code: app/create/map/page.jsx
  - code: app/lib/seriesmap.mjs
  - code: app/seriesmap.css
  - code: app/lib/brief-card.mjs
  - code: app/assistant-link.js
  - code: app/lib/packet.test.mjs
  - code: .github/workflows/checks.yml
  - code: scripts/serve.mjs
  - code: mcp/storyline-mcp.mjs
  - code: mcp/restore.mjs
  - code: mcp/history.mjs
  - code: mcp/file-lock.mjs
  - code: mcp/README.md
  - code: .claude/launch.json
  - code: next.config.mjs
  - code: app/lib/eval/capture.mjs
  - code: app/lib/packet.mjs
  - code: app/lib/sherpa-pack.mjs
  - code: app/lib/sherpa-pack.test.mjs
  - code: app/sherpa-export.jsx
  - code: scripts/lint-prose.mjs
  - code: .vale.ini
  - code: app/lib/eval/style-gate.mjs
  - code: app/lib/eval/style-gate.test.mjs
  - code: scripts/stylometric_distance.py
  - code: styles/gold/function_words.txt
  - code: app/lib/doc-merge.mjs
verified_at: a399ffa
---

# Running Storyline

The process sheet for running every part of this repository. "The program" is three
runnable things, kept separate here because they run differently:

1. **The studio** — the Next.js browser app (a static export).
2. **The MCP connector** — one Node process that is the co-writer's hands: it speaks MCP
   to an attached Claude *and* serves the studio's live editor link.
3. **The eval harness** — scores a model as a co-writer so models can be compared.

Plus the **test gates** that prove a change is sound.

## Prerequisites

- **Node.js 22.13 or newer** (`node --version`), as `package.json` `engines` asks: `npm run lint:js` runs ESLint 10,
  which wants 22.13 or newer on the 22 line (or 24), and `test:scaffold`, `test:store` and `test:clipboard` need 22.7 or
  newer to read a `.js` file with import syntax as a module. The connector on its own still runs on Node 20
  (`mcp/README.md:7`).
- Install dependencies once, from the repo root: `npm install` (a `package-lock.json` is
  checked in).
- The npm scripts, from `package.json:6-30`. There is no `dev` script. `lint:js` is the code lint (`lint:prose` is an
  editorial prose check, see section 6); `start` exists for hosting (see "Putting the studio online" below):

  | Script | Command | What it does |
  |---|---|---|
  | `build` | `next build` | Builds the studio as a static export into `out/`. |
  | `serve` | `node scripts/serve.mjs` | Serves `out/` at `http://127.0.0.1:3000/` (tries 3001, 3002 if busy). |
  | `start` | `node scripts/serve.mjs` | Same as serve, but when the host sets PORT it binds 0.0.0.0 on that port and never opens a browser; this is what hosting runs. |
  | `mcp` | `node mcp/storyline-mcp.mjs` | Runs the connector standalone. |
  | `lint:prose` | `node scripts/lint-prose.mjs` | Runs the Vale prose rules over `episodes/` and `drafts/` (or the `.md` files you name); needs Vale installed (section 6). |
  | `lint:js` | `eslint app mcp scripts` | Code lint: only `no-undef` and `no-unused-vars`, as errors (`eslint.config.mjs`). Blocking in CI. |
  | `test:mcp` | `node mcp/test.mjs` | Connector + honesty-rule checks. |
  | `test:history` | `node mcp/history.test.mjs` | The connector's history kept as changes (`mcp/history.mjs`, [[0008-history-as-changes]]): diff and apply round trips, the rewrite of a whole history, damaged diffs. |
  | `test:gate` | `node app/lib/gate.test.mjs` | Publish-gate pure-logic checks. |
  | `test:map` | `node app/lib/seriesmap.test.mjs` | Series-map rules (status, totals, milestones, layout). |
  | `test:scaffold` | `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON app/lib/scaffold.test.mjs` | Offline scaffold in `app/story.js` (Node 22.7 or newer). |
  | `test:eval` | `node app/lib/eval/eval.test.mjs` | Eval-scorer self-test. |
  | `test:pack` | `node app/lib/sherpa-pack.test.mjs` | Export for Sherpa pack builder checks. |
  | `test:packet` | `node app/lib/packet.test.mjs` | Episode packet, ledger shape checks and the publish progress check. |
  | `test:store` | `node app/lib/store.test.mjs` | Browser storage registry and write checks. |
  | `test:backup` | `node app/lib/backup.test.mjs` | Backup file builder, reader and restore diff checks. |
  | `test:series` | `node app/lib/series-doc.test.mjs` | Episodes document and its migration. |
  | `test:contest` | `node app/lib/contest.test.mjs` | Contest Brief defaults, validation and summary ([[contest-brief]]). |
  | `test:schedule` | `node app/lib/schedule.test.mjs` | 100K scheduler: episodes, pace, milestones, pace status ([[contest-brief]]). |
  | `test:briefcard` | `node app/lib/brief-card.test.mjs` | Contest brief card on the dashboard and the series map, the contest page's form text, save-time warnings and the publish progress ([[contest-brief]]). |
  | `test:clipboard` | `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON app/lib/clipboard.test.mjs` | Copy path in `app/clipboard.js`: clipboard, old copy command, manual fallback. |
  | `test:prompts` | `node app/lib/prompts.test.mjs` | Prompt files: brief variables fill, `{{prizes}}` and unknown variables refused ([[contest-brief]]). |
  | `test:serve` | `node scripts/serve-core.test.mjs` | The static server's rules (`scripts/serve-core.mjs`): cache and security headers, the directory redirect, the path check. |
  | `test:harness` | `node scripts/harness.mjs` | Browser smoke of the built studio with a throwaway connector (section 4, "The browser harness"). Needs `out/`. |

## 1. The studio (browser app)

Next.js is configured for **static export** (`next.config.mjs:3` `output: "export"`,
`trailingSlash: true`), so a build produces a plain static site, not a server.

**Build it:**

```bash
npm run build
```

The site lands in `out/` at the repo root (`out/` is gitignored, `.gitignore:6`). Serve
that folder with any static server to view it, for example `npx serve out`, then open the
URL it prints. `npm run serve`, or double-clicking `Open Studio.cmd` in the repo root (it builds first, then opens the browser), does the same with no download.

`scripts/serve.mjs` takes its rules from `scripts/serve-core.mjs` (`npm run test:serve`): the content-hashed files under
`/_next/static/` are sent with `Cache-Control: public, max-age=31536000, immutable`, everything else (HTML, Next's page-data
`.txt` files, the unhashed artwork) with `no-cache`, and redirects and error pages with `no-cache`; every response carries
`X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`. A folder asked for without
its slash is redirected to the same path with one, and leading slashes collapse, so `/.//create` goes to `/create/`, never
to the protocol-relative `//create/`. An unreadable request target is a 400.

> ⚠️ `scripts/serve.mjs` listens only when it is run as a program (the `isMain` check at the bottom, `isMainModule` in
> `serve-core.mjs`, which compares real paths so a junction or symlink launch counts); the browser harness
> imports `studioHandler` from it to serve `out/` the same way. Keep start-up work inside that block, or importing the
> file starts a second server.

> ⚠️ `next.config.mjs` sets `eslint.ignoreDuringBuilds`: with ESLint installed, `next build` would otherwise lint part
> of the tree again and warn that the Next plugin is missing. `npm run lint:js` is the lint.

- **Draft requests:** the studio only queues a request (the card above the episode text, with Cancel) by writing `draftRequest` to the connector; nothing is written until the co-writer is asked.
- **The prompt:** in the Claude window that runs the connector, send exactly `Write the requested episode.` (the card has a Copy prompt button, and shows the connector's version and when it last answered).
- **The link header:** the connector's `GET /series` needs the `x-storyline: 1` header (and a `127.0.0.1` origin), or it is refused. A request over 24 hours old that the connector no longer holds is dropped on reload.

**For live development** (hot reload), Next.js provides `next dev` even though this repo
has no script for it:

```bash
npx next dev -p 3000
```

> `.claude/launch.json` defines one configuration named `writers-lounge` that runs
> `npx next dev -p 3000`, the same command as above, so the editor's Run button starts
> the live server. `package.json` still has **no `dev` script**; use `npx next dev`
> directly, or `npm run build` and `npm run serve` for the static export.

> ⚠️ Because the export uses `trailingSlash: true`, routes are directory-style
> (`/create/`). Opening the built HTML by `file://` can break navigation and asset paths;
> serve `out/` over http instead.

### Episodes

A series holds many episodes. They are kept together in one browser key, `storyline-series` (schema 2:
`{ schema, episodes: [{ id, title, text, status: { status, publishedAt, publishedWords? }, plan, beat, arc, aiReview,
createdAt, updatedAt }], currentEpisodeId, migratedAt }`, rules in `app/lib/series-doc.mjs`, `npm run test:series`). An episode's
number is its place in the list (first is Episode 1); it is never stored, so reordering renumbers.

- **The first time** the updated studio opens (dashboard, editor, map or the Sherpa panel), it builds the document from
  the older keys: Episode 1 from `storyline-episode-1` (text, `-title`, `-status`), `storyline-plan` and your review
  decisions; later episodes from the series map's planned list `storyline-episodes`, keeping their ids. It saves the
  document, reads it back, and only then stamps `migratedAt`. The older keys are left as they were, read only, for one
  release; nothing writes them any more.
- **Open an episode:** the editor's address is `/create/episode/?n=<number>`, for example `/create/episode/?n=2`.
  Without `?n=` (or with a number past the end) it opens the current episode (the last one opened), else Episode 1.
- **Switch:** the editor's top bar has the previous and next arrows and **Episode N of M**, a list of every episode.
  Each is a plain link, so switching reloads the page; the editor first saves what it is still waiting to save (the text, then the title), and stays on the page, saying which, when a save is refused or can't be made.
- **Add:** **New episode** at the bottom of that list adds one at the end and opens it. **Add planned episode** on the
  series map adds one at the end without opening it.
- **Save:** the editor saves only the episode that is open, one field at a time. Each save reads the stored document
  again and replaces that one field of that one episode, so an edit made to another episode, or to another field of
  this one, in another tab is kept. When another tab saved the same field (text or title) since this tab last saved or
  showed it, this tab's save wins and the other tab's text or title is copied into Notes first ("Episode N text saved
  in another tab, replaced by this tab's (time): ..."), unless Notes already end with it; if Notes can't take the copy,
  nothing is saved and the top bar says NOT SAVED. Notes are shared by every tab: each save adds to what is stored
  instead of replacing it, and a tab shows the Notes another tab saved. Rules: `app/lib/doc-merge.mjs` (`npm run test:series`),
  [[0006-two-tab-document-merge]].
- **Publish and Clear** act on the open episode only. Each episode's published status, plan and review decisions are
  its own. Publish also stores the episode's words at that moment (`status.publishedWords`): the published totals
  count those, so editing a published episode changes them only when it is published again ([[contest-brief]]).
- **The series map** (`/create/map/`) lists every episode with **Open**, its words and status. Every episode can be
  renamed, given a beat and an arc, moved **Up** and **Down**, or removed (it asks first, and says how many words of
  text go with it). The first episode can't move up, and the last one left can't be removed. The **Contest brief**
  card sits above the map: the same `briefCard` call as the dashboard, with the saved brief, the episodes document
  and the local calendar day, so the words to go and the pace agree on both pages. It links to the contest page.
- **Saving a brief:** `validateBrief` blocks missing or contradictory data. A valid brief still saves when
  `briefWarnings` finds passed dates, rules last read over 30 days ago, a rubric without checklist items, or a pace
  above two episodes a day. The note says "Saved with warnings" and the advice is listed under the form; Clear and the
  next Save remove it.
- **The dashboard** counts every episode: words, episodes, how many are published, and on the journey line how many are
  finished (complete or published) and how many words are published (as of each Publish).
- **STATE tab:** the episode editor's STATE tab (`app/ledger.jsx`) records character and power state
  and open threads as of an episode. They are stored in `storyline-ledger` (durable, `app/lib/store-core.mjs`).
  Complete rows sync on the connector as `ledger`. Half-typed cards stay in this browser.
  Each episode holds at most 6 state rows and opens at most 3 threads, with 400 and 200 for the series
  ([[0003-ledger-row-cap]]): the connector refuses more, and the STATE tab keeps an extra row here, dashed, unsent.
  "True as of" and "Opened" do not offer an episode already at its cap. When the link takes the connector's ledger it
  merges the ledger saved in this browser as well as the tab's own, so a row another tab holds is not deleted. The
  ledger's record of what the connector had survives a reconnect because the open episode is missing there
  (`ledgerHadOnConnect`, `app/lib/packet.mjs`): a row this browser removed is sent again instead of coming back. The
  record drops only when the connector's file went back or starts blank, so a rebuilt connector still gets this
  browser's rows.
  `get_series` also returns `packet` for the episode being read (`app/lib/packet.mjs`, `npm run test:packet`):
  that episode's plan, the previous episode's last 150 words, state as of this episode or earlier, and threads
  still open. `restore_series` restores the connector ledger only when the part `ledger` is named
  ([[0005-ledger-restore-part]]): rows naming an episode the restore leaves out, half-typed cards and rows over the caps
  are dropped and counted in the summary (a null or empty source ledger clears it); a linked tab takes the restored ledger through the same merge (held rows stay).

  > ⚠️ The link's hold rule (`partitionLedger`) and the connector's check (`ledgerProblems`) must agree on every cap,
  > both in `app/lib/packet.mjs`. If the rows the link sends can still fail the check, `sendableLedger` falls back to an
  > empty ledger: the link would send it, the connector would store it, and taking it back would drop the sent rows
  > from the browser. Change a cap in the constants only, never in one function.

- **What the co-writer link syncs:** every episode, matched by its id (`app/lib/link-merge.mjs`,
  `npm run test:series`). The open episode syncs as it is typed (text, title, plan). The ledger syncs with the
  series, like the bible. The other episodes sync whenever
  the link checks: one the assistant changed is shown here, one changed in another tab is sent, one the assistant added
  appears in the list (with its plan), and one removed on the series map is removed from the connector too (unless the
  assistant changed it meanwhile: then it comes back here). When both sides changed the same episode, the assistant's
  version is shown and your text goes to Notes, as for the open one. An episode the connector no longer has (a restore
  there) is kept here, with a notice, and sent again when you open it; the open one is sent back at once. On the first
  link, a browser that starts empty (one episode with no text, no plan and the default title) takes the connector's
  episodes and drops its blank one; an episode with any text is never dropped. A draft request names its episode; the
  request card shows only in that episode, and the others say which episode it is waiting in. A connector from before
  Phase 2 is not linked at all: the editor asks you to restart it.
  Design and decisions: `docs/plans/2026-12-07-multi-episode-phase2/plan.md`.

### Where your writing lives

The rule of truth:

- **Assistant link off: the browser's storage is the record.** Everything the studio keeps is in this browser's
  localStorage, under the `storyline-*` keys listed in `app/lib/store-core.mjs` (`KEYS`); every write goes through
  `app/store.js`. Another browser, another computer or a private window has none of it, and clearing the site's data
  deletes it. When the browser refuses a write (storage full or blocked), the editor's top bar says **NOT SAVED** in
  red instead of SAVED.
- **Assistant link on: the connector's file is the record for what it syncs, and version numbers decide.** On linking
  (unless the connector holds no story yet, or nothing changed there since the last sync, when the writer's copy is
  sent), and whenever the connector is found on a lower version, or on the same version with different content (its
  `hash`), the studio shows the connector's copy. If the writer's episode text or title differed, that text and title are
  copied into Notes first ("Title before linking: ...", "Title before the assistant's change: ..."). An edit sent on
  an old version is refused (409) and the same copy into Notes happens. A storyboard written in the chat that never
  reached the connector is kept as the previous storyboard (`storyline-storyboard-prev`) before the connector's
  replaces it, and the editor says so.
- **Backups are the recovery path.** Dashboard, **Backup**: **Download backup (.json)** saves every durable key to
  `storyline-backup-YYYY-MM-DD-HHMM.json` (`app/lib/backup.mjs`, `npm run test:backup`). **Restore from backup**
  reads one, shows what would change (each episode's words, the number of episodes, story bible entries, what is
  replaced, added back or removed) and any warnings, asks you to type `RESTORE` (and, when the file has warnings, to tick
  **Restore anyway**), downloads what you have now as `...-before-restore.json`, then writes. It is all or nothing:
  if the browser refuses any write, every key it touched is put back exactly as it was and the panel says the
  restore rolled back and nothing changed. Backups are schema 2: they hold the episodes document, plus Episode 1 under the older key names
  so the Phase-1 connector can still read them; a restore never writes the older keys. A schema 1 file (from before
  multi-episode) restores through the same migration. A file from a newer Storyline (schema above 2) is refused with
  nothing changed, and a studio from before multi-episode refuses a schema 2 file the same way; a part with the wrong shape is skipped, named, and your current one stays. The previous storyboard, your
  name and the narrator voice are kept when the backup lacks them (listed as "Kept as they are"). With the link on,
  the panel has **Turn the assistant link off before restoring (recommended)**, ticked: the link is switched off
  first (in an open editor too), so the restored story stays. Unticked, it warns in red: at the next link the
  connector's version wins as above, over the restored bible and storyboard.
  The dashboard also asks the browser once to keep the studio's storage under storage pressure
  (`navigator.storage.persist()`); the browser may say no.
- **Restore through the connector requires the writer's explicit RESTORE.** The assistant's `list_restore_points`
  lists every earlier state the connector holds, and `restore_series` puts one back (or a connector file or a
  browser backup you name), only when you ask: a dry run first, then only after you type `RESTORE`, at the current
  version. It keeps the series it replaces as `series.pre-restore-<time>.json` and tells you the undo. The restored
  story is a new, higher version, so with the link on the studio shows it at its next check, and your differing
  episode text and title go to Notes as above. Step by step for every loss: [[recovery]]
  (`docs/operations/recovery.md`); why the rule is this way: `docs/decisions/0001-rule-of-truth-for-series-data.md`.

What the link syncs: every episode's text and title, the story bible, the open episode's plan and the draft request
(both ways); the order of the episodes (from the studio); the plan of an episode the assistant added (from the
connector, once; any other episode's plan goes across when you next open that episode); the
storyboard (sent from the studio only when the connector holds no story yet, then shown from the connector); the open
episode's co-writer review (from the connector only). Never synced, so kept in this browser and its backups only: notes,
story settings, ownership, each episode's published status, beat and arc, narrator voice, your decisions on review
items, and the previous storyboard.

The connector's own copies sit beside `series.json` in its data folder (`%USERPROFILE%\.storyline\`, or
`STORYLINE_DATA`): `series.bak` (the file as it was before the latest save), `snapshots/series-YYYY-MM-DD.json` (the
first save of each day; the newest 14 are kept), `series.pre-restore-<time>.json` (the series as it was before each
restore through the connector; never deleted by the connector), `series.pre-migration-<time>.json` (the file as it
was before the connector moved it to episodes, written once, never deleted), `series.pre-recovery-<time>.json` (the
file as it was before words an older connector left outside the episodes were moved into an episode; never deleted)
and, if the file was ever damaged,
`series.corrupt-<time>.json` (the damaged file, renamed and never overwritten). The file's `history` holds the last 20
versions: the newest whole, each older one as the changes from the version after it ([[0008-history-as-changes]]). A
`series.pre-history-<time>.json` is the file as it was before the connector first stored its history that way (written
once, never deleted). `series.lock` is there only while a connector saves, and a `series.lock.<pid>-<hex>.stale` or
`.probe` only for a moment (one a stopped connector left is removed when a connector starts). Details in `mcp/README.md` ("Safety and your words"); the table of every file, what writes it and how long
it is kept is in [[recovery]].

Changes that replace work ask first: a new idea in the chat when a storyboard exists (the old one is kept as the
previous storyboard), **Clear episode** (it also sets the episode back to Draft), and **Remove** on the series map.
The new idea leaves the address once asked, so a reload or Back does not ask again. The previous storyboard is one
copy: a kept copy with more answers than the board being replaced is never written over. If the browser refuses to
keep the copy, nothing is replaced (the chat says so; the editor keeps your storyboard and does not show the
assistant's).

## 2. The MCP connector

One file, no dependencies: `mcp/storyline-mcp.mjs` (with `mcp/series-file.mjs` and `mcp/restore.mjs` beside it). A
normal launch starts **two things at once** (`mcp/storyline-mcp.mjs:1276-1281`): MCP over stdio *and* the studio's
editor link on `127.0.0.1:4723`.

- **MCP over stdio**: how an attached Claude (Claude Code or Desktop) calls the fifteen
  tools (`get_series`, `list_episodes`, `set_current_episode`, `update_storyboard`, `set_episode_title`,
  `write_episode`, `replace_passage`, `review_episode`, `check_continuity`, `post_review`,
  `plan_vertical_cut`, `set_plan`, `get_contest_brief`, `list_restore_points`, `restore_series`).
- **The editor link** — an HTTP server the browser studio talks to so the co-writer's work
  appears in the editor.

**Run it standalone** (for testing, or to hold the editor link open):

```bash
npm run mcp
```

**Register it with an MCP client** — this is a fresh add (the connector is not registered
anywhere yet), not a repoint. The absolute path must match where the repo lives
(`mcp/README.md:9-28`).

- **Claude Code**, run once in a terminal:

  ```bash
  claude mcp add storyline -- node "C:\Users\alima\Code\writers-lounge\mcp\storyline-mcp.mjs"
  ```

- **Claude Desktop** — Settings → Developer → Edit config, merge into `mcpServers`, save,
  restart:

  ```json
  {
    "mcpServers": {
      "storyline": {
        "command": "node",
        "args": ["C:\\Users\\alima\\Code\\writers-lounge\\mcp\\storyline-mcp.mjs"]
      }
    }
  }
  ```

- **Gemini CLI, Kimi Code CLI, Grok Build, Codex CLI**: documented, not yet rehearsed. State on 2026-12-16: every config file holds both servers (Craft Anything and Storyline). Codex CLI is installed and `codex mcp list` shows both; the Gemini, Grok and Kimi command-line tools are not installed yet (their config folders come from desktop apps), so those entries wait for an install. The connector answers a tool list (15 actions) when started with the configured command.
  No command here has been run against the connector. In brief:
  Gemini `gemini mcp add -s user storyline node "<path>"` (writes `~/.gemini/settings.json`); Kimi has no add
  command, so put the server in `~/.kimi-code/mcp.json` or use `/mcp-config`; Grok
  `grok mcp add storyline -- node "<path>"` (config `~/.grok/config.toml`, check with `grok mcp doctor storyline`);
  Codex `codex mcp add storyline -- node "<path>"` (config `~/.codex/config.toml`, check with `codex mcp list`).
  Exact commands, install lines, sources and the one-link-holder note are in `mcp/README.md`, "Other assistants";
  ready-to-copy config files are in `docs/operations/clients/`. With several assistants attached, each starts its
  own connector over the same `series.json`, only the first holds `:4723` (a later one logs `EADDRINUSE` and
  runs over stdio), and every save takes `series.lock`, so two of them saving at once never write over each other's
  change: one waits for the other ([[0008-history-as-changes]]).

Registering the server is what spawns the connector; the `:4723` link rides along in the
same process. Then open the studio editor, choose **⋮ → Connect AI assistant**, and turn
the switch on — the top bar shows **ASSISTANT LINKED** (`mcp/README.md:29`).

**Series data** lives at `%USERPROFILE%\.storyline\series.json`, with its last 20 versions in
the file's `history`, `series.bak` and daily `snapshots/` beside it (see "Where your writing lives" above,
`mcp/README.md`). Override with env vars:
`STORYLINE_DATA` (data dir), `STORYLINE_PORT` (link port — the editor expects 4723),
`STORYLINE_NO_LINK=1` (start stdio only, no `:4723` link).

Two series-file fields carry drafting work between the studio and the co-writer, both
served by `get_series` and the editor link:

| Field | Written by | Cleared by |
|---|---|---|
| `plan` (one per episode, in `episodes[]`) | the studio when the writer chooses an outline for the open episode (editor link PUT), or the co-writer with `set_plan` naming the episode (needs `expected_version`) | nothing in the studio today: a new outline choice replaces it. The link accepts `plan: null`, but the studio never sends one |
| `draftRequest` (one for the series, with `episodeId`) | the studio when the writer asks the co-writer for a draft of the open episode | a successful `write_episode` (append or replace) to the episode its `episodeId` names, logged in history as `fulfilledBy: "co-writer"`, or the writer's Cancel (link PUT `null`). A write to another episode leaves it open |

A series file saved before these fields existed reads both as `null`; a draft request saved before `episodeId` reads
as one for the current episode.
A malformed `plan` or `draftRequest` in a link PUT is refused with 400 and nothing in that
PUT is saved.

### Many episodes in the connector

`series.json` holds `episodes: [{ id, title, text, plan, aiReview, createdAt, updatedAt }]` and `currentEpisodeId`;
the storyboard, the story bible, the ledger, the version, the history and the draft request stay at series level. Status stays in
the browser. Rules in `mcp/series-file.mjs`; design in `docs/plans/2026-12-07-multi-episode-phase2/plan.md`.

- **Migration.** The first read of a file saved before episodes (title and text at the top) copies it, byte for byte,
  to `series.pre-migration-<time>.json` beside it, then holds it as one episode (marked provisional, so the studio
  can give it the id of its own Episode 1 when it links). Its id is a fingerprint of the file's text (`ep-migrated-<8 hex digits>`, `migrateFlat` in `mcp/series-file.mjs`), so while the copy can't be written every read shows the same episode, and the migration that lands later keeps that id. The version does not move. A file already holding episodes
  is never migrated again. If the copy or the write fails, the connector logs it, works from the migrated series in
  memory and tries the copy again before the next save; it never writes the file without that copy.
- **Recovery.** A connector process still on the code from before episodes (a Claude window open since before the
  update) writes `title` and `text` at the top of a file that holds episodes. The next read copies the file to
  `series.pre-recovery-<time>.json`, moves those words into a new last episode ("Recovered from older connector", or
  the stray title), removes the stray keys and records the recovery in history, raising the version. If the copy
  fails the file is left as it is and every save is refused with the reason. Runbook: [[recovery]].
- **Reading.** `get_series` and `GET /series` keep `title`, `text`, `plan` and `aiReview` as the current episode's,
  so an older reader still works, and add `episodes` (`get_series`: id, n, title, words; `GET /series`: each episode
  in full) and `currentEpisodeId`. Reading actions take `episode` (an id, or its number from 1) and default to the
  current episode.
- **Writing: name the episode.** `set_episode_title`, `write_episode`, `replace_passage`, `set_plan` and
  `post_review` take `episode`. With more than one episode and no `episode`, the write is refused and the answer lists
  the episodes (number, id, title). With one episode it may be left out. `set_current_episode` changes no words, but
  raises the version.
- **A review names the version it read.** `post_review` needs `base_version`, the version `get_series` returned
  when the co-writer read the episode, and stamps the review against the text at that version. Any other version
  is refused with nothing written: "The series changed since you read it (version 1 to 2). The current text is
  included; read it, then post with base_version 2." (`code` 409 in the answer, with the episode's current `text` and
  `title`); a post without it, with one that is not a whole number, or with one above the largest safe integer, is
  refused with `code` 400 and a sentence naming `base_version` (no version number in it) (`checkReviewVersion`, `mcp/storyline-mcp.mjs:659-675`). The check is
  series-wide: a bible save or another post also asks for a fresh read. The studio's own staleness check (the
  fingerprint against the review's stamp, `app/lib/gate.mjs`) is unchanged.
- **The link's PUT** takes `{ base_version, episodes: [{ id, title, text, plan }], order?, rekey?, remove?, bible,
  board, draftRequest, ledger?, contest?, publishProgress?, currentEpisodeId }`. `contest` is the Contest Brief: checked with
  `validateBrief` and refused whole with 400, `null` clears it ([[0004-contest-brief-through-the-connector]]).
  `publishProgress` is `{ publishedWords, publishedEpisodes, startedOn }` (whole numbers, a YYYY-MM-DD day or null):
  checked with `cleanPublishProgress` and refused whole with 400 "The publish progress was not saved. ...", `null`
  clears it; GET always serves it (`null` when none), and `get_contest_brief` plans from it ([[contest-brief]]). Only the episodes it carries change; an unknown id is added at the end,
  or where `order` puts it. `rekey` (`{ connectorId: studioId }`) gives the provisional episode the studio's id;
  `remove` drops episodes by id (never the last one). An older studio's top-level `title` and `text` go to the current
  episode. A refused PUT (409, the version moved) answers with the whole series, so the studio can merge. A PUT over
  2 MB is refused with 413 and a sentence, nothing saved, and the connection kept. A PUT waits for `series.lock` while
  another connector process saves; after 5 s it is refused with 503 ("Another assistant is saving; try again.").
  A rename over `series.json` that Windows refuses because another program has the file open is tried again for
  about 1.5 s; then the PUT is refused with 503 ("Another program is reading the story; try again."), nothing saved.
- **History** keeps the newest of its 20 entries whole and each older one as the changes from the one after it
  ([[0008-history-as-changes]]): a 60-episode, 100,000-word series with a full ledger is about 1.8 MB with 20 entries
  (about 19 MB when every entry was whole). A poll reads the file only when it changed on disk. The `hash` covers the storyboard, the bible, every episode, the
  draft request, the ledger, the contest brief and the publish progress (each of the last two only when set, so a
  series without them hashes as an older connector hashes it).
- **Tests only:** the browser key `storyline-link-url` can point the studio's link at another port on this computer
  (`http://127.0.0.1:<port>/series`); anything else is ignored. The rehearsals use it to reach a connector on 4753
  without touching a running one on 4723. Leave it unset in daily use.

> ⚠️ If `STORYLINE_PORT` (default 4723) is already in use, the connector logs
> "Port … is in use, so the editor link is off in this copy" and **the studio will not
> link**, though the attached Claude's stdio tools still work
> (`mcp/storyline-mcp.mjs:1269`). If the studio won't link, check that port first.

> ⚠️ The registration path is absolute and Windows-specific. **If the repo folder moves,
> update the path** in the `claude mcp add` command / Desktop config, or the client will
> spawn nothing (`mcp/README.md:28`).

> ⚠️ Requests to the `:4723` link must carry an `x-storyline` header and come from
> `127.0.0.1` only (`mcp/storyline-mcp.mjs:8-9`). It is not reachable off the machine by
> design; do not expose it.

## 3. The eval harness (compare models)

Scores a model's `post_review` output against the honesty rules so you can compare
co-writer models. Source: `app/lib/eval/capture.mjs`; design in `docs/co-writer-eval.md`.

**Check the plumbing with no key:**

```bash
node app/lib/eval/capture.mjs --dry-run
```

**Run a real model** — set your key first (from `.env`, never committed; it lasts for that
terminal only):

```bash
export POE_API_KEY=...            # Git Bash
```
```powershell
$env:POE_API_KEY = "..."          # PowerShell
```
```bash
node app/lib/eval/capture.mjs --model claude-sonnet-4.6
```

It reviews all nine fixtures, saves `app/lib/eval/runs/<model>.json` (gitignored), and
prints a scorecard. Repeat per model and read the cards side by side on fabrication
(must be 0), grounding, catch, and routing. `curl -H "Authorization: Bearer $POE_API_KEY"
https://api.poe.com/v1/models` lists model names (PowerShell: `curl.exe`).

Flags (`app/lib/eval/capture.mjs`): `--model <name>`, `--dry-run`, `--out <path>`,
`--base-url <url>` (any OpenAI-compatible endpoint; default `https://api.poe.com/v1`),
`--key-env <NAME>` (names a *different* env var — give the name, never the key).
`node app/lib/eval/run.mjs <file>` re-scores a saved run.

> ⚠️ `capture.mjs` exits 0 even when the scorecard says CONCERN — it is a *measurement*
> tool, not a pass/fail gate. Read the scorecard, not just the exit code. The eval gate (run locally, and on GitHub by the `Checks` workflow) is
> `npm run test:eval`, which does exit non-zero on failure.

> ⚠️ The key is read from the env var and only ever enters the `Authorization` header —
> it is never printed or saved. Keep it that way: never pass a key as a flag value, and
> never commit `.env`.

## 4. Test gates

Run from the repo root before calling a change done:

```bash
npm run test:mcp      # 218 checks on Windows (quoted from the 2026-12-29 run on main at a399ffa; 217 with no non-loopback network address, one SKIP; elsewhere the three checks that hold series.json or series.bak open from another process are one SKIP, 215 and 214)
npm run test:history  # 23 checks on the history as changes: diff and apply round trips, the rewrite of a whole history, damaged diffs, the diff entry shape
npm run test:series   # 151 checks on the episodes document, its migration, the link merge (the contest brief's and the publish progress's link rules too), the publish-time count and the two-tab merge
npm run test:store    # 78 checks on the browser storage registry, the episodes saves and Notes
npm run test:backup   # 60 checks on backup files and restore
npm run test:gate     # 93 checks on the publish-gate rules
npm run test:map      # 58 checks on the series map rules
npm run test:scaffold # 14 checks on the offline scaffold (Node 22.7 or newer)
npm run test:eval     # 158 checks, eval-scorer self-test
npm run test:style    # 23 checks on the audio style gate (fake Vale and Python runner, nothing installed needed)
npm run test:pack     # 63 checks on the Export for Sherpa pack builder
npm run test:packet   # 61 checks on the episode packet, ledger shape, row caps, the two-tab take, the take after a ledger restore, the reconnect record and the publish progress check
npm run test:contest  # 68 checks on the Contest Brief record, validator and the co-writer's fields
npm run test:schedule # 58 checks on the 100K scheduler and pace status
npm run test:briefcard # 81 checks on the Contest brief card (dashboard and series map), the contest page's form text, save-time warnings and the publish progress
npm run test:clipboard # 14 checks on the copy path (clipboard, old copy command, manual fallback, focus return)
npm run test:prompts  # 31 checks on fillPrompt and prompts/premise.md
npm run test:serve    # 68 checks on the static server's headers, redirect, path check and main-module check
npm run build         # must exit 0, and before test:harness, which serves out/
npm run test:harness  # 29 checks: the server's headers, then headless Chrome on four pages (below)
npm run lint:js       # must exit 0: no undefined names, no unused variables
```

All green is the bar for the co-writer arc. `test:eval` is the honest gate for the
eval itself (`capture.mjs --dry-run` only checks plumbing).

### The browser harness

`npm run test:harness` (`scripts/harness.mjs`) serves `out/` on a spare `127.0.0.1` port with `serve.mjs`'s own handler,
starts the connector on another spare port with a temporary `STORYLINE_DATA` (never `~/.storyline`, never 4723; the folder
is removed at the end), and runs `scripts/harness.smoke.mjs` with `playwright-core`. The smoke checks the server's
headers and the `/.//create` redirect, then opens `/`, `/create/dashboard/`, `/create/contest/` and
`/create/episode/?n=1` in headless Chrome: no page errors and no failed same-origin requests on any page, the Contest
brief card empty and then with a saved brief (its first line equal to `briefCard`'s), the contest form, the STATE tab's
two sections, and the editor's link sending Episode 1 to the harness connector. It is the browser rehearsal of
`CONTRIBUTING.md` rule 10 in a form anyone can rerun from git.

Browser: `HARNESS_CHROME` (a path to chrome), else installed Google Chrome (channel `chrome`), else Playwright's
Chromium (`npx playwright-core install chromium`).

> ⚠️ Without `out/` or without a browser the harness prints `SKIP` and exits 0 on your computer, but fails when `CI` is
> set (every GitHub runner sets it). A SKIP is not a pass: read the last lines.

> ⚠️ The harness serves whatever is in `out/`. Run `npm run build` first, or it tests an older build; it prints the
> time `out/index.html` was built.

### Checks on GitHub

`.github/workflows/checks.yml` ("Checks") runs on every pull request and on every push to `main`, on
`ubuntu-latest` with Node 22. Steps, in order: `npm ci`; `npm run lint:js`; `npm run build`; Chromium for the harness
(`npx playwright-core install --with-deps chromium`, playwright-core's own CLI so the browser matches its version); one
step that runs every `test:*` script it finds in `package.json` (nineteen today, `test:serve`, `test:harness`
and `test:history` included), in order, and stops at the first failure (a new script is gated without editing the workflow); docs-lint;
and, on pull requests only, a diff check that fails if the PR adds an em dash under `app/`, `mcp/` or `scripts/`.

- **Every step blocks**, docs-lint included: it fails on a broken link, an orphan page, missing frontmatter, a broken
  source or a citation past the end of a file. Stale and unverified pages are reported, not failed.
- **`test:mcp` may show a few checks fewer on CI** than the count above: its network-dependent checks print SKIP where
  the account can create files in a denied folder (root on a runner).
- The PR description follows `.github/pull_request_template.md`; quote the local gate output in its Checks section
  as well, since the workflow is not a substitute for it.

## 5. Export for Sherpa

The studio can write a **story pack** for Sherpa (Pocket FM's writing assistant): one Markdown file that Sherpa reads at its
"Upload your story" step, so its storyboard starts from this series instead of a blank chat. Nothing is sent anywhere; the
file is built in the browser and the writer takes it across by hand.

**Where:** the dashboard, on the series card list, as **Export for Sherpa** (it appears once a storyboard exists,
`app/create/dashboard/page.jsx`). It opens a panel (`app/sherpa-export.jsx`) with the file name and size, the warnings,
**Download pack (.md)**, **Copy pack** (clipboard, or select-and-copy when the browser blocks it), a preview and the hand-off steps.

**What it produces** (`app/lib/sherpa-pack.mjs`, pure; `buildSherpaPack` returns `{ fileName, markdown, bytes, warnings }`):
headings in this order: Title, Logline, Genre, Themes, Tone and style, Synopsis, Characters, World and setting, Series arc and
cliffhanger plan, then the full text of each finished episode (complete or published), in order. Drafts are left out
and named in the arc section; when no episode is finished, the current draft goes in instead, with a warning. The file is named `<title-slug>-sherpa-pack.md`.

| Pack section | Read from the studio |
|---|---|
| Title | the series title: the plan's idea title, else the storyboard idea's first words (`storyline-series`, `storyline-storyboard`); Episode 1's own title is added only as an "Episode title:" line |
| Logline | the first sentences of the storyboard idea (the studio keeps no logline), else the plan's setup |
| Genre | the studio's genre tags (`tagsFrom` in `app/story.js`) read from the idea, cast and world only, and flagged as inferred |
| Themes, World and setting | `answers.themes`, `answers.world` |
| Tone and style | `answers.tone`, plus point of view and tense: stated in the tone text, else read from the episode text (dialogue ignored) and flagged |
| Synopsis | 150 to 250 words of prose assembled from your storyboard and plan (the first included episode's plan, else any episode's): the idea, the plan's setup, stakes and scene beats, with the cliffhanger as the last sentence, numbered for the plan's episode (cut to the first 250 words, with a warning, if it overflows); a thin synopsis quotes the opening of the first written episode, by its number |
| Characters | the story bible (`storyline-bible`), one line each with a role taken from the storyboard cast; cast members the bible lacks are added |
| Series arc and cliffhanger plan | the plan as a list (premise, stakes, cliffhanger, length, scenes), then every episode not written into the pack: planned (title and beat) or a draft left out |
| Episode N full text | each included episode's text from `storyline-series`, word for word |

**Limits Sherpa enforces** (read from its code and a real upload on 26 Nov 2026; those notes live outside this repo, so treat the
numbers as (unverified) until re-checked): at most 3 files, 5 MB each, types .txt .doc .docx .tex .pdf .md .rtf (and images);
no epub. A title over 25 characters is shortened in the pack and the panel warns with the short form. A pack over 5 MB is
refused with a warning (shorten the episode text; the panel does not split packs).

**Warnings the panel can show:** title over 25 characters; a missing section (logline, genre, themes, tone, synopsis,
characters, world, arc); point of view and tense inferred or unknown; a synopsis under 150 words or topped up from the opening of
the first written episode; a synopsis cut to 250 words; genre inferred; the saved story could not be read; no episode finished, so a
draft is in the pack; no episode text; pack over 5 MB.

**The steps, once the file is downloaded:**

1. In Sherpa, choose **New series**, then **Upload your story**.
2. Add the .md file (it shows as a chip labelled MD, with no file name).
3. Press **Let's start**. About 7 seconds later the chat opens, and about a minute after that Sherpa has built its Story guide and Characters.
4. Move on to Episode 1 in Sherpa's editor and paste your episodes there, 1,500 to 1,800 words each, three drafts at a time, in order.

> ⚠️ **The Arc tab stays empty.** Sherpa uses the pack as context for its chat; it does not import episodes. Its Arc fills only
> from episodes written in its own editor. Do not expect the exported Episode 1 to count as written there.

> ⚠️ **Sherpa ignores bullet lists of beats.** That is why the pack folds the arc and the cliffhanger into the synopsis as prose and
> keeps the list only as a second copy. Keep it that way when changing the builder.

> ⚠️ **Only finished episodes go in.** An episode counts as finished when it is published or has 1,000 words or more (the series
> map's rule). Mark episodes done before exporting if the pack should carry them; drafts are only named in the arc section.

Check it with `npm run test:pack` (heading order, title rule, synopsis length, folded cliffhanger, warnings, size guard, file name,
characters and a round trip of a sample shaped like the saved series).

## 6. Prose rules (Vale)

An editorial lint for episode manuscripts, not for documentation. It is not part of the browser publish gate: the gate
runs in the browser (`app/lib/gate.mjs`) and cannot run Vale, so a clean or a failing Vale run never clears or holds a
publish. It is also not a dependency: `package.json` does not install Vale.

**Stylometric distance** (the owner's script, Python standard library only, not wired into any gate):

- Measures how far an episode's function-word profile (the, of, and, ...) sits from your approved gold episodes: cosine distance, 0 is the same profile.
- Inputs: the episode `.md`; the word list `styles/gold/function_words.txt`; the gold episodes, every `.md` in `styles/gold/` (none are committed, so a default run reports `SKIPPED`).
- Output: `OK` below 0.25, `WARNING` from 0.25, `STRONG WARNING` from 0.35 (`--warn`, `--strong`), plus the closest gold files and the five words that drift most.
- Command, from the repo root: `python -I scripts/stylometric_distance.py episodes/ep-01.md --human` (leave off `--human` for JSON; `--gold-dir` and `--words` change the inputs).
- `app/lib/eval/style-gate.mjs` runs it with Vale and returns PASS, REVIEW or BLOCK (Vale errors block); it is tested by `npm run test:style` and nothing calls it yet.
- Background: [[Handoff - Audio Fiction Style Gate (Vale + Stylometric Distance)]]. Wiring it into the publish gate or the eval is the owner's decision (HANDOFF.md item 8).

**What the rules check** (`styles/StorylineAudio/`, switched on only for `episodes/*.md` and `drafts/*.md` by `.vale.ini`;
the rules are prose rules, so they are deliberately not applied to `docs/` or to any other `.md` file):

| Rule | Level | Flags |
|---|---|---|
| `RecapOpening` | error | a paragraph that opens like a recap ("Previously", "Last time", "The events of", ...); mirrors the `RECAP` list in `app/lib/serial.mjs`, so change both together |
| `NoBlueBox` | error | Markdown tables, decorative borders of 8 or more `-` or `=`, and stat-sheet runs (STR, HP, Cooldown ... followed by three more lines) |
| `SystemAlertLength` | error | a `[SYSTEM: ...]` block of more than 3 lines, or one with a vertical bar (table formatting) inside it |
| `ActionSentenceLength` | warning | a sentence with two or more action verbs (punched, struck, fired, ...) |
| `NotXButY` | warning | "not X, but Y" and "it wasn't X, it was Y" constructions |
| `StockEmotional` | warning | stock phrases ("a shiver ran down her spine", "couldn't help but", ...) |

**How to run:** install Vale once from https://vale.sh/docs/install (and check `vale --version`), then from the repo root:

```bash
npm run lint:prose                        # every .md in episodes/ and drafts/, whichever of the two exist
npm run lint:prose -- path/to/file.md     # just that file (or folder)
```

With no arguments `scripts/lint-prose.mjs` lints `episodes/` and `drafts/` when they exist. If neither exists it prints a
one-line note that no manuscript folders were found and exits 0. With arguments it lints the paths you name. It exits with
Vale's own exit code. If Vale is not on PATH it prints the install link and exits 0, so it never breaks a script that calls
it. Vale exits non-zero when any error-level rule fires. A file outside `episodes/` and `drafts/` is not covered by
`.vale.ini`, so Vale reports no alerts for it.

> ⚠️ `ActionSentenceLength` is an occurrence rule (`max: 1` over the action verbs in a sentence), so it does not count
> words, whatever its message says: a long sentence with one action verb passes, and a short one with two is flagged
> (unverified, not run).

## Putting the studio online (GoDaddy Node.js Hosting)

The studio is a static export, and `npm start` serves it, so GoDaddy Node.js Hosting can run
it straight from the GitHub repository.

**What the host runs:** `npm run build`, then `npm start`. It installs only `dependencies`
(`next`, `react`, `react-dom` and the two fontsource packages are all there; ESLint and playwright-core are
`devDependencies`, for the gates only). `package.json` asks for Node 22.13 or newer (`engines`).

> ⚠️ npm only warns (EBADENGINE) when the host's Node is older than `engines`; it does not stop. Choose Node 22.13 or
> newer on the host (not verified which versions GoDaddy offers).

**The PORT rule:** the host requires the app to listen on `process.env.PORT`. When PORT is
set, `scripts/serve.mjs` uses exactly that port (no fallback to the next one), binds
`0.0.0.0` so the host can reach it, and never opens a browser, even with `--open`. Without
PORT nothing changes: `npm run serve` and `Open Studio.cmd` stay on `127.0.0.1:3000`
(then 3001, 3002). At start-up the server prints the address it bound; hosted, that is
`listening on 0.0.0.0:<port>`.

**The owner's clicks:**

1. In GoDaddy, open Node.js Hosting, then Connect GitHub.
2. Pick the repository `alimam38/writers-lounge`, then the branch `main`.
3. Press Import & Deploy.
4. Open the preview URL it gives you and check the studio loads.
5. To publish to a domain, attach a Web Hosting plan and press Publish Now. Set the domain
   in Settings.

**Updates are manual.** Pushing to GitHub does not redeploy. To update the live site: in
GoDaddy choose Pull from GitHub, then press Publish Now.

**Limit:** the AI co-writer link (`127.0.0.1:4723`) stays on the owner's computer by design.
Hosted visitors can use the studio and their own browser-saved work, but not live AI
drafting.

Sources (both read 2026-11-20):

- https://developer.godaddy.com/docs/api-users/hosting/app-requirements
- https://www.godaddy.com/help/deploy-my-cursor-or-claude-app-with-nodejs-hosting-42908
