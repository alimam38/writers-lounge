---
title: Contest Brief card and pace display (contest pipeline, step 1, browser side)
type: decision
created: 2026-12-13
updated: 2026-12-13
status: built
size: Medium
branch: feat/contest-brief-card
sources:
  - code: app/lib/brief-card.mjs
  - code: app/lib/brief-card.test.mjs
  - code: app/lib/store-core.mjs
  - code: app/create/contest/page.jsx
  - code: app/create/dashboard/page.jsx
  - code: app/contest.css
verified_at: baa5d0b
---

# Contest Brief card and pace display (contest pipeline, step 1, browser side)

## Goal

Finish step 1 of the contest pipeline ("Brief card and pace display" in the contest-to-100K roadmap, outside this
repo; `HANDOFF.md` open item 4). The pure modules came in PR #16 (`app/lib/contest.mjs`, `app/lib/schedule.mjs`,
plan `docs/plans/2026-12-13-contest-brief-and-schedule/plan.md`). This adds where the brief is stored, a page to fill
it in by hand, and a dashboard card that shows the brief and the pace. Concept page: `docs/concepts/contest-brief.md`.

## Decisions

| # | Decision | Reason |
|---|---|---|
| 1 | The brief is stored in its own durable browser key, `storyline-contest` (one `createBrief` record), not inside the episodes document. The roadmap said "in the series document"; this overrides it. | The series document has a schema, a migration, a decision record (0001) and the link syncs it with the connector; a contest brief is none of the series' text and should not ride the version numbers, change the content hash or need a schema bump and a migration (CONTRIBUTING rule 12). A separate key is one registry line, is carried by backups automatically (DURABLE) and can be cleared without touching the episodes. |
| 2 | Restore check for the key is light: an object, with text name and genre and an object for dates when present. | `validateBrief` is the real check and both the card and the page run it; a stricter restore check would refuse a brief the card can still explain. |
| 3 | The key is in the keep-if-absent set (`KEEP_IF_ABSENT`, `app/lib/backup.mjs`). Restoring a backup made before the brief existed leaves the saved brief alone (no write, no remove); the restore preview lists "Contest brief" under kept, not removed. A backup that holds a brief still replaces it. | Owner decision. A backup older than the feature knows nothing about the brief, so its absence is not the writer's wish to delete it. (The ledger key, PR #14, is still removed in that case.) |
| 4 | All card logic lives in a pure module, `app/lib/brief-card.mjs` (`briefCard({ brief, series, today })` returns `{ state, title, lines, pace, problems }`); the React card renders strings only. | Testable in Node like the other modules; the card can never throw (anything that fails `validateBrief`, or throws while read, is the "invalid" state). |
| 5 | Published words and episodes come from `summarize` in `app/lib/series-doc.mjs` (the dashboard's own count, `countWords`); `startedOn` is the local date of the earliest `publishedAt` of a published episode, or undefined; never earlier than the brief's `dates.opens` (an episode published before the contest opened starts the line on the opening date; with no `opens` the earliest date stands). | One word count in the studio. Owner decision on the clamp: a line that began before the contest opened would lengthen the window and lower the expected count. |
| 5a | With no published episode (`publishedEpisodes` 0) there is no pace verdict: `pace` is null and one line says "Nothing published yet. Pace shows after the first published episode." With published episodes that hold no words (`publishedWords` 0) the line is "Your published episodes hold no words yet. Pace shows after the first published words." With published words but no opening date and no publish date on any published episode: "Pace shows once the brief has an opening date or a published episode carries its publish date." The join lines stay in all three; `paceStatus` is not called in the first two. | Owner decision, tightened by review. A writer who has not started would otherwise read "Behind by ..." against a line from the opening date; the line must also not call a published episode "nothing". |
| 6 | `today` is the local calendar date (`localDate`, from `getFullYear`, `getMonth`, `getDate`), built by the page. Neither module reads the clock. | `toISOString` is UTC: a writer late in the evening would see tomorrow's pace. |
| 7 | The plan lines: the words and episodes to go; "Joining today" with days left and the rate (before the contest opens, "Joining on opening day (<opening date>)", worked from the opening date, not from today); "Joining on the last day" with its rate while the join-by date has not passed. Words a day round up and episodes a day show one decimal with a floor of 0.1, so a few words left never read "about 0 episodes" or "0 words a day". After join-by: "Joining closed on ..." with the rate to finish. After the due date: the contest has closed (no rates, no pace). Target met: one line, no rates, no pace. | The roadmap's card shows both join rates; closed and met states must not show a rate that means nothing. |
| 8 | Pace is shown as `paceStatus`'s own message with a status class (green ahead or on pace, red behind); no separate label. | The message already says ahead, on pace or behind; a label would repeat it. |
| 9 | The form's text conversion (`formFromBrief`, `briefInputFromForm`, `rubricItem`) is in the same module and tested. Rubric lines are `checkpoint: text`; "Hour 1" and "HOUR 5" are read as `hour1` and `hour5`. A blank word target or band takes the default; the allowed band (hardMin, hardMax) has no field and is kept from the saved brief. | Untested form parsing in JSX is where silent data changes hide. |
| 10 | The page also has a field for the date the contest page was read (`readOn`). | It is in the schema and nothing else sets it. |
| 11 | Clear brief is a two-step flow on two different buttons. The first click disables "Clear brief" (it stays in place) and shows "Yes, clear it" and "Keep it" beside it; only "Yes, clear it" removes the key. | Review fix. With the old "Click again to clear" on the same button, a double-click landed both clicks on it and deleted the brief. A disabled button takes no second click, and the confirming button sits somewhere else. |
| 12 | With no series yet the card still shows, above Backup. | A writer may set up a contest before writing anything. |

## Files

| File | Change |
|---|---|
| `app/lib/store-core.mjs` | `KEYS.contest`, its SPEC (json, durable, "Contest brief") and a `validate` case |
| `app/lib/brief-card.mjs` | New: `briefCard`, `publishedFrom`, `localDate`, form conversion |
| `app/lib/brief-card.test.mjs` | New: `npm run test:briefcard` |
| `app/create/contest/page.jsx` | New page `/create/contest/`: the form, Save and Clear |
| `app/create/dashboard/page.jsx` | The `dash-card dash-contest` card, after Series map (or above Backup with no series) |
| `app/contest.css`, `app/layout.jsx` | Card and page styles from `:root` tokens; imported in the layout like the other sheets |
| `app/lib/store.test.mjs`, `app/lib/backup.test.mjs` | The new key: registry, light check, write and remove, backup carry, restore, diff label, damaged value |
| `package.json` | `test:briefcard` |

## Risks

- **Restore of an older backup keeps the saved brief** (decision 3), so a writer who wants a backup's absence to clear
  the brief must use Clear brief on the contest page. A backup that holds a brief still replaces the saved one.
- **No pace until the first words are published** (decision 5a). A writer who has not published sees the plan lines
  and the "Nothing published yet" line only (or the "hold no words yet" line); `paceStatus` still starts from the
  opening date once words are published.
- **startedOn is clamped to `opens`** (decision 5). A brief with no opening date cannot clamp, so an episode published
  long before the writer joined still starts that writer's line on its own date.
- `HANDOFF.md`, `AGENTS.md`, `CLAUDE.md`, `docs/operations/running.md` and `docs/log.md` are also edited by the docs
  refresh stream; the edits here are kept to single rows and lines to keep the rebase small.

## Known limits

- An older-shape brief (saved before a field existed, or edited by hand) shows its shape problems on the card and the
  page until one Save upgrades it to the current shape.
- A list item typed with a line break is split into two items on save: the boxes are one item per line.
- A saved date that is not `YYYY-MM-DD` shows blank in the date input (the browser's date control cannot show it); the
  card shows the problem from `validateBrief`.
- A browser that holds only a brief makes a non-empty backup (0 words, 1 episode), because the brief is a durable key
  and the backup counts it.

## Verification

Run on this branch, rebased on `docs/lint-cleanup` (7df22d4, which sits on `main` at 47a988b) and then fixed after the independent review (baa5d0b), 2026-12-13, Node v24.22.1. Gate output is quoted in the PR's Checks section.

| Check | Result |
|---|---|
| `npm run test:briefcard` | 60 passed, 0 failed (51 before the review fixes) |
| `npm run test:store` | 68 passed, 0 failed (63 before) |
| `npm run test:backup` | 60 passed, 0 failed (56 before) |
| Every other `test:*` script | unchanged counts, 0 failed |
| `npm run build` | exit 0; `/create/contest` exported as a static page |
| docs-lint | After the rebase the code commits made nine pages stale (0001, 0002, the 7 December handoff, co-writer-eval, contest-brief, the engineering brief, recovery, running, the parity spec). Each was re-read against `git diff 7df22d4..HEAD` for its sources, the sentences the change made wrong were fixed (suite counts, the restore and never-synced notes, the Clear brief flow, the pace lines, `package.json` line cites), and `verified_at` moved to the last commit touching its sources (baa5d0b for contest-brief, 7a242ae for the rest, 53a0f02 for the engineering brief, which cites 0002 as a source). Final run: `ok - no broken links, orphans, broken sources, frontmatter or citation problems`, no stale section, 10 unverified (weak-verification notes, not failures), 34 notes |
| Mutation spot checks | Dropping the last-day line, putting prizes into the lines, building `localDate` from `toISOString`, skipping `validateBrief`, and taking the start from any non-draft status each turned a test red. After the three owner decisions: removing the `startedOn` clamp and calling `paceStatus` with nothing published each turned two checks red |
| Browser rehearsal, independent and after the review fixes | Record: `docs/plans/2026-12-13-contest-brief-card/rehearsal.md` (the reviewer's run at f7f831f, then the author's re-run at baa5d0b: Clear brief double-click, opening-day line, restore of an older backup, 85-character word at 375px). |
| Browser rehearsal, author's first run at 47a988b | Built `out/` served on 127.0.0.1:3131, installed Chrome driven by playwright-core (installed in a temp folder, not in the repo): both routes 200 with the card and form copy; an incomplete save lists problems and stores nothing; a complete save stores the `createBrief` record; every input has a label; reload loads the brief; the card shows the summary, 70,000 words to go from 30,000 published, both join lines and the pace, and no prize; a damaged or unparseable brief shows the fix-it line; Clear needed two clicks (replaced by the two-button flow, decision 11); with no series the card sits above Backup; no page errors |
