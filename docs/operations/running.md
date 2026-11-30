---
title: Running Storyline
type: operation
created: 2026-11-13
updated: 2026-11-27
sources:
  - code: package.json
  - code: scripts/serve.mjs
  - code: mcp/storyline-mcp.mjs
  - code: mcp/README.md
  - code: .claude/launch.json
  - code: next.config.mjs
  - code: app/lib/eval/capture.mjs
  - code: app/lib/sherpa-pack.mjs
  - code: app/lib/sherpa-pack.test.mjs
  - code: app/sherpa-export.jsx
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

- **Node.js 18 or newer** (`node --version`). `mcp/README.md:7`.
- Install dependencies once, from the repo root: `npm install` (a `package-lock.json` is
  checked in).
- The npm scripts, verbatim from `package.json:6-11`. There is no `dev` or `lint` script;
  `start` exists for hosting (see "Putting the studio online" below):

  | Script | Command | What it does |
  |---|---|---|
  | `build` | `next build` | Builds the studio as a static export into `out/`. |
  | `serve` | `node scripts/serve.mjs` | Serves `out/` at `http://127.0.0.1:3000/` (tries 3001, 3002 if busy). |
  | `start` | `node scripts/serve.mjs` | Same as serve, but when the host sets PORT it binds 0.0.0.0 on that port and never opens a browser; this is what hosting runs. |
  | `mcp` | `node mcp/storyline-mcp.mjs` | Runs the connector standalone. |
  | `test:mcp` | `node mcp/test.mjs` | Connector + honesty-rule checks. |
  | `test:gate` | `node app/lib/gate.test.mjs` | Publish-gate pure-logic checks. |
  | `test:eval` | `node app/lib/eval/eval.test.mjs` | Eval-scorer self-test. |
  | `test:pack` | `node app/lib/sherpa-pack.test.mjs` | Export for Sherpa pack builder checks. |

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

## 2. The MCP connector

One file, no dependencies: `mcp/storyline-mcp.mjs`. A normal launch starts **two things at
once** (`mcp/storyline-mcp.mjs:606-610`): MCP over stdio *and* the studio's editor link on
`127.0.0.1:4723`.

- **MCP over stdio** — how an attached Claude (Claude Code or Desktop) calls the ten
  tools (`get_series`, `update_storyboard`, `set_episode_title`, `write_episode`,
  `replace_passage`, `review_episode`, `check_continuity`, `post_review`,
  `plan_vertical_cut`, `set_plan`).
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

**Series data** lives at `%USERPROFILE%\.storyline\series.json`, keeping the last 20
versions (`mcp/storyline-mcp.mjs:28-29`, `mcp/README.md:52`). Override with env vars:
`STORYLINE_DATA` (data dir), `STORYLINE_PORT` (link port — the editor expects 4723),
`STORYLINE_NO_LINK=1` (start stdio only, no `:4723` link).

Two series-file fields carry drafting work between the studio and the co-writer, both
served by `get_series` and the editor link:

| Field | Written by | Cleared by |
|---|---|---|
| `plan` | the studio when the writer chooses an outline (editor link PUT), or the co-writer with `set_plan` (needs `expected_version`) | the studio sending `null` |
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
npm run test:mcp      # 83 checks (82 with no network) — mcp/README.md:56
npm run test:gate     # 64 checks — mcp/README.md:58
npm run test:map      # series-map self-test
npm run test:scaffold # 14 checks on the offline scaffold (Node 22.7 or newer)
npm run test:eval     # eval-scorer self-test
npm run test:pack     # Export for Sherpa pack builder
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
cliffhanger plan, then "Episode 1 full text" and any later episode that has text. The file is named `<title-slug>-sherpa-pack.md`.

| Pack section | Read from the studio |
|---|---|
| Title | the series title: the chosen plan's idea title, else the storyboard idea's first words (`storyline-plan`, `storyline-storyboard`); Episode 1's own title (`storyline-episode-1-title`) is added only as an "Episode title:" line |
| Logline | the first sentences of the storyboard idea (the studio keeps no logline), else the plan's setup |
| Genre | the studio's genre tags (`tagsFrom` in `app/story.js`) read from the idea, cast and world only, and flagged as inferred |
| Themes, World and setting | `answers.themes`, `answers.world` |
| Tone and style | `answers.tone`, plus point of view and tense: stated in the tone text, else read from the episode text (dialogue ignored) and flagged |
| Synopsis | 150 to 250 words of prose assembled from your storyboard and plan: the idea, the plan's setup, stakes and scene beats, with the cliffhanger as the last sentence (cut to the first 250 words, with a warning, if it overflows) |
| Characters | the story bible (`storyline-bible`), one line each with a role taken from the storyboard cast; cast members the bible lacks are added |
| Series arc and cliffhanger plan | the plan as a list (premise, stakes, cliffhanger, length, scenes) and any planned later episodes (`storyline-episodes`) |
| Episode 1 full text | `storyline-episode-1`, word for word |

**Limits Sherpa enforces** (read from its code and a real upload on 26 Nov 2026; those notes live outside this repo, so treat the
numbers as (unverified) until re-checked): at most 3 files, 5 MB each, types .txt .doc .docx .tex .pdf .md .rtf (and images);
no epub. A title over 25 characters is shortened in the pack and the panel warns with the short form. A pack over 5 MB is
refused with a warning (shorten the episode text; the panel does not split packs).

**Warnings the panel can show:** title over 25 characters; a missing section (logline, genre, themes, tone, synopsis,
characters, world, arc); point of view and tense inferred or unknown; a synopsis under 150 words or topped up from the opening of
Episode 1; a synopsis cut to 250 words; genre inferred; the saved story could not be read; no episode text; pack over 5 MB.

**The steps, once the file is downloaded:**

1. In Sherpa, choose **New series**, then **Upload your story**.
2. Add the .md file (it shows as a chip labelled MD, with no file name).
3. Press **Let's start**. About 7 seconds later the chat opens, and about a minute after that Sherpa has built its Story guide and Characters.
4. Move on to Episode 1 in Sherpa's editor and paste your episodes there, 1,500 to 1,800 words each, three drafts at a time, in order.

> ⚠️ **The Arc tab stays empty.** Sherpa uses the pack as context for its chat; it does not import episodes. Its Arc fills only
> from episodes written in its own editor. Do not expect the exported Episode 1 to count as written there.

> ⚠️ **Sherpa ignores bullet lists of beats.** That is why the pack folds the arc and the cliffhanger into the synopsis as prose and
> keeps the list only as a second copy. Keep it that way when changing the builder.

> ⚠️ **The studio's saved series holds one written episode.** Episodes 2 and up exist only as a plan (title and beat), so the pack
> carries Episode 1's text and lists the rest in the arc section. Later episodes with text are included if the studio ever stores them.

Check it with `npm run test:pack` (heading order, title rule, synopsis length, folded cliffhanger, warnings, size guard, file name,
characters and a round trip of a sample shaped like the saved series).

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
