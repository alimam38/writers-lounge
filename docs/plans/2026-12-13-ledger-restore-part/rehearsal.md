---
title: Ledger restore part rehearsals (live connector and browser)
type: operation
created: 2026-12-13
updated: 2026-12-13
sources:
  - code: mcp/restore.mjs
  - code: mcp/storyline-mcp.mjs
  - code: app/lib/packet.mjs
  - code: app/assistant-link.js
  - code: app/create/episode/page.jsx
verified_at: bc27b2b
---

# Ledger restore part rehearsals (2026-12-13, America/New_York)

Rule 10 in `CONTRIBUTING.md`: a change on the connector or the restore path needs a live rehearsal and a browser
rehearsal, with the outputs saved. Plan: [plan.md](plan.md); decision record: [[0005-ledger-restore-part]].

Both ran on 2026-12-13 at about 21:41 EST (the connector stamps times in UTC, 2026-12-14T02:4x), Windows 11, Node
v24.22.1, against the worktree `C:\Users\alima\Code\wl-restore` at ce6468d (branch `feat/ledger-restore-part`,
rebased onto `main` at 6a089e8), after `npm run build`. They first ran, with the same results, at ab67abc before the
rebase. The scripts live outside the repository, in `C:\Users\alima\AppData\Local\Temp\wl-rehearsal\`
(`ledgerrestore-live.mjs`, `ledgerrestore-browser.mjs`), and were run from there with the worktree path as the
argument. Each starts its own connector with `STORYLINE_DATA` set to a fresh temp folder and `STORYLINE_PORT` set to a
port other than 4723 (4792 and 4793), and removes the folder at the end. The owner's `~/.storyline` and port 4723 were
not touched.

## Live rehearsal: the connector over HTTP and MCP

`node ledgerrestore-live.mjs C:/Users/alima/Code/wl-restore`. The `>` lines are the requests as sent (HTTP to the link,
with the `x-storyline: 1` header, or MCP `tools/call` over stdio); the other lines are the responses, the summary lines
of each `restore_series` answer indented. The first GET fails while the connector starts and is retried.

Part A: two episodes, a ledger with rows on ep-1 and ep-2 (version 2), the ledger cleared with `PUT ledger: null`
(version 3; `history:2` is the restore point). Dry run, then RESTORE at version 3; GET shows the ledger back. The
pre-restore copy holds the ledger it replaced (`null`), so an undo that names `ledger` is refused (shown as a dry run).
That refusal was the rule at ce6468d; the rule changed the same day, and the undo is re-run below under "Addition".
Part B: ep-2 removed (version 5, the ledger still naming ep-2) and added back (version 6), so `history:5` holds one
episode and the ledger. `["episodes", "ledger"]` from it: the summary says the rows left out; GET shows no ep-2 rows.
Then the undo, naming the same parts, brings both back.

```
STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\storyline-ledgerrestore-live-56EFde
STORYLINE_PORT=4792
> GET http://127.0.0.1:4792/series x-storyline: 1
[connector] [storyline] Editor link on http://127.0.0.1:4792/series; series file C:\Users\alima\AppData\Local\Temp\storyline-ledgerrestore-live-56EFde\series.json
> GET http://127.0.0.1:4792/series x-storyline: 1

