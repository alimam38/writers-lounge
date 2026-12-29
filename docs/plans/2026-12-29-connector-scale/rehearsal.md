---
title: Connector scale rehearsal (live connector over HTTP and MCP, two processes, an older connector, the browser)
type: operation
created: 2026-12-29
updated: 2026-12-29
sources:
  - code: mcp/storyline-mcp.mjs
  - code: mcp/history.mjs
  - code: mcp/file-lock.mjs
  - code: mcp/restore.mjs
verified_at: cc16c1e
---

# Connector scale rehearsal (2026-12-29, America/New_York)

Rule 10 in `CONTRIBUTING.md`: a change on the connector needs a live rehearsal, with the outputs saved. Plan:
[plan.md](plan.md); decision record: [[0008-history-as-changes]].

Run on 2026-12-29 at about 02:17 EST (07:17 UTC), Windows 11, Node v24.22.1. "After" is the worktree
`C:\Users\alima\Code\wl-scale` at 8896bbd (branch `feat/connector-scale`, on `main` at dc7afec); "before" is a
detached worktree `C:\Users\alima\Code\wl-scale-base` at `main` dc7afec. The scripts live outside the repository, in
`C:\Users\alima\AppData\Local\Temp\wl-scale-work\` (`scale-rehearsal.mjs`, `migrate.mjs`), and take the worktree as
an argument. Each starts its connector with `STORYLINE_DATA` a fresh temp folder and `STORYLINE_PORT` a free port
chosen at run time (never 4723), and removes the folder at the end. The owner's `~/.storyline` and port 4723 were not
touched.

The synthetic series is the same on every run (a seeded word generator): 60 episodes of 1,650 words, each with a
five-scene plan, a full ledger (360 state rows of 400 characters, 180 threads of 240), 40 bible entries, sent in one
link PUT; then 20 saves through the link. The `>` lines are the requests (HTTP to the link with the `x-storyline: 1`
header, or MCP `tools/call` over stdio); the other lines are what came back, as the script printed it.

## 1. After: the 100k series on this branch, 20 saves, restore from a diffed point, polls, two processes

`node scale-rehearsal.mjs C:/Users/alima/Code/wl-scale full` (exit 0)

```
connector=C:\Users\alima\Code\wl-scale\mcp\storyline-mcp.mjs
STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-YSRwUo
STORYLINE_PORT=64287
[connector 64287] [storyline] Editor link on http://127.0.0.1:64287/series; series file C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-YSRwUo\series.json
> GET /series -> 200, version 0
> PUT /series (60 episodes, 99,000 words, 360 state rows, 180 threads, 40 bible entries; body 829,264 bytes (0.79 MiB)) -> 200 {"version":1,"hash":"a82611d8"}
> PUT save  1 (adds 120 words to ep-08) -> 200 version 2; series.json 1,852,188 bytes (1.77 MiB)
> PUT save  2 (adds 120 words to ep-15) -> 200 version 3; series.json 1,854,259 bytes (1.77 MiB)
> PUT save  3 (adds 120 words to ep-22) -> 200 version 4; series.json 1,856,319 bytes (1.77 MiB)
> PUT save  4 (adds 120 words to ep-29) -> 200 version 5; series.json 1,858,311 bytes (1.77 MiB)
> PUT save  5 (adds 120 words to ep-36) -> 200 version 6; series.json 1,860,291 bytes (1.77 MiB)
> PUT save  6 (adds 120 words to ep-43) -> 200 version 7; series.json 1,862,297 bytes (1.78 MiB)
> PUT save  7 (adds 120 words to ep-50) -> 200 version 8; series.json 1,864,326 bytes (1.78 MiB)
> PUT save  8 (adds 120 words to ep-57) -> 200 version 9; series.json 1,866,375 bytes (1.78 MiB)
> PUT save  9 (adds 120 words to ep-04) -> 200 version 10; series.json 1,868,405 bytes (1.78 MiB)
> PUT save 10 (adds 120 words to ep-11) -> 200 version 11; series.json 1,870,425 bytes (1.78 MiB)
> PUT save 11 (adds 120 words to ep-18) -> 200 version 12; series.json 1,872,428 bytes (1.79 MiB)
> PUT save 12 (adds 120 words to ep-25) -> 200 version 13; series.json 1,874,462 bytes (1.79 MiB)
> PUT save 13 (rewrites a paragraph of ep-32) -> 200 version 14; series.json 1,875,903 bytes (1.79 MiB)
> PUT save 14 (rewrites a paragraph of ep-39) -> 200 version 15; series.json 1,877,181 bytes (1.79 MiB)
> PUT save 15 (rewrites a paragraph of ep-46) -> 200 version 16; series.json 1,878,407 bytes (1.79 MiB)
> PUT save 16 (rewrites a paragraph of ep-53) -> 200 version 17; series.json 1,879,600 bytes (1.79 MiB)
> PUT save 17 (edits state row 51) -> 200 version 18; series.json 1,880,841 bytes (1.79 MiB)
> PUT save 18 (edits state row 54) -> 200 version 19; series.json 1,881,868 bytes (1.79 MiB)
> PUT save 19 (adds a bible entry) -> 200 version 20; series.json 1,883,019 bytes (1.80 MiB)
> PUT save 20 (adds a bible entry) -> 200 version 21; series.json 1,882,943 bytes (1.80 MiB)
RESULT series.json 1,882,943 bytes (1.80 MiB); history 20 entries, 948,490 bytes (0.90 MiB) of it; version 21; 60 episodes, 100,440 words
RESULT series.bak 1,883,019 bytes (1.80 MiB); the 20 MB restore limit is 20,971,520 bytes (20.00 MiB)
> GET /series -> 200, 854,368 bytes (0.81 MiB) served
> tools/call list_restore_points {}
  23 points; bak: {"usable":true,"problem":null}; history points usable: 20 of 20
