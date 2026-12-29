---
title: Contest Brief and the 100K scheduler
type: concept
created: 2026-12-13
updated: 2026-12-14
sources:
  - code: app/lib/contest.mjs
  - code: app/create/map/page.jsx
  - code: app/lib/brief-card.mjs
  - code: app/lib/contest.test.mjs
  - code: app/lib/schedule.mjs
  - code: app/lib/schedule.test.mjs
  - code: app/lib/brief-card.mjs
  - code: app/lib/brief-card.test.mjs
  - code: app/lib/store-core.mjs
  - code: app/create/contest/page.jsx
  - code: app/create/dashboard/page.jsx
  - code: mcp/storyline-mcp.mjs
  - code: app/assistant-link.js
  - code: app/lib/link-merge.mjs
  - code: app/lib/prompts.mjs
  - code: prompts/premise.md
  - ext: https://sherpa.pocketfm.com/contest-details/1841e073e599bb61ce263777cbe41a07
  - ext: https://sherpa.pocketfm.com/academy/write-your-episodes/write-an-opening-that-hooks
  - ext: https://sherpa.pocketfm.com/academy/grow-your-audience/why-listeners-drop
  - ext: https://sherpa.pocketfm.com/academy/grow-your-audience/how-listeners-find-your-story
verified_at: a81bc63
---

# Contest Brief and the 100K scheduler

A **Contest Brief** is one writing contest written down as a small record the studio can check: the genre, what the
story must and must not contain, the rules that disqualify an entry, the word target, the episode length band, the
four dates, the judging notes, the rubric checklist, the supplied premises and the prizes. The writer fills it in by
hand from the contest page; nothing is scraped. The **scheduler** reads the brief and today's date and works out the
100,000-word plan. Both are pure modules with no storage, network or model calls: `app/lib/contest.mjs` (checked by
`npm run test:contest`) and `app/lib/schedule.mjs` (`npm run test:schedule`). They are step 1 of the contest pipeline
(`docs/plans/2026-12-13-contest-brief-and-schedule/plan.md`), with the Brief card described below. Step 2, the brief
reaching the co-writer, is described under "The brief and the co-writer" below.

Source of every figure on this page: the contest-to-100K roadmap and its contest notes (task notes
`contest-to-100k-plan.md`, sections 2, 3 and 7, outside this repo), which cite the contest pages and the Writer Academy
pages listed in `sources`. Episode length norms are on [[episode-architecture]].

## Fields

| Field | What it holds | Default |
|---|---|---|
| `name`, `genre` | The contest's name and its one eligible genre | empty (both required) |
| `requiredElements` | Tropes, mechanics or settings the story must have | none |
| `forbiddenElements` | What the story must not contain (for example, no magic) | none |
| `disqualifiers` | Rules whose breach removes the entry, kept apart from required elements | none |
| `contentRating` | `explicit_forbidden`, `adult_permitted` or `unstated` | `unstated` |
| `wordTarget` | Published words needed by the due date | 100,000 |
| `episodeWords` | `min`, `max` (advised) and `hardMin`, `hardMax` (allowed) | 1,500 to 1,800; 1,000 to 5,000 |
| `dates` | `opens`, `joinBy`, `wordsBy`, `results`, as `YYYY-MM-DD` | none (`joinBy` and `wordsBy` required) |
| `judging` | The page's judging notes, as text | none |
| `rubric` | `layout` (`hour1_hour5`, `chapter1_chapter5_hour5` or `none`) and `items` (`section`, `text`) | `none`, no items |
| `premises` | The supplied premises | none |
| `prizes` | The prize lines, for the writer's decision only | none |
| `sourceUrl`, `readOn` | The contest page and the day it was read | empty |

`createBrief` (`app/lib/contest.mjs:97`) fills in the defaults and trims text. `validateBrief`
(`app/lib/contest.mjs:128`) returns `{ ok, problems }`, each problem a plain sentence: a missing name or genre, a
missing join-by or due date, a date that is not a real date, dates out of order, a join-by date after the due date, an
advised band outside the hard limits or running backwards, a word target that is not a positive whole number, an
unknown content rating, an unknown rubric layout or an item under a checkpoint its layout lacks, a list that is not a
list, an element both required and forbidden, and a page address without http. `briefSummary`
(`app/lib/contest.mjs:243`) returns a few sentences for a card.