## Part A: ledger alone
> PUT http://127.0.0.1:4792/series x-storyline: 1 {"base_version":0,"episodes":[{"id":"ep-1","title":"One","text":"Mara walks the pier."},{"id":"ep-2","title":"Two","text":"Mara finds the lamp."}],"currentEpisodeId":"ep-1"}
PUT seed (two episodes, base_version 0) -> 200 {"version":1,"hash":"58e57156"}
> PUT http://127.0.0.1:4792/series x-storyline: 1 {"base_version":1,"ledger":{"states":[{"name":"Sera Voss","asOf":"ep-1","text":"Kinetic Pulse fired. Ten minutes to recharge."},{"name":"Sera Voss","asOf":"ep-2","text":"Ready again."},{"name":"Theo","asOf":"ep-2","text":"Holds the harbour key."}],"threads":[{"id":"lamp","what":"The lamp on pier six is dark.","opened":"ep-1","due":"ep-2","closed":null},{"id":"letter","what":"Who sent the letter?","opened":"ep-1","due":null,"closed":null}]}}
PUT ledger with rows on ep-1 and ep-2 (base_version 1) -> 200 {"version":2,"hash":"25985547"}
> PUT http://127.0.0.1:4792/series x-storyline: 1 {"base_version":2,"ledger":null}
PUT ledger null, clearing it (base_version 2); history:2 now holds the ledger -> 200 {"version":3,"hash":"58e57156"}
> GET http://127.0.0.1:4792/series x-storyline: 1
GET: version=3 ledger=null
> MCP tools/call list_restore_points {}
< points: current v3 parts=text,title,board,bible,plan,episodes | bak v2 parts=text,title,board,bible,plan,episodes,ledger | history:2 v2 parts=text,title,board,bible,plan,episodes,ledger | history:1 v1 parts=text,title,board,bible,plan,episodes | snapshot:2026-12-13 v1 parts=text,title,board,bible,plan,episodes | history:0 v0 parts=text,title,board,bible,plan,episodes
> MCP tools/call restore_series {"source":"history:2","parts":["ledger"],"expected_version":3,"dry_run":true}
< dry run: restored=false dry_run=true changes=["ledger"]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 2 after; 8 words in all now, 8 after.
    Ledger: no ledger now, 3 state rows and 2 threads after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    Every other episode stays as it is (add the part episodes to restore every episode, or episode:<id> for one).
    The version goes from 3 to 4.
  note: A dry run: nothing was written. To restore, show the writer these lines, ask them to type RESTORE, then call restore_series again with confirm "RESTORE" and expected_version 3.
> MCP tools/call restore_series {"source":"history:2","parts":["ledger"],"expected_version":3,"confirm":"RESTORE"}
< restore: restored=true dry_run=false changes=["ledger"]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 2 after; 8 words in all now, 8 after.
    Ledger: no ledger now, 3 state rows and 2 threads after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    Every other episode stays as it is (add the part episodes to restore every episode, or episode:<id> for one).
    The version goes from 3 to 4.
  version: 4  pre_restore: series.pre-restore-2026-12-14T02-41-15.820Z.json
  undo: The writer can undo this with restore_series source=pre-restore:2026-12-14T02-41-15.820Z.
> GET http://127.0.0.1:4792/series x-storyline: 1
GET: version=4 ledger={"states":[{"name":"Sera Voss","asOf":"ep-1","text":"Kinetic Pulse fired. Ten minutes to recharge."},{"name":"Sera Voss","asOf":"ep-2","text":"Ready again."},{"name":"Theo","asOf":"ep-2","text":"Holds the harbour key."}],"threads":[{"id":"lamp","what":"The lamp on pier six is dark.","opened":"ep-1","due":"ep-2","closed":null},{"id":"letter","what":"Who sent the letter?","opened":"ep-1","due":null,"closed":null}]}
pre-restore copy series.pre-restore-2026-12-14T02-41-15.820Z.json holds ledger=null
ledger back as it was: true
> MCP tools/call restore_series {"source":"pre-restore:2026-12-14T02-41-15.820Z","parts":["ledger"],"expected_version":4,"dry_run":true}
< undo dry run (the copy holds no ledger): restored=false dry_run=true changes=[]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 2 after; 8 words in all now, 8 after.
    Ledger: 3 state rows and 2 threads now, 3 state rows and 2 threads after.
    The source has no ledger, so a real restore that names ledger is refused.
    Not touched: text, title, board, bible, plan, episodes.
    Every other episode stays as it is (add the part episodes to restore every episode, or episode:<id> for one).
    Nothing can be restored with the part ledger named; leave it out to restore the rest.
  note: A dry run: nothing was written. A real restore with these parts would be refused: The source has no ledger (it was saved without one), so the part ledger can't be restored from it. Leave ledger out, or pick a restore point whose parts list ledger. Nothing was restored. Show the writer the lines; without the part ledger the rest can be restored.

