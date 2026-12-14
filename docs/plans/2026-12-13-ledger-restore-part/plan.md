---
title: Ledger as a seventh restore part (restored only when named)
type: decision
created: 2026-12-13
updated: 2026-12-13
status: built
size: Small
branch: feat/ledger-restore-part
sources:
  - code: mcp/restore.mjs
  - code: mcp/storyline-mcp.mjs
  - code: mcp/test.mjs
  - code: app/lib/packet.mjs
  - code: app/lib/packet.test.mjs
  - code: app/lib/backup.mjs
verified_at: 1e2ddca
---

# Ledger as a seventh restore part

## Goal

Let `restore_series` bring the STATE ledger back (`HANDOFF.md` open item 10, second half). [[0002-publish-gate-ledger]]
deferred it; the row cap ([[0003-ledger-row-cap]]) is in, so the restore can apply the same checks a link PUT applies.
The owner decided points 1 to 5 below; this builds them. Decision record: [[0005-ledger-restore-part]].

Amended 2026-12-13 (the owner's architect decisions, second code commit): rows 2, 4 and 6 below say what changed. A
source that HAS the `ledger` key (null or an empty ledger) now provides an empty ledger part, restorable, so an undo
works when the series had none before. A browser backup's half-typed cards (a state with no name or text, a thread with
no `what`) are dropped and counted ("1 state row is unfinished and is left out.") instead of refusing the part;
duplicates and too-long text still refuse it.