> tools/call restore_series {"source":"bak","expected_version":21,"parts":["episodes"],"dry_run":true}
  Episode 1: 1,650 words now, 1,650 after the restore (no change). | Title: "Episode 1" now, "Episode 1" after. | Story bible entries: 42 now, 42 after. | Plan scenes: 5 now, 5 after. | Episodes: 60 now, 60 after; 100,440 words in all now, 100,440 after.
  history points (id, words, episodes, usable): history:20 100440 60 true; history:19 100440 60 true; history:18 100440 60 true; history:17 100440 60 true; history:16 100440 60 true; history:15 100440 60 true; history:14 100440 60 true; history:13 100440 60 true; history:12 100320 60 true; history:11 100200 60 true; history:10 100080 60 true; history:9 99960 60 true; history:8 99840 60 true; history:7 99720 60 true; history:6 99600 60 true; history:5 99480 60 true; history:4 99360 60 true; history:3 99240 60 true; history:2 99120 60 true; history:1 99000 60 true
  stored as: whole,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff
> tools/call restore_series {"source":"history:1","expected_version":21,"parts":["episodes"],"dry_run":true}
  Episode 1: 1,650 words now, 1,650 after the restore (no change).
  Title: "Episode 1" now, "Episode 1" after.
  Story bible entries: 42 now, 42 after.
  Plan scenes: 5 now, 5 after.
  Episodes: 60 now, 60 after; 100,440 words in all now, 99,000 after.
  Ledger: 360 state rows and 180 threads now, 360 state rows and 180 threads after.
  The source also has a ledger (360 state rows and 180 threads); it is restored only when the part ledger is named.
  Replaced: episodes.
  Not touched: text, title, board, bible, plan, ledger.
  The version goes from 21 to 22.
> tools/call restore_series {"source":"history:1","expected_version":21,"parts":["episodes"],"confirm":"RESTORE"}
  restored true, version 22, pre_restore series.pre-restore-2026-12-29T07-17-35.248Z.json; The writer can undo this with restore_series source=pre-restore:2026-12-29T07-17-35.248Z parts=["episodes"]. (77 ms)