## Part B: episodes and ledger from a point whose episode list lacks ep-2
> PUT http://127.0.0.1:4792/series x-storyline: 1 {"base_version":4,"remove":["ep-2"]}
PUT remove ep-2 (base_version 4); the ledger still names ep-2 -> 200 {"version":5,"hash":"cfbad3bd"}
> PUT http://127.0.0.1:4792/series x-storyline: 1 {"base_version":5,"episodes":[{"id":"ep-2","title":"Two","text":"Mara finds the lamp."}]}
PUT ep-2 back (base_version 5); history:5 now holds one episode and the ledger -> 200 {"version":6,"hash":"4bd62065"}
> MCP tools/call restore_series {"source":"history:5","parts":["episodes","ledger"],"expected_version":6,"dry_run":true}
< dry run: restored=false dry_run=true changes=["episodes","ledger"]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 1 after; 8 words in all now, 4 after.
    Ledger: 3 state rows and 2 threads now, 1 state row and 1 thread after.
    2 state rows and 1 thread name episodes that will not exist and are left out.
    Replaced: episodes, ledger.
    Not touched: text, title, board, bible, plan.
    The version goes from 6 to 7.
  note: A dry run: nothing was written. To restore, show the writer these lines, ask them to type RESTORE, then call restore_series again with confirm "RESTORE" and expected_version 6.
> MCP tools/call restore_series {"source":"history:5","parts":["episodes","ledger"],"expected_version":6,"confirm":"RESTORE"}
< restore: restored=true dry_run=false changes=["episodes","ledger"]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 1 after; 8 words in all now, 4 after.
    Ledger: 3 state rows and 2 threads now, 1 state row and 1 thread after.
    2 state rows and 1 thread name episodes that will not exist and are left out.
    Replaced: episodes, ledger.
    Not touched: text, title, board, bible, plan.
    The version goes from 6 to 7.
  version: 7  pre_restore: series.pre-restore-2026-12-14T02-41-15.832Z.json
  undo: The writer can undo this with restore_series source=pre-restore:2026-12-14T02-41-15.832Z.
> GET http://127.0.0.1:4792/series x-storyline: 1
GET: version=7 episodes=["ep-1"] ledger={"states":[{"name":"Sera Voss","asOf":"ep-1","text":"Kinetic Pulse fired. Ten minutes to recharge."}],"threads":[{"id":"letter","what":"Who sent the letter?","opened":"ep-1","due":null,"closed":null}]}
rows naming ep-2 in the GET: false
> MCP tools/call restore_series {"source":"pre-restore:2026-12-14T02-41-15.832Z","parts":["episodes","ledger"],"expected_version":7,"confirm":"RESTORE"}
< undo, naming the same parts: restored=true dry_run=false changes=["episodes","ledger"]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 1 now, 2 after; 4 words in all now, 8 after.
    Ledger: 1 state row and 1 thread now, 3 state rows and 2 threads after.
    Replaced: episodes, ledger.
    Not touched: text, title, board, bible, plan.
    The version goes from 7 to 8.
  version: 8  pre_restore: series.pre-restore-2026-12-14T02-41-15.837Z.json
  undo: The writer can undo this with restore_series source=pre-restore:2026-12-14T02-41-15.837Z.
