---
title: Ledger row cap (6 states and 3 threads per episode, 400 and 200 for the series)
type: decision
created: 2026-12-13
updated: 2026-12-13
status: built
size: Small
branch: feat/ledger-row-cap
sources:
  - code: app/lib/packet.mjs
  - code: app/lib/packet.test.mjs
  - code: app/ledger.jsx
  - code: app/assistant-link.js
  - code: app/create/episode/page.jsx
  - code: app/episode.css
  - code: mcp/test.mjs
verified_at: 1ecc530
---

# Ledger row cap

## Goal

Give the STATE ledger a ceiling (`HANDOFF.md` open item 10, first half). Until now only the text of a row was capped
(`STATE_MAX` 400, `THREAD_MAX` 240); the number of rows was not, and every save copies the ledger into 20 history
entries. The owner decided the numbers; this builds them. Decision record: [[0003-ledger-row-cap]]. A restore part
for the ledger stays open.

## Decisions

| # | Decision | Reason |
|---|---|---|
| 1 | Four exported constants in `app/lib/packet.mjs`, next to `STATE_MAX` and `THREAD_MAX`: `STATE_PER_EPISODE` 6, `THREADS_PER_EPISODE` 3, `STATES_MAX` 400, `THREADS_MAX` 200. | The owner's numbers, defined once; the connector, the link and the STATE tab all import them. |
| 2 | `ledgerProblems` adds one problem per episode over its cap, then the series stops, in plain words ("Episode ep-1 has more than 6 state rows", "Episode ep-1 opens more than 3 threads", "More than 400 state rows", "More than 200 threads"). The connector is unchanged: any problem refuses the whole PUT with 400 "The ledger was not saved. ...". | The connector already refuses a bad ledger whole and writes nothing; the cap is one more problem. The episode is named by id because `ledgerProblems` has only ids. |
| 3 | `partitionLedger` holds over-cap rows, counting only rows that are otherwise sendable, in array order: the 7th and later state rows of an episode, the 4th and later threads opened in one, anything past 400 or 200. A held row does not use up a place; a half-typed card does not either. | The link must never send a ledger the connector refuses (that would hold back the episodes in the same PUT). Array order is the order the writer sees, so the held row is the last one added. |
| 4 | `mergeLedgerIn` is unchanged: it already keeps every held row (PR #14 review fix 4), and now that includes over-cap rows. A held row goes across once a place opens. | One path for every kind of held row. |
| 5 | New `cappedRows(ledger, episodeIds)` returns the indexes of rows held by a cap. The STATE tab dashes those cards and says "Kept in this browser, not sent: episode 1 already has 6 state rows." (or "the ledger already has 400 state rows"). | Before this, a held row looked like any other; a row held by a cap is the writer's finished work, so it must say why it is not sent. Half-typed cards are not marked (they look half-typed). |
| 6 | Add state is disabled when the current episode already has 6 state rows (any row whose `asOf` is that episode, half-typed included) or the ledger has 400: "Episode <n> already holds 6 state rows. Edit or remove one." or "The ledger holds 400 state rows, the most the connector keeps." Add thread likewise: "Episode <n> already opens 3 threads." or "The ledger holds 200 threads, the most the connector keeps." The note is tied to the button with `aria-describedby`. | The brief's wording. The Add buttons are the only way to create a row; moving a row's episode can still put one over a cap, which decision 5 marks. Wording changed by review fix F2 (decision 9). |
| 7 | Review fix F1a: when a tab takes the connector's ledger, `mergeLedgerIn(local, remote, ids, { stored, base })` merges the ledger saved in this browser (`loadLedger()`, read at the take) as well as the tab's own. A row the connector lacks is kept when it is held, or when it could be sent but was not on `base` (the connector's ledger as this tab last sent or took it, `ledgerBase` from the link); it is dropped when it could be sent and was on `base`. Order: the connector's rows, the tab's kept rows, then the saved ledger's kept rows not already there (states matched one for one by their JSON, threads by id). The page saves when the result differs from the tab's copy or the saved one. Replaces decision 4's "unchanged". | Two tabs could lose a held row: the tab that did not hold it read it as removed and saved its own copy over the browser's. The saved ledger is the only place another tab's held row lives besides that tab's memory. `base` keeps "removed in another tab" working and keeps a complete row another tab saved but has not sent. |
| 8 | Review fix F1b: `fullEpisodes(ledger, ids, { excludeRow })` returns the episodes at their per-episode cap, counted over the rows the link would send (complete rows, in array order) without the row being edited; `fullEpisodesByRow` gives it for every row at once (recounting only rows whose removal can change another episode: at a series stop, or a thread whose id a later thread repeats). "True as of" and "Opened" disable those episodes, showing "(full)", with `title` "Episode 3 already holds 6 state rows" (or "already opens 3 threads") and an `aria-label` carrying the same sentence. The row's own episode is always a choice. | The move that made the F1 row is no longer offered. Counting as the connector does keeps a half-typed card from closing an episode the connector would still accept. |
| 9 | Review fix F2: the Add notes say cards, as they count every card: "Episode 1 already has 6 state cards. Finish, edit or remove one.", "Episode 1 already has 3 thread cards. Finish, edit or remove one.", and at the series stop "The ledger already has 400 state cards, the most the connector keeps. Finish, edit or remove one." (200 thread cards likewise). A held card names the series stop when that is what holds it (`cappedRows(...).stop`), else its episode. | Keeps the strict count (safer) and makes the words true. Before, a row past the series stop on an episode with more than 6 rows was explained by its episode. |
| 10 | Review fixes F4 and F6: the connector's 400 joins ledger problems with ". " and ends with "." ("The ledger was not saved. Episode ep-1 has more than 6 state rows. Episode ep-1 opens more than 3 threads."). `test:mcp` refuses a PUT with 4 threads opened in one episode and one with 201 threads. | The message reads as sentences; both thread caps now have a connector-level test. |

## Files

| File | Change |
|---|---|
| `app/lib/packet.mjs` | The four constants, the cap problems in `ledgerProblems`, the hold in `partitionLedger`, `cappedRows` (with `stop`); review fixes: `mergeLedgerIn` options `stored` and `base`, `fullEpisodes`, `fullEpisodesByRow` |
| `app/ledger.jsx` | Add buttons rest at a cap with a note; capped cards dashed with a note; full episodes disabled in "True as of" and "Opened" |
| `app/create/episode/page.jsx` | Review fix: the take merges `loadLedger()` and `ledgerBase` |
| `app/assistant-link.js` | Review fix: every take carries `ledgerBase` (`ledgerJ` before the take) |
| `mcp/storyline-mcp.mjs` | Review fix: the 400 joins ledger problems as sentences |
| `app/episode.css` | `.bible-add:disabled`, `.ledger-cap`, `.bible-entry.is-held`, `.ledger-held`, tokens only |
| `app/lib/packet.test.mjs` | 12 checks: the numbers, at cap accepted, one over refused per rule, hold in array order, `cappedRows`, merge keeps them, a place opening; review fixes add 14: the stop reason, the two-tab take (held row in the saved ledger kept, a removed sendable row dropped, an unsent row of another tab kept, order stable, no change without options), `fullEpisodes` and `fullEpisodesByRow` |
| `mcp/test.mjs` | 3 checks: 6 accepted, 7 refused with the stored ledger unchanged, 401 series-wide refused with its episodes; review fixes add 3: 4 threads in one episode refused, two problems as two sentences, 201 threads refused |
| `docs/decisions/0003-ledger-row-cap.md` | New record; 0002 gets a dated note |

## Risks

- **A ledger stored before the cap** may hold more rows than the cap. The connector serves it until the next ledger
  PUT; the browser keeps every row and from then on sends only the capped ones, so the extras stay in the browser.
- **Moving a row's "True as of" or "Opened"** onto a full episode puts it over the cap. It is held and marked, not
  refused; the earlier rows keep their places.
- **Size at the ceiling** is larger than the owner's estimate (measured in [[0003-ledger-row-cap]]: about 290 KB per
  indented copy, about 6.3 MB with history), and a long series of full episodes plus a full ledger can reach the
  connector's 20 MB restore-point limit. Flagged, not changed.
- **The tab's dashed marks use every episode id; the link uses the connector's.** `cappedRows` in the STATE tab counts
  under all of the browser's episodes, while the link counts under the episodes the connector has. At the series stop
  the two counts can differ (a row naming an episode the connector lacks uses a place in the tab but not in the link),
  so the dashed mark can sit on a different row from the one the link holds. Cosmetic: no row is lost or sent twice.
- **Two tabs (review F1, open part).** The editor does not listen for `storyline-ledger` changes from another tab, so
  a tab that edits its ledger before its next take saves its own copy over the browser's; another tab's held row then
  lives only in that tab's memory until that tab saves again. A held row removed in one tab can also come back from a
  tab that still holds it in memory. Recorded in [[0003-ledger-row-cap]].
- **At a series stop the STATE tab recounts per row.** `fullEpisodesByRow` measured about 2 ms for 590 rows and about
  54 ms for 600 rows (400 and 200, both stops reached) per render on this machine; below a stop it does not recount.
- **`partitionLedger` and `ledgerProblems` must agree** (trap in [[running]]): `sendableLedger` falls back to an empty
  ledger if the rows it would send still fail the check.

## Verification

- `npm run test:packet` 25 to 37, `npm run test:mcp` 151 to 154; after the review fixes 51 and 157. Every `test:*`
  script, the build and docs-lint, quoted in the PR.
- Mutation, run 2026-12-13 on 7f4df59 and reverted with `git checkout`: with the caps raised in `ledgerProblems` by
  100 per episode and 1,000 in all, `test:mcp` gives "152 passed, 2 failed" (the 7-row and the 401-row refusals);
  with the two hold lines removed from `partitionLedger`, `test:packet` gives "32 passed, 5 failed" (the sendable
  ledger falls back to empty, so `cappedRows`, the series stop, the merge and the place-opening checks fail).
- Mutation of the review fixes, run 2026-12-13 on the 1ecc530 code against a copy of `app/lib/packet.mjs`, restored
  after: ignoring the saved ledger gives "48 passed, 3 failed"; ignoring `base` (a sendable row the connector lacks
  always dropped) "50 passed, 1 failed"; never dropping such a row "45 passed, 6 failed"; counting the edited row in
  `fullEpisodes` "49 passed, 2 failed"; `fullEpisodesByRow` never recounting "49 passed, 2 failed".
- Live and browser rehearsals (CONTRIBUTING rule 10): [rehearsal.md](rehearsal.md) in this folder, both passing; the
  review's two-tab scenario and its single-tab cases re-run there on the fixes ("RESULT: row X survives").