> GET /series -> 200, version 22, 99,000 words served; the point listed 99,000; file has 99,000
> GET /series?since=22&hash=bcd72888 x20 -> 204; series.json read 0 times for them
  after the restore: series.json 1,875,453 bytes (1.79 MiB); history 20 entries; pre-history copies: 0
[connector 64291] [storyline] Editor link on http://127.0.0.1:64291/series; series file C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-YSRwUo\series.json
second connector on 64291, same STORYLINE_DATA
> 25 PUTs to ep-01 through 64287 and 25 PUTs to ep-02 through 64291, at the same time (2507 ms)
  answers: A {"200":25,"409":5}, B {"200":25,"409":14}
  successes 50, distinct versions 50, version 22 -> 72 (rose 50)
  ep-01: "ep-01 save 24 by A. On"; ep-02: "ep-02 save 24 by B. No"
  files left: no .tmp, .lock or .stale file
removed C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-YSRwUo
```

What it shows: every save after the first grows the file by about 2 KB (the diff of the old newest entry); the history
is stored newest whole and 19 diffs; all 20 history points list as usable with the right word counts; the dry run and
the real restore from `history:1`, the oldest point (rebuilt through 20 diffs), give back 99,000 words, and GET serves
them; 20 polls with nothing new answer 204 with no read of the file; two connector processes saving at once (each
retrying its 409s) land all 50 PUTs, with 50 distinct versions, and leave no lock or temporary file.

## 2. Before: the same series with the connector at `main` dc7afec

`node scale-rehearsal.mjs C:/Users/alima/Code/wl-scale-base measure` (exit 0)

```
connector=C:\Users\alima\Code\wl-scale-base\mcp\storyline-mcp.mjs
STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-HpBwBF
STORYLINE_PORT=64306
[connector 64306] [storyline] Editor link on http://127.0.0.1:64306/series; series file C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-HpBwBF\series.json
> GET /series -> 200, version 0
> PUT /series (60 episodes, 99,000 words, 360 state rows, 180 threads, 40 bible entries; body 829,264 bytes (0.79 MiB)) -> 200 {"version":1,"hash":"ab3f1c00"}
> PUT save  1 (adds 120 words to ep-08) -> 200 version 2; series.json 1,852,012 bytes (1.77 MiB)
> PUT save  2 (adds 120 words to ep-15) -> 200 version 3; series.json 2,793,171 bytes (2.66 MiB)
> PUT save  3 (adds 120 words to ep-22) -> 200 version 4; series.json 3,734,943 bytes (3.56 MiB)
> PUT save  4 (adds 120 words to ep-29) -> 200 version 5; series.json 4,677,299 bytes (4.46 MiB)
> PUT save  5 (adds 120 words to ep-36) -> 200 version 6; series.json 5,620,256 bytes (5.36 MiB)
> PUT save  6 (adds 120 words to ep-43) -> 200 version 7; series.json 6,563,823 bytes (6.26 MiB)
> PUT save  7 (adds 120 words to ep-50) -> 200 version 8; series.json 7,508,014 bytes (7.16 MiB)
> PUT save  8 (adds 120 words to ep-57) -> 200 version 9; series.json 8,452,835 bytes (8.06 MiB)
> PUT save  9 (adds 120 words to ep-04) -> 200 version 10; series.json 9,398,262 bytes (8.96 MiB)
> PUT save 10 (adds 120 words to ep-11) -> 200 version 11; series.json 10,344,309 bytes (9.87 MiB)
> PUT save 11 (adds 120 words to ep-18) -> 200 version 12; series.json 11,290,943 bytes (10.77 MiB)
> PUT save 12 (adds 120 words to ep-25) -> 200 version 13; series.json 12,238,228 bytes (11.67 MiB)
> PUT save 13 (rewrites a paragraph of ep-32) -> 200 version 14; series.json 13,185,507 bytes (12.57 MiB)
> PUT save 14 (rewrites a paragraph of ep-39) -> 200 version 15; series.json 14,132,809 bytes (13.48 MiB)
> PUT save 15 (rewrites a paragraph of ep-46) -> 200 version 16; series.json 15,080,073 bytes (14.38 MiB)
> PUT save 16 (rewrites a paragraph of ep-53) -> 200 version 17; series.json 16,027,303 bytes (15.28 MiB)
> PUT save 17 (edits state row 51) -> 200 version 18; series.json 16,974,533 bytes (16.19 MiB)
> PUT save 18 (edits state row 54) -> 200 version 19; series.json 17,921,763 bytes (17.09 MiB)
> PUT save 19 (adds a bible entry) -> 200 version 20; series.json 18,869,117 bytes (17.99 MiB)
> PUT save 20 (adds a bible entry) -> 200 version 21; series.json 19,816,111 bytes (18.90 MiB)
RESULT series.json 19,816,111 bytes (18.90 MiB); history 20 entries, 18,605,986 bytes (17.74 MiB) of it; version 21; 60 episodes, 100,440 words
RESULT series.bak 18,869,117 bytes (17.99 MiB); the 20 MB restore limit is 20,971,520 bytes (20.00 MiB)
> GET /series -> 200, 854,368 bytes (0.81 MiB) served
> tools/call list_restore_points {}
  23 points; bak: {"usable":true,"problem":null}; history points usable: 20 of 20