> GET http://127.0.0.1:4792/series x-storyline: 1
GET: version=8 episodes=["ep-1","ep-2"] ledger back as before Part B: true
connector stopped, temp folder removed
```

Result: a dry run of `["ledger"]` from `history:2` wrote nothing and said "Ledger: no ledger now, 3 state rows and 2
threads after."; the real restore raised the version from 3 to 4, kept `series.pre-restore-<time>.json`, and GET served
the ledger exactly as it was stored at version 2. The restore of `["episodes", "ledger"]` from `history:5` said "2 state
rows and 1 thread name episodes that will not exist and are left out." and GET at version 7 shows one episode and a
ledger with no ep-2 row (the thread `lamp`, due in ep-2, went too). The undo naming the same parts put both back
(version 8).

## Browser rehearsal: a linked editor takes the restored ledger

`node ledgerrestore-browser.mjs C:/Users/alima/Code/wl-restore`: serves `out/` on 127.0.0.1:3191, starts a connector on
4793, seeds two episodes, an older ledger (version 2, `history:2`) and the current ledger (version 3), points the
editor's link at that connector (`storyline-link-url`) and drives the installed Chrome headless through playwright-core.
The editor opens with the link on and the STATE tab shows the current ledger; a half-typed card (a name, no state) is
added, which the link holds. The restore runs over the connector's MCP stdio. Screenshot after the reload:
`C:\Users\alima\AppData\Local\Temp\wl-rehearsal\ledgerrestore-after.png` (not committed).

```
connector http://127.0.0.1:4793/series STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\storyline-ledgerrestore-browser-L2hwu5
seed PUT episodes -> {"status":200,"body":{"version":1,"hash":"85cf241f"}}
PUT the older ledger (becomes history:2) -> {"status":200,"body":{"version":2,"hash":"72d6706a"}}
PUT the current ledger -> {"status":200,"body":{"version":3,"hash":"627225da"}}
STATE tab with the link on: {"states":["Sera Voss | Kinetic Pulse fired. Ten minutes to recharge.","Sera Voss | Ready again.","Ines | Keeps the ledger at the harbour office."],"threads":["The lamp on pier six is dark."]}
OK   the STATE tab shows the connector's current ledger (3 state rows, 1 thread)
storyline-ledger after the half-typed card: {"states":[{"name":"Sera Voss","asOf":"ep-1","text":"Kinetic Pulse fired. Ten minutes to recharge."},{"name":"Sera Voss","asOf":"ep-2","text":"Ready again."},{"name":"Ines","asOf":"ep-2","text":"Keeps the ledger at the harbour office."},{"name":"Held here","asOf":"ep-1","text":""}],"threads":[{"id":"lamp","what":"The lamp on pier six is dark.","opened":"ep-1","due":"ep-2","closed":null}]}
connector GET before the restore: version=3 ledger={"states":[{"name":"Sera Voss","asOf":"ep-1","text":"Kinetic Pulse fired. Ten minutes to recharge."},{"name":"Sera Voss","asOf":"ep-2","text":"Ready again."},{"name":"Ines","asOf":"ep-2","text":"Keeps the ledger at the harbour office."}],"threads":[{"id":"lamp","what":"The lamp on pier six is dark.","opened":"ep-1","due":"ep-2","closed":null}]}
OK   the half-typed card is saved in the browser and not on the connector
> restore_series {"source":"history:2","parts":["ledger"],"expected_version":3,"dry_run":true}
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 2 after; 8 words in all now, 8 after.
    Ledger: 3 state rows and 1 thread now, 2 state rows and 1 thread after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    Every other episode stays as it is (add the part episodes to restore every episode, or episode:<id> for one).
    The version goes from 3 to 4.