> ⚠️ **createBrief never repairs a value of the wrong kind.** A word target of "lots" or a rating it does not know is
> kept as given so `validateBrief` can name it. Making `createBrief` "helpful" by defaulting those would hide the
> writer's typing mistakes behind a valid-looking brief.

> ⚠️ **Prizes never go into a prompt.** They are on the brief so the writer can decide whether a contest is worth the
> pace; `briefSummary` leaves them out because its text reaches the co-writer, and the connector's
> `get_contest_brief` builds its brief from `COWRITER_FIELDS` (`app/lib/contest.mjs`), a list that leaves them out, so
> a field added to the brief later stays away from the co-writer until it is added there on purpose. The Brief card
> shows only `briefSummary` and the plan; `npm run test:briefcard` checks that no line names a prize, and
> `npm run test:mcp` that no `prizes` key and no prize text reaches the tool's payload.

> ⚠️ **Disqualifiers are not required elements.** One contest (An Academy Of Rivals) makes its checklist an
> eligibility test: English names, every episode titled, 1,500 to 1,800 words each, no explicit sexual content or
> graphic gore, structure adherence. There the advised band becomes a disqualifier; `episodeWords` stays the
> platform's advice and the disqualifier text carries the contest's rule.

## Where the brief lives and the Brief card

The writer fills the brief in on the page `/create/contest/` (`app/create/contest/page.jsx`). **Save brief** runs
`createBrief`, then `validateBrief`; a brief with problems is listed on the page and not saved. A good one is stored
in its own browser key, `storyline-contest` (`app/lib/store-core.mjs`, durable, label "Contest brief"), through
`app/store.js` `write`, so dashboard backups carry it and a restore puts it back. **Clear brief** asks first: the
first click disables the button and shows "Yes, clear it" and "Keep it", and only "Yes, clear it" removes the key (a
double-click on Clear brief clears nothing). Plan and the reason for its own key: `docs/plans/2026-12-13-contest-brief-card/plan.md`.

The dashboard's **Contest brief** card (`app/create/dashboard/page.jsx`) renders strings from `briefCard`
(`app/lib/brief-card.mjs`, `npm run test:briefcard`): with no brief, "No contest brief yet." and a link to set one up;
with a brief that fails `validateBrief` (or JSON that will not parse), "The saved brief has problems. Open it to fix
them."; otherwise the `briefSummary` sentences, the words and episodes to go, the rate for joining today and for
joining on the join-by day (before the contest opens the first line is "Joining on opening day", worked from the
opening date; words a day round up and episodes a day never read below 0.1), and `paceStatus` from the series' published words (the same count the dashboard uses,
`summarize` in `app/lib/series-doc.mjs`), with the earliest `publishedAt` as `startedOn`, never earlier than the brief's opening date (an episode published
before the contest opened starts the line on the opening date; with no opening date the earliest date stands).

> ⚠️ **today is the local calendar day.** The dashboard builds it with `localDate` (`app/lib/brief-card.mjs`), from
> `getFullYear`, `getMonth` and `getDate`; `toISOString` would give a writer late in the evening tomorrow's pace.

> ⚠️ **Restoring a backup made before the brief existed keeps the saved brief.** The key is in the keep-if-absent set
> (`KEEP_IF_ABSENT`, `app/lib/backup.mjs`), so the restore writes nothing for it and the preview lists "Contest brief"
> under kept, not removed. A backup that holds a brief still replaces the saved one.

> ⚠️ **No pace verdict before the first published words.** With no published episode the card shows the join lines and
> one line, "Nothing published yet. Pace shows after the first published episode."; with published episodes that hold no
> words the line is "Your published episodes hold no words yet. Pace shows after the first published words."; `pace` is
> null in both. Otherwise a writer who has not started would read "Behind by ..." against a line from the opening date.
> With published words but no opening date and no `publishedAt` on any published episode the line says pace shows once
> the brief has an opening date or a published episode carries its publish date.

