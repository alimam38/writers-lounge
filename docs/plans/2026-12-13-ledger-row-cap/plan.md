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
  - code: app/episode.css
  - code: mcp/test.mjs
verified_at: 7f4df59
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
| 6 | Add state is disabled when the current episode already has 6 state rows (any row whose `asOf` is that episode, half-typed included) or the ledger has 400: "Episode <n> already holds 6 state rows. Edit or remove one." or "The ledger holds 400 state rows, the most the connector keeps." Add thread likewise: "Episode <n> already opens 3 threads." or "The ledger holds 200 threads, the most the connector keeps." The note is tied to the button with `aria-describedby`. | The brief's wording. The Add buttons are the only way to create a row; moving a row's episode can still put one over a cap, which decision 5 marks. |

## Files

| File | Change |
|---|---|
| `app/lib/packet.mjs` | The four constants, the cap problems in `ledgerProblems`, the hold in `partitionLedger`, `cappedRows` |
| `app/ledger.jsx` | Add buttons rest at a cap with a note; capped cards dashed with a note |
| `app/episode.css` | `.bible-add:disabled`, `.ledger-cap`, `.bible-entry.is-held`, `.ledger-held`, tokens only |
| `app/lib/packet.test.mjs` | 12 checks: the numbers, at cap accepted, one over refused per rule, hold in array order, `cappedRows`, merge keeps them, a place opening |
| `mcp/test.mjs` | 3 checks: 6 accepted, 7 refused with the stored ledger unchanged, 401 series-wide refused with its episodes |
| `docs/decisions/0003-ledger-row-cap.md` | New record; 0002 gets a dated note |

## Risks

- **A ledger stored before the cap** may hold more rows than the cap. The connector serves it until the next ledger
  PUT; the browser keeps every row and from then on sends only the capped ones, so the extras stay in the browser.
- **Moving a row's "True as of" or "Opened"** onto a full episode puts it over the cap. It is held and marked, not
  refused; the earlier rows keep their places.
- **Size at the ceiling** is larger than the owner's estimate (measured in [[0003-ledger-row-cap]]: about 290 KB per
  indented copy, about 6.3 MB with history), and a long series of full episodes plus a full ledger can reach the
  connector's 20 MB restore-point limit. Flagged, not changed.
- **`partitionLedger` and `ledgerProblems` must agree** (trap in [[running]]): `sendableLedger` falls back to an empty
  ledger if the rows it would send still fail the check.

## Verification

- `npm run test:packet` 25 to 37, `npm run test:mcp` 151 to 154; every `test:*` script, the build and docs-lint, quoted
  in the PR.
- Mutation, run 2026-12-13 on 7f4df59 and reverted with `git checkout`: with the caps raised in `ledgerProblems` by
  100 per episode and 1,000 in all, `test:mcp` gives "152 passed, 2 failed" (the 7-row and the 401-row refusals);
  with the two hold lines removed from `partitionLedger`, `test:packet` gives "32 passed, 5 failed" (the sendable
  ledger falls back to empty, so `cappedRows`, the series stop, the merge and the place-opening checks fail).
- Live and browser rehearsals (CONTRIBUTING rule 10): [rehearsal.md](rehearsal.md) in this folder, both passing.