> restore_series {"source":"history:2","parts":["ledger"],"expected_version":3,"confirm":"RESTORE"}
< restored=true version=4 undo: The writer can undo this with restore_series source=pre-restore:2026-12-14T02-41-23.924Z.
STATE tab after the restore: {"states":["Sera Voss | Kinetic Pulse fired. Ten minutes to recharge.","Theo | Holds the harbour key (restored).","Held here | "],"threads":["Who sent the letter? (restored)"]}
OK   the tab took the restored ledger at its next check and shows the restored rows
OK   rows the restore removed (sendable and on the tab's last base) are gone from the tab
OK   the held half-typed card survives the take
storyline-ledger after the take: {"states":[{"name":"Sera Voss","asOf":"ep-1","text":"Kinetic Pulse fired. Ten minutes to recharge."},{"name":"Theo","asOf":"ep-2","text":"Holds the harbour key (restored)."},{"name":"Held here","asOf":"ep-1","text":""}],"threads":[{"id":"letter","what":"Who sent the letter? (restored)","opened":"ep-1","due":null,"closed":null}]}
connector GET after the take: version=4 ledger={"states":[{"name":"Sera Voss","asOf":"ep-1","text":"Kinetic Pulse fired. Ten minutes to recharge."},{"name":"Theo","asOf":"ep-2","text":"Holds the harbour key (restored)."}],"threads":[{"id":"letter","what":"Who sent the letter? (restored)","opened":"ep-1","due":null,"closed":null}]}
OK   the connector still holds the restored ledger: the tab did not send the removed rows back
STATE tab after a reload: {"states":["Sera Voss | Kinetic Pulse fired. Ten minutes to recharge.","Theo | Holds the harbour key (restored).","Held here | "],"threads":["Who sent the letter? (restored)"]}
OK   after a reload the held card and the restored rows are still there
link PUT requests made by the page: ["PUT {\"base_version\":4,\"episodes\":[{\"id\":\"ep-1\",\"title\":\"One\",\"text\":\"Mara walks the pier.\"}],\"currentEpisodeId\":\"ep-1\",\"bible\":[]}"]
page errors: []
server on 3191 and connector on 4793 stopped, temp folder removed
ALL OK
```

Result: the tab took the restored ledger at its next check (within 3.5 s) and shows the restored rows ("Theo", the
thread "Who sent the letter?"); the rows the restore removed, which were sendable and on the tab's last base, are gone
from the tab and were not sent back (the connector's GET after the take still matches the restored ledger exactly); the
held half-typed card survived the take and a reload. The page's only PUT after the restore carried no `ledger` field.

## Addition, 2026-12-13 (after the owner's architect decisions, code at 1e2ddca): the undo when there was no ledger

The first live rehearsal above ended Part A with an undo that was refused, because a pre-restore copy holding
`ledger: null` read as "no ledger". The rule changed ([[0005-ledger-restore-part]], decision 2: a source that has the
`ledger` key, null or empty, is an empty ledger part), so the same live rehearsal was re-run on 2026-12-13 at about
21:47 EST (connector time 2026-12-14T02:47Z), same Windows 11 and Node v24.22.1, worktree `C:\Users\alima\Code\wl-restore`
at 1e2ddca, with a fresh temp folder and port 4792 (the owner's `~/.storyline` and port 4723 untouched). The script is
`C:\Users\alima\AppData\Local\Temp\wl-rehearsal\ledgerrestore-live2.mjs` (the first script plus a Part C), run as
`node ledgerrestore-live2.mjs C:/Users/alima/Code/wl-restore`; its full output is `ledgerrestore-live2.out` beside it.

Part A's undo dry run, which was refused at ce6468d, now reads (verbatim):

```
> MCP tools/call restore_series {"source":"pre-restore:2026-12-14T02-47-37.139Z","parts":["ledger"],"expected_version":4,"dry_run":true}
< undo dry run (the copy holds no ledger): restored=false dry_run=true changes=["ledger"]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 2 after; 8 words in all now, 8 after.
    Ledger: 3 state rows and 2 threads now, none after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    Every other episode stays as it is (add the part episodes to restore every episode, or episode:<id> for one).
    The version goes from 4 to 5.
  note: A dry run: nothing was written. To restore, show the writer these lines, ask them to type RESTORE, then call restore_series again with confirm "RESTORE" and expected_version 4.
```

Part C (new): the series is cleared (version 9), the ledger is restored from `history:8` (version 10, so the pre-restore
copy holds `ledger: null`), then undone by naming `ledger` (verbatim):

```
## Part C: undo a ledger restore on a series that had no ledger before (2026-12-13 addition, 1e2ddca)
> PUT http://127.0.0.1:4792/series x-storyline: 1 {"base_version":8,"ledger":null}
PUT ledger null, clearing it (base_version 8) -> 200 {"version":9,"hash":"e00f18ab"}
> MCP tools/call restore_series {"source":"history:8","parts":["ledger"],"expected_version":9,"confirm":"RESTORE"}
< restore the ledger from history:8 (the series has none now): restored=true dry_run=false changes=["ledger"]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 2 after; 8 words in all now, 8 after.
    Ledger: no ledger now, 3 state rows and 2 threads after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    Every other episode stays as it is (add the part episodes to restore every episode, or episode:<id> for one).
    The version goes from 9 to 10.
  version: 10  pre_restore: series.pre-restore-2026-12-14T02-47-37.163Z.json
  undo: The writer can undo this with restore_series source=pre-restore:2026-12-14T02-47-37.163Z.
pre-restore copy 2026-12-14T02-47-37.163Z holds ledger=null
> MCP tools/call restore_series {"source":"pre-restore:2026-12-14T02-47-37.163Z","parts":["ledger"],"expected_version":10,"dry_run":true}
< undo dry run, naming ledger: restored=false dry_run=true changes=["ledger"]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 2 after; 8 words in all now, 8 after.
    Ledger: 3 state rows and 2 threads now, none after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    Every other episode stays as it is (add the part episodes to restore every episode, or episode:<id> for one).
    The version goes from 10 to 11.
  note: A dry run: nothing was written. To restore, show the writer these lines, ask them to type RESTORE, then call restore_series again with confirm "RESTORE" and expected_version 10.
> MCP tools/call restore_series {"source":"pre-restore:2026-12-14T02-47-37.163Z","parts":["ledger"],"expected_version":10,"confirm":"RESTORE"}
< undo, naming ledger: restored=true dry_run=false changes=["ledger"]
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 2 now, 2 after; 8 words in all now, 8 after.
    Ledger: 3 state rows and 2 threads now, none after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    Every other episode stays as it is (add the part episodes to restore every episode, or episode:<id> for one).
    The version goes from 10 to 11.
  version: 11  pre_restore: series.pre-restore-2026-12-14T02-47-37.167Z.json
  undo: The writer can undo this with restore_series source=pre-restore:2026-12-14T02-47-37.167Z.
> GET http://127.0.0.1:4792/series x-storyline: 1
GET: version=11 ledger=null
```

Result: the undo that was refused at ce6468d now works. Its dry run said "Ledger: 3 state rows and 2 threads now, none
after."; the real undo raised the version from 10 to 11 and GET served `ledger=null`, which is what the series held
before the restore. The browser rehearsal was not re-run: nothing on the browser side changed.

## Addition, 2026-12-13 (after the independent review, code at bc27b2b): the undo on a series that never had a ledger

The review (MEDIUM-1) found that Part C above did not cover the real case: it cleared the ledger with `PUT ledger null`,
so `series.json` had the key `ledger: null`. A series that never had a ledger has no `ledger` key at all (the
connector's blank series has none and `commit()` adds one only when a write sets a ledger), so its pre-restore copy has
none either, and the undo was refused with "(it was saved without one)". The rule changed again ([[0005-ledger-restore-part]],
decision 2: every source has a ledger part, empty when it has no ledger), and the reviewer's keyless script was re-run
on 2026-12-13 at about 22:05 EST (connector time 2026-12-14T03:05Z), same Windows 11 and Node v24.22.1, worktree
`C:\Users\alima\Code\wl-restore` at bc27b2b, with a fresh temp folder and a free port (the owner's `~/.storyline` and
port 4723 untouched, `C:\Users\alima\Code\writers-lounge` not used). The script is
`C:\Users\alima\AppData\Local\Temp\wlr-keyless2\keyless.mjs` (the reviewer's `wlr-review\keyless.mjs` plus a `GET` after
the undo and the right `expected_version` for the last two dry runs), run as `node keyless.mjs C:/Users/alima/Code/wl-restore`.
Its whole output, verbatim:

```
[connector] [storyline] Editor link on http://127.0.0.1:60006/series; series file C:\Users\alima\AppData\Local\Temp\wlr-review-data-gfZI0c\series.json
> PUT /series {"base_version":0,"episodes":[{"id":"ep-1","title":"One","text":"Mara walks the pier."}],"currentEpisodeId":"ep-1"}
  -> 200 v1
series.json has a ledger key: false
> MCP restore_series {"source":"file:C:\\Users\\alima\\AppData\\Local\\Temp\\wlr-review-data-gfZI0c\\storyline-backup.json","parts":["ledger"],"expected_version":1,"confirm":"RESTORE"}
< restored=true dry_run=false changes=["ledger"] noop=false
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 1 now, 1 after; 4 words in all now, 4 after.
    Ledger: no ledger now, 1 state row after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    The version goes from 1 to 2.
  version: 2  pre_restore: series.pre-restore-2026-12-14T03-05-51.975Z.json
  undo: The writer can undo this with restore_series source=pre-restore:2026-12-14T03-05-51.975Z parts=["ledger"].
pre-restore copy has a ledger key: false

## the undo the runbook gives: RESTORE the ledger from pre-restore
> MCP restore_series {"source":"pre-restore:2026-12-14T03-05-51.975Z","parts":["ledger"],"expected_version":2,"dry_run":true}
< restored=false dry_run=true changes=["ledger"] noop=false
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 1 now, 1 after; 4 words in all now, 4 after.
    Ledger: 1 state row now, none after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    The version goes from 2 to 3.
  note: A dry run: nothing was written. To restore, show the writer these lines, ask them to type RESTORE, then call restore_series again with confirm "RESTORE" and expected_version 2.
> MCP restore_series {"source":"pre-restore:2026-12-14T03-05-51.975Z","parts":["ledger"],"expected_version":2,"confirm":"RESTORE"}
< restored=true dry_run=false changes=["ledger"] noop=false
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 1 now, 1 after; 4 words in all now, 4 after.
    Ledger: 1 state row now, none after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    The version goes from 2 to 3.
  version: 3  pre_restore: series.pre-restore-2026-12-14T03-05-51.984Z.json
  undo: The writer can undo this with restore_series source=pre-restore:2026-12-14T03-05-51.984Z parts=["ledger"].
> GET /series
GET ledger after the undo: null  version 3

## bak (same keyless file)
> MCP restore_series {"source":"bak","parts":["ledger"],"expected_version":3,"dry_run":true}
< restored=false dry_run=true changes=["ledger"] noop=false
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 1 now, 1 after; 4 words in all now, 4 after.
    Ledger: no ledger now, 1 state row after.
    Replaced: ledger.
    Not touched: text, title, board, bible, plan, episodes.
    The version goes from 3 to 4.
  note: A dry run: nothing was written. To restore, show the writer these lines, ask them to type RESTORE, then call restore_series again with confirm "RESTORE" and expected_version 3.

## workaround: history:1
> MCP restore_series {"source":"history:1","parts":["ledger"],"expected_version":3,"dry_run":true}
< restored=false dry_run=true changes=[] noop=true
    Episode 1: 4 words now, 4 after the restore (no change).
    Title: "One" now, "One" after.
    Story bible entries: 0 now, 0 after.
    Plan scenes: 0 now, 0 after.
    Episodes: 1 now, 1 after; 4 words in all now, 4 after.
    Ledger: no ledger now, none after.
    Nothing would change: the source's ledger already matches what is saved now.
  note: Nothing would change, so nothing was written.
```

Result: `series.json` had no `ledger` key, and neither did the pre-restore copy (`pre-restore copy has a ledger key:
false`). The undo that was refused at 1e2ddca ran: its dry run read "Ledger: 1 state row now, none after.", the real
undo raised the version from 2 to 3, and `GET` served `ledger: null`. The undo sentence the restore answered with names
the parts (`... parts=["ledger"].`), which is the call the script made. Naming `ledger` from the keyless `history:1`
point reads "Ledger: no ledger now, none after." and "Nothing would change", and from `bak` (the series after the
first restore) it brings back the one row, as an older point should. The browser rehearsal was not re-run: nothing on the
browser side changed.
