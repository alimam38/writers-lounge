---
title: Running Storyline
type: operation
created: 2026-11-13
updated: 2026-12-07
sources:
  - code: package.json
  - code: scripts/serve.mjs
  - code: mcp/storyline-mcp.mjs
  - code: mcp/restore.mjs
  - code: mcp/README.md
  - code: .claude/launch.json
  - code: next.config.mjs
  - code: app/lib/eval/capture.mjs
  - code: app/lib/sherpa-pack.mjs
  - code: app/lib/sherpa-pack.test.mjs
  - code: app/sherpa-export.jsx
  - code: scripts/lint-prose.mjs
  - code: .vale.ini
verified_at: d9a737e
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

- **Node.js 20 or newer** (`node --version`). `package.json` `engines`; `mcp/README.md:7`.
- Install dependencies once, from the repo root: `npm install` (a `package-lock.json` is
  checked in).
- The npm scripts, from `package.json:6-19`. There is no `dev` script and no code lint script
  (`lint:prose` is an editorial prose check, see section 6); `start` exists for hosting (see
  "Putting the studio online" below):

  | Script | Command | What it does |
  |---|---|---|
  | `build` | `next build` | Builds the studio as a static export into `out/`. |
  | `serve` | `node scripts/serve.mjs` | Serves `out/` at `http://127.0.0.1:3000/` (tries 3001, 3002 if busy). |
  | `start` | `node scripts/serve.mjs` | Same as serve, but when the host sets PORT it binds 0.0.0.0 on that port and never opens a browser; this is what hosting runs. |
  | `mcp` | `node mcp/storyline-mcp.mjs` | Runs the connector standalone. |
  | `lint:prose` | `node scripts/lint-prose.mjs` | Runs the Vale prose rules over `docs/` and any `.md` files you name; needs Vale installed (section 6). |
  | `test:mcp` | `node mcp/test.mjs` | Connector + honesty-rule checks. |
  | `test:gate` | `node app/lib/gate.test.mjs` | Publish-gate pure-logic checks. |
  | `test:map` | `node app/lib/seriesmap.test.mjs` | Series-map rules (status, totals, milestones, layout). |
  | `test:scaffold` | `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON app/lib/scaffold.test.mjs` | Offline scaffold in `app/story.js` (Node 22.7 or newer). |
  | `test:eval` | `node app/lib/eval/eval.test.mjs` | Eval-scorer self-test. |
  | `test:pack` | `node app/lib/sherpa-pack.test.mjs` | Export for Sherpa pack builder checks. |
  | `test:store` | `node app/lib/store.test.mjs` | Browser storage registry and write checks. |
  | `test:backup` | `node app/lib/backup.test.mjs` | Backup file builder, reader and restore diff checks. |
  | `test:series` | `node app/lib/series-doc.test.mjs` | Episodes document and its migration. |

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
`{ schema, episodes: [{ id, title, text, status: { status, publishedAt }, plan, beat, arc, aiReview, createdAt,
updatedAt }], currentEpisodeId, migratedAt }`, rules in `app/lib/series-doc.mjs`, `npm run test:series`). An episode's
number is its place in the list (first is Episode 1); it is never stored, so reordering renumbers.

- **The first time** the updated studio opens (dashboard, editor, map or the Sherpa panel), it builds the document from
  the older keys: Episode 1 from `storyline-episode-1` (text, `-title`, `-status`), `storyline-plan` and your review
  decisions; later episodes from the series map's planned list `storyline-episodes`, keeping their ids. It saves the
  document, reads it back, and only then stamps `migratedAt`. The older keys are left as they were, read only, for one
  release; nothing writes them any more.
- **Open an episode:** the editor's address is `/create/episode/?n=<number>`, for example `/create/episode/?n=2`.
  Without `?n=` (or with a number past the end) it opens the current episode (the last one opened), else Episode 1.
- **Switch:** the editor's top bar has the previous and next arrows and **Episode N of M**, a list of every episode.
  Each is a plain link, so switching reloads the page; the editor first saves what it is still waiting to save.
- **Add:** **New episode** at the bottom of that list adds one at the end and opens it. **Add planned episode** on the
  series map adds one at the end without opening it.
- **Save:** the editor saves only the episode that is open. Each save reads the stored document again and replaces that
  one episode, so an edit made to another episode in another tab is kept.
- **Publish and Clear** act on the open episode only. Each episode's published status, plan and review decisions are
  its own.
- **The series map** (`/create/map/`) lists every episode with **Open**, its words and status. Episodes 2 and up can be
  renamed, given a beat and an arc, moved **Up** and **Down**, or removed (it asks first, and says how many words of
  text go with it). Episode 1 stays first while the co-writer link syncs Episode 1 only (below).
- **The dashboard** counts every episode: words, episodes, how many are published, and on the journey line how many are
  finished (complete or published) and how many words are published.
- **What the co-writer link syncs, for now:** Episode 1 only. With the link on and another episode open, the editor
  says "The co-writer link syncs episode 1 only until the connector update." and sends nothing for that episode;
  changes from the connector are applied to Episode 1 only. The connector update that syncs every episode is Phase 2
  (`docs/plans/2026-12-02-multi-episode/plan.md`).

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

What the link syncs: Episode 1's text and title, the story bible, Episode 1's plan and the draft request (both ways);
the storyboard (sent from the studio only when the connector holds no story yet, then shown from the connector); the
co-writer review (from the connector only). Never synced, so kept in this browser and its backups only: notes, story
settings, ownership, published status, episodes 2 and up (their text, plan and status), narrator voice, your decisions on
review items, and the previous storyboard.