## The card on the dashboard and the series map

`briefCard` is called with the same three inputs on both pages (`app/create/dashboard/page.jsx` and
`app/create/map/page.jsx`): the saved `storyline-contest` brief, the episodes document and `localDate(new Date())`.
The dashboard shows it after Series map; the map shows the same card above the map, with a link to the contest page.
Both render the strings the function returns, so the summary, the words to go, the join rates and the pace agree.

## The brief and the co-writer (step 2)

Decision record [[0004-contest-brief-through-the-connector]]; plan `docs/plans/2026-12-13-contest-brief-connector/plan.md`.

- **Over the link.** The episode editor's link (`app/assistant-link.js`) reads `storyline-contest` from storage every
  turn and PUTs it as `contest` when it changed; the connector checks it with `validateBrief`, refuses a bad one with
  400 and keeps a good one as `contest` in `series.json`, in its content hash and in every history entry. `null`
  clears it. The browser is the author: no connector tool writes the brief, and `restore_series` leaves it as it is.
  The rule (`contestAction`, `app/lib/link-merge.mjs`, tested in `npm run test:series`): the browser's copy wins when it
  changed since the link last had it; a browser with no brief and no record takes the connector's (a new profile); a
  brief changed only on the connector, by another browser, is taken. Between two browsers the later link wins, not the
  later save. The record survives a reconnect because the open episode is missing on the connector, so a cleared brief
  stays cleared; it is dropped only when the connector's file went back or starts blank.
- **`get_contest_brief`** (read only): the brief without prizes, `summary` (`briefSummary`), and `schedule`
  (`planSchedule`, from a standing start: 0 words, 0 episodes) with a fixed `note` only when the co-writer passes
  `today`; `{ brief: null, note }` with no brief. It returns no published counts.
- **The premise prompt.** `prompts/premise.md` asks for exactly three premise variants, each with a rationale against
  the judging notes and the rubric, and ends by waiting for the writer's choice. `fillPrompt` (`app/lib/prompts.mjs`,
  `npm run test:prompts`) fills its variables from a brief: `name`, `genre`, `requiredElements`, `forbiddenElements`,
  `disqualifiers`, `contentRating`, `wordTarget`, `episodeWords`, `judging`, `rubric`, `premises`.
- **The rule.** The connector's INSTRUCTIONS tell the co-writer, when asked for contest premises, to call
  `get_contest_brief`, offer exactly three variants with rationale, and write nothing until the writer chooses.

> ⚠️ **The brief crosses only with an episode editor open and linked.** The link runs in the editor, not on
> `/create/contest/`; a brief saved with no editor open goes across at the next link. A brief that fails
> `validateBrief` in the browser is never sent (it would make the connector refuse the whole PUT, the writer's words
> with it), and the connector's brief does not replace it either. A brief the connector refuses anyway (a connector
> whose check is stricter) is reported once with the connector's message and not sent again until the writer changes
> it; the words, the plan and the draft request still go.

> ⚠️ **The connector holds no publish status**, so `get_contest_brief` returns no published counts and its schedule
> is worked out from a standing start (0 words, 0 episodes); the `note` beside the schedule says so. The dashboard
> card, which reads the browser, is the place for pace; sending progress over the link is a later step (roadmap row 9).

> ⚠️ **Prompt variables are a closed list.** `fillPrompt` refuses `{{prizes}}` by name and names any variable it does
> not fill; a new variable needs a line in `promptValues` and in `PROMPT_VARIABLES`, and `npm run test:prompts` checks
> that `prompts/premise.md` uses exactly that list.

## How the scheduler reads it

`planSchedule` (`app/lib/schedule.mjs:65`) takes the brief, today's date, words per episode (default: the middle of
the advised band, 1,650), and the words and episodes already published. It returns the episodes still needed, the
days left to `wordsBy`, the pace for joining today and for joining on `joinBy`, and the milestones.

