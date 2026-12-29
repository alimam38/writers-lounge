---
title: The connector at scale (history as changes, a lock across processes, the poll cache, 413)
type: decision
created: 2026-12-29
updated: 2026-12-29
status: built
size: Medium
branch: feat/connector-scale
sources:
  - code: mcp/history.mjs
  - code: mcp/history.test.mjs
  - code: mcp/file-lock.mjs
  - code: mcp/storyline-mcp.mjs
  - code: mcp/restore.mjs
  - code: mcp/test.mjs
  - code: package.json
verified_at: cc16c1e
---

# The connector at scale

## Goal

A series of 100,000 words (about 60 episodes) with a full ledger must stay backed up and restorable, and several
connector processes (one per assistant window) must not corrupt the file or lose each other's changes. Engineering
brief recommendation 6 ("History stored as differences"). Decision record: [[0008-history-as-changes]]. Rehearsal
record: [rehearsal.md](rehearsal.md).

## Decisions (the owner's, 1 to 5)

| # | Decision | Built as |
|---|---|---|
| 1 | Poll cache: `GET /series` keeps the last parsed state and the file's mtime and size, re-reads only when the file changed on disk, answers "nothing new" without parsing otherwise. Test: N polls with no change cause one read. | `pollState()` in `mcp/storyline-mcp.mjs`, keyed on `ino:size:mtimeMs` taken before the read; a save by this process clears it. `STORYLINE_TRACE=1` logs each read; `test:mcp` counts them (10 polls after a save: 1 read; after the other process saves: 1 read; then 0). |
| 2 | History as changes: newest entry whole, older ones as JSON diffs against the next newer; a pure diff/patch module with tests (`apply(diff(a,b), a)` deep-equals `b` for episodes, ledger, board, bible); a one-time migration with a pre-change copy `series.pre-history-<ts>.json`; restore.mjs rebuilds a point; `list_restore_points` and `restore_series` unchanged for the caller; measure before and after. | `mcp/history.mjs` (`diff`, `apply`, `pushHistory`, `compactHistory`, `decodeHistory`), `npm run test:history` (20 checks). Each diff entry carries `base`, a fingerprint of the entry it was stored against (added after the review). `restore.mjs` `historyPoints` and `historyPoint`. The rewrite is made in memory on read and lands with the next save, after the byte-for-byte copy. Measured below. |
| 3 | Raise `MAX_POINT_BYTES` only if the 100k file with the new history still exceeds 20 MB; otherwise leave it and document the headroom. | Left at 20 MiB: the file is 1,882,943 bytes, 19,088,577 bytes of headroom. |
| 4 | Write lock across processes: `series.json.<pid>.tmp`, an advisory `series.lock` (O_EXCL, stale after 10 s, released in finally) around read-modify-write; a wait over 5 s answers 503 "Another assistant is saving; try again" to PUT and a plain error to a tool. Tests: two spawned connectors doing interleaved PUTs lose no write; a stale lock is reclaimed. | `mcp/file-lock.mjs`; `withSeriesLock` around each write tool and each PUT, `save()` takes it too (re-entrant). The PUT's answer is sent after the release. Tests in `test:mcp` (interleaved writes, stale lock, held lock). |
| 5 | 413: do not destroy the connection; answer 413 with a sentence and keep the socket; fix the test that accepted status 0. | 413 sent at once (by `Content-Length`, or as the body streams), the rest drained; the test requires 413, the sentence and a reused kept-alive connection, with and without `Content-Length`. |

## Measured: the 100k series, before and after

The rehearsal series: 60 episodes of 1,650 words (99,000 words), each with a five-scene plan; a full ledger (360 state
rows of 400 characters, 180 threads of 240, the caps of [[0003-ledger-row-cap]]); 40 bible entries; created with one
link PUT, then 20 saves (12 add 120 words to an episode, 4 rewrite a paragraph, 2 edit a state row, 2 add a bible
entry), so the series ends at 100,440 words with 20 history entries.

