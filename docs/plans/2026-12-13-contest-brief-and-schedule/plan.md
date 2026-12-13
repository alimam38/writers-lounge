---
status: built
size: Medium
branch: feat/contest-brief-and-schedule
---

# Contest brief and 100K scheduler (contest pipeline, step 1: pure modules)

## Goal

Give the studio a checked record of one writing contest (the Contest Brief) and a deterministic scheduler that turns
that brief and today's date into the 100,000-word plan: episodes left, the pace for joining today and for joining on
the last day, milestones by episode and date, and whether the writer is ahead, on pace or behind. This is step 1 of the
build order in the contest-to-100K roadmap (`C:\Users\alima\tasks\writers-lounge-studio\ecosystem\contest-to-100k-plan.md`,
sections 2, 3, 6 and 7, outside this repo); `HANDOFF.md` open item 4.

## Scope

Pure modules and their tests only: `app/lib/contest.mjs`, `app/lib/schedule.mjs`, `npm run test:contest` and
`npm run test:schedule`, plus the docs that go with them. **No UI card yet**: the Brief card and the pace display
that the roadmap's step 1 also names come in a later PR, which will also decide where the brief is stored (the roadmap
says "in the series document"). Nothing here reads or writes storage, the connector or the network, and nothing calls
a model.

## Schema (the brief)

| Field | Kind | Default |
|---|---|---|
| `name`, `genre` | text | `""` (both required by the validator) |
| `requiredElements[]`, `forbiddenElements[]` | text lists | `[]` |
| `disqualifiers[]` | text list, separate from required elements | `[]` |
| `contentRating` | `explicit_forbidden`, `adult_permitted` or `unstated` | `unstated` |
| `wordTarget` | positive whole number | 100,000 |
| `episodeWords` | `{ min, max, hardMin, hardMax }` | 1,500 to 1,800 advised, 1,000 to 5,000 allowed |
| `dates` | `{ opens, joinBy, wordsBy, results }`, ISO calendar dates | all `null` (`joinBy` and `wordsBy` required) |
| `judging[]` | text notes | `[]` |
| `rubric` | `{ layout: hour1_hour5, chapter1_chapter5_hour5 or none, items: [{ section, text }] }` | `{ layout: "none", items: [] }` |
| `premises[]` | text list | `[]` |
| `prizes[]` | text list, for the writer's decision only, never for prompts | `[]` |
| `sourceUrl` | text (http or https) | `""` |
| `readOn` | ISO date the page was read | `null` |

Exports. `contest.mjs`: `createBrief`, `validateBrief` (`{ ok, problems[] }`), `briefSummary` (array of sentences), and
helpers `isIsoDate`, `readableDate`, `groupDigits`, `joinList`. `schedule.mjs`: `planSchedule`, `paceStatus`,
`daysBetween`, `addDays`, and the constants `WORDS_PER_AUDIO_HOUR`, `REVIEW_WORDS`, `GOLD_WORDS`, `HOOK_WORDS`, `PACE`.

## Decisions