> tools/call restore_series {"source":"bak","expected_version":21,"parts":["episodes"],"dry_run":true}
  Episode 1: 1,650 words now, 1,650 after the restore (no change). | Title: "Episode 1" now, "Episode 1" after. | Story bible entries: 42 now, 42 after. | Plan scenes: 5 now, 5 after. | Episodes: 60 now, 60 after; 100,440 words in all now, 100,440 after.
removed C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-HpBwBF
```

Every save adds about 940 KB (one more whole copy of the series). After 20 saves the file is 19,816,111 bytes, 1,155,409
under the 20 MiB restore limit.

## 3. The update: an existing 100k file with a whole history, first save on this branch

`node scale-rehearsal.mjs C:/Users/alima/Code/wl-scale-base keep` built the file of part 2 again and kept its folder;
then `node migrate.mjs C:/Users/alima/Code/wl-scale <that folder>` (exit 0) started this branch's connector on it.

```
STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-HzAi0w
STORYLINE_PORT=50385
series.json before: 19,816,111 bytes (18.90 MiB), history 20 entries, every one whole: true
[connector] [storyline] Editor link on http://127.0.0.1:50385/series; series file C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-HzAi0w\series.json
> GET /series -> 200, version 21; file unchanged by the read: true
[connector] [storyline] C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-HzAi0w\series.json kept every history entry whole; older entries are now kept as changes (a copy of the file as it was is C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-HzAi0w\series.pre-history-2026-12-29T07-17-43.454Z.json).
> PUT /series (one line added to ep-01) -> 200 {"version":22,"hash":"edd61a65"} in 302 ms
series.json after: 1,882,668 bytes (1.80 MiB); history 20 entries stored as whole,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff,diff
pre-history copy: series.pre-history-2026-12-29T07-17-43.454Z.json, 19,816,111 bytes (18.90 MiB), byte for byte the file before: true
the 19 older entries rebuilt equal the entries before: true
removed C:\Users\alima\AppData\Local\Temp\storyline-scale-rehearsal-HzAi0w
```

The read rewrites nothing; the first save keeps the old file byte for byte as `series.pre-history-<time>.json`, then
writes the history as changes, and the 19 older entries rebuild exactly as they were.

## The concurrent PUT test in the suite

`npm run test:mcp` runs the same rule with tool writes as well (from the gate run at 8896bbd):

```
PASS  scale: two processes interleaving 36 writes (tool appends on one, link PUTs on both) lose none: the version rose by 36, every success has its own version, every append is there, and no lock or temporary file is left
PASS  scale: a lock file older than 10 s is reclaimed (logged with its owner) and the save goes ahead at once
PASS  scale: with the lock held over 5 s, a PUT gets 503 "Another assistant is saving; try again.", the co-writer's write is a plain error, list_episodes still answers, nothing is saved, and the save goes through once the lock is gone
```

With the lock bypassed in a build of 27d257b (a mutation check, reverted at once and confirmed byte for byte), the first of these
failed in each of three runs, for example:

```
FAIL  scale: two processes interleaving 36 writes (tool appends on one, link PUTs on both) lose none: [...]  -> {"successes":26,"rose":21,"distinct":21,"missing":["Append 1.","Append 2.","Append 6.","Append 7.","Append 8.","Append 9.","Append 10."], [...]
```

## After the second review (668f238)

Run on 2026-12-29 at about 02:56 EST (07:56 UTC), Windows 11, Node v24.22.1, on the worktree at 668f238 (the code
files byte for byte as committed). The scripts live outside the repository, in
`C:\Users\alima\AppData\Local\Temp\wl-scale-fix\`: `browser-rehearsal.mjs` (new), and `oldledger.mjs`,
`tworeal.mjs` and `lib.mjs` copied from the second reviewer's scratch folder with their paths changed. Every
connector ran with `STORYLINE_DATA` a temp folder and `STORYLINE_PORT` a free port chosen at run time (never 4723);
the owner's `~/.storyline` and port 4723 were not touched. "Older connector" is a detached worktree at `main` dc7afec
made for this (`git worktree add --detach <Temp>\wl-scale-fix\old dc7afec`) and removed afterwards.

### 4. The browser: the editor linked, typing, a lock held 7 s by a second process, idle polls

`npm run build`, then `node browser-rehearsal.mjs C:/Users/alima/Code/wl-scale` (exit 0). It serves `out/` on a
loopback port, starts the connector with `STORYLINE_TRACE=1` (each read of `series.json` is logged), seeds the
browser's storage (one episode, a storyboard, the link on, `storyline-link-url` pointing at the connector's port) and
opens the editor in headless Chrome (playwright-core). The second process is a Node process on the same data folder
that takes the connector's own lock (`createLock` from `mcp/file-lock.mjs`, the code every connector process uses)
and holds it 7 s; it is not a full connector, because a connector holds the lock only for the milliseconds a save
takes. The lines that say "link state at +... s" and "editor ... /series" were collected while the script watched
and printed after the hold, so their own time column is the print time; the "+... s" is from the moment the lock was
taken. "link state" is the editor's link label (`.link-state`): `ASSISTANT NOT RUNNING` is its waiting state.

```
worktree=C:/Users/alima/Code/wl-scale
STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\wl-scale-browser-BePtT2
connector link http://127.0.0.1:63771/series; site http://127.0.0.1:63770 (out/)
  1.5 s > open /create/episode/?n=1 with the link on
  3.5 s   link state: ASSISTANT LINKED
  3.5 s   connector: version 1, ep-a "Mara waited on the pier."
  3.5 s > type " The tide came in." at the end of the text
  5.5 s   connector saved it: version 2, ep-a "Mara waited on the pier. The tide came in."; file version 2
  5.5 s > second process (pid 67604) holds C:\Users\alima\AppData\Local\Temp\wl-scale-browser-BePtT2\series.lock for 7 s: 67604 2026-12-29T07:56:32.372Z 223dd9fe83f4
  5.5 s > type " Typed while the lock was held." while it is held
 15.6 s   link state at +1.0 s after the hold began: ASSISTANT LINKED
 15.6 s   link state at +6.9 s after the hold began: ASSISTANT NOT RUNNING
 15.6 s   link state at +10.1 s after the hold began: ASSISTANT LINKED
 15.6 s   editor PUT /series -> 503 at +6.9 s
 15.6 s   editor GET /series -> 200 at +9.9 s
 15.6 s   editor PUT /series -> 200 at +9.9 s
 15.6 s   holder released at +7.0 s
 15.6 s   after: editor text "Mara waited on the pier. The tide came in. Typed while the lock was held."
 15.6 s   after: connector version 3, ep-a "Mara waited on the pier. The tide came in. Typed while the lock was held."; recovered with the text intact: yes, at +10.1 s
 15.6 s   Notes in this browser: ""
 15.6 s > leave the editor idle and watch its polls
 26.7 s   10 polls: GET /series?since=3&hash=c1b0d2cf -> 204; statuses [204,204,204,204,204,204,204,204,204,204]
 26.7 s   connector reads of series.json during them (STORYLINE_TRACE): 0
 26.7 s   files in the data folder: series.bak, series.json, snapshots; lock or temporary files left: 0
connector log (lines without trace):
  [storyline] Editor link on http://127.0.0.1:63771/series; series file C:\Users\alima\AppData\Local\Temp\wl-scale-browser-BePtT2\series.json
  [storyline] a save from the editor waited more than 5 s for another connector process and was refused (503)
removed C:\Users\alima\AppData\Local\Temp\wl-scale-browser-BePtT2
RESULT: pass
```

What it shows: the editor links and its typing is saved (version 2). With the lock held, the editor's save waits 5 s
in the connector and gets the 503 (+6.9 s; the editor sent it about 1.9 s after the hold began, once the writer
paused); the editor shows its waiting state, reconnects 3 s later (+9.9 s: GET 200, then its PUT 200) and is linked
again at +10.1 s, with the words typed during the hold on the connector (version 3) and in the editor, and nothing in
Notes. Then ten polls with nothing new answer 204 and the connector reads `series.json` 0 times for them. No lock,
`.stale`, `.probe` or temporary file is left. The waiting label reads "ASSISTANT NOT RUNNING" although the connector
is running and busy: that is the studio's existing label for any failed check, not changed here.

### 5. An older connector (dc7afec) on a file this branch saved: the ledger restore from a diff point

`node oldledger.mjs` (the second reviewer's script): this branch's connector sets a ledger of one state row and one
thread and saves three times; then the dc7afec connector lists the restore points and restores `parts ["ledger"]`
from the first diff point (dry run, then RESTORE); then this branch's connector lists the points again.

Before, at d25c179 (diff entries kept `version` at the top):

```
ledger PUT 200 {"version":1,"hash":"9540ffb6"}
history kinds w3 d2 d1 d0 ledger now rows 1
old lists [["history:3",true,["text","title","board","bible","plan","episodes","ledger"],null],["history:2",false,["ledger"],null],["history:1",false,["ledger"],null],["history:0",false,["ledger"],null]]
old dry lines ["Episode 1: 2 words now, 2 after the restore (no change).","Title: \"Untitled Episode\" now, \"Untitled Episode\" after.","Story bible entries: 0 now, 0 after.","Plan scenes: 0 now, 0 after.","Episodes: 1 now, 1 after; 2 words in all now, 2 after.","Ledger: 1 state row and 1 thread now, none after.","Replaced: ledger.","Not touched: text, title, board, bible, plan, episodes.","The version goes from 4 to 5."]
old real true ledger rows after null version 4 -> 5
new lists [["history:4",true,["text","title","board","bible","plan","episodes","ledger"]],["history:3",true,["text","title","board","bible","plan","episodes","ledger"]],["history:2",true,["text","title","board","bible","plan","episodes","ledger"]],["history:1",true,["text","title","board","bible","plan","episodes","ledger"]],["history:0",true,["text","title","board","bible","plan","episodes","ledger"]]]
```

After, at 668f238 (diff entries are `{ kind: "diff", of, ... }` with no top-level `version`):

```
ledger PUT 200 {"version":1,"hash":"9540ffb6"}
history kinds w3 d2 d1 d0 ledger now rows 1
old lists [["history:3",true,["text","title","board","bible","plan","episodes","ledger"],null]]
old dry lines {"content":[{"type":"text","text":"The history has no version 2 (it holds 3). Call list_restore_points. Nothing was restored."}],"isError":true}
old real "The history has no version 2 (it holds 3). Call list_restore_points. Nothing was restored." ledger rows after 1 version 4 -> 4
new lists [["history:3",true,["text","title","board","bible","plan","episodes","ledger"]],["history:2",true,["text","title","board","bible","plan","episodes","ledger"]],["history:1",true,["text","title","board","bible","plan","episodes","ledger"]],["history:0",true,["text","title","board","bible","plan","episodes","ledger"]]]
```

Before, the older connector listed `history:2` to `history:0` with only a `ledger` part (an empty one) and its RESTORE
cleared the ledger (1 row to null). After, it lists only `history:3`, the newest entry (kept whole), refuses
`history:2` with "The history has no version 2 (it holds 3)." in the dry run and the real restore, and the ledger keeps
its row; the version does not move (4 to 4). This branch's connector still lists every point as usable.

Then the other direction, `node interop.mjs` (new): four saves by this branch's connector, one `write_episode` by the
older connector, then this branch's connector lists the points, saves once and lists them again. `wN` is a whole
entry of version N, `dN` a diff entry of version N.

```
old write 5
after old save: w4 w3 d2 d1 d0
new lists [["history:4",true,41],["history:3",true,41],["history:2",true,41],["history:1",true,41],["history:0",true,0]]
after new save: w5 d4 d3 d2 d1 d0
new lists [["history:5",true],["history:4",true],["history:3",true],["history:2",true],["history:1",true],["history:0",true]]
```

The older connector's save puts a whole entry in front (`w4 w3 d2 ...`); this branch reads every point, and its next
save rewrites the second whole entry as a diff (`w5 d4 d3 ...`), every point still usable.

### 6. Two connectors on a 100,000-word series for 40 s (the second review's script)

`node tworeal.mjs 40`: 60 episodes of 1,650 words; through connector A the editor polls and saves (a PUT every 300 ms,
following the version it is told on a 409); through connector B the co-writer reads (`get_series`) and appends
(`write_episode`). The second review's run of the same script at d25c179 had 1 of 107 PUTs answer 500 (EPERM on the
rename).

```
seed 200 file bytes 821232
{"put200":111,"put409":8,"put503":0,"put500":0,"putOther":0,"get200":87,"get204":32,"getErr":0,"readOk":602,"readErr":0,"appendOk":95,"appendErr":0}
missing appends 0 final version 207 file bytes 1661869
errors (first 6): []
A stderr tail: 
B stderr tail: 
```

No PUT answered 500 or 503, and every append that answered success is in the file.

### 7. Again after the rebase onto `main` at 0168955 (code at cc16c1e)

Run on 2026-12-29 at about 03:11 EST (08:11 UTC) on the rebased worktree, after `npm ci` and `npm run build`, with
the same scripts. `node browser-rehearsal.mjs C:/Users/alima/Code/wl-scale` (exit 0):

```
worktree=C:/Users/alima/Code/wl-scale
STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\wl-scale-browser-DovQHy
connector link http://127.0.0.1:62032/series; site http://127.0.0.1:62031 (out/)
  0.7 s > open /create/episode/?n=1 with the link on
  2.6 s   link state: ASSISTANT LINKED
  2.6 s   connector: version 1, ep-a "Mara waited on the pier."
  2.6 s > type " The tide came in." at the end of the text
  4.6 s   connector saved it: version 2, ep-a "Mara waited on the pier. The tide came in."; file version 2
  4.6 s > second process (pid 59208) holds C:\Users\alima\AppData\Local\Temp\wl-scale-browser-DovQHy\series.lock for 7 s: 59208 2026-12-29T08:11:08.958Z bd733e404370
  4.6 s > type " Typed while the lock was held." while it is held
 14.7 s   link state at +1.0 s after the hold began: ASSISTANT LINKED
 14.7 s   link state at +7.1 s after the hold began: ASSISTANT NOT RUNNING
 14.7 s   link state at +10.0 s after the hold began: ASSISTANT LINKED
 14.7 s   editor PUT /series -> 503 at +7.0 s
 14.7 s   editor GET /series -> 200 at +10.0 s
 14.7 s   editor PUT /series -> 200 at +10.0 s
 14.7 s   holder released at +7.0 s
 14.7 s   after: editor text "Mara waited on the pier. The tide came in. Typed while the lock was held."
 14.7 s   after: connector version 3, ep-a "Mara waited on the pier. The tide came in. Typed while the lock was held."; recovered with the text intact: yes, at +10.0 s
 14.7 s   Notes in this browser: ""
 14.7 s > leave the editor idle and watch its polls
 25.8 s   10 polls: GET /series?since=3&hash=de5d2fda -> 204; statuses [204,204,204,204,204,204,204,204,204,204]
 25.8 s   connector reads of series.json during them (STORYLINE_TRACE): 0
 25.8 s   files in the data folder: series.bak, series.json, snapshots; lock or temporary files left: 0
connector log (lines without trace):
  [storyline] Editor link on http://127.0.0.1:62032/series; series file C:\Users\alima\AppData\Local\Temp\wl-scale-browser-DovQHy\series.json
  [storyline] a save from the editor waited more than 5 s for another connector process and was refused (503)
removed C:\Users\alima\AppData\Local\Temp\wl-scale-browser-DovQHy
RESULT: pass
```

`node oldledger.mjs`, the older connector at `main` dc7afec:

```
ledger PUT 200 {"version":1,"hash":"9540ffb6"}
history kinds w3 d2 d1 d0 ledger now rows 1
old lists [["history:3",true,["text","title","board","bible","plan","episodes","ledger"],null]]
old dry lines {"content":[{"type":"text","text":"The history has no version 2 (it holds 3). Call list_restore_points. Nothing was restored."}],"isError":true}
old real "The history has no version 2 (it holds 3). Call list_restore_points. Nothing was restored." ledger rows after 1 version 4 -> 4
new lists [["history:3",true,["text","title","board","bible","plan","episodes","ledger"]],["history:2",true,["text","title","board","bible","plan","episodes","ledger"]],["history:1",true,["text","title","board","bible","plan","episodes","ledger"]],["history:0",true,["text","title","board","bible","plan","episodes","ledger"]]]
```

The same script with the older connector at `main` 0168955 (a temporary detached worktree, removed afterwards), the
connector a writer has today; it reads history entries by an integer `version` too:

```
ledger PUT 200 {"version":1,"hash":"9540ffb6"}
history kinds w3 d2 d1 d0 ledger now rows 1
old lists [["history:3",true,["text","title","board","bible","plan","episodes","ledger"],null]]
old dry lines {"content":[{"type":"text","text":"The history has no version 2 (it holds 3). Call list_restore_points. Nothing was restored."}],"isError":true}
old real "The history has no version 2 (it holds 3). Call list_restore_points. Nothing was restored." ledger rows after 1 version 4 -> 4
new lists [["history:3",true,["text","title","board","bible","plan","episodes","ledger"]],["history:2",true,["text","title","board","bible","plan","episodes","ledger"]],["history:1",true,["text","title","board","bible","plan","episodes","ledger"]],["history:0",true,["text","title","board","bible","plan","episodes","ledger"]]]
```

The same results as parts 4 and 5: the editor's save gets the 503 at +7.0 s, the editor waits and is linked again at
+10.0 s with the words intact, idle polls answer 204 with no read of the file; neither older connector lists a diff
point, both refuse `history:2`, and the ledger keeps its row.

## Not rehearsed

A program holding `series.json` open long enough for a 503 ("Another program is reading the story; try again.") with
the editor watching: `test:mcp` holds the file from a PowerShell process and checks the PUT, the tool and the file, and
the editor handles that 503 the same way as the one in part 4 (`app/assistant-link.js`, `loop()`), which part 4
exercised.
