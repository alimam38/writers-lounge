---
title: "0005: The episode ledger is a restore part, restored only when named"
type: decision
created: 2026-12-13
updated: 2026-12-13
sources:
  - code: mcp/restore.mjs
  - code: mcp/storyline-mcp.mjs
  - code: app/lib/packet.mjs
  - code: app/lib/backup.mjs
  - code: mcp/test.mjs
verified_at: ce6468d
---

# 0005: The episode ledger is a restore part, restored only when named

## Status

Accepted, 2026-12-13 (the owner's decision; built on branch `feat/ledger-restore-part`). It changes one thing
[[0002-publish-gate-ledger]] decided ("It is not a restore part") and keeps the rest of 0002 and all of
[[0003-ledger-row-cap]]. Number 0004 is taken by the Contest Brief record, written on another branch.

## Context

[[0002-publish-gate-ledger]] kept the ledger out of `restore_series` and accepted the cost: "A restore cannot bring the
ledger back." The ledger survives in `series.bak`, the daily snapshots, the 20 history entries and every
`series.pre-restore-<time>.json`, but only as JSON inside those files, so getting an older ledger back meant copying it
by hand or restoring a browser backup with the link off. 0002 named the reasons to wait: a new part changes the restore
contract, the dry-run summary and the recovery runbook, and a restored ledger can name episodes the restored list does
not have. Now that the row cap is in ([[0003-ledger-row-cap]]), both the episodes check and the cap check exist as pure
rules in `app/lib/packet.mjs` (`ledgerProblems`, `cleanLedger`), so the restore can apply the same checks a link PUT
applies, and the owner asked for the part.

## Decision

1. **`PARTS` gains `ledger`** (`mcp/restore.mjs`). It is not in the default parts: the writer asks for it by name, so a
   restore that does not name it behaves exactly as before. It combines with the other named parts and with `episodes`;
   the rule that `episodes` can't be given with text, title, plan or `episode:<id>` is unchanged and does not touch
   `ledger`.
2. **Sources.** A restore point or a series file gives its `ledger`. Missing or `null` means the source has no ledger:
   the dry run says so ("The source has no ledger, so a real restore that names ledger is refused.") and a real restore
   that names `ledger` is refused with a plain sentence, writing nothing. A studio browser backup gives
   `storyline-ledger`; it is no longer listed as ignored.
3. **Applying.** `restoredLedger` checks the source's ledger against the episodes that will exist after the restore (the
   restored ones when `episodes` or `episode:<id>` is in the same restore, else the current ones). Rows naming an
   episode that will not exist (a state's `asOf`, a thread's `opened`, `due` or `closed`) are dropped, then rows over the
   caps of [[0003-ledger-row-cap]], in array order, counted as the link counts. The summary says how many of each ("2
   state rows and 1 thread name episodes that will not exist and are left out."). Anything else `ledgerProblems` still
   finds, before or after `cleanLedger` trims the rows, refuses the whole ledger part with the problem text; the dry run
   says so and a real restore writes nothing.
4. **The summary and "Not touched"** include the ledger like the other parts: every dry run has a line "Ledger: <rows>
   now, <rows> after.", a source with a ledger that is not named adds "The source also has a ledger (...); it is
   restored only when the part ledger is named.", and "Not touched" lists `ledger` when it is not named. The
   pre-restore copy is a byte-for-byte copy of `series.json` taken before anything changes (`copyFileSync`,
   `mcp/storyline-mcp.mjs`), so it holds the ledger the restore replaced, and the undo sentence ("The writer can undo
   this with restore_series source=pre-restore:<time>.") stays true when the undo names the same parts.

## Consequences

Good:

- An older ledger comes back through Claude with a dry run and RESTORE, like any other part. The recovery runbook
  ([[recovery]]) gains the scenario "Bring back the STATE ledger".
- A restored ledger never names an episode the series will not have and never exceeds the caps, so the connector never
  stores a ledger its own PUT check would refuse.
- A linked browser takes the restored ledger through the take path of 0003 (`mergeLedgerIn` with `stored` and `base`):
  rows the connector no longer has that were sendable and on the tab's last base are dropped (the restore removed them on
  purpose), and held rows (half-typed cards, rows naming an episode the connector lacks, rows over a cap) stay.

Bad, accepted:

- **A restore of `episodes` alone still leaves rows naming episodes the series no longer has.** The packet ignores them
  and the browser holds them (0002); name `ledger` as well to have them dropped.
- **Dropping is per row.** A thread opened in an episode that stays but due or closed in one that goes is dropped whole,
  not edited; the summary counts it.
- **A source whose ledger has a half-typed card refuses the part.** The connector never stores one, but a browser backup
  can hold one (the STATE tab saves them). Restore that backup in the browser instead (scenario 7 in [[recovery]]), or
  finish or remove the card there first. A blank `due` or `closed` is not a problem: it is read as none, as
  `cleanLedger` stores it.
- **An undo can't take a ledger away.** When the series had no ledger before the restore, its pre-restore copy has
  `ledger: null`, which is "no ledger", so an undo that names `ledger` is refused; remove the rows in the STATE tab
  instead.

## Alternatives considered

- **`ledger` in the default parts.** Rejected: every restore the writer already knows (text, title, board, bible, plan)
  would also replace the ledger, and a restore of the current episode's text from an old point would quietly roll back
  state and threads the writer typed since.
- **Keep rows naming missing episodes.** Rejected: the connector's own PUT check refuses such a ledger, so the restore
  would store what the link may never send, the browser would hold those rows back on every PUT, and the drafter's
  packet ignores them anyway.

## Links

- Plan: `docs/plans/2026-12-13-ledger-restore-part/plan.md`; rehearsal record:
  `docs/plans/2026-12-13-ledger-restore-part/rehearsal.md`.
- [[0002-publish-gate-ledger]], [[0003-ledger-row-cap]], [[0001-rule-of-truth-for-series-data]], [[recovery]], [[running]].