The connector's own copies sit beside `series.json` in its data folder (`%USERPROFILE%\.storyline\`, or
`STORYLINE_DATA`): `series.bak` (the file as it was before the latest save), `snapshots/series-YYYY-MM-DD.json` (the
first save of each day; the newest 14 are kept), `series.pre-restore-<time>.json` (the series as it was before each
restore through the connector; never deleted by the connector) and, if the file was ever damaged,
`series.corrupt-<time>.json` (the damaged file, renamed and never overwritten). The file's `history` holds the last 20
versions. Details in `mcp/README.md` ("Safety and your words"); the table of every file, what writes it and how long
it is kept is in [[recovery]].

Changes that replace work ask first: a new idea in the chat when a storyboard exists (the old one is kept as the
previous storyboard), **Clear episode** (it also sets the episode back to Draft), and **Remove** on the series map.
The new idea leaves the address once asked, so a reload or Back does not ask again. The previous storyboard is one
copy: a kept copy with more answers than the board being replaced is never written over. If the browser refuses to
keep the copy, nothing is replaced (the chat says so; the editor keeps your storyboard and does not show the
assistant's).

## 2. The MCP connector

One file, no dependencies: `mcp/storyline-mcp.mjs`. A normal launch starts **two things at
once** (`mcp/storyline-mcp.mjs:606-610`): MCP over stdio *and* the studio's editor link on
`127.0.0.1:4723`.

- **MCP over stdio**: how an attached Claude (Claude Code or Desktop) calls the twelve
  tools (`get_series`, `update_storyboard`, `set_episode_title`, `write_episode`,
  `replace_passage`, `review_episode`, `check_continuity`, `post_review`,
  `plan_vertical_cut`, `set_plan`, `list_restore_points`, `restore_series`).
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
| `plan` | the studio when the writer chooses an outline (editor link PUT), or the co-writer with `set_plan` (needs `expected_version`) | nothing in the studio today: a new outline choice replaces it. The link accepts `plan: null`, but the studio never sends one |
| `draftRequest` | the studio when the writer asks the co-writer for a draft | a successful `write_episode` (append or replace), logged in history as `fulfilledBy: "co-writer"`, or the writer's Cancel (link PUT `null`) |

A series file saved before these fields existed reads both as `null`; nothing to migrate.
A malformed `plan` or `draftRequest` in a link PUT is refused with 400 and nothing in that
PUT is saved.

> ⚠️ If `STORYLINE_PORT` (default 4723) is already in use, the connector logs
> "Port … is in use, so the editor link is off in this copy" and **the studio will not
> link**, though the attached Claude's stdio tools still work
> (`mcp/storyline-mcp.mjs:600`). If the studio won't link, check that port first.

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

It reviews all seven fixtures, saves `app/lib/eval/runs/<model>.json` (gitignored), and
prints a scorecard. Repeat per model and read the cards side by side on fabrication
(must be 0), grounding, catch, and routing. `curl -H "Authorization: Bearer $POE_API_KEY"
https://api.poe.com/v1/models` lists model names (PowerShell: `curl.exe`).

Flags (`app/lib/eval/capture.mjs`): `--model <name>`, `--dry-run`, `--out <path>`,
`--base-url <url>` (any OpenAI-compatible endpoint; default `https://api.poe.com/v1`),
`--key-env <NAME>` (names a *different* env var — give the name, never the key).
`node app/lib/eval/run.mjs <file>` re-scores a saved run.

> ⚠️ `capture.mjs` exits 0 even when the scorecard says CONCERN — it is a *measurement*
> tool, not a pass/fail gate. Read the scorecard, not just the exit code. The CI gate is
> `npm run test:eval`, which does exit non-zero on failure.

> ⚠️ The key is read from the env var and only ever enters the `Authorization` header —
> it is never printed or saved. Keep it that way: never pass a key as a flag value, and
> never commit `.env`.

## 4. Test gates

Run from the repo root before calling a change done:

```bash
npm run test:mcp      # 118 checks (117 with no network), restore included: mcp/README.md
npm run test:series   # 67 checks on the episodes document and its migration
npm run test:store    # 62 checks on the browser storage registry
npm run test:backup   # 56 checks on backup files and restore
npm run test:gate     # 64 checks — mcp/README.md:58
npm run test:map      # 56 checks on the series map rules
npm run test:scaffold # 14 checks on the offline scaffold (Node 22.7 or newer)
npm run test:eval     # 132 checks, eval-scorer self-test
npm run test:pack     # 63 checks on the Export for Sherpa pack builder
npm run build         # must exit 0
```

All green is the bar for the co-writer arc. `test:eval` is the honest gate for the
eval itself (`capture.mjs --dry-run` only checks plumbing).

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

**What the rules check** (`styles/StorylineAudio/`, switched on only for `episodes/*.md` and `drafts/*.md` by `.vale.ini`;
the rules are prose rules, so they are deliberately not applied to `docs/` or to any other `.md` file):

| Rule | Level | Flags |
|---|---|---|
| `RecapOpening` | error | a paragraph that opens like a recap ("Previously", "Last time", "It had been", ...) |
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
(`next`, `react`, `react-dom` and the two fontsource packages are all there). `package.json`
asks for Node 20 or newer (`engines`).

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