| | Connector at `main` dc7afec | This branch, 8896bbd |
|---|---|---|
| `series.json` after the 20 saves | 19,816,111 bytes (18.90 MiB) | 1,882,943 bytes (1.80 MiB) |
| of it, `history` (20 entries) | 18,605,986 bytes | 948,490 bytes |
| `series.bak` (the file before the last save) | 18,869,117 bytes | 1,883,019 bytes |
| headroom under the 20 MiB restore limit (20,971,520 bytes) | 1,155,409 bytes | 19,088,577 bytes |
| an existing 19,816,111-byte file, first save after the update | | 1,882,668 bytes, with `series.pre-history-<time>.json` 19,816,111 bytes, byte for byte the old file |

`GET /series` serves 854,368 bytes either way (the history is never served).

## Files

- `mcp/history.mjs` (new): the diff format, `same`, `diff`, `apply`, and the history rules.
- `mcp/history.test.mjs` (new), `package.json` (`test:history`).
- `mcp/file-lock.mjs` (new): `createLock`, `LockBusy`, `STALE_MS` 10 s, `WAIT_MS` 5 s.
- `mcp/storyline-mcp.mjs`: `save()` (lock, `series.json.<pid>.tmp`, the pre-history copy), `compactOnLoad`,
  `commit()` (`pushHistory`), `pollState()`, `callTool` (lock for write tools, the busy error), the link's GET (cache),
  PUT (lock, 503, answer after release) and 413; `listRestorePoints` and `sourceParts` read rebuilt entries; the
  `pre-history` restore point kind.
- `mcp/restore.mjs`: `PRE_HISTORY_NAME`, `preHistoryName`, `historyPoints`, `historyPoint`.
- `mcp/test.mjs`: the 413 check, two checks that read older entries now rebuild them, the temporary-file check uses
  the process's own name, and a new scale section (two connector processes on one folder: twelve checks).
- Docs: [[0008-history-as-changes]], [[recovery]] (file table, the lock), [[running]], `mcp/README.md`, `HANDOFF.md`,
  the engineering brief (recommendation 6, the history-size risk), `docs/decisions/README.md`, `docs/log.md`.

## Independent review (rule 11, partly)

A separate agent reviewed 27d257b adversarially (read-only, scratch scripts outside the repository). Its findings and
what 8896bbd does about each:

