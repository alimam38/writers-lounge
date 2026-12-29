# Work log

Append-only. Newest entries at the bottom.

---

## [2026-11-13] setup | docs/ wiki scaffolded

- Categories: concepts - architecture - subsystems - decisions - reference - operations - history
- Baseline commit: `d9a737e`
- Created: `docs/{CLAUDE,index,log}.md`, `raw/`, 4 `.claude/commands/docs-*`,
  and `.claude/scripts/docs-lint.py`

## [2026-11-13] grow | first page: operations/running

- Started in grow mode (`docs-mode: grow`).
- Wrote `operations/running.md` from the code (not from the existing design docs):
  `package.json`, `mcp/storyline-mcp.mjs`, `mcp/README.md`, `.claude/launch.json`,
  `next.config.mjs`, `app/lib/eval/capture.mjs`. Covers running the studio (static export),
  the MCP connector (stdio + `:4723` link, registration), the eval harness, and the test
  gates. Verified_at `d9a737e`.
- Traps recorded: `.claude/launch.json` runs `npm run dev` but no `dev` script exists;
  `:4723` port-in-use silently drops the editor link; absolute Windows registration path;
  `capture.mjs` exits 0 even on a CONCERN scorecard.
- The five pre-existing `docs/*.md` design documents were left as-is (listed under "Design
  notes" in `index.md`); a later full `/project-docs-setup` would fold them into pages.
- Filled `CLAUDE.md`: change->page table, security notes, release-commands left empty
  (static export, no deploy command).

## [2026-11-30] grow | restore through the connector: decisions/0001, operations/recovery

- `mcp/restore.mjs` (pure) and two connector tools, `list_restore_points` and `restore_series` (dry run, then confirm
  RESTORE at expected_version; `series.pre-restore-<time>.json` written first). `npm run test:mcp` 114 checks.
- New pages: `decisions/0001-rule-of-truth-for-series-data.md` (first ADR, `decisions/README.md` explains the
  folder) and `operations/recovery.md` (owner runbook). `running.md` "Where your writing lives" gains the RESTORE rule
  and links both. Plan: `docs/plans/2026-11-30-connector-restore/plan.md`.

## [2026-12-07] grow | serialized audio framework: concepts, reference, raw source

- Five new pages from the owner's serialized audio framework: `concepts/episode-architecture.md`,
  `concepts/dopamine-and-stakes.md`, `reference/audio-style-rules.md`, `reference/cliffhanger-ledger.md`, and the
  source spec `raw/serialized-audio-framework.md`. Written by the owner, not from the code.
- `index.md` edited to list the new pages under concepts and reference and to tidy its layout. `docs/CLAUDE.md` was
  refined in earlier commits on this branch (the previous copy is `docs/_superseded/CLAUDE.md`).
- Superseded copies moved into `docs/_superseded/`: `CLAUDE_superseded.md` became `_superseded/CLAUDE.md`, and
  `_superseded/index.md` holds a superseded copy of the index. `docs-lint.py` now skips `_superseded` by default, like `raw`.

## [2026-12-07] grow | multi-episode phase 1 merged (PR #8): the episodes document, editor routing, map, backup schema 2

- Built 2026-12-02 on `feat/multi-episode`, merged 2026-12-07 as PR #8. A series holds many episodes in one browser key,
  `storyline-series` (schema 2, `app/lib/series-doc.mjs`, migrated from the older keys on first load); the editor opens
  `/create/episode/?n=<number>`; the series map, dashboard totals, Export for Sherpa and backups (schema 2) count every
  episode. The co-writer link still syncs Episode 1 only; the connector side is Phase 2.
- `operations/running.md` gained the "Episodes" section; plan: `docs/plans/2026-12-02-multi-episode/plan.md`.
  `npm run test:series` is the new gate.

## [2026-12-07] grow | repo assessment fixes: episode length, gate claims, house-rule markers, Vale, housekeeping

- Branch `chore/repo-assessment-fixes`. `episode-architecture`, `audio-style-rules`, `index` and the raw spec now give
  the platform's advice (1,500 to 1,800 words, about 11 to 15 minutes; hard limits 1,000 to 5,000) in place of the
  "8 to 12 minutes / 1,200 to 2,000 words" pairing, and note that "8 to 12 minutes" is the Gold page's figure.
- `docs/CLAUDE.md` (change table) and `audio-style-rules` say what the gate, the eval and the drafting brief do today;
  pacing, hook rotation and audio style are marked "intended checks, not yet implemented".
- `cliffhanger-ledger` and `dopamine-and-stakes` mark the four types, the rotation, the paywall windows and the
  "dopamine" rules as house rules (unverified), with a mapping to the academy's ten ending types and its five-hour free stretch.
- Vale: `.vale.ini` and `styles/StorylineAudio/` added, `npm run lint:prose` (`scripts/lint-prose.mjs`), `running.md`
  section 6. `docs-lint.py` now skips `plans/`. `.gitattributes` added (LF in the repository). Node 20 stated in
  `running.md` and `mcp/README.md`; `HANDOFF.md` rewritten.

## [2026-12-07] grow | multi-episode Phase 2: connector episodes, per-episode link sync, restore parts

- Branch `feat/multi-episode-phase2`, rebased onto PR #11. The connector holds `episodes[]` and `currentEpisodeId`
  (`mcp/series-file.mjs`), migrating a flat file once with `series.pre-migration-<time>.json` and recovering words an
  older connector left outside the episodes into their own episode with `series.pre-recovery-<time>.json`; 14 tools;
  the link syncs every episode by id (`app/lib/link-merge.mjs`); restore parts `episodes` and `episode:<id>`.
- `operations/running.md` ("Many episodes in the connector", section 4 counts) and `operations/recovery.md` (files
  table, older-connector paragraph) updated; plan: `docs/plans/2026-12-07-multi-episode-phase2/plan.md`.

## [2026-12-07] grow | update handoff, engineering brief and CONTRIBUTING.md (branch `docs/update-handoff-and-engineering-brief`, verified at 50dfd6c)

## [2026-12-13] grow | countable publish-gate floor, episode packet, STATE ledger (PR #14)

- Branch `cursor/gate-packet-ledger-6bcc`. Live counted review (`app/lib/review.mjs`, `app/lib/serial.mjs`) blocks recap openers, word bounds against the series range (house default 1,500 to 1,800), and a last paragraph past 80 words when already in range; four or more pipe-table lines warn. Name-drift already hard-blocks. Sentence length, stock emotion, and cliffhanger *type* rotation stay out of the browser.
- STATE tab records character and power state and open threads (`app/ledger.jsx`, `storyline-ledger`). Complete rows sync on the connector; `get_series` returns `packet` (`app/lib/packet.mjs`). `npm run test:packet` added.
- Plan: `docs/plans/2026-12-13-gate-packet-ledger/plan.md`. Live rehearsal 2026-12-13: linked editor wrote a marked STATE row and thread; connector `GET /series` ledger matched; reload still showed it (`docs/plans/2026-12-13-gate-packet-ledger/rehearsal.md`). Vale/stylometric files remain uncommitted (HANDOFF open item 8). Restore still has no `ledger` part.

## [2026-12-13] review | PR #14 independent review: ledger link fixes, recap Fix, style rules, decision 0002

- Connector side verified sound: `ledger` rides the version and content hash, a stale PUT is refused and leaves it, `write_episode`, `set_plan` and `restore_series` (dry run and real, `episodes`) leave it (`npm run test:mcp`, five "ledger:" checks).
- Browser link fixed (`app/assistant-link.js`, `app/create/episode/page.jsx`, helpers in `app/lib/packet.mjs`): an older connector no longer empties the STATE tab; rows typed before linking or before a reload are kept and sent; a row naming an episode the connector lacks no longer makes every PUT fail; rows the link does not send stay in the browser. The recap item no longer offers a Fix that wrote "open inside the scene" into the draft. `.ledger-h` uses tokens.
- `reference/audio-style-rules` gets back what 63f33bb dropped (Exposition Ceiling, reasons, System Notification Format, two guardrails) without em dashes. New [[0002-publish-gate-ledger]]. Choices table in the plan. Rehearsal on a temp data folder, connector port 4753.

## [2026-12-13] grow | owner's style-gate work committed with tests, usage notes and frontmatter (branch `feat/style-gate-owner-work`, verified at fb08fa7)

- Added `app/lib/eval/style-gate.test.mjs` (23 checks, `npm run test:style`); `style-gate.mjs` takes an injectable runner, exports `parseValeJson` and contains a malformed Vale stdout; nothing else in the owner's files changed.
- `operations/running.md` section 6 gained the stylometric-distance usage note and section 4 the `test:style` line; the two owner handoff pages got frontmatter (body unchanged) and are linked from the index. The gate is not wired into publish or the eval.

## [2026-12-13] grow | contest pipeline step 1: Contest Brief and 100K scheduler (pure modules, no UI)

- Branch `feat/contest-brief-and-schedule`. `app/lib/contest.mjs` (brief record, `createBrief`, `validateBrief`,
  `briefSummary`) and `app/lib/schedule.mjs` (`planSchedule`, `paceStatus`), tested by `npm run test:contest` and
  `npm run test:schedule`; new page `concepts/contest-brief.md`; `operations/running.md` script table and section 4;
  plan: `docs/plans/2026-12-13-contest-brief-and-schedule/plan.md`. The Brief card, `get_contest_brief` and prompts are next.

## [2026-12-13] grow | docs refresh after PRs 14 to 16 (branch `docs/refresh-after-prs-14-16`, verified at e0d698e)

- `HANDOFF.md` updated from `main` at e0d698e: PRs #14 to #16 listed, open items rewritten (the PR #11 items are merged; four new items for the live `~/.storyline` cleanup, the ledger row cap and restore part, the unpushed CI branch and the Dropbox copy), `lint:prose` scope corrected to `episodes/` and `drafts/`, test table re-run (thirteen suites, 882 checks).
- `engineering-brief-2026-12-07.md` gains an "Update 13 December 2026" section (suites, Vale 3.30.0, recommendation status, the ledger field, the hard gate, PR #14 lessons); the 7 December text is kept below it. `AGENTS.md` and `CLAUDE.md`: `test:mcp` count 145/144 corrected to 151/150.
- `styles/StorylineAudio/RecapOpening.yml` drops "Earlier", "It had been" and "It was only" so it matches `RECAP` in `app/lib/serial.mjs` (PR #14); `operations/running.md` section 6 says the rule mirrors it and the `lint:prose` row names the right folders.

## [2026-12-13] lint | docs-lint at 0 problems, 0 stale, some unverified (weak-verification notes, not failures): six pages get frontmatter, eleven stale pages re-verified (branch `docs/lint-cleanup`, verified at 47a988b)

- Frontmatter and index links for `docs/decisions/README.md`, `a6-route-a-design`, `co-writer-governance`, `co-writer-eval`, `writing-studio-parity-spec` and `site-comparison`; the five design notes say on their first line that they are historical and not updated. `docs/index.md` links all six.
- Stale pages moved to 47a988b after reading each against the code diffs since its old `verified_at` (the two that cite `mcp/series-file.mjs` moved to 2fb40e1 for the 7 December handoff and to 8553ec1 for the engineering brief, after a comment-only change). Sentences fixed: 0001 (what the link never syncs, the restore parts), the 7 December handoff (line cites, the style-gate bullet, gate command), `running.md` (line cites, nine eval fixtures, ledger in the series-level fields, the hash and the link PUT). The two owner handoffs got an appended status note; their text is unchanged except one word range. `contest-brief` moved by sha only.
- `.claude/scripts/docs-lint.py` decodes git output as UTF-8 (`errors="replace"`), so it runs on Windows without `PYTHONUTF8=1`. `mcp/series-file.mjs` header comment and the repo `CLAUDE.md` key list gain `ledger` / `storyline-ledger`.

## [2026-12-13] grow | contest pipeline step 1: Brief card, contest page, `storyline-contest` (branch `feat/contest-brief-card`, verified at baa5d0b)

- New page `/create/contest/` (`app/create/contest/page.jsx`) fills the brief by hand and saves it only when
  `validateBrief` finds no problems, in its own durable key `storyline-contest` (`app/lib/store-core.mjs`), so backups
  carry it. The dashboard's Contest brief card renders `briefCard` (`app/lib/brief-card.mjs`, `npm run test:briefcard`):
  the summary, words to go, the rate for joining today and on the join-by day, and pace from published words.
- `concepts/contest-brief.md` says where the brief lives and what the card shows; `HANDOFF.md`, `AGENTS.md`,
  `CLAUDE.md` and the `operations/running.md` script table gain the new key and script. Plan:
  `docs/plans/2026-12-13-contest-brief-card/plan.md`. The connector tool `get_contest_brief` and prompts are next.
- Owner decisions applied: the contest key is in `KEEP_IF_ABSENT` (an older backup no longer removes the saved brief);
  no pace verdict while nothing is published ("Nothing published yet. Pace shows after the first published episode.");
  `startedOn` is never earlier than the brief's opening date.
- Independent review fixes (verdict CONDITIONAL): Clear brief is now two buttons (the first click disables it, only
  "Yes, clear it" removes the key); before the contest opens the first join line is "Joining on opening day"; the
  empty-pace lines key on published episodes; words a day round up and episodes a day floor at 0.1; `overflow-wrap` on
  the card lines. Browser rehearsal record: `docs/plans/2026-12-13-contest-brief-card/rehearsal.md`. Nine pages that cite
  the changed code were re-read and re-verified (suite counts in the engineering brief now fourteen suites, 951 checks).

## [2026-12-13] grow | ledger row cap: decisions/0003, 6 states and 3 threads per episode, 400 and 200 in all (branch `feat/ledger-row-cap`, verified at 7f4df59)

- Code (7f4df59): `app/lib/packet.mjs` defines `STATE_PER_EPISODE` 6, `THREADS_PER_EPISODE` 3, `STATES_MAX` 400 and
  `THREADS_MAX` 200; `ledgerProblems` names each breach ("Episode ep-1 has more than 6 state rows"), so the link's PUT
  is refused whole with 400 "The ledger was not saved. ..."; `partitionLedger` holds over-cap rows in array order and
  `cappedRows` names them, so the STATE tab (`app/ledger.jsx`) dashes them with "Kept in this browser, not sent: ..."
  and rests Add state and Add thread at a cap with a note. `test:packet` 25 to 37, `test:mcp` 151 to 154.
- New decision record `decisions/0003-ledger-row-cap.md` (sizes measured: about 292 KB per indented copy, about 6.3 MB
  with 20 history entries, against the owner's estimate of 230 KB and 5 MB; the 20 MB restore-point limit is in reach
  with long series). 0002 gets a dated note pointing at it and is otherwise unchanged. Plan and rehearsal record:
  `docs/plans/2026-12-13-ledger-row-cap/` (live connector on 4791 and browser on 3161, both passing).
- `operations/running.md`: one sentence on the caps under the STATE tab, a trap that `partitionLedger` and
  `ledgerProblems` must agree, counts updated. `HANDOFF.md` item 10 (cap built, restore part open) and counts,
  `mcp/README.md` one sentence, rode in the code commit. Pages citing `app/lib/packet.mjs`, `mcp/test.mjs` or
  `mcp/README.md` were read against the 7f4df59 diff and moved to it.

## [2026-12-13] fix | ledger row cap review fixes: storage-aware take, full-episode guard (branch `feat/ledger-row-cap`, verified at 1ecc530)

- Code (1ecc530), after an independent review (CONDITIONAL). F1: two linked tabs could lose a row held by a cap (one
  tab moved it onto a full episode; the other read it as removed and saved its own ledger over the browser's).
  `mergeLedgerIn(local, remote, ids, { stored, base })` now merges the ledger saved in this browser (read at the take)
  as well as the tab's own, keeps a row the connector lacks when it is held or was never on `base` (the connector's
  ledger as the tab last had it, `ledgerBase` from the link), and drops a sendable row that was on `base`.
  `fullEpisodes` and `fullEpisodesByRow` disable a full episode in "True as of" and "Opened". F2: Add notes say cards
  ("Episode 1 already has 6 state cards. Finish, edit or remove one."); a held card names the series stop when that
  holds it. F4: the 400 joins ledger problems as sentences. F6: page comment, and `test:mcp` refuses 4 threads in one
  episode and a 201st thread. `test:packet` 37 to 51, `test:mcp` 154 to 157.
- Rehearsal record `docs/plans/2026-12-13-ledger-row-cap/rehearsal.md`, new section: the reviewer's two-tab script on
  the fix prints "RESULT: row X survives" (Tab 2 shows X dashed before its reload); the same steps on a 7f4df59 build
  print "RESULT: row X IS LOST"; the reviewer's single-tab cases A to E pass.
- 0003 gains the review fixes, what stays open (no cross-tab listener for `storyline-ledger`) and a note that its sizes
  are one byte per character. Plan decisions 7 to 10, files, risks (the dashed mark at the series stop, the per-row
  recount at a stop), verification. Counts in `HANDOFF.md`, `operations/running.md` and `AGENTS.md`. Pages citing the
  changed code were read against the 1ecc530 diff and moved to it.

## [2026-12-13] grow | docs refresh after PRs 18 to 21 (branch `docs/refresh-after-prs-18-21`, verified at 5e014af)

- `HANDOFF.md` updated from `main` at 5e014af: PRs 1 to 21 merged (#19 closed, superseded by #21), list extended with #17 to #21, open item 4 says the Brief card and page are merged (connector tool and prompts next), open item 10 says the row cap is merged and only the restore part is open, new open item 13 (merging makes pages that cite `package.json` or `CLAUDE.md` stale; re-verify after each merge), counts re-run on `main` (fourteen suites, 983 checks: `test:mcp` 157, `test:packet` 51, `test:store` 68, `test:backup` 60, `test:briefcard` 60).
- `engineering-brief-2026-12-07.md`: "Later on 13 December" paragraph (PRs 18, 20, 21, counts, docs-lint at 0 problems and 0 stale); sentences that named merged branches now name the PRs; verified at 5e014af. `reference/audio-style-rules.md` re-verified at 5e014af (its cited files `.vale.ini`, `review.mjs`, `serial.mjs`, `gate.mjs` have no commits since 47a988b; body unchanged).

## [2026-12-13] fix | docs-lint skips excluded folders at any depth (branch `fix/docs-lint-superseded-anywhere`)

- `.claude/scripts/docs-lint.py`: `--exclude` folders (default `raw`, `_superseded`, `plans`) now skip a page when any parent folder matches, not only the top-level one under `docs/`, so `docs/reference/_superseded/audio-style-rules.md` no longer shadows the live page and makes it look 5 commits stale. Two pages with the same file stem are now reported as `duplicate page stem: <a> and <b>` instead of the last one winning silently.

## [2026-12-13] grow | GitHub checks workflow and PR template (branch `chore/ci-and-pr-template`, PR #24)

- Added `.github/workflows/checks.yml` and `.github/pull_request_template.md`; documented in `operations/running.md` (section 4, "Checks on GitHub") and `CONTRIBUTING.md`; engineering brief recommendations 1 and 2 marked done; `HANDOFF.md` open item 11 and the CONTRIBUTING rule 5 reason updated. One step runs every `test:*` script in `package.json` (fourteen today) on Node 22.

## [2026-12-13] grow | Clipboard copy and test:clipboard (branch `feat/clipboard-copy`)

- The owner's finished clipboard work carried onto a branch by copy (main tree untouched): `app/clipboard.js` (`copyText`: clipboard, then the older copy command, then manual), `app/copy-dialog.jsx` (selected-text dialog), and the chat page, episode editor and vertical cut now share that path. Plan: `docs/plans/2026-12-13-clipboard-copy/plan.md`.
- `app/lib/clipboard.test.mjs` rewritten from `node:test` into the house `PASS`/`FAIL` format (8 checks) and wired as `npm run test:clipboard`; three literal CSS values in the dialog rules swapped for `:root` tokens.
- Suites are now fifteen, 991 checks. Updated: `HANDOFF.md` (copy-button row, test row, counts), `CONTRIBUTING.md` rule 5, `.github/pull_request_template.md`, `operations/running.md` (script table, section 4, CI paragraph), `AGENTS.md`, `CLAUDE.md`.
- Review fixes (same branch): Escape and arrow keys stay inside the copy dialog (capture phase), focus returns to the pressed button, the helper text box is always removed, the vertical cut uses the shared "Copy your text" and "Copied." wording, `.toast` raised to z-index 110. `test:clipboard` is now 14 checks (suites still fifteen, 997 checks).

## [2026-12-13] grow | ledger as a seventh restore part (branch `feat/ledger-restore-part`, code at ce6468d, rebased from ab67abc onto `main` at 6a089e8)

- `mcp/restore.mjs`: `PARTS` gains `ledger`, never a default part; it combines with `episodes` and the named parts. A
  restore point or series file gives its `ledger` (missing or `null`: none); a browser backup gives `storyline-ledger`,
  no longer listed as ignored. New `restoredLedger` checks it against the episodes after the restore: rows naming an
  episode that will not exist, then rows over the 0003 caps, are dropped and counted ("2 state rows and 1 thread name
  episodes that will not exist and are left out."); anything else `ledgerProblems` finds refuses the part. A blank
  `due` or `closed` is none (the STATE tab saves `closed: ""`). A dry run lists the ledger as available or not; a real
  restore that names it from a source without one is refused with a plain sentence, writing nothing.
- `mcp/storyline-mcp.mjs`: `restoreSeries` refuses on that sentence before the pre-restore copy; the tool description
  names the part and says to undo a restore of `episodes`, `episode:<id>` or `ledger` with the same parts.
- Decision record [[0005-ledger-restore-part]] (0004 is the Contest Brief, on another branch); dated notes in 0001 and
  0002. Plan and rehearsal record in `docs/plans/2026-12-13-ledger-restore-part/`. Runbook [[recovery]]: the banner,
  the parts row, a "Restore the STATE ledger" row, scenario 5's undo, scenario 7a and new scenario 8, "Bring back the
  STATE ledger". `mcp/README.md`, `HANDOFF.md` (connector paragraph, counts, open item 10), [[running]] and the
  engineering brief updated. `test:mcp` 157 to 166, `test:packet` 51 to 52.
- Open, flagged to the owner: an undo can't take a restored ledger away when there was none before (the pre-restore
  copy holds `ledger: null`, which reads as "no ledger"); a browser backup whose ledger has a half-typed card refuses
  the part. `AGENTS.md` and `CLAUDE.md` still say `test:mcp` 157 (agent instruction files, left to the owner).

## [2026-12-13] grow | ledger restore part amended: a null or empty source ledger is an empty part; half-typed cards are left out (branch `feat/ledger-restore-part`, code at 1e2ddca)

- The owner's two architect decisions, applied to [[0005-ledger-restore-part]]. (1) A source that HAS the `ledger` key,
  null or an empty ledger, provides an empty ledger part: restorable, it clears the connector's ledger (stored as `null`),
  and the summary reads "Ledger: 3 state rows and 2 threads now, none after." A source with no `ledger` key at all (saved
  before the field existed) still has no part, with the same refusal. An undo of a ledger restore therefore works when
  the series had none before. For a browser backup, `storyline-ledger` present with an empty ledger is an empty part,
  the key absent is none. (2) A browser backup's half-typed cards (a state with no name or text, a thread with no
  `what`) are dropped and counted ("1 state row is unfinished and is left out.") instead of refusing the part;
  duplicates and too-long text still refuse it.
- Code in `mcp/restore.mjs` (`partsFromSeries`, `planRestore`, `restoredLedger`) and the `restore_series` description;
  `mcp/test.mjs` 5 new checks. `test:mcp` 166 to 171, fifteen suites 1007 to 1012 checks. `AGENTS.md` and `CLAUDE.md`
  now say 171/170 (the owner asked for it). Updated: 0005, the plan, [[recovery]] scenario 8, `mcp/README.md`,
  `HANDOFF.md`, [[running]], the engineering brief, and the rehearsal record (the undo re-run live, a dated addition).

## [2026-12-13] grow | ledger restore part: every source has a ledger part; the undo sentence names the parts (branch `feat/ledger-restore-part`, code at bc27b2b)

- The independent review (CONDITIONAL) found that the "ledger key decides" rule failed in practice (MEDIUM-1): the
  connector's blank series has no `ledger` key and `commit()` adds it only when a write sets one, so `series.json`,
  `series.bak`, snapshots and pre-restore copies of a series that never had a ledger are all keyless, and the undo of a
  ledger restore on such a series was refused ("(it was saved without one)"). The owner's architect decision: a source
  without a ledger (key absent, null or empty) provides an EMPTY ledger part. `partsFromSeries` always gives a ledger
  part; `planRestore` reads a missing one as empty; the refusal path, its sentence and the result's `available` field
  are gone (the refusal for rows that can't be stored stays). A ledger value that is not an object is read as empty with
  a warning. `describePoint` lists `ledger` for every point and counts a point with nothing but an empty ledger as
  unusable.
- LOW-3: `undoSentence(stamp, parts)` names the parts a restore named (`... source=pre-restore:<time> parts=["ledger"].`);
  a default restore says it without `parts`. The `restore_series` description and the part list say so. LOW-2: scenario
  8 says an undo brings back only rows the connector can keep. LOW-4: the plan's new "Known limits" lists the four
  places a restore reads a ledger differently from the link.
- `test:mcp` 171 to 172 (the "no ledger key refuses" checks became "no key gives an empty part"; a new check undoes a
  ledger restore on a keyless series), fifteen suites 1012 to 1013 checks. Updated: [[0005-ledger-restore-part]] (decision
  2, "Why the key rule failed"), the plan, [[recovery]] (the parts list, scenario 8, the undo), `mcp/README.md`,
  `HANDOFF.md`, [[running]], `AGENTS.md`, `CLAUDE.md`, the engineering brief, and the rehearsal record (the review's
  keyless script re-run live, a dated addition).

## [2026-12-13] grow | contest brief through the connector, step 2 (branch `feat/contest-brief-connector`, code at 1ef259f)

- Code (1ef259f): the editor link PUTs `storyline-contest` as `contest`; the connector checks it with `validateBrief`
  (400 "The contest brief was not saved. ..."; `null` clears), keeps it in `series.json`, `CONTENT`, history entries
  and the GET body, and never writes it; restore leaves it. New read-only tool `get_contest_brief` (15th) built from
  `COWRITER_FIELDS` (no prizes), with `summary` and `schedule` only when `today` is passed. A restore
  refused on an old version now returns the brief without prizes too. INSTRUCTIONS gain the three-premise rule.
  `prompts/premise.md` and `app/lib/prompts.mjs` (`npm run test:prompts`). Link rule `contestAction` in
  `app/lib/link-merge.mjs` (tested in `test:series`).
- New: decision record [[0004-contest-brief-through-the-connector]] (linked from `index.md` and `decisions/README.md`);
  plan and rehearsal record in `docs/plans/2026-12-13-contest-brief-connector/`. A note in 0001 points at 0004 (the
  brief is the one synced field where the browser's copy wins).
- Updated: [[contest-brief]] (step 2 section, the prizes trap now names the field list and the test), [[running]]
  (fifteen tools, the PUT shape, the hash, counts, `test:prompts`), [[recovery]] (restore leaves the brief),
  [[co-writer-governance]] (the premise rule in the authored instructions), [[engineering-brief-2026-12-07]] (one
  dated paragraph), `HANDOFF.md` (15 actions, test rows, open item 4), `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`,
  `mcp/README.md`, the change table in `docs/CLAUDE.md`. Every page citing the changed code was read against the
  1ef259f diff; line cites into `mcp/storyline-mcp.mjs`, `app/assistant-link.js` and `package.json` moved; verified_at
  moved to 1ef259f.
- Owner's decision after the build (code: "get_contest_brief: no published counts; schedule from a standing start"):
  the connector never learns publish status, so `publishedWords` and `publishedEpisodes` (always 0) and their note are
  gone from the payload; the schedule is worked out with 0 words and 0 episodes and carries the fixed note "Schedule
  from a standing start: the connector does not track published words. Progress lives in the studio's dashboard card."
  Plan (decision 6), [[0004-contest-brief-through-the-connector]] (consequences), [[contest-brief]], `mcp/README.md`
  and the rehearsal record (a dated note; live step 5 re-run, payload keys brief, summary, schedule, note) updated.
  Sending progress over the link is a later step (roadmap row 9). No check added or removed (the two that read the
  counts now assert them absent).
- Counts after the rebase on `main` at 6a089e8 (which brought `test:clipboard`, 14): `test:mcp` 157 to 171,
  `test:series` 87 to 98, `test:contest` 64 to 68, `test:prompts` 31 (new); sixteen suites, 1,057 checks.

## [2026-12-13] fix | contest brief connector: review fixes, then the rebase onto `main` at 0cc0420 (branch `feat/contest-brief-connector`, code at 6516812)

- Review fixes (code 6516812, the independent review's M1 and M2). M1: `connect()` in `app/assistant-link.js` dropped the
  brief's record whenever it was handed a series, which included "the open episode is missing on the connector" (a 409
  and the read paths), so a brief cleared in the studio was taken back by the next reconnect. The record now drops only
  when the connector's file went back or starts blank (`contestHadOnConnect` in `app/lib/link-merge.mjs`; `wentBack`
  is passed only from the went-back read). M2: a 400 "The contest brief was not saved" records that brief as refused
  (`contestNo` in `storyline-link-sync`), shows the connector's message once, and the rest of the send goes on at the
  next turn without `contest`; `sendableContest(raw, { refused })` treats that exact brief as not sendable until it
  changes. Both rules are tested in `test:series` (98 to 103); the wiring has live and browser rehearsal only.
- Docs for the fixes: [[0004-contest-brief-through-the-connector]] (a dated correction: the later link wins, not the later
  save; the two fixed behaviours in Consequences), [[contest-brief]], the plan (Known limits, Review table) and the
  rehearsal record (the M1 and M2 re-runs).
- Rebase onto `main` at 0cc0420 (PR #26, the ledger restore part). Conflicts were in `mcp/README.md`, `AGENTS.md`,
  `CLAUDE.md`, `HANDOFF.md`, `docs/decisions/README.md`, `docs/index.md`, `docs/log.md`, the engineering brief, [[recovery]]
  and [[running]]; both sides kept. Updated after it: `test:mcp` 186 (172 on `main` plus this branch's 14), `test:series`
  103, `test:contest` 68, `test:prompts` 31; sixteen suites, 1,078 checks (`main` had fifteen and 1,013). Restore keeps
  leaving the brief alone and brings the ledger back only when named; [[0004-contest-brief-through-the-connector]] and
  [[0005-ledger-restore-part]] now link each other's number, and the line cite `mcp/storyline-mcp.mjs:211` in
  [[0003-ledger-row-cap]] (the history entry's `prev`) moved to `:217`, which the earlier pass had missed.
- Open (HANDOFF item 10): the STATE ledger's record (`ledgerJ`) still drops on an open-episode-missing reconnect, the
  flaw fixed for the brief; a removed row could come back that way. Plan, Known limits.

## [2026-12-14] build | ledger reconnect record and the Contest brief pace card on the series map

- Owner chose both open pieces after PR #27 merged into `main` at 365776e. Plan:
  `docs/plans/2026-12-14-ledger-reconnect-and-map-pace/plan.md`. Branch `feat/ledger-reconnect-map-pace`.
- Ledger: new `ledgerHadOnConnect({ version, wentBack })` in `app/lib/packet.mjs`; `connect()` in
  `app/assistant-link.js` now clears the ledger's record only when the connector's file starts blank or went back,
  not on every reconnect that is handed a series. A row removed in this browser is sent again after a reconnect for
  a missing open episode instead of being adopted back. Three checks in `app/lib/packet.test.mjs` (52 to 55).
- Map: `/create/map/` renders the dashboard's Contest brief card above the map, from the same `briefCard` call with
  the saved brief, the episodes document and the local day, with a link to the contest page. `.smap-contest` in
  `app/seriesmap.css` adds spacing and the small-screen button alignment only; no new colours or font values.
- Gates on 2026-12-14, Node v24.22.1: all sixteen `test:*` scripts, 1,081 checks, 0 failed (1,078 before);
  `npm run build` exit 0; `npm run lint:prose` exit 0 (no manuscript folders). `test:packet` 55, `test:map` 56,
  `test:briefcard` 60, `test:series` 103. No browser rehearsal of the map card (not verified).
- Docs: [[running]] (the map card, the reconnect rule, counts), [[contest-brief]] (the card on both pages),
  [[0002-publish-gate-ledger]] (a dated note on the reconnect record), `HANDOFF.md` (PRs 22 to 27 from `gh pr list`,
  counts, open items 4, 10 and 11) and this plan. Known limit: the map builds the card on mount, so a brief saved in
  another tab shows there on the next open.

## [2026-12-29] ship | ledger reconnect record and the map pace card, alone (PR #29, branch `fix/ledger-reconnect-map-pace`, code at 924072c)

- 924072c shipped without the owner's later uncommitted work on `feat/ledger-reconnect-map-pace` (save-time warnings
  for the brief, publish progress over the link): a worktree from 924072c, rebased on `origin/main` at 365776e (a
  no-op, 924072c's parent). Plan: `docs/plans/2026-12-14-ledger-reconnect-and-map-pace/plan.md`.
- Independent review (CONTRIBUTING rule 11): `ledgerHadOnConnect` mirrors `contestHadOnConnect`; only the poll that
  finds the file went back passes `wentBack`, so the open-episode-missing 409 and read keep the ledger's record. No
  code defect found. Recorded as a known limit: a restore naming the `ledger` part that also drops the open episode
  now lets the restored ledger win over an unchanged browser ledger (undoable from the pre-restore copy).
- Browser rehearsal (rule 10), script outside the repo: two editor tabs, tab 1 removes its only STATE row while
  another client removes tab 1's open episode on the connector. 924072c: the row stayed removed in both tabs, in
  storage and on the connector, and the episode went back. A control build of the parent's link: the row came back
  everywhere. The series map card matched the dashboard's pace line with a brief, and showed the no-brief and
  unreadable-brief states. Transcript lines in the plan's Verification.
- Gates on 2026-12-29, Node v24.22.1: sixteen `test:*` scripts, 1,081 checks, 0 failed; `npm run build` exit 0;
  docs-lint ends "ok - no broken links, orphans, broken sources, frontmatter or citation problems" with no stale
  section (12 stale before this pass).
- Docs: the plan (branch, the 53 to 55 check numbers, the duplicate source, Risks, Verification), `HANDOFF.md`
  (header, test-run line, open items 4 and 10: no "working tree"; the save warnings stay listed as next, not built),
  [[engineering-brief-2026-12-07]] (PR #27 merged, this PR's counts, roadmap item 8 done),
  [[2026-12-07-update-handoff]] (`app/assistant-link.js:302` to `:306`, the older-connector notice, one line lower
  after 924072c). Stamp only, re-read against 924072c's diff with nothing in the prose changed by it:
  [[0001-rule-of-truth-for-series-data]], [[0002-publish-gate-ledger]], [[0003-ledger-row-cap]],
  [[0004-contest-brief-through-the-connector]], [[0005-ledger-restore-part]], [[a6-route-a-design]],
  [[co-writer-governance]], [[contest-brief]], [[recovery]], [[running]].

## [2026-12-16] docs | connector setup for Gemini CLI, Kimi Code CLI, Grok Build and Codex CLI, with ready-to-copy config files (branch `docs/connector-clients`)

- `mcp/README.md` gains "Other assistants": the commands and config shapes for the four tools, taken from each tool's
  own documentation (read 2026-12-16, sources cited there), plus the shared-file and one-link-holder notes read from
  `mcp/storyline-mcp.mjs` (each client spawns its own process over one `series.json`; the first holds `:4723`, a later
  one logs `EADDRINUSE` and runs over stdio; no file lock). [[running]] section 2 carries the same in brief.
- New `docs/operations/clients/` with `gemini-settings.json`, `kimi-code-mcp.json`, `grok-config.toml`, `codex-config.toml` and the page
  [[connector-clients]] saying where each goes, linked from the index (named so because a `README.md` would repeat the
  stem of the decisions README, which docs-lint refuses).
- Docs only, nothing rehearsed. State on 2026-12-16: every config file holds both servers (Craft Anything and Storyline). Codex CLI is installed and `codex mcp list` shows both; the Gemini, Grok and Kimi command-line tools are not installed yet (their config folders come from desktop apps), so those entries wait for an install. The connector answers a tool list (15 actions) when started with the configured command.
  No command or file has been run against the connector (CONTRIBUTING rule 19). Grok's docs pages carry "SpaceXSI Docs"
  branding and the host could not be fully verified as xAI's; the page says so.
- Codex CLI added as the fourth assistant (OpenAI; `~/.codex/config.toml`, a `[mcp_servers.storyline]` table with
  `command`, `args` and `startup_timeout_sec = 30`; `codex mcp add` and `codex mcp list`). Shape and commands checked
  against https://developers.openai.com/codex/mcp, fetched 2026-12-16; install lines from the `openai/codex` README.
  `codex-config.toml` parse-checked with `tomllib`. State as in the line above.

## [2026-12-29] fix | post_review names the version the reviewer read

- The ChatGPT review of 2026-12-28 (finding 1) reproduced a gap: `post_review` stamped the review against whatever text
  was stored when the post arrived, so a review read at version 1 and posted after the writer typed (version 2) read as
  current (`staleFor` false) for text the reviewer never saw. Reproduced again on `origin/main` at 365776e.
- Fix (`mcp/storyline-mcp.mjs`, `checkReviewVersion`): `post_review` requires `base_version`, the version read. Any
  other version is refused with nothing stored ("The text changed since you read it (version 1 to 2). Read it again,
  then post.", `code` 409; a newer one gets its own sentence, also 409); a missing or malformed one is refused with
  `code` 400 and a sentence naming `base_version`. The stamp comes from the text at `base_version`, which is the stored
  text whenever a post is accepted. Series-wide, so it can refuse a post whose episode text did not change, never accept
  one whose text did. The tool description and the concise instructions tell the co-writer to pass the version it read.
  The browser's staleness check is unchanged.
- Tests: `test:mcp` 186 to 191 (190 with no non-loopback network address); every existing `post_review` call passes
  the version, and `test:gate`'s connector post too. Sixteen suites, 1,083 checks.
- Docs: [[running]], [[co-writer-governance]] (a dated note), `mcp/README.md`, `HANDOFF.md`. Plan and live rehearsal:
  `docs/plans/2026-12-29-post-review-version-check/`. In [[running]] two line cites into the connector moved to the
  current lines (the launch, `:1099-1102`; the port-in-use log, `:1092`).
- docs-sync after the fix commit a81bc63: the 13 pages it made stale were read for claims the change touches and
  moved to `verified_at` a81bc63; line cites into the connector moved in [[0003-ledger-row-cap]] (`:608`),
  [[engineering-brief-2026-12-07]] (`:1011`, `:1031`) and [[2026-12-07-update-handoff]] (`:1033`); [[a6-route-a-design]]
  gets a dated note closing its "Known limitation" (the stamp was the draft at post time, not the draft read).
- Open for the owner: `base_version` beside the other tools' `expected_version`; whether the 409 sentence should say
  "series" rather than "text" when only the bible changed; a per-episode review revision if refusals prove frequent.

## [2026-12-29] fix | post_review: refusals return the current text (review fixes)

- The independent review of the version check came back CONDITIONAL. The 409 now carries the episode's current `text`
  and `title` and its sentence reads "The series changed since you read it (version 1 to 2). The current text is
  included; read it, then post with base_version 2." The 400 sentences and data no longer quote the current version
  number, and a `base_version` above `Number.MAX_SAFE_INTEGER` (1e300 passes `Number.isInteger`) is refused with a
  plain 400. No `expected_version` alias.
- Honesty: the connector cannot prove a reading. The stamp is "the text at the version the co-writer names"; a client
  that echoes the version without reading cannot be caught by any connector. Recorded as a known limit, with the
  reviewer's retry probe, in `docs/plans/2026-12-29-post-review-version-check/plan.md`. Wording changed in
  [[co-writer-governance]], [[a6-route-a-design]] and `mcp/README.md`.
- Tests: `test:mcp` 191 to 192 (191 with no non-loopback network address): the 409 payload check, and 1e300 in the 400
  list. Sixteen suites, 1,087 checks after the rebase onto `main` at 3b4dde7 (1,081 there). Line cites into the connector moved by six lines in [[running]], [[0003-ledger-row-cap]],
  [[engineering-brief-2026-12-07]] and [[2026-12-07-update-handoff]].

## [2026-12-29] chore | hygiene and gates: review handoffs, lint:js, server headers, browser harness (branch `chore/hygiene-and-gates`)

- Plan: `docs/plans/2026-12-29-hygiene-and-gates/plan.md`. Rebased onto `main` at ea21518 (after PRs #28, #29 and #30).
- **Review handoffs filed** under `docs/handoffs/` with wiki frontmatter (`type: handoff`, the commit each reviewed as
  `verified_at`, GitHub permalinks to the files each cites) and a one-line "kept for the record, not updated" note; the
  owner's text is unchanged, checklists included. Linked from `docs/index.md` under "Review handoffs (December 2026)":
  [[Handoff - Baseline Review ao 12.14.26]], [[Handoff - Baseline Review ao 12.14.26 (Fable 5.2)]],
  [[Handoff - Baseline Review ao 12.14.26 (Grok)]], [[Handoff - Baseline Review ao 12.14.26 (Kimi 3.1)]],
  [[Handoff - Baseline Review ao 12.17.26 (Astra 6.3)]], [[Handoff - Writers-lounge-gemini-review 12.28.26]],
  [[2026-12-28-pipeline-integration-handoff]] (its own `code:` list moved to `reviewed_files`, so the frozen page is never
  stale) and [[STORYLINE_ENGINEERING_HANDOFF_2026-12-28]]. No rename was needed: docs-lint accepts the stems.
- **Not copied:** `docs/handoffs/ChatGPT/Handoff - Writers-lounge-gemini-review 12.16.26.md` is byte-for-byte the same as
  the Astra 6.3 page (`cmp` exit 0, 12,777 bytes each). The file stays in the owner's main tree, untouched.
- The owner's plan `docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md` committed as written (it had frontmatter).
- **`lint:js`** (`eslint.config.mjs`, ESLint 10): `no-undef` and `no-unused-vars` only, as errors, over `app`, `mcp` and
  `scripts`. On main it found 30 problems: 12 were the editor pages' `react-hooks/exhaustive-deps` disable comments
  naming a rule ESLint did not know (a stub rule now declares it), 11 were `const { field: _x, ...rest }` field drops
  (`ignoreRestSiblings`), and 7 were dead code in five files, removed: `DURABLE` in `app/lib/backup.test.mjs`, `isObject` in
  `app/lib/schedule.mjs`, `PHRASES`, `GENRES` and `CONTESTS` in `app/page.jsx`, `typed` in `app/ui.jsx`, `isEpisodeId`
  in `mcp/storyline-mcp.mjs`. [[contest-brief]]'s three `schedule.mjs` line numbers moved up by one.
- **Server** (`scripts/serve-core.mjs`, `npm run test:serve`): immutable cache for `/_next/static/`, `no-cache` for
  everything else (HTML, page-data `.txt`, artwork), nosniff and Referrer-Policy everywhere, and `/.//create` now redirects to `/create/` (it sent `//create/`, a
  protocol-relative address). [[running]] section 1.
- **Browser harness** (`npm run test:harness`): [[running]] section 4, "The browser harness".
- **CI**: `lint:js` step, build before the tests, Chromium installed for the harness, docs-lint blocking.
- `package.json` name `writers-lounge-storyline` (nothing imported the old name), `engines` `>=22.13` (what ESLint 10 needs on the 22 line); root `README.md`.
- `package.json` `overrides` pins `sharp` (next's optional image dependency) to `^0.35.6`; the lockfile moved sharp and its
  `@img` platform packages only, `next` stays 15.5.29. `npm audit fix` not run: it also moves `next`. `npm audit` still
  reports 2 (1 moderate, 1 high), both `postcss` through `next`; the fix is `next` 16, a breaking change, left open.
- Gates on 2026-12-29, Windows, Node v24.22.1: eighteen `test:*` scripts, 1,184 checks, 0 failed, 0 SKIP
  (`test:serve` "68 passed, 0 failed", `test:harness` "29 passed, 0 failed" with Google Chrome 159); `npm run lint:js`
  exit 0; `npm run build` exit 0 ("Exporting (2/2)"); docs-lint "ok - no broken links, orphans, broken sources,
  frontmatter or citation problems", no stale section.
- Docs: `HANDOFF.md` (Node, the scripts table, PRs #28 and #29, open items 6, 11 and 14), `CONTRIBUTING.md` rule 5,
  `.github/pull_request_template.md`, [[running]], [[engineering-brief-2026-12-07]] (CI, PR #27 merged, recommendation
  7), [[recovery]] (Node 22.13), [[2026-12-07-update-handoff]] and [[writing-studio-parity-spec]] (dated notes). Stamp
  only, re-read against this branch's diff (an unused import removed from `mcp/storyline-mcp.mjs` line 29, no line
  moved; `package.json` lines they do not describe): [[0001-rule-of-truth-for-series-data]], [[0002-publish-gate-ledger]],
  [[0003-ledger-row-cap]], [[0004-contest-brief-through-the-connector]], [[0005-ledger-restore-part]],
  [[a6-route-a-design]], [[co-writer-eval]], [[co-writer-governance]], [[connector-clients]].
- Review follow-ups (independent review, ACCEPT with findings): `scripts/serve.mjs` decides "run as a program" with
  `isMainModule` (`scripts/serve-core.mjs`), which compares real paths on both sides, so starting it through a junction
  or symlink no longer exits 0 silently (the old check compared the resolved module path with the unresolved
  `process.argv[1]`); every file outside `_next/static/` (HTML, Next's page-data `.txt` files, artwork) is now `no-cache`
  and only `_next/static/` is immutable; the CI job has `timeout-minutes: 30`; the harness gives the smoke run ten
  minutes (then kills it and prints FAIL), waits 200 ms between connector probes on a non-200 answer as well as on a
  refusal, and removes its temporary folder on Ctrl+C. `test:serve` 58 to 68, eighteen suites, 1,184 checks. Known limit
  kept, not fixed: the ESLint config merges browser and node globals (plan, "Known risks").

## [2026-12-29] fix | editor safety: publish checks its save, guarded leaving, Unicode Fix, Replace storyboard (branch `fix/editor-safety`, code at 190b0ae)

- Publish: `doPublish` showed Published and opened the voice step before the save was known; with storage refused the
  page said Published while the episode stayed a draft. Now `publishOutcome` (`app/lib/gate.mjs`) decides: only a kept
  save shows Published and the voice step; a refused one leaves the status and says "Not published. This browser
  refused to save. ..." (the NOT SAVED badge's sentence).
- Leaving: Back, Previous, Next and the episode menu run the New episode guard (`beforeLeave`) before they navigate;
  with unsaved text that can't be stored (or a draft streaming in) the page stays and says "This episode has unsaved
  text; copy it first". They stay links (Enter works; new-tab clicks are left to the browser).
- Fix: `wordRe` used `\b` (A to Z only), so spans with curly quotes, accents or a closing period never matched, and
  "caf" matched inside "café". It now puts a Unicode letter boundary only at an edge where the span itself has a
  letter. `applyFix` does every Fix and refuses a span that isn't in the draft as a word, for the counted review too
  (before, its Fix marked an item fixed with nothing changed). `test:gate` 64 to 88.
- Dashboard: "New series" is "Replace storyboard" (owner decision E3) with the line "Starts a new storyboard. Your
  episodes, story bible, STATE ledger and contest brief stay."; shown only when there is a storyboard.
- Built on `main` at 365776e as f7146d4; PRs #29 and #28 merged meanwhile, so the code commit was cherry-picked onto
  dc7afec (a36c24a) and then onto 3b4dde7 as 190b0ae, with no conflict, and the docs were redone on that base.
- Browser rehearsal against this build and a control build of `main` at dc7afec (the same app as 3b4dde7): `docs/plans/2026-12-29-editor-safety/rehearsal.md`.
  Plan, decisions and known limits: `docs/plans/2026-12-29-editor-safety/plan.md`. Docs: [[co-writer-governance]] (the
  gate's functions and count), [[running]] and `mcp/README.md` (count), `HANDOFF.md` (page table, count, item 13);
  `verified_at` moved to 190b0ae on the seven pages that cite the changed files, after checking each against the change.
- Gates on 190b0ae: every `test:*` script, 0 failed (`test:mcp` 186, `test:gate` 88, `test:map` 56, `test:scaffold`
  14, `test:eval` 158, `test:style` 23, `test:pack` 63, `test:packet` 55, `test:store` 68, `test:backup` 60,
  `test:series` 103, `test:contest` 68, `test:schedule` 58, `test:briefcard` 60, `test:clipboard` 14, `test:prompts`
  31; sixteen suites, 1,105 checks); `npm run build` exit 0; docs-lint ok with no stale page; no em dash added.
- Open for the owner (HANDOFF item 13): the action with no storyboard, the `/create/` title and the chat's "Start a new
  series" confirm, Clear episode's save check, the browser Back button and tab close.
- Review fixes (independent review, CONDITIONAL; code commit 515d956, 2026-12-29): leaving also guards the title (a
  refused title save keeps the page: "This episode's title is not saved; copy it first") and the `pagehide` flush
  retries the title when the text is unchanged; a refused Publish no longer leaves `series:status` in the NOT SAVED
  keys; a damaged or missing stored story is said as that ("Not published. This episode could not be saved (the stored
  story is damaged or missing). Download a backup from the dashboard.") instead of blaming the browser
  (`updateSeriesDoc` returns a `reason`, `publishOutcome` takes it); a test pins the edge rule of `wordRe`
  (`x“Hello”`, `Mr.Grant`); the episode menu's links open on Space; the dashboard's empty card says "No storyboard yet.
  Your episodes are kept." when episodes with writing are stored. `test:gate` 88 to 93, `test:store` 68 to 70 (sixteen
  suites, 1,112 checks). Plan Known limits gained the Unicode edges. Rehearsal addition: `rehearsal.md`, "Review fixes".

## [2026-12-29] chore | editor safety rebased onto main at 09b59f2 (PR #31 merged)

- The branch `fix/editor-safety` was rebased onto `main` at 09b59f2; the two code commits are now 87bcad1 (was 190b0ae)
  and b0fca41 (was 515d956), so the commit names above are the pre-rebase ones. The conflicts were `verified_at` lines
  (main's stamps kept, then the ten stale pages and the plan and rehearsal moved to b0fca41 after the earlier checks
  against the same code), `HANDOFF.md` (main's lint:js row and test:mcp 192 kept, test:gate 93; items 13 editor safety,
  14 docs drift, 15 the hygiene branch, now merged) and this log (both sides kept, this branch last).
- Gates on the rebased branch: eighteen `test:*` scripts, 1,215 checks, 0 failed (`test:mcp` 192, `test:gate` 93,
  `test:store` 70, `test:serve` 68, `test:harness` 29); `npm run lint:js` exit 0; `npm run build` exit 0.

## [2026-12-14] build | Contest brief save warnings

- Owner chose the next contest item after the reconnect and map work was committed at 924072c. Plan:
  `docs/plans/2026-12-14-contest-brief-save-warnings/plan.md`. Uncommitted on `feat/ledger-reconnect-map-pace`.
- New pure `briefWarnings(brief, today)` in `app/lib/brief-card.mjs` checks valid briefs for passed entry and word
  dates, rules last read over 30 days ago, a chosen rubric with no items, and a pace above two episodes a day. Before
  opening it measures from the opening day; a closed brief gets date advice rather than an impossible pace.
- `/create/contest/` saves valid briefs with the advice below the form and says "Saved with warnings". Invalid briefs
  still do not save; a refused browser write still says "Not saved". Clear removes the advice too. Warning styling
  reuses the purple token. (Corrected 2026-12-29: this was not true of the tree it describes. The page imported
  `briefWarnings` and never called it, and there was no warning style; see the entry of 2026-12-29.)
- Gates on 2026-12-14: all sixteen `test:*` scripts, 1,095 checks, 0 failed. `test:briefcard` 74 (14 new checks),
  `test:contest` 68, `test:schedule` 58. `npm run build` and docs-lint were not recorded. No browser rehearsal; the
  pure rules and the static export were the verification.
- Docs: [[contest-brief]] (the save rules), [[running]] (the page behaviour and counts), `HANDOFF.md` (the completed
  contest item) and this plan.

## [2026-12-29] build | Save-time warnings wired; publish progress over the link

- Owner decisions: E1 "finish, do not park" (the two half-built features in the working tree after 924072c) and E2
  (an episode's published words are the words it had when Publish was clicked). Branch
  `feat/save-warnings-and-publish-progress` from 924072c, in its own worktree; the working-tree diff was applied there.
  Plans: `docs/plans/2026-12-14-contest-brief-save-warnings/plan.md` (status corrected: the page never called the rule)
  and `docs/plans/2026-12-29-publish-progress/plan.md`; rehearsals in `rehearsal.md` beside the second.
- Save warnings: `/create/contest/` calls `briefWarnings` after a successful write, says "Saved with warnings" and
  lists the advice (`.cb-warnings`, purple token); Clear and the next Save remove it.
- Publish progress: `publishProgress` (`app/lib/brief-card.mjs`) crosses the link when it changed
  (`progressToSend`, `progressHad`, `progressRefusal` in `app/lib/link-merge.mjs`; `remoteProgress` in
  `app/assistant-link.js`, which was used undeclared); the connector checks it with `cleanPublishProgress`
  (`app/lib/packet.mjs`; it was called but did not exist), serves it on GET, keeps it in history and on restore, and
  `get_contest_brief` plans from it. The content hash adds it only when set: the working-tree version dropped the wrong
  field and would have changed every hash on update; two hashes from 365776e are now pinned in `test:mcp`.
- Published count: `status.publishedWords` stamped at Publish (`publishedWordsOf`, `app/lib/series-doc.mjs`; schema
  stays 2); the card, the dashboard, the map totals and the progress use it.
- Gates on 2026-12-29: sixteen `test:*` scripts, 1,135 checks, 0 failed (`test:mcp` 194, `test:series` 120,
  `test:packet` 61, `test:briefcard` 81, `test:map` 58, the rest unchanged); `npm run build` exit 0; docs-lint ok.
  Live and browser rehearsals passed (verbatim in the rehearsal record).
- Docs: [[contest-brief]], [[0004-contest-brief-through-the-connector]] (dated update), [[running]], `mcp/README.md`,
  `HANDOFF.md` (item 4, counts), `CLAUDE.md` and `AGENTS.md` (keys, counts), the two plans.
- Rebased onto `main` at 3b4dde7 (PR #29 shipped 924072c; PR #28, connector clients): the code commit's patch is
  unchanged (`git patch-id`); conflicts only in docs, both sides kept (main's log entries ahead of this one).
  [[recovery]] names the publish progress as never restored and in `series.json`. Stamp only, re-read against this
  branch's diff with nothing in the prose changed by it: [[0001-rule-of-truth-for-series-data]],
  [[0002-publish-gate-ledger]], [[0003-ledger-row-cap]], [[0005-ledger-restore-part]], [[2026-12-07-update-handoff]],
  [[a6-route-a-design]], [[co-writer-governance]], [[connector-clients]], [[engineering-brief-2026-12-07]],
  [[writing-studio-parity-spec]].

## [2026-12-29] fix | publish progress record after the independent review (CONDITIONAL, one High)

- High finding, reproduced by the reviewer in a browser: the progress record lived in memory and was cleared on every
  connect, so a fresh browser with nothing published (publish status never crosses the link) sent `{ 0, 0, null }`
  over the first browser's 1100/1, and each reload in either browser flipped it (a version and a history entry each).
- Fix (code c675b0a): the record is `progJ` (and `progNo` for a refused count) in `storyline-link-sync`, kept across
  reloads and reconnects and dropped only when the connector's file went back or starts blank
  (`progressHadOnConnect`, the brief's rule). `progressToSend` sends only when the count differs from the connector's,
  changed since the record, and this browser has published something or its record shows a count of its own above
  zero (so the author may lower or clear it). `progressHad` no longer drops the record for an older connector.
- Comment in `publishProgress` (`app/lib/brief-card.mjs`) corrected: two hand-edited `publishedWords` stamps can sum
  past the safe integer; the connector then refuses and the link's refusal path holds that count back.
- Known limit recorded in [[contest-brief]], [[0004-contest-brief-through-the-connector]] and the plan: progress
  reflects the browser that publishes; syncing publish status is a later step.
- Tests: `test:series` 120 to 127 (fresh browser over 1100/1, more publishes, lowering to zero, reconnects, went back,
  two browsers over 10 rounds with a reconnect before every round). Mutations: no published gate (5 failed), the record
  wiped on every connect (3), never dropped on went back (1), no lowering (2), no record check (3).
- Browser rehearsal (verbatim in the rehearsal record): fresh B sends no progress and the connector keeps 1100/1;
  three reloads each send no progress and add no history entry (the version moves on the pre-existing resume send of
  the open episode); A clears its published episode and sends the zeros once.
- Docs: [[contest-brief]], [[0004-contest-brief-through-the-connector]], [[running]] and `HANDOFF.md` (count), the plan
  and the rehearsal record. Stamp only (verified_at to c675b0a), re-read against that diff with nothing in the prose
  changed by it: [[0001-rule-of-truth-for-series-data]], [[0002-publish-gate-ledger]], [[0003-ledger-row-cap]],
  [[2026-12-07-update-handoff]], [[a6-route-a-design]], [[recovery]], [[engineering-brief-2026-12-07]] (it cites 0002,
  so a follow-up commit moves its stamp past this one).
- Not rebased or pushed: `main` will move (the editor-safety branch lands first).

## [2026-12-29] chore | rebased onto main at 994cc11 (PRs #30 to #32 merged); publish path merged

- Conflict in `app/create/episode/page.jsx` `doPublish`: kept PR #32's `saveEpisodeResult` and `publishOutcome`, and
  put `publishedWords: words` into the `next` status they save, so the stamp is kept only when the save is (a refused
  save leaves the status, and the badge, as they were). Docs conflicts (HANDOFF, log, running, brief, 0004,
  `mcp/README.md`): both sides kept, this branch's entries last; counts re-measured.
- Gates on the rebased branch: eighteen `test:*` scripts, 1,276 checks, 0 failed (`test:mcp` 200, `test:series` 127,
  `test:briefcard` 81, `test:packet` 61, `test:map` 58, `test:gate` 93, `test:store` 70); `npm run lint:js` exit 0;
  `npm run build` exit 0.
- Browser rehearsal run again on the merged publish path (`docs/plans/2026-12-29-publish-progress/rehearsal.md`,
  dated addition): 2a to 2c and 3a, 3b passed; the refused publish stamps nothing, shows no Published badge and sends
  no progress.

## [2026-12-29] build | the connector at scale: history as changes, a lock across processes, poll cache, 413 (branch `feat/connector-scale`, code at 8896bbd, not pushed)

- The owner's five decisions for a 100,000-word series (about 60 episodes) with a full ledger, built in one code
  commit on `main` at dc7afec: the history keeps its newest entry whole and older ones as diffs (`mcp/history.mjs`,
  new `test:history`, 20 checks), rewritten once after a byte-for-byte `series.pre-history-<time>.json`; a write lock
  `series.lock` shared by every connector process, with `series.json.<pid>.tmp` (`mcp/file-lock.mjs`; 503 or a plain
  tool error after 5 s; stale after 10 s); a poll cache on `GET /series`; a 413 that keeps the connection. Decision
  record [[0008-history-as-changes]]; plan and rehearsal `docs/plans/2026-12-29-connector-scale/`.
- Measured with a live connector (60 episodes of 1,650 words, five-scene plans, 360 state rows of 400 characters, 180
  threads of 240, 40 bible entries, 20 saves through the link): `series.json` 19,816,111 bytes at `main`, 1,882,943
  on the branch. `MAX_POINT_BYTES` stays at 20 MiB (19,088,577 bytes of headroom).
- Two connector processes, 50 concurrent PUTs: 50 successes, 50 distinct versions, the version rose by 50. With the
  lock bypassed in a build, the suite's two-process check lost 3 to 7 of 12 appends in each of three runs.
- Gates: seventeen `test:*` scripts, 1,113 checks (`test:mcp` 198); build and docs-lint quoted in the pull request.
- Docs: [[recovery]] (file table: the history line, `series.pre-history-<time>.json`, `series.lock`,
  `series.json.<number>.tmp`; several Claude windows; older connectors), [[running]], `mcp/README.md`, `HANDOFF.md`
  (open item 14; items 6 and 7, npm audit and the unbuilt map features, do not touch this), [[engineering-brief-2026-12-07]]
  (recommendation 6, the history-size risk), [[0003-ledger-row-cap]] (a pointer to 0008 for its size figures),
  `docs/decisions/README.md`, `docs/index.md`, `CONTRIBUTING.md` (seventeen scripts). Line citations moved:
  [[0003-ledger-row-cap]], [[engineering-brief-2026-12-07]], [[2026-12-07-update-handoff]], [[running]]. Stamp only,
  re-read against the diffs of 27d257b and 8896bbd: [[0001-rule-of-truth-for-series-data]], [[0002-publish-gate-ledger]],
  [[0004-contest-brief-through-the-connector]], [[0005-ledger-restore-part]], [[a6-route-a-design]], [[co-writer-eval]],
  [[co-writer-governance]], [[contest-brief]], [[writing-studio-parity-spec]].
- An adversarial review of 27d257b by a separate agent found a read-then-write outside the lock (migration and
  recovery), a diff whose base was lost being rebuilt against the wrong entry, keys named like Object's own properties,
  an unlocked fallback on a permission error, and duplicate pre-history copies; 8896bbd fixes each (table in the plan).
  The rehearsal and the measurements were run again at 8896bbd.
- Left for the owner: `CLAUDE.md` and `AGENTS.md` still say `test:mcp` 186; a review by a person or the engineering
  team (rule 11); a browser rehearsal, if wanted (the browser code did not change).

## [2026-12-29] fix | the connector at scale: second review fixes (branch `feat/connector-scale`, code at 668f238, not pushed)

- A second independent review of d25c179 (CONDITIONAL) and its fixes, one code commit: the rename over `series.json`
  retried on EPERM, EBUSY or EACCES (10 tries, 20 to 200 ms), then a 503 "Another program is reading the story; try
  again." (a tool a plain refusal), never 500, and the copy to `series.bak` retried with its failures counted; history
  diff entries stored as `{ kind: "diff", of, at, by, note, base, patch }` with no top-level `version`, so a dc7afec
  connector lists only the newest entry (its ledger restore from a diff point had cleared the ledger); the poll key
  `ino:size:mtimeNs:ctimeNs` from `statSync` bigint; a lossy-encoder test for `compactHistory`'s exactness check;
  `series.lock.<pid>-<hex>.stale` and `.probe` files older than 10 s removed at start. Table in the plan.
- Rehearsed (record parts 4 to 6): the editor in headless Chrome against a live connector, a lock held 7 s by a second
  process (503 at +6.9 s, waiting label, linked again at +10.1 s with the words intact; then ten idle polls, 204, zero
  file reads); the reviewer's older-connector ledger script before and after; an older connector's save read back; the
  reviewer's 40 s two-connector run (111 PUTs 200, none 500).
- Mutation checks: one rename try fails both reader checks; no sweep fails the sweep check; no exactness check fails
  its `test:history` check.
- Gates at 668f238: seventeen `test:*` scripts, 1,120 checks (`test:mcp` 202, `test:history` 23).
- Docs: [[0008-history-as-changes]] (the diff entry shape, the retry and its 503, the sweep, the poll key; "An older
  connector sees only the newest whole entry; it cannot use or misread the others"), [[recovery]] (the two lock files
  in the table, another program holding the file, the older-connector sentence), [[running]], `mcp/README.md`, the
  plan and rehearsal, `HANDOFF.md` (item 14), [[engineering-brief-2026-12-07]], [[0003-ledger-row-cap]] (function names
  in place of line numbers).
- `CLAUDE.md` still says `test:mcp` 186: it is the agents' own instruction file, which an agent does not edit on another
  agent's request; the line is left for the owner.

## [2026-12-29] rebase | the connector at scale onto `main` at 0168955 (branch `feat/connector-scale`, code at cc16c1e, not pushed)

- Rebased onto `main` at 0168955 (PRs #30 to #33: the post_review version check, hygiene and gates, editor safety, save
  warnings and publish progress). The commits before the rebase onto `main` at 0168955 are, after it: 27d257b as e8ac0e2, 8896bbd as 1291bad, d25c179 as 8f9e83d, 668f238 as 256acaa and 9c5a5af as 6508d0a; the rebase added 4ca4396 (a test of main's that read raw history entries now reads them rebuilt) and cc16c1e (an unused import `lint:js` refused).
- Conflicts and how they were resolved, both sides kept: `mcp/storyline-mcp.mjs` imports (this branch's, a superset)
  and the link PUT (main's `publishProgress` block moved inside the locked callback, answering through `reply`);
  `mcp/test.mjs` (main's two publish-progress hash checks kept beside this branch's stricter 413 check, which replaces
  main's; main's publish-progress section kept, with this branch's comment on rebuilt history entries); the docs
  (`HANDOFF.md`, [[running]], [[engineering-brief-2026-12-07]], `mcp/README.md`, [[recovery]], `CONTRIBUTING.md`, this
  log): main's text kept and this branch's added; `verified_at` lines and line citations taken from main, then set
  again against cc16c1e.
- Found after the rebase: main's check that history entries carry `publishProgress` read the raw entries, which now
  are diff entries (4ca4396 reads them rebuilt); `lint:js` refused an unused import this branch had added (cc16c1e).
- Line citations into the connector set to the rebased lines: [[0003-ledger-row-cap]] (`:738`),
  [[engineering-brief-2026-12-07]] (`:1168`, `:1197`), [[2026-12-07-update-handoff]] (`:1197`), [[running]]
  (`:1274-1279`, `:657-673`, `:1267`).
- Gates at cc16c1e: `npm ci`; `npm run lint:js` exit 0; nineteen `test:*` suites, 1,315 checks (`test:mcp` 216,
  `test:history` 23); `npm run build` exit 0. The browser rehearsal and the older-connector script were run again
  (rehearsal part 7), the latter also with a `main` 0168955 connector as the older one.
- `AGENTS.md`: the scripts list and the measured `test:mcp` count. `CLAUDE.md` is left for the owner (see the entry above).

## [2026-12-29] fix | two tabs of one browser, and a stable migration id (branch `fix/two-tab-document-merge`)

- Two tabs: a save now goes through `mergeEpisodePatch` (new `app/lib/doc-merge.mjs`) on the document as stored now,
  by episode id and field; when another tab saved the same text or title since this tab last stored or took it in,
  this tab's save wins and the other tab's text or title is appended to Notes first (`updateSeriesDoc`'s new
  `beforeWrite` in `app/store.js`; a refused copy stops the save). Notes merge by appending (`mergeNotes`, `saveNotes`,
  `appendToNotes`) and the editor's storage listener takes in Notes and the open episode's title (`shouldAdopt`).
  Decision record [[0006-two-tab-document-merge]]; [[0001-rule-of-truth-for-series-data]] has a dated note.
- Stable migration id: `migrateFlat` (`mcp/series-file.mjs`) makes the migrated episode's id from the file's text
  (`ep-migrated-<FNV-1a>`) and its times from the file's `updated`, so every read of a file whose pre-migration copy
  can't be written shows the same episode and content hash, and the migration that lands later keeps the id.
- Tests: `test:series` 103 to 115, `test:store` 68 to 75, `test:mcp` 186 to 188 (one more check skipped where the
  account can create files in a denied folder); sixteen suites, 1,099 checks. Mutations (the conflict check off, the
  append rule off, a random migration id) fail 4, 5 and 2 of the new checks.
- Browser rehearsal (rule 10): `docs/plans/2026-12-29-two-tab-merge/rehearsal.md`, with a control run on `main` at
  365776e that loses tab A's text (scenario 2) and tab A's note (scenario 3). A probe with both tabs typing Notes in
  the same instant comes through whole in 2 of 5 rounds here (0 of 5 on `main`): the no-lock race 0006 records.
- Docs: [[running]] (Episodes, Save; test counts), `mcp/README.md`, [[README]] and `docs/index.md` (0006), `HANDOFF.md`
  (item 1, counts), the Phase 2 plan's two known risks (dated notes). Plan: `docs/plans/2026-12-29-two-tab-merge/plan.md`.

## [2026-12-29] fix | two tabs: a queued Notes or title save for a value the screen no longer shows (review fix)

- An independent review of `fix/two-tab-document-merge` (CONDITIONAL, one Medium): a Notes save queued for one render
  still ran after another tab's Notes were taken in, and wrote the older Notes back ("oe two three four five" in 6 of
  6 rounds of the review's probe at 0 ms; a tab that was only watching wrote 1 to 3 times a round). The save now runs
  only for what the screen still shows (`pendingSave` in `app/lib/doc-merge.mjs`), and the page sets its Notes and
  title refs with the screen, never from a render. The title save takes the same rule. After: 6 of 6 at 0 ms, and the
  watching tab writes nothing.
- The title rule from another tab (`takeTitle`) and the copy into Notes before a conflicting save (`copyBeforeWrite`)
  moved from the page into `app/lib/doc-merge.mjs`, tested; the copy is skipped when Notes already end with that text
  (the link's copy, or an earlier try of the same save that the browser then refused).
- [[0006-two-tab-document-merge]]: decision 4 (the guard), the copy rule, "Not airtight" rewritten from the review's
  document probe (an added episode can drop out of the list, and once a text save went back to its earlier text), a
  repeated copy into Notes, and a dated note. `mcp/README.md`: the migration id is a hash of the file's text, so a file
  edited before it is migrated gets a new id. Rehearsal record: `docs/plans/2026-12-29-two-tab-merge/rehearsal.md`,
  "Fix pass after the review".
- Rebased onto `main` at b182b6f (PRs #28 to #34). Kept both sides: `updateSeriesDoc` returns `main`'s `reason` and
  this branch's `beforeWrite` and `conflicts` (a refused copy into Notes is `reason: "refused"`); the editor keeps
  `main`'s `saveEpisodeResult` for Publish and this branch's `saveField` for text, title and plan (`saveEpisode`, now
  unused, removed for `lint:js`); `test:series` keeps both new blocks. Docs: `main`'s counts, stamps and line cites
  kept, then this branch's added. Gates after the rebase: `npm ci`; `lint:js` exit 0; nineteen suites, 1,349 checks,
  0 failed; build exit 0; docs-lint ok, no stale pages.
- The review's R2 probe (a title typed in one tab while the other saves that episode's text) fails on this branch
  before and after the fix and after the rebase, 4 to 5 rounds of 6: the storage lag, recorded in 0006 and the plan's
  known risks, not fixed here.

## [2026-12-29] docs | refresh after PRs 28 to 35: HANDOFF, CLAUDE.md and AGENTS.md, brief, re-read pages

- Measured on `main` at a399ffa (Windows, Node 24.22.1, after `npm ci`): `npm run lint:js` exit 0; `npm run build` exit 0;
  nineteen suites, 1,349 checks, 0 failed (`test:mcp` 218, `test:history` 23, `test:gate` 93, `test:map` 58,
  `test:scaffold` 14, `test:eval` 158, `test:style` 23, `test:pack` 63, `test:packet` 61, `test:store` 78,
  `test:backup` 60, `test:series` 151, `test:contest` 68, `test:schedule` 58, `test:briefcard` 81, `test:clipboard` 14,
  `test:prompts` 31, `test:serve` 68, `test:harness` 29). `test:mcp` without a non-loopback address, and off Windows,
  measured by running a copy of `mcp/test.mjs` with that one condition forced: 217, 215 and 214.
- `HANDOFF.md`: header from `main` at a399ffa; PRs 1 to 35 merged (items 30 to 35 added); the test table and the gate
  sentence (nineteen suites, 1,349); open items renumbered (the ledger cap and restore part, CI, clipboard, save
  warnings, progress, two-tab Notes, the migration id, the `post_review` check and branch protection moved to a
  "Closed" list; open: two-tab limits and the R2 title race, contest steps 3 to 5, GoDaddy, `npm audit` (now 2 issues,
  PostCSS under `next`), the episode map and store card, the style-gate mode, the craft roadmap PRs, editor safety
  follow-ups, the connector-at-scale follow-ups); decisions 0001 to 0006 and 0008, with no 0007 (the craft roadmap plan
  names it, it was never written). `main` is protected: the `checks` status must pass and the branch must be up to date.
- `CLAUDE.md` and `AGENTS.md`: the script list (`lint:js`, `test:history`, `test:serve`, `test:harness`), the measured
  `test:mcp` count, the `series.json` shape (`contest`, `publishProgress`, history as diffs, `series.lock`), the
  progress record (`progJ`, `progNo`). The engineering brief has a 29 December update and its recommendations 1, 4, 6, 7
  and 8 are marked done.
- The fourteen pages PR #33's lander stamped to bd6f6b1 without reading (`git show c5116b0 --stat`), each read against
  `git diff <previous stamp>..HEAD` of its code sources. Changed: `running` (script range `package.json:6-30`, the
  `test:history` row, the migration id, the leave guard, the `test:mcp` line), `recovery` (scenario 1 names the other-tab
  copy in Notes; scenario 2 said the Contest brief is not in the connector, which it has been since PR #27),
  `contest-brief` (a refused save publishes nothing), `co-writer-governance` and `a6-route-a-design` (the sanction and
  the review decisions live in the episode now), `2026-12-07-update-handoff` (engines, three dated notes),
  `connector-clients` (`updated`), the engineering brief. Confirmed, stamp only: decisions 0001 to 0005 and the parity spec.
  Also: 0006 and 0008 say merged, with no 0007; the PR template says nineteen.
