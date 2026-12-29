# Writer's Lounge: handoff

Updated 29 December 2026, from `main` at a399ffa (PRs #1 to #35 merged; #35 is the two-tab document merge). It says where the project stands, how to run it, where things live and what is open. If this and the code disagree, the code wins; fix this file.

## What the product is today

**Storyline**, a studio for writing serialized audio fiction. It is a static website (Next.js 15, exported to plain pages in `out/`), so it needs no server or database. Your writing is kept in the browser you use. Sign-in is pretend.

| Page | What it does |
|---|---|
| Home | Story-idea box, 57-day writing-contest cards, audio-drama rows, an invite panel |
| Create and Chat | Takes your idea, asks five questions (main character, cast, world, tone, themes), builds a storyboard |
| Dashboard | **Replace storyboard** (owner decision E3; shown once there is a storyboard): starts a new storyboard through the chat, which keeps the old one as the previous storyboard; the episodes, story bible, STATE ledger and contest brief stay, and the line under the action says so. There is no series library. Storyboard and series cards: **Series map** (every episode, words, status, and the Contest brief card with its pace above the map), **Contest brief** (the saved brief, words to go, the rate for joining today and on the last join day, ahead, on pace or behind), **Backup** (download and restore), **Export for Sherpa** (a Markdown story pack) |
| Contest brief | `/create/contest/`: fill in a contest's rules, dates and word target by hand; saved only when it has no problems (`storyline-contest`); a saved brief with something to check says "Saved with warnings" and lists the advice |
| Episode editor | `/create/episode/?n=2` opens Episode 2. Write or draft, storyboard tab, **STATE** tab (character and power state, open threads: at most 6 state rows and 3 threads per episode, 400 and 200 for the series; an extra row is kept in this browser, dashed, not sent), feedback review and the publish gate, voice picker, vertical-cut (9:16) plan, notes, settings. Publish shows Published and the voice step only when the browser kept the status; a refused save says so and changes nothing. Back, Previous, Next and the episode menu save unsaved text first and stay on the page when they can't (as New episode does). Fix finds spans with curly quotes, accents or a closing period, and says "isn't in the draft" when the span is gone. Plan: `docs/plans/2026-12-29-editor-safety/plan.md` |
| Where the copy buttons are | Chat: **Copy reply** under each reply. Episode editor: **Copy episode text** (menu), Copy idea, Copy outline, Copy reply, the assistant dialog's copy buttons, and **Copy shot list** in the vertical cut. All use one copy path (`app/clipboard.js`): the clipboard, then the older copy command, then a dialog (`app/copy-dialog.jsx`) with the text selected for Ctrl+C or Cmd+C. Plan: `docs/plans/2026-12-13-clipboard-copy/plan.md` |

- **Many episodes per series** live in one browser document (`storyline-series`). The map adds, orders and removes them; any episode can be moved, Episode 1 included.
- **The connector** (`mcp/storyline-mcp.mjs`, guide `mcp/README.md`) lets Claude read and edit your story with the editor in step. It has 15 actions: read the series, list the episodes, choose the current one, update the storyboard, rename an episode, write or append, replace one passage, run the feedback review, check continuity against the story bible, post a co-writer review, plan the vertical cut, revise the plan, read the contest brief (never its prizes), list restore points, and restore (only when you ask, after a dry run and your typed RESTORE). `get_series` also returns `packet` for the episode being read and the series `ledger`. Restore brings the ledger back only when the part `ledger` is named (decision record 0005), leaving out rows that name episodes the restore removes or that pass the row caps. The studio's link also sends the Contest Brief as `contest` and the publish progress as `publishProgress` (published words as of each Publish, published episodes, the first publish day; decision record 0004, updated 2026-12-29); no action writes either and restore leaves both. It holds every episode (`series.json` migrated once, keeping `series.pre-migration-<time>.json`, and the migrated episode's id is a fingerprint of the file, so it is the same on every read; words an older connector left outside the episodes are recovered into an episode of their own, keeping `series.pre-recovery-<time>.json`), and with more than one episode its write actions need the episode named. A co-writer review must name the version it read (`base_version`): a post at any other version is refused with nothing stored ("The series changed since you read it (version 1 to 2). The current text is included; read it, then post with base_version 2."), so the stamp is the text at the version the co-writer names; a client that echoes the version without reading cannot be caught by any connector (plan `docs/plans/2026-12-29-post-review-version-check/plan.md`). It runs on this computer only (127.0.0.1, port 4723).
- **Other assistants** (four: Gemini CLI, Kimi Code CLI, Grok Build, Codex CLI) connect per `mcp/README.md`, "Other assistants"; ready-to-copy config is in `docs/operations/clients/`. Documented, not yet rehearsed. State on 2026-12-16: every config file holds both servers (Craft Anything and Storyline). Codex CLI is installed and `codex mcp list` shows both; the Gemini, Grok and Kimi command-line tools are not installed yet (their config folders come from desktop apps), so those entries wait for an install. The connector answers a tool list (15 actions) when started with the configured command.
- **The rule of truth** (`docs/decisions/0001-rule-of-truth-for-series-data.md`): with the assistant link off, the browser is the record; with it on, the connector's file is the record for what it syncs and version numbers decide. A differing episode text or title is copied into Notes, never lost. Two tabs of one browser save by episode and field: the last save wins and the other tab's text or title is copied into Notes first; Notes merge by appending (`docs/decisions/0006-two-tab-document-merge.md`).
- **Backups and recovery:** the dashboard Backup, and the connector's `series.bak`, daily snapshots and 20-version history in `%USERPROFILE%\.storyline\` (PR #34: the history is kept as changes, so a 100,000-word series stays about 1.8 MB, and a lock lets several Claude windows save one series). Every loss case, with the exact sentences to type to Claude, is in `docs/operations/recovery.md`.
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
| `test:mcp` | Connector, episodes, restore, the ledger, the contest brief and the publish progress, and two processes on one series: 218 checks on Windows (217 with no non-loopback network address, one SKIP; two more SKIPs where the account can create files in a denied folder, not measured here; elsewhere the three Windows-only checks are one SKIP, 215 and 214) |
| `test:history` | The history as changes (`mcp/history.mjs`, PR #34): 23 |
| `test:gate` | Publish-gate rules, the Fix on a span and the publish outcome: 93 |
| `test:map` | Series map rules: 58 |
| `test:scaffold` | Offline scaffold: 14 (needs Node 22.7 or newer) |
| `test:eval` | Eval scorer: 158 |
| `test:style` | Audio style gate with a fake Vale and Python runner: 23 |
| `test:pack` | Export for Sherpa pack builder: 63 |
| `test:packet` | Episode packet and ledger, including the link's ledger rules, the row caps, the two-tab take, the take after a ledger restore, the reconnect record and the publish progress check: 61 |
| `test:store` | Browser storage registry, the episodes saves and Notes: 78 |
| `test:backup` | Backup files and restore diff: 60 |
| `test:series` | Episodes document, its migration, the link merge (the contest brief's and the publish progress's link rules too) the publish-time count and the two-tab merge: 151 |
| `test:contest` | Contest Brief record, validator, summary and the co-writer's fields: 68 |
| `test:schedule` | 100K scheduler and pace status: 58 |
| `test:briefcard` | Contest brief card on the dashboard and the series map, the contest page's form text, save-time warnings and the publish progress: 81 |
| `test:clipboard` | Copy path (`copyText`): clipboard, old copy command, manual fallback, focus return: 14 |
| `test:prompts` | Prompt files: brief variables fill, `{{prizes}}` and unknown variables refused: 31 |
| `test:serve` | Static server rules: cache and security headers, the directory redirect, the path check, the main-module check: 68 (PR #31) |
| `test:harness` | Browser smoke: the server's headers, then headless Chrome on the home page, dashboard, contest page and editor with a throwaway connector: 29; needs `npm run build` first; SKIP without a browser on your computer, a failure on CI (PR #31) |

Run the tests as `npm run test:<name>`. Every `test:*` script in `package.json` is a gate (today nineteen suites, 1,349 checks); the counts above are from the 2026-12-29 run on `main` at a399ffa (Windows, Node 24.22.1; `npm run lint:js` exit 0, `npm run build` exit 0, docs-lint 0 problems and 0 stale). Full process sheet: `docs/operations/running.md`. Plan: `docs/plans/2026-12-14-ledger-reconnect-and-map-pace/plan.md`.

On GitHub: the `Checks` workflow (`.github/workflows/checks.yml`, merged in PR #24) runs `npm ci`, every `test:*` script, `npm run build`, an advisory docs-lint and the em dash diff check on every PR, on Node 22. Since PR #31 it also runs `npm run lint:js`, builds before the tests, installs Chromium for `test:harness`, and docs-lint blocks. It does not replace quoting your own gate output in the PR (`CONTRIBUTING.md`, rule 5). `main` is protected on GitHub (read from the API on 29 December): the `checks` status must pass and the branch must be up to date with `main` before a merge; no review is required by GitHub, and administrators are not bound.

## Where things live

`app/` source, `out/` the built site, `mcp/` the connector, `scripts/` the server and `lint-prose.mjs`, `public/` artwork, `docs/` the wiki. Docs map (start at `docs/index.md`; the wiki rules are in `docs/CLAUDE.md`):

- `operations/`: `running.md` (run, test, hosting, Vale) and `recovery.md` (the owner's runbook)
- `decisions/`: numbered decision records (0001 to 0006 and 0008; there is no 0007: the craft roadmap plan reserves it for ledger proposals and it was never written, and the numbers were not shifted); `plans/`: one folder per piece of work, with its decisions and files
- `concepts/` and `reference/`: the serialized-audio rules (episode architecture, cliffhanger ledger, style rules); `raw/` source material; `log.md` the work log
- `a6-route-a-design.md`, `co-writer-governance.md`, `co-writer-eval.md`, `site-comparison.md`: earlier design notes
- Other copies of this project (in Dropbox, `Projects`) are not the project; this folder is.

## GitHub flow

`origin` is https://github.com/alimam38/writers-lounge.git. `main` changes only through a pull request (PR): make a branch, commit, push, open the PR, have it checked (tests, build, an independent review), then merge with a merge commit. Pushing does not deploy anything. Commits and merges happen when the owner asks. PRs 1 to 35 are merged (#19 closed, superseded by #21):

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
30. #30 (29 Dec): `post_review` requires `base_version`, the version the co-writer read
31. #31 (29 Dec): hygiene and gates: the December review handoffs, a root `README.md`, ESLint (`lint:js`), the browser harness (`test:harness`), server hardening (`test:serve`), docs-lint blocking in CI
32. #32 (29 Dec): editor safety: Publish checks its save, Back, Previous, Next and the episode menu are guarded, Fix on a span is Unicode-aware, "New series" is "Replace storyboard"
33. #33 (29 Dec): save-time warnings on the contest page, publish progress over the link, published words counted as of Publish
34. #34 (29 Dec): the connector at scale: history kept as changes, a save lock shared by every connector process, a poll cache, a 413 that keeps the connection (decision record 0008)
35. #35 (29 Dec): two-tab document merge (decision record 0006), the migrated episode's id made stable

## Deliberately out

- No model calls and no API keys in the browser (a static site cannot keep a key secret). The model only acts through the local connector.
- No hosted connector: the link stays on your computer, and refuses other websites and other computers. Hosted visitors get the studio and their own browser-saved work, not live drafting.
- No Sherpa import: the pack is carried over by hand, and Sherpa does not import episodes (its Arc tab stays empty).
- The studio does not write prose itself; "Scaffold from outline" is a labelled demo frame.

## Open items and risks

1. **Two tabs and Phase 2 limits** (Phase 2, PR #12: `docs/plans/2026-12-07-multi-episode-phase2/plan.md`; the two-tab merge, PR #35: `docs/decisions/0006-two-tab-document-merge.md`, plan `docs/plans/2026-12-29-two-tab-merge/plan.md`). Still open: two linked tabs share one link record (`storyline-link-sync`); two saves landing in the same moment can still miss each other, since the browser offers no lock (0006, Consequences: measured, an episode added in one tab can drop out of the list and a text save can go back to its earlier text); and the title-typing race (the review's R2): a title typed slowly in one tab while the other tab saves that episode's text lost characters in 4 to 5 of 6 rounds, at the same rate on three builds (rehearsal record in the plan). A Notes or title save runs only for what the screen still shows (0006, decision 4).
2. **Vale prose rules** (`.vale.ini`, `styles/StorylineAudio/`, merged in PR #11): an editorial lint for `episodes/` and `drafts/`, not part of the browser publish gate. Vale 3.30.0 is installed. `RecapOpening.yml` mirrors the `RECAP` list in `app/lib/serial.mjs`; change both together.
3. **Contest pipeline** (brief schema, scheduler, pace card; roadmap `C:\Users\alima\tasks\writers-lounge-studio\ecosystem\contest-to-100k-plan.md`, outside this repo; page `docs/concepts/contest-brief.md`). Done: the modules (PR #16), the Brief card and contest page (PR #21), the brief through the connector, `get_contest_brief` and the premise prompt (PR #27, decision record 0004), the pace card on the series map (PR #29), and in PR #33 the save-time warnings on the contest page and publish progress over the link (roadmap row 9; published words are the words at Publish). Open: roadmap steps 3 to 5 beyond the progress (next: save-time warnings in `write_episode`), and the known limit of the progress: publish status does not cross the link, so `get_contest_brief` plans from the last linked editor's aggregate and a second browser sends nothing until it publishes there (plan `docs/plans/2026-12-29-publish-progress/plan.md`).
4. **GoDaddy deploy is pending** on the owner's side (Connect GitHub, Import and Deploy; steps in `docs/operations/running.md`). Updates are manual (Pull from GitHub, then Publish Now).
5. **npm audit** reports 2 issues (1 moderate, 1 high), measured on 29 December: PostCSS under `next`; the fix is `next@16.5.3`, a breaking change, not applied. It affects the build, not the pages in `out/`. The sharp advisory is closed: PR #31 pins `sharp` to `^0.35.6` with an `overrides` entry.
6. Not built: an episode map for 30 to 74 episodes, a "store card" preview, sending the vertical cut to a video editor.
7. **The owner's style-gate work** (`app/lib/eval/style-gate.mjs`, `scripts/stylometric_distance.py`, `styles/gold/`, the two owner handoff pages): committed in PR #15; the gate mode (whether it joins the publish gate or stays an editorial tool beside Vale) is still the owner's decision. The `_superseded/` folders stay the owner's local copies and are not committed.
8. **The craft roadmap** (`docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md`, the owner's plan, includes `docs/decisions/0007-ledger-proposals.md`, not written): its PRs wait for the owner's sign-off.
9. **Live `~/.storyline` cleanup staged**, apply with port 4723 free (see task folder `gate-ledger/live-cleanup.md`).
10. **Dropbox copy to delete.**
11. **Editor safety follow-ups** (PR #32, plan `docs/plans/2026-12-29-editor-safety/plan.md`, Known limits and Open for the owner): the `/create/` page title and the chat's "Start a new series from this idea?" confirm still say new series; Clear episode still shows Draft before its save is known; the browser's own Back button and closing the tab are not guarded (the `pagehide` save only); the name check's tokenizer is still ASCII, and spans are not Unicode-normalised. "Replace storyboard" is hidden when there is no storyboard (owner decision E3).
12. **After the connector at scale** (PR #34, decision record 0008): quit Claude windows opened before the update (an older connector does not take the lock, and sees only the newest history entry). A review by a person or the engineering team (`CONTRIBUTING.md` rule 11) was an open item for the owner when #34 was built; whether one happened before the merge is not recorded in this repo (not verified). The editor's waiting label says "ASSISTANT NOT RUNNING" when the connector is only busy; a studio change, not made.
13. **Docs drift:** merging makes pages that cite `package.json` or `CLAUDE.md` stale; re-verify after each merge (`PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .`).

Closed in PRs 20 to 35, kept for the record:

- **Ledger:** the row cap (PR #20, decision record 0003), the restore part (PR #26, decision record 0005: restore brings the ledger back only when the part `ledger` is named, every source has a ledger part, the undo sentence names the parts), and the reconnect record (PR #29: the STATE ledger record `ledgerJ` survives an open-episode-missing reconnect).
- **CI and gates:** the `Checks` workflow and PR template (PR #24); in PR #31 `lint:js`, the browser harness, serve hardening, docs-lint blocking, a root `README.md`, `engines` `>=22.13`, the `sharp` override and the December review handoffs. `main` is protected on GitHub: the `checks` status must pass and the branch must be up to date (no review is required; administrators are not bound).
- **Clipboard copy** (PR #25): one copy path with a dialog fallback.
- **Version check on `post_review`** (PR #30): `base_version` is required.
- **Editor safety** (PR #32): Publish checks its save; Back, Previous, Next and the episode menu are guarded; Fix is Unicode-aware; "Replace storyboard".
- **Save warnings and publish progress** (PR #33): `briefWarnings`, `publishProgress` over the link (`progJ`, `progNo` in `storyline-link-sync`), `status.publishedWords`.
- **Connector at scale** (PR #34): a 60-episode, 100,000-word series with a full ledger and 20 history entries is 1,882,943 bytes instead of 19,816,111, so the 20 MB restore limit stays; a save lock (`series.lock`, stale after 10 s), a poll cache, a 413 that keeps the connection, an existing file rewritten once at its first save after a byte-for-byte copy `series.pre-history-<time>.json`.
- **Two-tab merge and the stable migration id** (PR #35): Notes merge by appending, a same-field save in two tabs keeps the other tab's text or title in Notes, and the migrated episode's id is a fingerprint of the file.
- **The PR #9 assessment items** (episode length, what the gate and eval really check, cliffhanger and paywall rules as house rules): fixed and merged in PR #11.

For a new developer: start with `README.md` and `CONTRIBUTING.md`, then `docs/handoffs/2026-12-07-update-handoff.md` (what PRs 11 and 12 changed) and `docs/engineering-brief-2026-12-07.md` (architecture, risks, ranked recommendations; its 29 December update section is the current state).