| # | Decision | Reason |
|---|---|---|
| 1 | `createBrief` fills missing fields with defaults and trims text, but keeps a value of the wrong kind as given (a word target of "lots", a rating it does not know). | A default must never hide a typing mistake; the validator names it instead. |
| 2 | `disqualifiers` is its own list, apart from `requiredElements`. | One contest (An Academy Of Rivals) makes its checklist an eligibility test (roadmap section 7). |
| 3 | `validateBrief` also requires a genre and the join-by and due dates, and checks rubric items, list types, an element both required and forbidden, the page address and `readOn`, beyond the problems the brief asked for. | The scheduler cannot plan without the two dates; a genre change removes a series from a contest (roadmap section 2). |
| 4 | `briefSummary` leaves prizes out. | Prizes are for the writer's decision; the summary may one day travel to the co-writer (roadmap section 7, consequence 4). |
| 5 | `daysLeft` is the plain difference from today to `wordsBy` (today counts, the due day does not). On the due day itself the rates use one day. | Matches the roadmap's 56 and 31 days; the due-day rule avoids a division by zero while words can still be published that day (assumption). |
| 6 | Words per episode default to the middle of the advised band (1,650 for 1,500 to 1,800); outside the band is a warning, outside the hard limits a refusal. | 1,650 is the roadmap's worked figure; the band is advice, the limits are the platform's. |
| 7 | Milestone episode numbers are computed from words (`publishedEpisodes + ceil((mark - publishedWords) / wordsPerEpisode)`), never hard-coded. At 1,650: review 16, Hour 5 and Gold 31, target 61. | The roadmap's "about 15, 30, 61" are approximations at about 1,650 to 1,700 words; a different episode length moves them. |
| 8 | Rubric milestones follow the brief's layout: Chapter 1 at Episode 1 and Chapter 5 at Episode 5 for `chapter1_chapter5_hour5`; Hour 1 at 10,000 words for `hour1_hour5`; Hour 5 at 50,000 words for both; none for `none`. | An Hour 1 sheet is a checkpoint the writer must meet; a contest with no checklist has nothing to place. |
| 9 | An hour of audio is reckoned as 10,000 words (`WORDS_PER_AUDIO_HOUR`). | The contest page calls the 100,000-word entry a "10-hour proof", about 58 to 60 episodes per ten hours (roadmap section 7). Derived, so marked unverified in the concept page. |
| 10 | Milestone dates assume a steady daily rhythm from today: the k-th episode still to write is due `ceil(k x daysLeft / episodesNeeded)` days from today, so the last lands on `wordsBy`. | "Steady publishing" is a judging note; the roadmap prefers a daily rhythm over bursts. |
| 11 | `paceStatus` measures against a straight line from the opening date (or `startedOn`) to `wordsBy`; within one episode either way is on pace. Deficit fields are 0 unless behind; `deficitEpisodes` is the episodes needed to get back to the line (rounded up). | A writer reads "one episode behind" more easily than a percentage. |
| 12 | Neither module reads the clock; `today` is always an argument, and a test replaces `Date` with one that throws when the clock is read. | Deterministic plans and tests. |
| 13 | Milestone sources are `academy` (the Episode 1 hook, the Episode 2 opening) or `platform` (rubric checkpoints, the 25,000-word review, Gold at 50,000, the word target). | As the roadmap's section 3 tags them; the Episode 2 drop is the academy's retention article. |

## Out of scope

- The Brief card, the pace display and where the brief is stored (next PR of step 1).
- The read-only connector tool `get_contest_brief` and the INSTRUCTIONS rule for three premise variants (step 2).
- Prompt files and their variables (step 2).
- Rubric checks in the gate, save-time warnings, the progress card (steps 3 to 5).

## Known limits

- The milestone `atWords` assumes every future episode is exactly `wordsPerEpisode` long, so the target milestone can
  show more than the target (61 x 1,650 = 100,650).
- Pace has no start without an opening date in the brief or a `startedOn`; it refuses rather than guess.
- `package.json`, `AGENTS.md`, `CLAUDE.md`, `docs/operations/running.md` and `docs/log.md` are also edited by the open
  PR #14 (gate, packet and ledger); whichever merges second needs a small rebase.

## Verification

Run on this branch (base `origin/main` fb08fa7), 2026-12-13. The PR's Checks section quotes the output.

| Check | Result |
|---|---|
| `npm run test:contest` | 64 passed, 0 failed, exit 0 |
| `npm run test:schedule` | 58 passed, 0 failed, exit 0 |
| `npm run test:series` | 87 passed, 0 failed, exit 0 |
| `npm run test:store` | 62 passed, 0 failed, exit 0 |
| `npm run test:backup` | 56 passed, 0 failed, exit 0 |
| `npm run test:mcp` | 145 passed, 0 failed, exit 0 |
| `npm run test:gate` | 64 passed, 0 failed, exit 0 |
| `npm run test:map` | 56 passed, 0 failed, exit 0 |
| `npm run test:pack` | 63 passed, 0 failed, exit 0 |
| `npm run test:scaffold` | 14 passed, 0 failed, exit 0 |
| `npm run test:eval` | 132 passed, 0 failed, exit 0 |
| `npm run build` | exit 0 |
| docs-lint | 12 problems, the same 12 as on `origin/main` (six orphan design notes, the same six without frontmatter); none from `concepts/contest-brief.md`; notes 26 before and after |
| Em dashes in added lines | 0 |
| Mutation spot checks | Reading `Date.now()` inside `planSchedule`, making exactly one episode behind read as on pace, and dropping the join-by-after-due message each turned a test red |

## Completion command

```bash
npm run test:contest && npm run test:schedule && npm run test:series && npm run test:store && npm run test:backup && npm run test:mcp && npm run test:gate && npm run test:map && npm run test:pack && npm run test:scaffold && npm run test:eval && npm run build
PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .
```
