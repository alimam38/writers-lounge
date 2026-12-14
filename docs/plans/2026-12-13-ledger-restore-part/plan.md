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
verified_at: ce6468d
---

# Ledger as a seventh restore part

## Goal

Let `restore_series` bring the STATE ledger back (`HANDOFF.md` open item 10, second half). [[0002-publish-gate-ledger]]
deferred it; the row cap ([[0003-ledger-row-cap]]) is in, so the restore can apply the same checks a link PUT applies.
The owner decided points 1 to 5 below; this builds them. Decision record: [[0005-ledger-restore-part]].

Amended 2026-12-13 (the owner's architect decisions, second code commit): rows 2, 4 and 6 below say what changed. A
source that HAS the `ledger` key (null or an empty ledger) now provides an empty ledger part, restorable, so an undo
works when the series had none before; only a source with no `ledger` key has no part. A browser backup's half-typed
cards (a state with no name or text, a thread with no `what`) are dropped and counted ("1 state row is unfinished and
is left out.") instead of refusing the part; duplicates and too-long text still refuse it.

## Decisions

| # | Decision | Reason |
|---|---|---|
| 1 | `PARTS` gains `ledger` (`mcp/restore.mjs`), not in `DEFAULT_PARTS`. It combines with every other part. `parseParts` is unchanged: its one combination rule (`episodes` refuses text, title, plan and `episode:<id>`) never named board or bible, so `episodes` + `ledger` needed no exception. | Owner decision 1. Today's restores behave exactly as before. |
| 2 | `partsFromSeries` decides by the key: a source that has `ledger` as an object gives it, `null` gives an empty ledger (`{ states: [], threads: [] }`), anything else is left out with a warning, and no key at all is "no ledger". `planRestore` reads a `null` ledger on its input the same way. `partsFromBackupText` takes `storyline-ledger` (present with an empty ledger: an empty part; absent: none); `BACKUP_KEY_PART` and `BACKUP_USED` gain it, so it is no longer listed as ignored. | Owner decision 2, amended: an empty part makes the undo of a ledger restore work on a series that had none. |
| 3 | `planRestore` does not refuse a dry run for a missing ledger. It returns `ledger` (available, requested, rows now and after, rows left out) and `refused`, the sentence a real restore answers with. `restoreSeries` throws `refused` for a real restore before it writes anything (before the pre-restore copy). | Owner decision 2: "listed as not available in the dry run and refused for a real restore". |
| 4 | New `restoredLedger(source, episodeIds)`: drops unfinished cards (a state with no name or no text, a thread with no `what`), then rows naming an episode not in `episodeIds` (state `asOf`; thread `opened`, `due` or `closed`), then rows over the caps in array order (counted as `partitionLedger` counts: a dropped row takes no place, the series stop first), then runs `ledgerProblems`, `cleanLedger`, and `ledgerProblems` again on the trimmed rows. `episodeIds` is the episode list `planRestore` has built for after the restore, so `episodes` and `episode:<id>` in the same restore count. | Owner decision 3. The second check catches "Sera" and "Sera " at one episode, which are one state once trimmed. |
| 5 | A blank `due` or `closed` (`""`) is read as none (`null`) before the checks. | The STATE tab saves every new thread with `closed: ""` (`app/ledger.jsx:52`), and `cleanLedger` already stores `""` as `null`; without this, every browser backup with a thread would refuse the part. Not in the brief; recorded here and in 0005. |
| 6 | Summary lines: "Ledger: <rows> now, <rows> after." on every dry run; the left-out counts ("1 state row is unfinished and is left out.", "2 state rows and 1 thread name episodes that will not exist and are left out.", "... are over the row caps (6 state rows and 3 threads per episode, 400 and 200 in all) and are left out."); "The source also has a ledger (...); it is restored only when the part ledger is named." when the source has one with rows and it is not named; "Ledger: 3 state rows and 2 threads now, none after." for an empty source ledger that is named; the refusal line when it is named and can't be restored. "Not touched" lists `ledger` through `PARTS`. | Owner decision 4. |
| 7 | A source with no default part (for example a file holding only a ledger) and no `parts` is refused: "The source holds none of the parts restored by default ...; it has ledger. Name the parts to restore." | Before `ledger`, every source with any part had a default part; without this guard such a source would plan an empty restore. |
| 8 | The `restore_series` description says what `ledger` restores, that it is never a default, that a browser backup's ledger is used, and "to undo a restore of episodes, episode:<id> or ledger, name the same parts in the undo". The undo sentence itself is unchanged. | Owner decision 4: the pre-restore copy is `copyFileSync` of `series.json`, so it holds the old ledger; an undo needs the same parts to bring it back. |
| 9 | Browser side: no code change. A take after a restore with fewer rows runs `mergeLedgerIn(local, remote, ids, { stored, base })` ([[0003-ledger-row-cap]], review fix F1a). Rows the connector no longer has that were sendable and on the tab's last `base` are dropped, which is the right outcome after a restore: the restore removed them on purpose. Held rows (half-typed, naming an episode the connector lacks, over a cap) stay, and a row the tab added after its last PUT (not on `base`) stays and is sent. | Owner decision 5. Tested in `test:packet` ("restore: a take after a connector restore ...") and the browser rehearsal. |

## Files

| File | Change |
|---|---|
| `mcp/restore.mjs` | `PARTS` gains `ledger`; backup key map; `partsFromSeries` and `partsFromBackupText` read the ledger; new `restoredLedger`; `planRestore` plans the ledger last, adds the summary lines, `ledger` and `refused` |
| `mcp/storyline-mcp.mjs` | `restoreSeries` refuses a real restore on `refused`, returns `ledger`, a dry-run note for a refused part; the tool description |
| `mcp/test.mjs` | 14 checks (9, then 5 with the amendment: null or empty source, half-typed cards, the key decides, the undo, a half-typed backup): the pinned part list, `parseParts` with ledger, the tool description and pattern, `planRestore` (alone, with episodes, default, no ledger, a failing ledger, the caps), a backup's `storyline-ledger`, and a fifth-connector run (dry runs available and not, refused real restore, ledger alone, episodes + ledger dropping ep-2 rows, a browser backup with `closed: ""`) |
| `app/lib/packet.test.mjs` | 1 check: the take after a restore with fewer rows |
| `docs/decisions/0005-ledger-restore-part.md` | New record; 0001 and 0002 get dated notes |

## Risks

- **Undo of a ledger restore when there was no ledger** (first build: refused, because the pre-restore copy's
  `ledger: null` read as "no ledger"). Fixed by the amendment: a null ledger with the key present is an empty part, so
  the undo brings back none ([[recovery]], scenario 8; checked in `test:mcp` and the live rehearsal's Part C).
- **A browser backup with a half-typed card** (first build: refused the part). Fixed by the amendment: the unfinished
  cards are dropped and counted, the finished rows come back. Naming `ledger` for a source with an empty ledger clears
  the series' ledger by design; the dry run says "... now, none after."
- **A restore of `episodes` alone** still leaves ghost rows ([[0002-publish-gate-ledger]]); the runbook says to name
  the ledger as well.
- **A thread whose `due` or `closed` names a removed episode** is dropped whole, not edited (decision 3 drops rows).
- **The summary's "Replaced" line in a refused dry run** names the other parts that would change; the next line says
  nothing can be restored with `ledger` named, and the note says to leave it out.

## Verification

- `npm run test:mcp` 171 passed (157 on `main`; 166 before the amendment), `npm run test:packet` 52 passed (51), every other suite unchanged; the
  gates are quoted in the PR.
- Mutation checks run by hand on ab67abc (the code commit before the rebase onto `main`; its `mcp/` and `app/lib/` files are the same at ce6468d), each restored after: with the blank-`closed` normalisation removed, the
  browser-backup check fails (165 passed, 1 failed); with the real-restore refusal removed from `restoreSeries`, two
  checks fail (164 passed, 2 failed).
- Mutation checks for the amendment, run by hand at 1e2ddca and restored after: with the unfinished-card drop removed,
  2 checks fail; with `null` no longer read as an empty part, 4 fail.
- Live and browser rehearsals (CONTRIBUTING.md rule 10): [rehearsal.md](rehearsal.md); the undo of a ledger restore on
  a series that had none is re-run in its dated addition.
