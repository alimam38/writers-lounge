# Writer's Lounge: handoff

Updated 29 December 2026, from `main` at 0168955 (PRs #28 to #33 merged: the other assistants' connector setup, the ledger reconnect record and map pace card, the version check on `post_review`, the gates, server headers, browser harness and review handoffs, the editor safety fixes, and the save-time warnings on the contest page with publish progress over the link) plus branch `feat/connector-scale` (not merged: the connector at scale, open item 16). It says where the project stands, how to run it, where things live and what is open. If this and the code disagree, the code wins; fix this file.

## What the product is today

**Storyline**, a studio for writing serialized audio fiction. It is a static website (Next.js 15, exported to plain pages in `out/`), so it needs no server or database. Your writing is kept in the browser you use. Sign-in is pretend.

| Page | What it does |
|---|---|
| Home | Story-idea box, 57-day writing-contest cards, audio-drama rows, an invite panel |
| Create and Chat | Takes your idea, asks five questions (main character, cast, world, tone, themes), builds a storyboard |
| Dashboard | **Replace storyboard** (owner decision E3; shown once there is a storyboard): starts a new storyboard through the chat, which keeps the old one as the previous storyboard; the episodes, story bible, STATE ledger and contest brief stay, and the line under the action says so. There is no series library. Storyboard and series cards: **Series map** (every episode, words, status, and the Contest brief card with its pace above the map), **Contest brief** (the saved brief, words to go, the rate for joining today and on the last join day, ahead, on pace or behind), **Backup** (download and restore), **Export for Sherpa** (a Markdown story pack) |
| Contest brief | `/create/contest/`: fill in a contest's rules, dates and word target by hand; saved only when it has no problems (`storyline-contest`); a saved brief with something to check says "Saved with warnings" and lists the advice |
| Episode editor | `/create/episode/?n=2` opens Episode 2. Write or draft, storyboard tab, **STATE** tab (character and power state, open threads), feedback review and the publish gate, voice picker, vertical-cut (9:16) plan, notes, settings. Publish shows Published and the voice step only when the browser kept the status; a refused save says so and changes nothing. Back, Previous, Next and the episode menu save unsaved text first and stay on the page when they can't (as New episode does). Fix finds spans with curly quotes, accents or a closing period, and says "isn't in the draft" when the span is gone. Plan: `docs/plans/2026-12-29-editor-safety/plan.md` |
| Where the copy buttons are | Chat: **Copy reply** under each reply. Episode editor: **Copy episode text** (menu), Copy idea, Copy outline, Copy reply, the assistant dialog's copy buttons, and **Copy shot list** in the vertical cut. All use one copy path (`app/clipboard.js`): the clipboard, then the older copy command, then a dialog (`app/copy-dialog.jsx`) with the text selected for Ctrl+C or Cmd+C. Plan: `docs/plans/2026-12-13-clipboard-copy/plan.md` |

- **Many episodes per series** live in one browser document (`storyline-series`). The map adds, orders and removes them; any episode can be moved, Episode 1 included.
- **The connector** (`mcp/storyline-mcp.mjs`, guide `mcp/README.md`) lets Claude read and edit your story with the editor in step. It has 15 actions: read the series, list the episodes, choose the current one, update the storyboard, rename an episode, write or append, replace one passage, run the feedback review, check continuity against the story bible, post a co-writer review, plan the vertical cut, revise the plan, read the contest brief (never its prizes), list restore points, and restore (only when you ask, after a dry run and your typed RESTORE). `get_series` also returns `packet` for the episode being read and the series `ledger`. Restore brings the ledger back only when the part `ledger` is named (decision record 0005), leaving out rows that name episodes the restore removes or that pass the row caps. The studio's link also sends the Contest Brief as `contest` and the publish progress as `publishProgress` (published words as of each Publish, published episodes, the first publish day; decision record 0004, updated 2026-12-29); no action writes either and restore leaves both. It holds every episode (`series.json` migrated once, keeping `series.pre-migration-<time>.json`; words an older connector left outside the episodes are recovered into an episode of their own, keeping `series.pre-recovery-<time>.json`), and with more than one episode its write actions need the episode named. A co-writer review must name the version it read (`base_version`): a post at any other version is refused with nothing stored ("The series changed since you read it (version 1 to 2). The current text is included; read it, then post with base_version 2."), so the stamp is the text at the version the co-writer names; a client that echoes the version without reading cannot be caught by any connector (plan `docs/plans/2026-12-29-post-review-version-check/plan.md`). It runs on this computer only (127.0.0.1, port 4723).
- **Other assistants** (four: Gemini CLI, Kimi Code CLI, Grok Build, Codex CLI) connect per `mcp/README.md`, "Other assistants"; ready-to-copy config is in `docs/operations/clients/`. Documented, not yet rehearsed. State on 2026-12-16: every config file holds both servers (Craft Anything and Storyline). Codex CLI is installed and `codex mcp list` shows both; the Gemini, Grok and Kimi command-line tools are not installed yet (their config folders come from desktop apps), so those entries wait for an install. The connector answers a tool list (15 actions) when started with the configured command.
- **The rule of truth** (`docs/decisions/0001-rule-of-truth-for-series-data.md`): with the assistant link off, the browser is the record; with it on, the connector's file is the record for what it syncs and version numbers decide. A differing episode text or title is copied into Notes, never lost.
- **Backups and recovery:** the dashboard Backup, and the connector's `series.bak`, daily snapshots and 20-version history in `%USERPROFILE%\.storyline\` (on branch `feat/connector-scale`: the history kept as changes, so a 100,000-word series stays about 1.8 MB, and a lock so several Claude windows can save one series). Every loss case, with the exact sentences to type to Claude, is in `docs/operations/recovery.md`.
- The co-writer link syncs **every episode by id**: the open episode as you type, a closed one changed in another tab at the next check (Phase 2, `docs/plans/2026-12-07-multi-episode-phase2/plan.md`).

## How to run it

Run from the project root in a terminal. Node.js 22.13 or newer (`node --version`; `package.json` `engines`, PR #31). The connector alone runs on Node 20.

| Command | What it does |
|---|---|
| `npm install` | Fetches the building blocks (once, or after copying the folder) |
| `npm run build` | Builds the site into `out/` |
| `npm run serve` | Shows `out/` at http://127.0.0.1:3000/ (build first). `Open Studio.cmd` does build, serve and open |
| `npm start` | Same server; on a host that sets PORT it binds that port (used by hosting) |
| `npm run mcp` | Starts the connector by hand (Claude normally starts it) |
| `npm run lint:prose` | Vale prose rules over `episodes/` and `drafts/` (or the `.md` files you name); needs Vale installed, else says so and exits 0 |
| `npm run lint:js` | Code lint: no undefined names, no unused variables (`eslint.config.mjs`); blocking in CI (PR #31) |
| `test:mcp` | Connector, episodes, restore, the ledger, the contest brief and the publish progress, and on branch `feat/connector-scale` two processes on one series: 216 checks on Windows (215 with no non-loopback network address, one SKIP; one more SKIP where the account can create files in a denied folder; elsewhere three Windows-only checks are one SKIP) |
| `test:history` | On branch `feat/connector-scale`: the history as changes (`mcp/history.mjs`): 23 |
| `test:gate` | Publish-gate rules, the Fix on a span and the publish outcome: 93 |
| `test:map` | Series map rules: 58 |
| `test:scaffold` | Offline scaffold: 14 (needs Node 22.7 or newer) |
| `test:eval` | Eval scorer: 158 |
| `test:style` | Audio style gate with a fake Vale and Python runner: 23 |
| `test:pack` | Export for Sherpa pack builder: 63 |
| `test:packet` | Episode packet and ledger, including the link's ledger rules, the row caps, the two-tab take, the take after a ledger restore, the reconnect record and the publish progress check: 61 |
| `test:store` | Browser storage registry, the episodes saves and Notes: XXXSTORE |
| `test:backup` | Backup files and restore diff: 60 |
| `test:series` | Episodes document, its migration, the link merge (the contest brief's and the publish progress's link rules too) the publish-time count and the two-tab merge: XXXSERIES |
| `test:contest` | Contest Brief record, validator, summary and the co-writer's fields: 68 |
| `test:schedule` | 100K scheduler and pace status: 58 |
| `test:briefcard` | Contest brief card on the dashboard and the series map, the contest page's form text, save-time warnings and the publish progress: 81 |
| `test:clipboard` | Copy path (`copyText`): clipboard, old copy command, manual fallback, focus return: 14 |
| `test:prompts` | Prompt files: brief variables fill, `{{prizes}}` and unknown variables refused: 31 |
| `test:serve` | Static server rules: cache and security headers, the directory redirect, the path check, the main-module check: 68 (PR #31) |
| `test:harness` | Browser smoke: the server's headers, then headless Chrome on the home page, dashboard, contest page and editor with a throwaway connector: 29; needs `npm run build` first; SKIP without a browser on your computer, a failure on CI (PR #31) |

Run the tests as `npm run test:<name>`. Every `test:*` script in `package.json` is a gate (today nineteen on branch `feat/connector-scale`, eighteen on `main`); the counts above are from the 2026-12-29 run on branch `feat/connector-scale` rebased onto `main` at 0168955 (nineteen suites, 1,315 checks; `main` at 0168955 has eighteen suites, 1,276 checks, as its HANDOFF recorded). Full process sheet: `docs/operations/running.md`. Plan: `docs/plans/2026-12-14-ledger-reconnect-and-map-pace/plan.md`.

On GitHub: the `Checks` workflow (`.github/workflows/checks.yml`, merged in PR #24) runs `npm ci`, every `test:*` script, `npm run build`, an advisory docs-lint and the em dash diff check on every PR, on Node 22. Since PR #31 it also runs `npm run lint:js`, builds before the tests, installs Chromium for `test:harness`, and docs-lint blocks. It does not replace quoting your own gate output in the PR (`CONTRIBUTING.md`, rule 5).

## Where things live

`app/` source, `out/` the built site, `mcp/` the connector, `scripts/` the server and `lint-prose.mjs`, `public/` artwork, `docs/` the wiki. Docs map (start at `docs/index.md`; the wiki rules are in `docs/CLAUDE.md`):

- `operations/`: `running.md` (run, test, hosting, Vale) and `recovery.md` (the owner's runbook)
- `decisions/`: numbered decision records (0001 to 0005, and 0008 on branch `feat/connector-scale`; 0006 and 0007 are being written on another branch); `plans/`: one folder per piece of work, with its decisions and files
- `concepts/` and `reference/`: the serialized-audio rules (episode architecture, cliffhanger ledger, style rules); `raw/` source material; `log.md` the work log
- `a6-route-a-design.md`, `co-writer-governance.md`, `co-writer-eval.md`, `site-comparison.md`: earlier design notes
- Other copies of this project (in Dropbox, `Projects`) are not the project; this folder is.

## GitHub flow

`origin` is https://github.com/alimam38/writers-lounge.git. `main` changes only through a pull request (PR): make a branch, commit, push, open the PR, have it checked (tests, build, an independent review), then merge with a merge commit. Pushing does not deploy anything. Commits and merges happen when the owner asks. PRs 1 to 29 are merged (#19 closed, superseded by #21):

1. #1 (12 Nov): the studio, the co-writer layer, governance rules and the eval harness
2. #2 (14 Nov): eval model-capture tool and the docs wiki
3. #3 (20 Nov): the series map and the draft-request flow
4. #4 (21 Nov): hosting on GoDaddy Node.js Hosting (`npm start`, PORT)
5. #5 (30 Nov): Export for Sherpa
6. #6 (2 Dec): the data layer: one storage registry, backups, hardened connector
7. #7 (2 Dec): restore through the connector, decision record 0001, recovery runbook
8. #8 (7 Dec): many episodes per series, Phase 1 (browser side)
9. #9 (7 Dec): the owner's serialized-audio docs
10. #10 (7 Dec): two home-page tweaks from the Dropbox copy
11. #11 (7 Dec): docs and housekeeping
12. #12 (7 Dec): multi-episode Phase 2 (the connector holds many episodes, the link syncs every episode by id, restore parts per episode, schema 2 backups as restore sources)
13. #13 (7 Dec): handoff, engineering brief, CONTRIBUTING.md
14. #14 (13 Dec): countable publish-gate floor, episode packet, STATE ledger (the `ledger` field, decision record 0002)
15. #15 (13 Dec): the owner's audio style-gate work committed with tests (`test:style`); not wired into the publish gate
16. #16 (13 Dec): Contest Brief record and 100K scheduler as pure modules (`test:contest`, `test:schedule`); no UI yet
17. #17 (13 Dec): docs refresh after PRs 14 to 16
18. #18 (13 Dec): wiki lint at zero, lint script fix, six pages with frontmatter, 0001 amendment, recovery paths
19. #19: closed when its base branch was deleted; replaced by #21
20. #20 (13 Dec): ledger row cap, decision record 0003
21. #21 (13 Dec): Contest Brief card, contest page, `storyline-contest` key
22. #22 (14 Dec): docs refresh after PRs 18 to 21
23. #23 (14 Dec): docs-lint skips `_superseded` folders at any depth and reports duplicate page stems
24. #24 (14 Dec): the Checks workflow and the pull request template
25. #25 (14 Dec): the shared clipboard copy path and its fallback dialog
26. #26 (14 Dec): the ledger as a named restore part (decision record 0005)
27. #27 (14 Dec): the Contest Brief through the connector (decision record 0004)
28. #28 (29 Dec, opened 16 Dec): connector guide for Gemini CLI, Kimi Code CLI, Grok Build and Codex CLI, with ready-to-copy config files
29. #29 (29 Dec): the STATE ledger's link record survives a reconnect; the Contest brief card on the series map

## Deliberately out

- No model calls and no API keys in the browser (a static site cannot keep a key secret). The model only acts through the local connector.
- No hosted connector: the link stays on your computer, and refuses other websites and other computers. Hosted visitors get the studio and their own browser-saved work, not live drafting.
- No Sherpa import: the pack is carried over by hand, and Sherpa does not import episodes (its Arc tab stays empty).
- The studio does not write prose itself; "Scaffold from outline" is a labelled demo frame.

## Open items and risks

1. **Phase 2 limits** (merged in #12; plan and known limits: `docs/plans/2026-12-07-multi-episode-phase2/plan.md`). Fixed on branch `fix/two-tab-document-merge` (not merged; plan `docs/plans/2026-12-29-two-tab-merge/plan.md`): Notes are no longer overwritten by the last tab (they merge by appending, and each tab takes in the other's), and a same-field save in two tabs keeps the other tab's text or title in Notes (decision record 0006); the migrated episode's id is now a fingerprint of the file, so it is the same on every read when the pre-migration copy can't be written (0001, note of 2026-12-29). Still open: two linked tabs share one link record (`storyline-link-sync`); two saves landing in the same moment can still miss each other, since the browser offers no lock (0006, Consequences).
2. **The PR #9 assessment items** (episode length, what the gate and eval really check, cliffhanger and paywall rules as house rules): fixed and merged in PR #11. Nothing open.
3. **Vale prose rules** (`.vale.ini`, `styles/StorylineAudio/`, merged in PR #11): an editorial lint for `episodes/` and `drafts/`, not part of the browser publish gate. Vale 3.30.0 is installed. `RecapOpening.yml` mirrors the `RECAP` list in `app/lib/serial.mjs`; change both together.
4. **Contest pipeline** (brief schema, scheduler, pace card; roadmap `C:\Users\alima\tasks\writers-lounge-studio\ecosystem\contest-to-100k-plan.md`, outside this repo): step 1 modules merged in PR #16 (`app/lib/contest.mjs`, `app/lib/schedule.mjs`, `npm run test:contest`, `npm run test:schedule`; page `docs/concepts/contest-brief.md`); the Brief card, the `/create/contest/` page and the `storyline-contest` key are merged in PR #21 (`app/lib/brief-card.mjs`, `npm run test:briefcard`; plan `docs/plans/2026-12-13-contest-brief-card/plan.md`). Step 2 is merged in PR #27: the brief crosses the link as `contest`, the read-only tool `get_contest_brief` (no prizes), `prompts/premise.md` with `fillPrompt` (`npm run test:prompts`) and the three-premise rule in the connector's instructions (plan `docs/plans/2026-12-13-contest-brief-connector/plan.md`, decision record 0004). The connector holds no publish status, so the tool returns no published counts and plans from a standing start with a fixed note (owner's decision; sending progress over the link is roadmap row 9). The pace card is on the series map too (commit 924072c, PR #29, plan `docs/plans/2026-12-14-ledger-reconnect-and-map-pace/plan.md`). On branch `feat/save-warnings-and-publish-progress` (not merged): valid saves warn about passed dates, stale rules, empty rubrics and demanding pace without blocking the save (plan `docs/plans/2026-12-14-contest-brief-save-warnings/plan.md`; the first version of that plan said built while the page never called the rule), and roadmap row 9 is done: the link sends `publishProgress`, the connector checks it (`cleanPublishProgress`), keeps the content hash of a series without it, and `get_contest_brief` plans from it; an episode's published words are the words it had at Publish (`status.publishedWords`, owner decision E2) for the card, the dashboard, the map and the progress (plan `docs/plans/2026-12-29-publish-progress/plan.md`, rehearsals beside it). The connector still holds no episode status, so progress is only as current as the last linked editor. Next: roadmap step 3, save-time warnings in `write_episode`.
5. **GoDaddy deploy is pending** on the owner's side (Connect GitHub, Import and Deploy; steps in `docs/operations/running.md`). Updates are manual (Pull from GitHub, then Publish Now).
6. **npm audit** reports 3 issues (1 moderate, 2 high): PostCSS needs Next.js 16 (breaking); sharp 0.34.5 has a fix in 0.35.6. Both affect the build, not the pages in `out/`. Not applied: re-measured on 29 December, `npm audit fix --dry-run` also moves `next` from 15.5.29 to 15.5.31 (and `@next/env`, `@next/swc-win32-x64-msvc`), so it is not a sharp-only change. sharp is an optional dependency of `next` used for image optimisation, which this build turns off (`next.config.mjs`, `images.unoptimized`). An `overrides` entry for sharp alone is possible; owner's call.
7. Not built: an episode map for 30 to 74 episodes, a "store card" preview, sending the vertical cut to a video editor.
8. **The owner's style-gate work** (`app/lib/eval/style-gate.mjs`, `scripts/stylometric_distance.py`, `styles/gold/`, the two owner handoff pages): committed in PR #15; gate wiring still the owner's decision. The `_superseded/` folders stay the owner's local copies and are not committed.
9. **Live `~/.storyline` cleanup staged**, apply with port 4723 free (see task folder `gate-ledger/live-cleanup.md`).
10. **Ledger: the row cap is merged (PR #20, decision record 0003); the restore part is merged (PR #26, decision record 0005).** The cap (decision record 0003, `docs/decisions/0003-ledger-row-cap.md`): 6 state rows and 3 threads per episode, 400 and 200 for the series; the connector refuses a ledger over it (400) and the browser holds the extra rows; a held row survives a second tab taking the connector's ledger, and a row cannot be moved onto a full episode (review fixes, 2026-12-13). Restore brings the ledger back only when the part `ledger` is named (decision record 0005, `docs/plans/2026-12-13-ledger-restore-part/plan.md`); a restore of `episodes` alone still leaves rows naming removed episodes, which the browser holds. Every source has a ledger part, empty when it has no ledger (no key, null or empty), so an undo works on every series, including one that never had a ledger (the connector adds the key only when a write sets one, so such a series is keyless in every copy); the undo sentence names the parts a restore named; half-typed cards in a browser backup are left out and counted ("1 state row is unfinished and is left out.") instead of refusing the part (owner's decisions, 2026-12-13, decision record 0005). The reconnect follow-up is done (commit 924072c, PR #29, browser rehearsal in the plan): the STATE ledger record (`ledgerJ`) now survives an open-episode-missing reconnect, so a removed row is sent again rather than adopted back (plan `docs/plans/2026-12-14-ledger-reconnect-and-map-pace/plan.md`).
11. **CI workflow and PR template are merged (PR #24).** Every PR runs every `test:*` script, the build and an advisory docs-lint; PR #31 made docs-lint blocking and added `lint:js` and the browser harness (item 15).
12. **Dropbox copy to delete.**
13. **Editor safety follow-ups** (branch `fix/editor-safety`, plan `docs/plans/2026-12-29-editor-safety/plan.md`, Known limits and Open for the owner): whether "Replace storyboard" should show with no storyboard (it is hidden then); the `/create/` page title and the chat's "Start a new series from this idea?" confirm still say new series; Clear episode still shows Draft before its save is known; the browser's own Back button and closing the tab are not guarded (the `pagehide` save only); the name check's tokenizer is still ASCII, and spans are not Unicode-normalised.
14. **Docs drift:** merging makes pages that cite `package.json` or `CLAUDE.md` stale; re-verify after each merge (`PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .`).
15. **Hygiene and gates (PR #31, merged as 09b59f2).** Measured on 29 December on Windows, Node 24.22.1: eighteen suites, 1,184 checks (the sixteen at 1,087, `test:mcp` 192, plus `test:serve` 68 and `test:harness` 29), `npm run lint:js` exit 0, `npm run build` exit 0, docs-lint 0 problems and 0 stale. What it adds: a root `README.md`; the package renamed `writers-lounge-storyline` with `engines` `>=22.13` and an `overrides` pin of `sharp` to `^0.35.6` (the lockfile moved sharp and its `@img` packages only; `next` stays 15.5.29); ESLint (`lint:js`, two rules) and the five dead-code fixes it found; `scripts/serve-core.mjs` (cache and security headers, no protocol-relative redirect); `scripts/harness.mjs` and `scripts/harness.smoke.mjs` (`playwright-core`); CI changes in item 11; the December review handoffs in `docs/handoffs/` (ChatGPT, Claude, Gemini, Grok, Kimi and an unnamed baseline) and the owner's plan `docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md`. Plan: `docs/plans/2026-12-29-hygiene-and-gates/plan.md`.
16. **The connector at scale is built on branch `feat/connector-scale` (code e8ac0e2, review fixes 1291bad, second review fixes 256acaa, and after the rebase onto `main` at 0168955 4ca4396 and cc16c1e; before the rebase 27d257b, 8896bbd and 668f238), not pushed or merged** (decision record 0008, `docs/decisions/0008-history-as-changes.md`; plan and rehearsal `docs/plans/2026-12-29-connector-scale/`). The history keeps its newest entry whole and the older ones as changes: a 60-episode, 100,000-word series with a full ledger and 20 entries measured 1,882,943 bytes instead of 19,816,111, so the 20 MB restore limit stays. An existing file is rewritten once at its first save, after a byte-for-byte copy `series.pre-history-<time>.json`. Every save holds `series.lock` (stale after 10 s); a connector waiting more than 5 s answers 503 "Another assistant is saving; try again." or a plain tool error. Polls read the file only when it changed; a PUT over 2 MB gets its 413 on a kept connection. An adversarial review by a separate agent found five defects in 27d257b, fixed in 8896bbd; a second review of d25c179 (CONDITIONAL) found six more, fixed in 668f238: a save refused while another program has `series.json` open is retried for about 1.5 s and then answers 503 "Another program is reading the story; try again." instead of 500; older history entries are stored with no top-level version, so an older connector lists only the newest entry and can no longer clear the ledger by restoring from one; the poll key is in nanoseconds; a test for the rewrite's exactness check; leftover `.stale` and `.probe` lock files are listed in the runbook and removed at start (plan, "Independent review"). The browser rehearsal is in the rehearsal record, part 4. Open for the owner: a review by a person or the engineering team (rule 11), and quitting Claude windows opened before the update once it is merged (an older connector does not take the lock, and sees only the newest history entry). The editor's waiting label says "ASSISTANT NOT RUNNING" when the connector is only busy; a studio change, not made here. `AGENTS.md` gives the measured `test:mcp` count; `CLAUDE.md` still says an older one: it is the agents' own instruction file, which an agent does not edit on another agent's request, so that line is left for the owner.

For a new developer: start with `README.md` and `CONTRIBUTING.md`, then `docs/handoffs/2026-12-07-update-handoff.md` (what PRs 11 and 12 changed) and `docs/engineering-brief-2026-12-07.md` (architecture, risks, ranked recommendations; its 13 December update section is the current state).
