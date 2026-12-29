---
title: "Handoff: 7 December 2026 update (PRs 11 and 12)"
type: history
created: 2026-12-07
updated: 2026-12-29
sources:
  - code: mcp/storyline-mcp.mjs
  - code: mcp/series-file.mjs
  - code: mcp/restore.mjs
  - code: mcp/test.mjs
  - code: app/assistant-link.js
  - code: app/lib/link-merge.mjs
  - code: app/lib/series-doc.test.mjs
  - code: app/seriesmap.jsx
  - code: app/lib/store-core.mjs
  - code: scripts/lint-prose.mjs
  - code: .vale.ini
  - code: .gitattributes
  - code: package.json
  - ext: https://github.com/alimam38/writers-lounge/pull/11
  - ext: https://github.com/alimam38/writers-lounge/pull/12
verified_at: a399ffa
---

# Handoff: 7 December 2026 update (PRs 11 and 12)

For the development team, people and AI assistants (Claude, Grok, Gemini or any other), who will build the next
enhancements. Owner: Aliman Neal. Checked against `main` at 50dfd6c. "The last update" is the range
`2681cad..50dfd6c`: commit f8adf4e (PR #11) and commit 682269b (PR #12), plus their two merge commits. In that range
`git diff --stat` reports 37 files changed, 2,518 insertions and 518 deletions.

## Purpose and how to read the repo

| File or folder | What it is |
|---|---|
| `AGENTS.md` | The cross-tool instruction file, for every assistant (Grok, Gemini, Claude or another): scripts, storage keys, link rules, house rules. Read it first |
| `CLAUDE.md` | The Claude Code instruction file. Today it carries the same learnings block as `AGENTS.md` |
| `docs/` | The wiki. Start at `docs/index.md`; its rules are in `docs/CLAUDE.md` (frontmatter, `[[links]]`, one fact per page) |
| `HANDOFF.md` | The running state of the product: what it does, how to run it, open items |
| `docs/plans/<date>-<slug>/plan.md` | One folder per piece of work, with its decisions, known risks and verification |
| `docs/log.md` | The work log, append only |

If a document and the code disagree, the code wins and the document is fixed (`HANDOFF.md`, line 3).

## What changed in this update

### PR #11: repo assessment fixes (commit f8adf4e, 23 files, 286 insertions, 82 deletions)

No connector or studio code changed in this PR.

- **Docs and tooling**
  - `HANDOFF.md`: rewritten for the product as it ran after PRs 1 to 10.
  - `docs/concepts/episode-architecture.md` and `docs/raw/serialized-audio-framework.md`: episode length now reads
    1,500 to 1,800 words (about 11 to 15 minutes at 120 to 140 words a minute). `docs/reference/cliffhanger-ledger.md`
    and `docs/concepts/dopamine-and-stakes.md` carry no length band; they received "(unverified)" markers on the
    hook rotation, paywall and payoff rules as house rules.
  - `docs/CLAUDE.md`: the change table says what the publish gate and the eval check today, and marks pacing, hook
    rotation and audio style as intended checks, not yet implemented.
  - `.vale.ini`, six rules in `styles/StorylineAudio/`, `scripts/lint-prose.mjs` and the `lint:prose` script in
    `package.json`: an editorial prose lint (see behaviour changes below). `docs/operations/running.md` section 6
    documents it.
  - `.claude/scripts/docs-lint.py`: skips `plans/`, so plan files are no longer reported as orphans.
  - `.gitattributes`: `* text=auto eol=lf`, with images and PDFs marked binary.
  - `docs/operations/running.md` and `mcp/README.md`: Node 20 or newer stated. `AGENTS.md` and `CLAUDE.md`: script
    lists brought up to date. `docs/log.md`: entries added.

### PR #12: multi-episode phase 2 (commit 682269b, 20 files, 2,239 insertions, 443 deletions)

- **Connector (`mcp/`)**
  - `mcp/series-file.mjs` (new, pure): the episode rules. `migrateFlat` moves an old flat file into one episode,
    `recoverStray` rescues words an older connector wrote at the top, `pickEpisode` resolves the `episode` argument,
    `applyLinkEpisodes` applies a link PUT, `withAliases` keeps the old top-level fields for readers.
  - `mcp/storyline-mcp.mjs`: `series.json` holds `episodes[]` and `currentEpisodeId`. Fourteen tools; new are
    `list_episodes` and `set_current_episode`. Write tools take `episode`. A reader sees `title`, `text`, `plan`
    and `aiReview` of the current episode as before, plus the episode list.
  - `mcp/test.mjs`: from 118 to 145 checks (third and fourth connector runs for migration, refusals, the link PUT and
    stray-word recovery).
  - `mcp/README.md`: the tool table, an "Episodes" paragraph and the safety notes for migration and recovery.
- **Browser studio (`app/`)**
  - `app/lib/link-merge.mjs` (new, pure): the per-episode merge rules (`blankStart`, `rekeyFor`, `openOnConnect`,
    `openOnRefusal`, `mergeEpisodesFromConnector`, `linkUrlFrom`), tested in `test:series`.
  - `app/assistant-link.js`: the link syncs every episode by id with a per-episode fingerprint kept in
    `storyline-link-sync`. A reader notices that an older connector is refused with a notice
    (`app/assistant-link.js:306`).
  - `app/create/episode/page.jsx`: the draft-request card shows only in the episode it names; the others say which
    episode the request is waiting in, and a new request names the open episode (`episodeId`).
  - `app/seriesmap.jsx` and `app/lib/seriesmap.mjs`: Episode 1 is no longer pinned; every episode can move or be
    removed (the last one can't).
  - `app/lib/shapes.mjs`: `draftRequest` gains `episodeId`. `app/lib/store-core.mjs`: the test-only key
    `storyline-link-url`.
  - `app/lib/series-doc.test.mjs`: from 67 to 87 checks (the link merge tests live here).
- **Restore and backups**
  - `mcp/restore.mjs`: `restore_series` parts gain `episodes` and `episode:<id>`; schema 2 browser backups are
    accepted as `file:` sources; `list_restore_points` shows episode counts and words; the pre-recovery file name.
  - `docs/operations/recovery.md`: the files table gains the pre-migration and pre-recovery copies, and a paragraph
    on quitting old Claude windows.
- **Docs and tooling**
  - `docs/plans/2026-12-07-multi-episode-phase2/plan.md` (new): decisions, choices with reasons, review fixes 1 to 4,
    known risks, verification.
  - `docs/operations/running.md`: "Many episodes in the connector", the Episodes bullets and the section 4 counts.
  - `HANDOFF.md`, `AGENTS.md`, `CLAUDE.md`, `docs/log.md`: updated for fourteen tools and the episodes file.

## Behaviour changes a developer must know

1. **Write tools refuse without `episode` when more than one episode exists.** `set_episode_title`,
   `write_episode`, `replace_passage`, `set_plan` and `post_review` are refused and the answer lists the episodes
   (number, id, title). With one episode `episode` may be left out (`mcp/README.md`, "Episodes").
2. **The link PUT carries a subset.** `{ base_version, episodes: [{ id, title, text, plan }], order?, rekey?,
   remove?, bible, board, draftRequest, currentEpisodeId }`. Only the episodes present change; `rekey` gives the
   provisional episode the studio's id; `remove` drops ids (never the last episode). A version mismatch is a 409 whose
   body is the whole series (`mcp/storyline-mcp.mjs:1199`), so the studio can merge. A PUT over 2 MB is a 413.
3. **Phase-1 connectors are refused by the browser.** A `GET /series` without `episodes` is not linked; the editor
   says "Your assistant's connector is older than this studio. Restart it (npm run mcp) to link your episodes."
4. **Migration.** The first read of a flat file copies it byte for byte to `series.pre-migration-<time>.json`, then
   holds it as one provisional episode. The version does not move. The file is never written without that copy.
5. **Stray-text recovery.** A phase-1 process still running writes `title` and `text` at the top of an episodes
   file. The next read copies the file to `series.pre-recovery-<time>.json`, adds a last episode titled "Recovered
   from older connector", removes the stray keys and raises the version. If the copy fails, every save is refused.
6. **Blank first-link rule.** On the first link, a browser whose one episode has no text, no plan and the default
   title takes the connector's episodes and drops its blank one. An episode with any text is never dropped.
7. **Vale is scoped to `episodes/` and `drafts/`.** `.vale.ini` switches the rules on for those two folders only;
   `npm run lint:prose` exits 0 with a message when Vale is not installed. It is not part of the browser gate.
8. **`.gitattributes` sets LF.** Text files are stored and checked out with LF on every machine.

## Data files in ~/.storyline

From the table in [[recovery]] (`%USERPROFILE%\.storyline\`, or `STORYLINE_DATA`):

| File | What writes it | How long it is kept |
|---|---|---|
| `series.json` | every save; holds the episodes, board, bible, draft request and `history` (20 entries) | always |
| `series.bak` | copied before every save | until the next save |
| `snapshots/series-<YYYY-MM-DD>.json` | the first save of each day | newest 14 |
| `series.corrupt-<time>.json` | the connector, when the file fails to parse | never deleted by the connector |
| `series.pre-restore-<time>.json` | every real `restore_series` | never deleted by the connector |
| `series.pre-migration-<time>.json` | the first read of a flat file | never deleted; restorable by `file:` id |
| `series.pre-recovery-<time>.json` | the first read of a file with stray top-level words | never deleted; restorable by `file:` id |

## How to run and test

Node.js 20 or newer (`package.json` `engines`: `>=20`). `test:scaffold` needs Node 22.7 or newer
([[running]]). (29 December: `engines` is now `>=22.13`, PR #31.) From the repo root:

```bash
npm install
npm run build          # static export into out/
npm run serve          # http://127.0.0.1:3000/ (3001, 3002 if busy)
npm start              # same server; binds 0.0.0.0:$PORT when a host sets PORT
npm run mcp            # the connector by hand (Claude normally starts it)
npm run lint:prose     # Vale over episodes/ and drafts/; needs Vale installed
npx next dev -p 3000   # live development; there is no dev script
```

The full gate, from the plan's completion command (since then `test:packet`, `test:style`, `test:contest`,
`test:schedule` and `test:briefcard` were added; the gate is now every `test:*` script, `CONTRIBUTING.md` rule 5):

```bash
npm run test:series && npm run test:store && npm run test:backup && npm run test:mcp && npm run test:gate && npm run test:map && npm run test:pack && npm run test:scaffold && npm run test:eval && npm run build
```

## Test counts after this update

Run on 7 December 2026 at 50dfd6c on the owner's machine (Windows, Node v24.22.1). "Before" is PR #11's Checks
section; PR #11 changed no test file, so it stands for 2681cad.

| Script | Before | After | Last line printed |
|---|---|---|---|
| `test:mcp` | 118 | 145 | `145 passed, 0 failed` |
| `test:gate` | 64 | 64 | `64 passed, 0 failed` |
| `test:map` | 56 | 56 | `56 passed, 0 failed` |
| `test:scaffold` | 14 | 14 | `14 passed, 0 failed` |
| `test:eval` | 132 | 132 | `132 passed, 0 failed` |
| `test:pack` | 63 | 63 | `63 passed, 0 failed` |
| `test:store` | 62 | 62 | `62 passed, 0 failed` |
| `test:backup` | 56 | 56 | `56 passed, 0 failed` |
| `test:series` | 67 | 87 | `87 passed, 0 failed` |
| **Total** | **632** | **679** | every script exit 0 |
| `npm run build` | exit 0 | exit 0 | `Generating static pages (9/9)`, `Exporting (2/2)` |

`test:mcp` prints 144 on a computer with no non-loopback network address (one check skipped), and skips one more
where the account can still create files in a denied folder (`mcp/README.md`, "Check it works"). Later counts:
[[running]], section 4.

## Known limits and open decisions

- **Two linked tabs share one sync record.** Each tab keeps its own baselines and Notes in memory and both write
  `storyline-link-sync`; Notes is written by whichever tab saves last. Predates this work. Owner decision open.
  (Note 2026-12-29: Notes merge by appending, merged in PR #35, [[0006-two-tab-document-merge]].)
- **History grows per episode.** Each of the 20 history entries copies the whole series: about 12 KB per 2,000-word
  episode per entry, so about 2.4 MB for 10 such episodes (estimated in the phase-2 plan, not measured; plan, "History size"). The 2 MB cap is per PUT, not per
  file. (Note 2026-12-29: PR #34 keeps the newest entry whole and each older one as changes, so a measured 60-episode,
  100,000-word series with a full ledger is about 1.8 MB, not 19.8 MB; [[0008-history-as-changes]].)
- **The migration id is not stable when the pre-migration copy fails.** Each read migrates again with a new id, so
  the link reconnects every second and its PUTs fail until the folder is writable. Loss-free, noisy. Owner decision
  open. (Note 2026-12-29: fixed in PR #35; the id is a fingerprint of the file.)
- **Order travels from the studio only.** The connector has no reorder tool.
- **`HANDOFF.md` was not updated for the merges.** At 50dfd6c it still says it was rewritten "from `main` at 2681cad",
  that "All ten PRs are merged", and lists Phase 2 as "awaiting review and merge".
- **`lint:prose` has nothing to lint yet.** The `episodes/` and `drafts/` folders do not exist, so the script has no
  files until a manuscript is saved there, and Vale is not installed on the owner's machine.
- **The owner's style-gate work was uncommitted and untested at 50dfd6c.** In the working tree, not in git:
  `app/lib/eval/style-gate.mjs`, `scripts/stylometric_distance.py`, `styles/gold/`, two pages in `docs/handoffs/`,
  `scripts/_superseded/`, `docs/reference/_superseded/`, and an edit to `docs/reference/audio-style-rules.md`. No
  npm script and no test file referred to `style-gate.mjs`. Before it could merge it needed:
  1. tests behind an npm script (a tenth `test:*` entry, or checks inside an existing suite);
  2. wiki frontmatter on the two handoff pages and a link from `docs/index.md` (then they added 4 docs-lint problems:
     2 orphan, 2 missing frontmatter);
  3. a decision on whether `style-gate.mjs` joins the publish gate or stays an editorial tool beside Vale (the gate
     runs in the browser, so a Python script cannot be part of it).

  Items 1 and 2 were done in 52b4555 (`npm run test:style`, 23 checks; frontmatter and index links). Item 3 is still
  open: only its own test imports `style-gate.mjs`, so it is not wired into the publish gate or the eval.

## Where the evidence lives

- The plan: `docs/plans/2026-12-07-multi-episode-phase2/plan.md` (decisions, review fixes, known risks, verification).
- The work log: `docs/log.md`, entries of 7 December 2026.
- The pull requests, each with a Checks section; PR #12 also has Rehearsals and Known limits:
  https://github.com/alimam38/writers-lounge/pull/11 and https://github.com/alimam38/writers-lounge/pull/12
- Rehearsal records named in PR #12 sit outside the repo, under `C:\Users\alima\tasks\writers-lounge-studio\`
  (not verified: not opened for this page).
- How the teams work together: `CONTRIBUTING.md` at the repo root. State of the repo: [[engineering-brief-2026-12-07]].