| Finding | Severity it gave | Fix in 8896bbd |
|---|---|---|
| A read that has to write (migration, recovery of an older connector's words) wrote outside the lock: a poll could write over a change another process saved after the read | data loss, rare (reasoned) | `loadLocked`: the read is redone with the lock held; quarantine too; on a busy lock nothing is written |
| A diff left in front with its base gone (newest entry deleted by hand) was rebuilt against the next entry pushed in front, giving a wrong `history:1` | corruption of a restore point (verified by its script) | `base` fingerprint on every diff entry, checked before applying; test in `test:history` |
| Keys named like Object's own properties (`constructor`, `valueOf`, `__proto__`) dropped, unreadable, or set as a prototype; reachable through the contest brief | wrong answer, unlikely | own-key checks and `defineProperty` in `diff` and `apply`; test in `test:history` |
| EPERM or EACCES on the lock file ran the save unlocked, though saving might still work | lost update, unverified | a probe file decides; a permission error on the lock file alone counts as held |
| Two holders past 10 s, or in a three-way reclaim race | by design | not changed; in 0008, "Bad, accepted" |
| Duplicate copies (pre-migration or pre-recovery beside pre-history; a new pre-history copy after each older-connector save) | cosmetic | one copy per folder, none beside a copy of the same bytes; a rewrite is used only when it rebuilds every entry exactly |
| Key order of rebuilt entries; a misleading message when the lock is busy during a recovery | cosmetic | the message is now its own; key order not changed (restores compare with sorted keys) |

A second review by a separate agent, of d25c179 (verdict CONDITIONAL, with scratch scripts run outside the
repository), and what 668f238 does about each finding:

| Finding | Severity it gave | Fix in 668f238 |
|---|---|---|
| F1. On Windows the rename over `series.json` fails EPERM while another process reads or stats it: 1 of 107 PUTs answered 500 in its two-connector run; a failed copy to `series.bak` was only logged | Medium | the rename is retried on EPERM, EBUSY or EACCES (10 tries, 20 to 200 ms); still refused, the temporary file is removed and the PUT answers 503 "Another program is reading the story; try again." (a tool a plain refusal); a read-only `series.json` still fails at once; the copy to `series.bak` is retried the same way and its failures are counted in the log. Tests: a PowerShell process holding `series.json` 0.6 s (the save lands) and 5 s (503, nothing saved, no temporary file), and holding `series.bak` (the save lands, the failure is counted) |
| F2. A connector from before this change reads a diff entry as an entry with an empty ledger and can run `restore_series parts ["ledger"]` from it, clearing the ledger | Medium, contract | diff entries are `{ kind: "diff", of, at, by, note, base, patch }` with no top-level `version`, which the older code needs to see an entry; the first shape is still read and rewritten. Verified with the reviewer's script against a dc7afec connector (rehearsal, part 5) |
| F3. No browser rehearsal (rule 10) | | run: rehearsal, part 4 |
| F4. The poll cache key used float milliseconds | Low | `statSync` with `bigint`; the key is `ino:size:mtimeNs:ctimeNs` |
| F5. No test fails when `compactHistory`'s exactness check is skipped | Low | `compactHistory` takes the encoder as a parameter; a lossy encoder must leave the history as it was (fails with the check removed) |
| F6. `series.lock.<pid>-<hex>.stale` and `.probe` files are not in the runbook, and a left `.stale` file is never removed (rule 12) | Low | the runbook's file table lists both; a connector removes those older than 10 s when it starts and logs their names; test |

A review by a person, or by the engineering team, is still needed before merge (rule 11).

## Known risks

In [[0008-history-as-changes]], "Bad, accepted": an older connector sees only the newest whole history entry and does
not take the lock; a program holding `series.json` open past about 1.5 s still refuses a save (503); a waiting process
stalls its own link for up to 5 s; a save held over 10 s can be overtaken; reads that trigger a migration or recovery
write lock only the write; a reorder is a large diff; the pre-history copy can be large. Not changed: the browser. Its
reaction to a 503 is the existing one for any failed send (`app/assistant-link.js`: it shows its waiting label,
"ASSISTANT NOT RUNNING", and reconnects 3 s later, keeping the writer's text), now exercised in a browser
(rehearsal, part 4). That label is wrong for a busy connector; changing it is a studio change, not made here.

The change is over the 500-line guide of CONTRIBUTING.md rule 2 (1,066 insertions and 91 deletions in the two code
commits, `git diff --shortstat dc7afec 8896bbd -- mcp package.json`,
about half of it tests): the three parts share `save()` and the PUT handler, so they were built together.

## Verification

Gates at the docs commit, quoted in the pull request; the rehearsal and the measurements in
[rehearsal.md](rehearsal.md), the browser rehearsal (rule 10) in its part 4, and both run again after the rebase in
its part 7. Rebased onto `main` at 0168955 (PRs #30 to #33); the commits before the rebase onto `main` at 0168955 are, after it: 27d257b as e8ac0e2, 8896bbd as 1291bad, d25c179 as 8f9e83d, 668f238 as 256acaa and 9c5a5af as 6508d0a; the rebase added 4ca4396 (a test of main's that read raw history entries now reads them rebuilt) and cc16c1e (an unused import `lint:js` refused). After the rebase: `npm run lint:js` exit 0,
nineteen `test:*` suites, 1,315 checks (`test:mcp` 216, `test:history` 23), `npm run build` exit 0.