Amended again 2026-12-13 (the owner's architect decision, after an independent review, third code commit): the key rule
failed. The connector's blank series has no `ledger` key and `commit()` adds one only when a write sets a ledger, so
`series.json`, `series.bak`, snapshots and pre-restore copies of a series that never had a ledger are all keyless, and
the undo of a ledger restore on such a series was refused ("(it was saved without one)"). Every source now provides a
ledger part, empty when it has no ledger (key absent, null or empty); naming `ledger` restores the source's rows or
none, and nothing is refused for a missing ledger. The undo sentence also names the parts a restore named.

## Decisions

| # | Decision | Reason |
|---|---|---|
| 1 | `PARTS` gains `ledger` (`mcp/restore.mjs`), not in `DEFAULT_PARTS`. It combines with every other part. `parseParts` is unchanged: its one combination rule (`episodes` refuses text, title, plan and `episode:<id>`) never named board or bible, so `episodes` + `ledger` needed no exception. | Owner decision 1. Today's restores behave exactly as before. |
| 2 | `partsFromSeries` always gives a ledger part: a source that has `ledger` as an object gives it; `null`, no key at all or an empty ledger give an empty one (`{ states: [], threads: [] }`); anything else is read as empty with a warning. `planRestore` reads a missing or `null` ledger on its input the same way, so the part is available from every source (amended again: the first amendment let the key decide, and a series that never had a ledger is keyless everywhere). `partsFromBackupText` takes `storyline-ledger` (present with rows: those rows; present and empty or absent: an empty part); `BACKUP_KEY_PART` and `BACKUP_USED` gain it, so it is no longer listed as ignored. | Owner decision 2, amended: an empty part makes the undo of a ledger restore work on a series that had none. |
| 3 | `planRestore` returns `ledger` (requested, rows now and after, rows left out) and `refused`, the sentence a real restore answers with when the source's rows can't be stored (a repeated id, text over its limit); there is no refusal for a missing ledger and no `available` field. `restoreSeries` throws `refused` for a real restore before it writes anything (before the pre-restore copy). | Owner decision 2, replaced by the later amendments: the first build listed a missing ledger as not available and refused a real restore; a source without a ledger is now an empty part. The refusal that stays is for rows that can't be stored. |
| 4 | New `restoredLedger(source, episodeIds)`: drops unfinished cards (a state with no name or no text, a thread with no `what`), then rows naming an episode not in `episodeIds` (state `asOf`; thread `opened`, `due` or `closed`), then rows over the caps in array order (counted as `partitionLedger` counts: a dropped row takes no place, the series stop first), then runs `ledgerProblems`, `cleanLedger`, and `ledgerProblems` again on the trimmed rows. `episodeIds` is the episode list `planRestore` has built for after the restore, so `episodes` and `episode:<id>` in the same restore count. | Owner decision 3. The second check catches "Sera" and "Sera " at one episode, which are one state once trimmed. |
| 5 | A blank `due` or `closed` (`""`) is read as none (`null`) before the checks. | The STATE tab saves every new thread with `closed: ""` (`app/ledger.jsx:52`), and `cleanLedger` already stores `""` as `null`; without this, every browser backup with a thread would refuse the part. Not in the brief; recorded here and in 0005. |
| 6 | Summary lines: "Ledger: <rows> now, <rows> after." on every dry run; the left-out counts ("1 state row is unfinished and is left out.", "2 state rows and 1 thread name episodes that will not exist and are left out.", "... are over the row caps (6 state rows and 3 threads per episode, 400 and 200 in all) and are left out."); "The source also has a ledger (...); it is restored only when the part ledger is named." when the source has one with rows and it is not named; "Ledger: 3 state rows and 2 threads now, none after." for an empty source ledger that is named; the refusal line when it is named and its rows can't be stored. "Not touched" lists `ledger` through `PARTS`. | Owner decision 4. |
| 7 | A source with no default part (for example a file holding only a ledger with rows) and no `parts` is refused: "The source holds none of the parts restored by default ...; it has ledger. Name the parts to restore." | Before `ledger`, every source with any part had a default part; without this guard such a source would plan an empty restore. |
| 8 | The `restore_series` description says what `ledger` restores, that it is never a default, that a browser backup's ledger is used, and that every source has a ledger part (an empty one when it has none) and that the undo works on every series. `undoSentence(stamp, parts)` names the parts the restore named: `restore_series source=pre-restore:<time> parts=["ledger"]` (a restore with the default parts says it without `parts`). | Owner decision 4: the pre-restore copy is `copyFileSync` of `series.json`, so it holds the old ledger; an undo needs the same parts to bring it back, and the review (LOW-3) found that the sentence without them restored the defaults. |
| 9 | Browser side: no code change. A take after a restore with fewer rows runs `mergeLedgerIn(local, remote, ids, { stored, base })` ([[0003-ledger-row-cap]], review fix F1a). Rows the connector no longer has that were sendable and on the tab's last `base` are dropped, which is the right outcome after a restore: the restore removed them on purpose. Held rows (half-typed, naming an episode the connector lacks, over a cap) stay, and a row the tab added after its last PUT (not on `base`) stays and is sent. | Owner decision 5. Tested in `test:packet` ("restore: a take after a connector restore ...") and the browser rehearsal. |

## Files

| File | Change |
|---|---|
| `mcp/restore.mjs` | `PARTS` gains `ledger`; backup key map; `partsFromSeries` and `partsFromBackupText` read the ledger; new `restoredLedger`; `planRestore` plans the ledger last, adds the summary lines, `ledger` and `refused` |
| `mcp/storyline-mcp.mjs` | `restoreSeries` refuses a real restore on `refused`, returns `ledger`, a dry-run note for a refused part; the tool description |
| `mcp/test.mjs` | 15 checks (9, then 5 with the first amendment, then 1 with the second: the undo on a keyless series; the key checks were rewritten as "no key gives an empty part"): the pinned part list, `parseParts` with ledger, the tool description and pattern, `planRestore` (alone, with episodes, default, no ledger key, a failing ledger, the caps), a backup's `storyline-ledger`, the undo sentence with and without parts, and a fifth-connector run (dry runs, a file with no ledger key giving an empty part, ledger alone, episodes + ledger dropping ep-2 rows, a browser backup with `closed: ""`) |
| `app/lib/packet.test.mjs` | 1 check: the take after a restore with fewer rows |
| `docs/decisions/0005-ledger-restore-part.md` | New record; 0001 and 0002 get dated notes |

## Risks

- **Undo of a ledger restore when there was no ledger** (first build: refused, because the pre-restore copy's
  `ledger: null` read as "no ledger"; first amendment: fixed only for a copy that had the key, and a series that never
  had a ledger has no key anywhere). Fixed by the second amendment: every source has a ledger part, empty when it has no
  ledger, so the undo brings back none on every series ([[recovery]], scenario 8; checked in `test:mcp` and in the
  rehearsal's keyless addition).
- **An undo brings back only rows the connector can keep.** Rows in the pre-restore copy that name an episode the series
  no longer has are left out of the undo and counted in its dry run; the copy still holds them for a hand copy
  ([[recovery]], scenario 8).
- **A browser backup with a half-typed card** (first build: refused the part). Fixed by the amendment: the unfinished
  cards are dropped and counted, the finished rows come back. Naming `ledger` for a source with an empty ledger clears
  the series' ledger by design; the dry run says "... now, none after."
- **A restore of `episodes` alone** still leaves ghost rows ([[0002-publish-gate-ledger]]); the runbook says to name
  the ledger as well.
- **A thread whose `due` or `closed` names a removed episode** is dropped whole, not edited (decision 3 drops rows).
- **The summary's "Replaced" line in a refused dry run** (rows that can't be stored: a repeated id, text over its limit)
  names the other parts that would change; the next line says nothing can be restored with `ledger` named, and the note
  says to leave it out.

## Known limits

Four places where a restore reads a ledger a little differently from the link (`partitionLedger`, `sendableLedger`
in `app/lib/packet.mjs`), all on rows that are edge cases and none of which writes a ledger the connector would refuse:

1. **A trailing space over the cap.** The link trims a card's text before it measures it (`text.trim().length`); a
   restore measures it as stored in the source, so a state or thread text that is over its limit only because of
   trailing spaces refuses the whole ledger part (the dry run names the problem).
2. **A padded `due` or `closed` counts as missing.** The link keeps a thread whose `due` is not one of the episode ids
   exactly and sends it with `due` null; a restore compares the padded text with the ids too, so " ep-2 " is an episode
   that will not exist and the thread is dropped (item 3).
3. **A thread whose `due` or `closed` names a removed episode is dropped whole.** The link keeps the thread and clears
   that one field; a restore drops the row and counts it ("1 thread names an episode that will not exist and is left
   out."). The pre-restore copy still holds it.
4. **A ledger value that is not an object** (a string or a number). The connector's PUT refuses it (400); a restore reads
   it as an empty ledger and adds a warning, so naming `ledger` from such a source clears the series' ledger (the dry
   run says "... now, none after.").

## Verification

- `npm run test:mcp` 172 passed (157 on `main`; 166 before the first amendment, 171 before the second), `npm run test:packet`
  52 passed (51), every other suite unchanged, fifteen suites 1013 checks; the gates are quoted in the PR.
- Mutation checks run by hand on ab67abc (the code commit before the rebase onto `main`; its `mcp/` and `app/lib/` files are the same at ce6468d), each restored after: with the blank-`closed` normalisation removed, the
  browser-backup check fails (165 passed, 1 failed); with the real-restore refusal removed from `restoreSeries`, two
  checks fail (164 passed, 2 failed).
- Mutation checks for the amendment, run by hand at 1e2ddca and restored after: with the unfinished-card drop removed,
  2 checks fail; with `null` no longer read as an empty part, 4 fail.
- Live and browser rehearsals (CONTRIBUTING.md rule 10): [rehearsal.md](rehearsal.md); the undo of a ledger restore on
  a series that had none is re-run in its dated addition.
- Mutation checks for the second amendment, run by hand at bc27b2b and restored after: with `planRestore` no longer
  filling an empty ledger for a source without one, 2 checks fail (170 passed, 2 failed); with the undo sentence no
  longer naming the parts, 2 checks fail (170 passed, 2 failed).
- Live rehearsal of the keyless undo: [rehearsal.md](rehearsal.md), the addition dated after the independent review.
