---
title: "0008: The connector keeps its history as changes, and saves under a lock shared by every connector process"
type: decision
created: 2026-12-29
updated: 2026-12-29
sources:
  - code: mcp/history.mjs
  - code: mcp/history.test.mjs
  - code: mcp/file-lock.mjs
  - code: mcp/storyline-mcp.mjs
  - code: mcp/restore.mjs
  - code: mcp/test.mjs
verified_at: 90c1161
---

# 0008: The connector keeps its history as changes, and saves under a lock shared by every connector process

## Status

Accepted, 2026-12-29 (the owner's decisions 1 to 5 for the connector at scale; built on branch
`feat/connector-scale`, code commits 27d257b, then 8896bbd after a first independent review and 668f238 after a
second; merged as PR #34 (b182b6f); the commits before the rebase onto `main` at 0168955 are, after it: 27d257b as e8ac0e2, 8896bbd as 1291bad, d25c179 as 8f9e83d, 668f238 as 256acaa and 9c5a5af as 6508d0a; the rebase added 4ca4396 (a test of main's that read raw history entries now reads them rebuilt) and cc16c1e (an unused import `lint:js` refused)). Number 0006 is
[[0006-two-tab-document-merge]] (merged as PR #35); there is no 0007: the craft roadmap plan reserves that number
for ledger proposals, and it was never written.
It changes the history format that [[0001-rule-of-truth-for-series-data]] names as a restore source (the entries and
their ids stay the same for the writer), and it updates the size figures of [[0003-ledger-row-cap]] ("The ceiling is
still large"). Plan: `docs/plans/2026-12-29-connector-scale/plan.md`; rehearsal record:
`docs/plans/2026-12-29-connector-scale/rehearsal.md`.

## Context

The target is a series of 100,000 words (about 60 episodes of 1,650 words) with a full ledger, kept backed up and
restorable, with several assistant windows (each its own connector process) able to save the same series.

- **History size.** Each of the 20 history entries held the whole series. Measured on the rehearsal series (60
  episodes, 99,000 words at the start, 5 plan scenes each, 360 state rows of 400 characters, 180 threads of 240, 40
  bible entries) after 20 saves through the link, with the connector at `main` (dc7afec): `series.json` was
  19,816,111 bytes (18.90 MiB), of which the history was 18,605,986. The restore limit is 20 MiB (`MAX_POINT_BYTES`,
  20,971,520 bytes), and `series.bak`, every snapshot and every pre-restore copy is a copy of that file: a few more
  thousand words and every one of them would have been refused as a restore point ("larger than 20 MB").
- **Several processes.** Each change read the file, worked out the new series and wrote it back, with nothing to stop
  two processes doing that at once: both read version 7, both wrote version 8, one change lost. All of them wrote
  through the same `series.json.tmp`. With the lock taken out of a build, the new two-process check lost 3 to 7 of 12
  appends in each of three runs, and some saves failed with a 500 (the cause was not diagnosed; see "Evidence").
- **Polling.** The editor polls `GET /series` every second, and each poll read and parsed the whole file (19 MB at the
  target, before this change) even when nothing had changed.
- **413.** A PUT over 2 MB was answered 413 and then the request was destroyed, so the editor often saw a reset
  connection instead of the answer (the test accepted status 0 for that reason).

## Decision

1. **History as changes** (`mcp/history.mjs`, pure). The newest history entry stays whole: the series as it was before
   the latest change. Every older entry is a diff entry, `{ kind: "diff", of, at, by, note, base, patch }`: `of` is its
   version, `patch` is what to change in the entry just newer than it to get it back, and `base` is a fingerprint of
   that newer entry (FNV-1a over its JSON with the keys sorted), so a patch is applied only to the entry it was stored
   against. A diff entry has no top-level `version` on purpose: a connector from before this change reads only the
   history entries that have an integer `version` (dc7afec, `listRestorePoints` and `sourceParts`), so it passes over
   every diff entry instead of reading one as an entry with no episodes and no ledger. The first build (27d257b to
   d25c179) kept `version` at the top and the patch under `diff`; an older connector then listed those points, and a
   `restore_series parts ["ledger"]` from one cleared the series' ledger (the second review's script, rehearsal part 5).
   That shape was never released; a history in it is still read, and rewritten at the next save. A diff is JSON: `set` (a value whole), `obj` (fields changed or new,
   fields gone), `arr` (a list: keep the first `p` and last `s` items, put new ones between, or change each middle item
   in place), `str` (a text: keep the first `p` and last `s` characters, the new middle between; never cut inside a
   surrogate pair). The base check, and the lengths and kinds `apply` checks, make a diff applied to the wrong entry
   (the entry above it lost or edited by hand) unreadable instead of a wrong series. Keys are read as an object's own,
   so a key such as `constructor` or `__proto__` (a contest brief may hold any key) is data. `commit()` adds an entry with `pushHistory`: the new whole entry in front, the old newest one turned
   into a diff against it, the oldest past 20 dropped.
2. **Rebuilding a point** (`mcp/restore.mjs`, `historyPoints` and `historyPoint`). An entry is rebuilt by applying the
   diffs from the newest down to it. `list_restore_points` and `restore_series` take the same `history:<version>`
   ids and answer as before. An entry that can't be rebuilt (a damaged diff, or one below it) is listed with
   `unreadable: true` and its reason, and a restore from it is refused; entries above it still work.
3. **The migration** (CONTRIBUTING.md rule 12). A history with a whole entry below the newest (saved before this, or
   added to by an older connector, which puts a whole entry in front) is rewritten in memory when the file is read
   (`compactHistory`), and lands with the next save. That save first writes the file as it was, byte for byte, to
   `series.pre-history-<time>.json` (`wx`, never over another file); if that copy can't be written, the save is
   refused and the file stays as it was. The version does not move. A read alone writes nothing. A rewritten history
   is not rewritten again. `list_restore_points` lists the copy as kind `pre-history`, usable through its `file:` id.
   A rewrite is used only when every entry rebuilt from it equals the same entry rebuilt from the history as it was.
   The copy is written once per folder: a later rewrite (a whole entry an older connector added) writes none, since
   `series.bak` already holds the file as it was before that save; and none beside a pre-migration or pre-recovery copy
   of the same bytes.
4. **The restore limit stays at 20 MB.** Decision 3 of the owner was to raise it only if the 100k file with the new
   history still exceeded it. Measured: 1,882,943 bytes (1.80 MiB) after the same 20 saves, about 10.5 times smaller;
   19,088,577 bytes (18.2 MiB) of headroom. The file is now about two copies of the series plus the edits, so the limit
   is reached near ten times the target (about a million words, an inference from these two measurements, not
   measured).
5. **A write lock across processes** (`mcp/file-lock.mjs`). Every change (each tool that can write, each link PUT, each
   save) holds `series.lock` beside `series.json` around its read, its checks and its save:
   - created with O_EXCL (`wx`), holding the owner's pid, the time and a random token;
   - released in a `finally` (the file removed only if it still holds this process's token); the link's answer is sent
     after the release;
   - stale when its modification time is older than 10 s: moved aside under a unique name, checked to be the stale one
     (a fresh lock another process took meanwhile is put back), removed, and the removal logged with the owner it named;
   - a process waiting more than 5 s gives up: the link's PUT answers 503 `{"error":"Another assistant is saving; try
     again."}` and a tool answers the plain error "Another assistant is saving the series; try again in a moment.
     Nothing was changed.", with nothing saved;
   - taken again inside a change (the save) without waiting;
   - in a folder where no file can be created (the lock file and a probe file under another name are both refused),
     the work runs without a lock and logs it once: no save can land there either, since each save creates a new file
     first; a permission error on the lock file alone counts as held, and the wait goes on;
   - a read that has to write (moving a flat file to episodes, recovering words an older connector left, moving a
     damaged file aside) reads the file again with the lock held and writes from that read; when the lock can't be had
     within 5 s, it writes nothing and a later read tries again;
   - the new file is written as `series.json.<pid>.tmp` (this process's own name) and renamed over `series.json`.
     Windows refuses that rename (EPERM, EBUSY or EACCES) while another program has `series.json` open without letting
     it be replaced (an antivirus scan, a backup or sync tool; the second review saw 1 of 107 PUTs answer 500 from it
     in a two-connector run). The rename is tried again, 10 tries with the pauses doubling from 20 ms to at most 200 ms
     (about 1.5 s), with the lock held. If it still fails, the temporary file is removed, `series.json` is as it was,
     and the PUT answers 503 `{"error":"Another program is reading the story; try again."}`; a tool answers "Another
     program has the series file open, so it could not be replaced; try again in a moment. Nothing was changed."
     A `series.json` marked read-only is not retried: that fails at once, as before. The copy to `series.bak` before
     the save is tried again the same way; a copy that still fails is logged with the count of such failures since
     the connector started, and the save goes ahead;
   - a lock moved aside (`series.lock.<pid>-<hex>.stale`) or a probe file (`series.lock.<pid>-<hex>.probe`) is removed
     by the process that made it; one left behind (the process stopped in between) and older than 10 s is removed
     when a connector starts, and logged by name.
6. **The poll cache.** `GET /series` keeps the series it last read with the file's identity, size, modification time
   and change time (`ino:size:mtimeNs:ctimeNs`, from `statSync` with `bigint`, so no part is rounded through a float;
   taken before the read). A poll reads the file again only when one of those changed (another
   process saved, or the file was edited by hand); a save by this process clears it, so the next poll reads once. A
   state that is not the file as it is (unreadable, a recovery or migration not yet saved) is never kept.
   `STORYLINE_TRACE=1` logs each read (for the test).
7. **413 keeps the connection.** A body over 2 MB (by its `Content-Length`, or as it streams) is answered at once with
   413 `{"error":"Too large: the link takes at most 2 MB in one save, so nothing was saved. Send only the episodes that
   changed."}`, and the rest of the body is read and dropped, so the connection stays open and the next request can use
   it. The test now requires 413 and a reused connection.

## Consequences

Good:

- The 100k series with its 20 history entries is 1.80 MiB instead of 18.90 MiB, so `series.bak`, the snapshots and the
  pre-restore copies stay restorable far past the target, and each save writes a tenth of the bytes.
- Two connector processes no longer lose each other's changes: in the rehearsal, 50 concurrent PUTs through two
  processes gave 50 successes with 50 distinct versions and the version rose by 50; in `test:mcp`, 36 interleaved
  writes (tool appends on one process, PUTs on both) all landed.
- A poll with nothing new costs a `stat`, not a 1.8 MB read and parse.
- The editor sees the 413 and its sentence instead of a reset connection.

Bad, accepted:

- **An older connector sees only the newest whole entry; it cannot use or misread the others.** A connector process
  from before this change (an assistant window opened before the update) lists only the newest history entry, the one
  kept whole: the diff entries have no top-level `version`, so it passes over them, and `restore_series` from one is
  refused with "The history has no version ..." and writes nothing (rehearsal, part 5). It corrupts nothing: what it
  adds is a whole entry in front, which the chain still reads and the next save of a new connector rewrites as a diff
  (rehearsal, part 5). The runbook already says to quit such windows ([[recovery]]).
- **An older connector does not take the lock.** It can still lose a change to a new one, as before this change.
  Quit windows opened before the update.
- **A program holding `series.json` open for more than about 1.5 s still refuses a save.** The save is then refused
  with a 503 and nothing changes; the editor shows its waiting state and sends the writer's words again at its next
  turn (rehearsal, part 4, shows that path for a busy lock). The lock is held during the retries, so another connector
  waits that long too.
- **A waiting process does one thing at a time.** The wait is synchronous (the connector's actions are), so while a
  process waits for the lock (up to 5 s) its link and its tools wait too. A lock is normally held for milliseconds.
- **A save that holds the lock longer than 10 s can be overtaken.** Another process would take the lock as stale. A
  save of the 1.8 MiB file took well under a second here (the first save after the update, which also writes the 19 MB
  pre-history copy and checks the rewrite, took 302 ms in the recorded rehearsal). Three processes reclaiming one stale lock in the same
  instant can, in the worst case, leave two holders; that needs a crashed holder and three simultaneous savers.
- **Rebuilding costs a little.** `list_restore_points` rebuilds all 20 entries; restoring the oldest point of the 100k
  series took 77 ms in the recorded rehearsal.
- **A reorder is a big diff.** Moving an episode makes every episode between the old and new place part of one diff
  entry, close to the old cost for that one entry. Text edits, appends, added and removed episodes, ledger and bible
  edits stay small.
- **The pre-history copy can be large** (19 MB for the 100k series): it is the whole old file, kept until the writer
  deletes it.

## Alternatives considered

- **Raise `MAX_POINT_BYTES` only.** Rejected: it keeps every save writing 19 MB and lets the file grow without bound;
  the owner's rule was to raise it only if the new history still needed it, and it does not.
- **Fewer history entries.** Rejected: the 20 entries are the writer's recovery steps ([[recovery]]).
- **Diff against the current series instead of the next newer entry.** Rejected: each entry would change at every save,
  so every save rewrites all 19 diffs; against the next newer entry, a save changes only the old newest one.
- **A diff library.** Rejected: the connector has no dependencies; the diff needed is small and its round trip is
  tested on 300 random series.
- **An asynchronous lock.** Rejected for now: every action is synchronous, and making them asynchronous changes every
  action and the test harness for a wait that is rare and bounded.

## Evidence

- `npm run test:history`: 23 checks, among them `apply(diff(a, b), a)` deep-equals `b` both ways for episodes, the
  ledger, the board and the bible, 300 random series, emoji at the cut, keys named like Object's own properties, a
  damaged diff read as unreadable, a diff whose base is gone or edited read as unreadable, and, since 668f238, the diff
  entry shape (no top-level `version`), a history in the first shape read and rewritten, and a rewrite by a lossy
  encoder refused by the exactness check.
- `npm run test:mcp`: 216 checks on Windows after the rebase onto `main` at 0168955 (main's 200 and this branch's;
  202 at 668f238, 198 at 8896bbd): the scale section, the 413 check, and since
  668f238 the startup sweep of leftover `.stale` and `.probe` files and three checks with a PowerShell process holding
  `series.json` (0.6 s: the save lands; 5 s: 503, a plain tool refusal, nothing saved, no temporary file) or
  `series.bak` (the copy is retried, the save lands, the failure is counted). Elsewhere those three are one SKIP line.
- Mutation check: with the lock bypassed in a build, the two-process check failed in each of three runs (25 to 28
  writes answered success while the version rose by only 20 or 21, 3 to 7 of the 12 appends missing, and an error
  logged from inside `save()` (not diagnosed further)), and the stale-lock and held-lock checks failed; with the lock
  back, 196 passed (at 27d257b). At 8896bbd, removing the lock around a read's quarantine, or the once-per-folder rule
  for the pre-history copy, failed the two checks written for them.
- An independent review of 27d257b (a separate agent, adversarial, with scratch scripts) found: a read that had to write
  did so outside the lock (data loss in a race with an older-connector file); a diff left in front with its base gone
  could rebuild a wrong entry (verified by script); keys named like Object's own properties were dropped or unreadable;
  a permission error on the lock file ran unlocked; duplicate pre-history copies. All are fixed in 8896bbd. It also ran
  200,000 random round trips and 5,000 mixed older-connector chains with no failure (as it reported; its scripts were
  not kept).
- A second independent review of d25c179 (CONDITIONAL; a separate agent with scratch scripts) found: the rename over
  `series.json` refused while another process read the file (1 of 107 PUTs answered 500 in its two-connector run); an
  older connector reading diff entries as entries with an empty ledger and restoring from one (verified by script); a
  poll key of float milliseconds; no test that fails when the exactness check is skipped; leftover `.stale` files
  never removed. All are fixed in 668f238.
- Mutation checks at 668f238, each reverted and confirmed byte for byte: one rename try instead of ten fails both reader
  checks; no startup sweep fails the sweep check; skipping the exactness check fails its `test:history` check.
- The second review's two-connector script (40 s: the editor polling and saving through one, the co-writer reading and
  appending through the other, on a 100,000-word series) at 668f238: 111 PUTs answered 200, 8 answered 409, none 500 or
  503; 95 appends, none missing.
- The measurements and the rehearsals (live connector, older connector, browser): `docs/plans/2026-12-29-connector-scale/rehearsal.md`.

## Links

- [[0001-rule-of-truth-for-series-data]], [[0003-ledger-row-cap]], [[0005-ledger-restore-part]], [[recovery]],
  [[running]].
