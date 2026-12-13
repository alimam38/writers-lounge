---
title: Contest Brief card browser rehearsal
type: operation
created: 2026-12-13
updated: 2026-12-13
sources:
  - code: app/lib/backup.mjs
  - code: app/create/contest/page.jsx
  - code: app/lib/brief-card.mjs
verified_at: baa5d0b
---

# Contest Brief card browser rehearsal (2026-12-13)

Rule 10 in `CONTRIBUTING.md`: the Contest Brief card touches restore and backups (the `storyline-contest` key), so it needs a
browser rehearsal with outputs saved and linked from the PR. Plan: `docs/plans/2026-12-13-contest-brief-card/plan.md`
(Verification). Concept: [[contest-brief]].

Two runs are recorded. Part 1 is the independent reviewer's run at f7f831f (before the review fixes), reproduced from the
reviewer's report. Part 2 is the author's re-run at baa5d0b (after the review fixes). Both used playwright-core driving the
installed Chrome (headless) against the static export `out/`, with the clock fixed by Playwright. Node v24.22.1. The scripts
live in a temp folder outside the repo (`C:\Users\alima\AppData\Local\Temp\wl-rehearsal`; the reviewer's are
`review-rehearse.mjs`, `review-card375.mjs` and `review-restore.mjs`, the author's are `own-rehearse.mjs` and
`own-restore.mjs`, a port-3151 copy of the reviewer's restore script). Nothing was installed in the repo.

## Part 1: the reviewer's run at f7f831f

This is the independent reviewer's browser rehearsal, not the author's, and it ran before the review fixes. Clock 4 Dec 2026
unless noted.

| Scenario | Result |
|---|---|
| Empty state | The dashboard card reads "No contest brief yet." with "Set up brief". |
| Invalid save (name only) | The page lists 3 problems and stores nothing. |
| Valid save | Stores the `createBrief` record: blank lines dropped, "100,000" read as 100000, "HOUR 5 : ..." read as `hour5`. |
| Reload | The form is filled from the saved brief. |
| Card, nothing published | Summary, "Joining today (4 Dec 2026): 56 days left, about 1.1 episodes and 1,786 words a day.", "Joining on the last day (29 Dec 2026): 31 days left, about 2 episodes and 3,226 words a day."; no pace line; no prize text. |
| Card, seeded series (30,000 published words plus a 500-word draft) | "70,000 words to go" and "Behind by 7,079 words (5 episodes) against a steady line to 29 Jan 2027." |
| Damaged values | `{broken` and `"hello"` in `storyline-contest` both show the fix-it line. |
| 375px wide | The dashboard and the contest page: `scrollWidth` 375 equals `innerWidth`. |
| RESTORE, older backup | The preview says "Kept as they are (not in the backup): Contest brief."; the brief survives while the episodes are restored. |
| RESTORE, backup holding a brief | The preview says "Replaced: Episodes, Contest brief."; the card reloads with the restored brief. |

The reviewer's verdict was CONDITIONAL. The fixes are in commit baa5d0b ("Contest Brief card: review fixes"): the Clear
brief two-step flow, the opening-day join line, "Nothing published yet" keyed on published episodes, rounding of the join
rates, `overflow-wrap` on the card lines, and the plan's Known limits.

## Part 2: the author's re-run at baa5d0b

Setup: `npm run build` (exit 0), then `out/` served on 127.0.0.1:3151 by each script itself (the server is closed when the
script ends; no listener on 3151 afterwards). Commands, from the repo root:

```
node C:/Users/alima/AppData/Local/Temp/wl-rehearsal/own-rehearse.mjs C:/Users/alima/Code/wl-contest2/out
node C:/Users/alima/AppData/Local/Temp/wl-rehearsal/own-restore.mjs C:/Users/alima/Code/wl-contest2/out
```

| Check | Where |
|---|---|
| (a) A `page.dblclick` on Clear brief leaves the key; Clear brief is disabled and "Yes, clear it" and "Keep it" appear; Keep it cancels; "Yes, clear it" removes the key | 2a |
| (b) With the clock at 2026-10-01 and opens 2026-10-29 the card says "Joining on opening day (29 Oct 2026)" | 2a |
| (c) The restore scenario again: an older backup keeps the brief | 2b |
| (d) Extra: an 85-character word in the name and in a list item at 375px keeps `scrollWidth` equal to `innerWidth` | 2a |

### 2a: own-rehearse.mjs (verbatim)

```
OK   (a) valid brief saved; key storyline-contest present
     before dblclick: buttons = ["Save brief","Clear brief"]
     after dblclick on Clear brief: [{"text":"Save brief","disabled":false},{"text":"Clear brief","disabled":true},{"text":"Yes, clear it","disabled":false},{"text":"Keep it","disabled":false}]
OK   (a) after page.dblclick on Clear brief the key is STILL present
OK   (a) Clear brief is disabled; Yes, clear it and Keep it are shown  :: [{"text":"Save brief","disabled":false},{"text":"Clear brief","disabled":true},{"text":"Yes, clear it","disabled":false},{"text":"Keep it","disabled":false}]
     after Keep it: [{"text":"Save brief","disabled":false},{"text":"Clear brief","disabled":false}]  key present: true
OK   (a) Keep it restores the plain Clear button and keeps the key
OK   (a) a single click on Clear brief removes nothing
OK   (a) Yes, clear it removes the key  :: storyline-contest = null
     note: "Brief cleared."
     card text (clock 2026-10-01, opens 2026-10-29):
       | Contest brief
       | Rivals is a Drama contest.
       | Join by 29 Dec 2026; publish 100,000 words by 29 Jan 2027.
       | Episodes of 1,500 to 1,800 words are advised; 1,000 to 5,000 are allowed.
       | The contest page does not state a content rating.
       | The contest has no rubric checklist.
       | 100,000 words to go: about 61 episodes of 1,650 words.
       | Joining on opening day (29 Oct 2026): 92 days left, about 0.7 episodes and 1,087 words a day.
       | Joining on the last day (29 Dec 2026): 31 days left, about 2 episodes and 3,226 words a day.
       | Nothing published yet. Pace shows after the first published episode.
       | Edit brief
OK   (b) card shows 'Joining on opening day (29 Oct 2026)' and no 'Joining today'
     375px with an 85-character word: {"cardRight":350,"docScroll":375,"inner":375,"hasLong":true}
OK   (d) 85-character word: card inside the viewport, page scrollWidth equals innerWidth
     page errors: []

0 failed
```

### 2b: own-restore.mjs (verbatim)

```
     preview lines (older backup): ["Episode 1: 5 words now, 10 in the backup (5 more).","Episodes: 1 now, 1 in the backup.","Story bible entries: 0 now, 0 in the backup.","Replaced: Episodes.","Kept as they are (not in the backup): Contest brief."]
OK   preview lists Contest brief as kept, not removed
OK   restore of an older backup kept the saved brief and restored the episodes
OK   dashboard card after restore still shows the kept brief
     preview lines (backup with brief): ["Episode 1: 10 words now, 20 in the backup (10 more).","Episodes: 1 now, 1 in the backup.","Story bible entries: 0 now, 0 in the backup.","Replaced: Episodes, Contest brief."]
OK   preview lists Contest brief as replaced
OK   a backup holding a brief replaces the saved one
OK   dashboard card reloads after restore (onRestored -> loadSeries)  :: ["Contest brief",""]
     backup panel with only a brief saved: ["Your writing is kept in this browser only. A backup is one file with everything the studio keeps here: every episode with its title, plan and status, your notes, storyboard and story bible. Keep it somewhere safe; clearing the browser's data deletes the studio's copy.","storyline-backup-2026-12-13-1801.json\n1.1 KB, 0 words across 1 episode"]
     page errors: []

0 failed
```

## Result

Both scripts ended with "0 failed" and no page errors. The last line of 2b confirms the Known limit in the plan: a browser
holding only a brief makes a non-empty backup (0 words across 1 episode). Check (d) shows the card holds an 85-character
word now; this run did not rerun the old CSS, so it does not show the card widening before the `overflow-wrap` fix.