The worked example (roadmap section 3, The Billionaire Next Door, words due 29 Jan 2027): 100,000 words at 1,650 an
episode is 61 episodes. Joining on 4 Dec 2026 leaves 56 days: about 1.1 episodes and 1,786 words a day. Joining on the
last day, 29 Dec, leaves 31 days: about 2 episodes (1.97) and 3,226 words a day. Joining on the first day (29 Oct)
gives 92 days, about 0.7 a day (roadmap section 7). The tests check each of these numbers.

Milestones, each placed by episode number and date and naming its source:

| Milestone | Placed at | Source |
|---|---|---|
| Hook a new listener inside the first 130 words | Episode 1 | academy |
| Episode 2 opens with a problem already moving (the biggest listener drop is Episode 1 to 2) | Episode 2 | academy |
| Chapter 1 and Chapter 5 rubric checkpoints (layout `chapter1_chapter5_hour5`) | Episodes 1 and 5 | platform |
| Hour 1 rubric checkpoint (layout `hour1_hour5`) | 10,000 words | platform |
| Content review | 25,000 published words | platform |
| Hour 5 rubric checkpoint, near the end of the free stretch | 50,000 words | platform |
| Gold contract applications open | 50,000 published words | platform |
| The word target | `wordTarget`, due on `wordsBy` | platform |

At 1,650 words an episode the review falls in Episode 16, Hour 5 and Gold in Episode 31 and the target in Episode 61;
at 1,800 they move to 14, 28 and 56. Dates assume a steady daily rhythm from today, so the last episode lands on the
due date.

`paceStatus` (`app/lib/schedule.mjs:171`) compares published words with a straight line from the opening date (or
the day the writer joined, `startedOn`) to `wordsBy`. Within one episode of the line either way is `on_pace`;
otherwise `ahead` or `behind`, with the deficit in words and in episodes to catch up.

> ⚠️ **Days left is the plain difference** from today to the due date: today counts, the due day does not. That is
> what gives the roadmap's 56 and 31 days; counting both ends would break the worked example. On the due day itself
> the rates put everything left on that one day (`app/lib/schedule.mjs:87`), an assumption, since words can still be
> published that day.

> ⚠️ **Episode numbers come from words, never constants.** The roadmap's "about episode 15, 30 and 61" are
> approximations at about 1,650 to 1,700 words an episode; the code computes 16, 31 and 61 at 1,650. Hard-coding them
> would put the milestones on the wrong episode for any other length.

> ⚠️ **Today is always an argument.** Neither module reads the clock; `npm run test:schedule` replaces `Date` with one
> that throws if it is read. A call to the clock inside would make plans change between two runs of the same input.

## Advisory versus platform rule

| Kind | What | Binding? |
|---|---|---|
| Platform rule | 100,000 published words by `wordsBy`; join by `joinBy`; 1,000 to 5,000 words an episode; only published words count; one contest per series; a genre change removes the series | Yes |
| Platform advice | 1,500 to 1,800 words an episode | No, unless a contest makes it a disqualifier |
| Platform process | Content review near 25,000 published words; Gold applications from 50,000 | Happens to every series |
| Contest page | The judging notes (theme fit, retention, publishing frequency, series length, unweighted) and the rubric checklists | Editorial judgement, no weights |
| Academy advice | The 130-word hook; Episode 2 opening with movement; the free stretch of about five hours (around Episode 30) | No |
| Studio choice | The 1,650 default; the steady daily rhythm; "on pace" within one episode; the due-day rule | No; change in the plan file |

Marked (unverified) because the roadmap notes say the source was the one contest read in full (The Billionaire Next
Door), or because the figure is derived:

- An hour of audio reckoned as 10,000 words (`WORDS_PER_AUDIO_HOUR`, `app/lib/schedule.mjs:12`), from that contest
  page's "10-hour proof" of 100,000 words (unverified). The full read of all 50 confirms "about 58 to 60 episodes per
  ten hours".
- Chapter 5 of the rubric falling on Episode 5 (unverified as a rule beyond that contest's layout).
- The Chapter 1, Chapter 5 and Hour 5 layout as that contest's own; the full read found 27 of 32 open contests with
  Hour 1 and Hour 5 checklists in two layouts and five with none.
