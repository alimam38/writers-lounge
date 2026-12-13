---
title: Ledger row cap rehearsals (live connector and browser)
type: operation
created: 2026-12-13
updated: 2026-12-13
sources:
  - code: app/lib/packet.mjs
  - code: app/ledger.jsx
  - code: app/assistant-link.js
  - code: mcp/storyline-mcp.mjs
  - code: scripts/serve.mjs
verified_at: 7f4df59
---

# Ledger row cap rehearsals (2026-12-13, America/New_York)

Rule 10 in `CONTRIBUTING.md`: a change on the connector or the editor link needs a live rehearsal and a browser
rehearsal, with the outputs saved. Plan: [plan.md](plan.md); decision record: [[0003-ledger-row-cap]].

Both ran on 2026-12-13 at about 18:45 EST, Windows 11, Node v24.22.1, against the worktree at 7f4df59 (branch
`feat/ledger-row-cap`) after `npm run build`. The scripts live outside the repository, in
`C:\Users\alima\AppData\Local\Temp\wl-rehearsal\` (`ledgercap-live.mjs`, `ledgercap-browser.mjs`), and were run from
there with the worktree path as the argument. Each starts its own connector with `STORYLINE_DATA` set to a fresh temp
folder and `STORYLINE_PORT` set to a port other than 4723, and removes the folder at the end. The owner's
`~/.storyline` and port 4723 were not touched (a connector of the owner's was listening on 4723 throughout and was
left alone).

## Live rehearsal: the connector over HTTP

`node ledgercap-live.mjs C:\Users\alima\Code\wl-ledgercap`. Every request carries the `x-storyline: 1` header; the
`>` lines are the requests as sent, the other lines the responses. The first GET fails while the connector starts and
is retried.

```
STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\storyline-ledgercap-live-9Vn2EK
STORYLINE_PORT=4791
> GET http://127.0.0.1:4791/series x-storyline: 1
[connector] [storyline] Editor link on http://127.0.0.1:4791/series; series file C:\Users\alima\AppData\Local\Temp\storyline-ledgercap-live-9Vn2EK\series.json
> GET http://127.0.0.1:4791/series x-storyline: 1
> PUT http://127.0.0.1:4791/series x-storyline: 1 {"base_version":0,"episodes":[{"id":"ep-1","title":"One","text":"Mara walks the pier."},{"id":"ep-2","title":"Two","text":"Mara finds the lamp."}],"currentEpisodeId":"ep-1"}
PUT seed (two episodes, base_version 0) -> 200 {"version":1,"hash":"88e01579"}
> GET http://127.0.0.1:4791/series x-storyline: 1
GET before: version=1 hash=88e01579 states=null ledger=null
> PUT http://127.0.0.1:4791/series x-storyline: 1 {"base_version":1,"ledger":{"states":[{"name":"Row 1","asOf":"ep-1","text":"State 1."},{"name":"Row 2","asOf":"ep-1","text":"State 2."},{"name":"Row 3","asOf":"ep-1","text":"State 3."},{"name":"Row 4","asOf":"ep-1","text":"State 4."},{"name":"Row 5","asOf":"ep-1","text":"State 5."},{"name":"Row 6","asOf":"ep-1","text":"State 6."}],"threads":[]}}
PUT 6 state rows on ep-1 (base_version 1) -> 200 {"version":2,"hash":"ebd1ebab"}
> GET http://127.0.0.1:4791/series x-storyline: 1
GET after 6: version=2 hash=ebd1ebab states=6 ledger={"states":[{"name":"Row 1","asOf":"ep-1","text":"State 1."},{"name":"Row 2","asOf":"ep-1","text":"State 2."},{"name":"Row 3","asOf":"ep-1","text":"State 3."},{"name":"Row 4","asOf":"ep-1","text":"State 4."},{"name":"Row 5","asOf":"ep-1","text":"State 5."},{"name":"Row 6","asOf":"ep-1","text":"State 6."}],"threads":[]}
> PUT http://127.0.0.1:4791/series x-storyline: 1 {"base_version":2,"ledger":{"states":[{"name":"Row 1","asOf":"ep-1","text":"State 1."},{"name":"Row 2","asOf":"ep-1","text":"State 2."},{"name":"Row 3","asOf":"ep-1","text":"State 3."},{"name":"Row 4","asOf":"ep-1","text":"State 4."},{"name":"Row 5","asOf":"ep-1","text":"State 5."},{"name":"Row 6","asOf":"ep-1","text":"State 6."},{"name":"Row 7","asOf":"ep-1","text":"State 7."}],"threads":[]}}
PUT 7 state rows on ep-1 (base_version 2) -> 400 {"error":"The ledger was not saved. Episode ep-1 has more than 6 state rows"}
> GET http://127.0.0.1:4791/series x-storyline: 1
GET after 7: version=2 hash=ebd1ebab states=6 ledger={"states":[{"name":"Row 1","asOf":"ep-1","text":"State 1."},{"name":"Row 2","asOf":"ep-1","text":"State 2."},{"name":"Row 3","asOf":"ep-1","text":"State 3."},{"name":"Row 4","asOf":"ep-1","text":"State 4."},{"name":"Row 5","asOf":"ep-1","text":"State 5."},{"name":"Row 6","asOf":"ep-1","text":"State 6."}],"threads":[]}
unchanged after the refused PUT: version true, hash true, ledger true
connector stopped, temp folder removed
```

Result: 6 state rows on one episode were accepted and the version rose from 1 to 2; 7 were refused with 400 and the
plain-words message, and the GET after it shows the same version, hash and 6-row ledger.

## Browser rehearsal: the STATE tab

`node ledgercap-browser.mjs C:\Users\alima\Code\wl-ledgercap`. The script serves `out/` itself on `127.0.0.1:3161`
(Node's `http` module). `scripts/serve.mjs` was not used: with `PORT` set it binds `0.0.0.0` (`scripts/serve.mjs:62`),
and without it it tries 3000, 3001 and 3002 only, so it cannot serve on loopback port 3161. A connector runs on
4792 with a fresh temp folder; the page's link points at it through `storyline-link-url`. Chrome headless through
`playwright-core` from that folder's `node_modules`. The seeded schema-2 series document was checked with
`validateDoc` (`app/lib/series-doc.mjs`) before it was written to `localStorage`.

```
seeded storyline-series doc: {"schema":2,"episodes":[{"id":"ep-1","title":"One","text":"Mara walks the pier.","status":{"status":"draft","publishedAt":null},"plan":null,"beat":"","arc":0,"createdAt":"2026-12-13T12:00:00.000Z","updatedAt":"2026-12-13T12:00:00.000Z"},{"id":"ep-2","title":"Two","text":"Mara finds the lamp.","status":{"status":"draft","publishedAt":null},"plan":null,"beat":"","arc":0,"createdAt":"2026-12-13T12:00:00.000Z","updatedAt":"2026-12-13T12:00:00.000Z"}],"currentEpisodeId":"ep-1","migratedAt":"2026-12-13T12:00:00.000Z"}
validateDoc(seed) -> []
OK   the seeded schema-2 series doc passes validateDoc
connector http://127.0.0.1:4792/series STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\storyline-ledgercap-browser-At6w9y
seed PUT -> {"status":200,"body":{"version":1,"hash":"99dcf5d0"}}
OK   before row 1: Add state is enabled
OK   before row 2: Add state is enabled
OK   before row 3: Add state is enabled
OK   before row 4: Add state is enabled
OK   before row 5: Add state is enabled
OK   before row 6: Add state is enabled
rows on screen after six adds: 6
Add state disabled: true
note: "Episode 1 already holds 6 state rows. Edit or remove one."
OK   after six rows Add state is disabled with the note
rows on screen after a forced click: 6
OK   the 7th row cannot be added
OK   before thread 1: Add thread is enabled
OK   before thread 2: Add thread is enabled
OK   before thread 3: Add thread is enabled
threads on screen after three adds: 3
Add thread disabled: true
note: "Episode 1 already opens 3 threads."
Add thread aria-describedby: "ledger-thread-full"
OK   after three threads Add thread is disabled with the note
threads on screen after a forced click: 3
OK   a 4th thread cannot be added
connector GET after the six and the three: version=2 states=6 threads=3
OK   the linked connector holds the six rows and the three threads
on episode 2, Add state enabled: true
7th row class: "bible-entry is-held"
7th row note: "Kept in this browser, not sent: episode 1 already has 6 state rows."
OK   the moved 7th row is marked as kept in this browser
connector GET after the edit: version=4 states=6 first="State 1, edited after the cap." has row 7: false
OK   the edit went across, the held row did not, and the connector still has 6
after reload: rows on screen 7, 7th held: true
OK   after a reload the held row is still in the browser
link PUT responses seen by the page: ["200 {\"version\":2,\"hash\":\"816f1d72\"}","200 {\"version\":3,\"hash\":\"816f1d72\"}","200 {\"version\":4,\"hash\":\"381c0cf9\"}","200 {\"version\":5,\"hash\":\"381c0cf9\"}"]
OK   every PUT the link made was accepted (no 400)
page errors: []
server on 3161 and connector on 4792 stopped, temp folder removed
ALL OK
```

What it shows:

- On `/create/episode/?n=1`, STATE tab: after six state rows Add state is disabled and the page says "Episode 1
  already holds 6 state rows. Edit or remove one."; a forced click adds nothing. After three threads Add thread is
  disabled, tied to its note by `aria-describedby`, and the page says "Episode 1 already opens 3 threads."; a forced
  click adds nothing.
- The only way left to put a 7th row on episode 1 is to add it on episode 2 and move its "True as of" to episode 1.
  That row is dashed (`bible-entry is-held`) and says "Kept in this browser, not sent: episode 1 already has 6 state
  rows." The link is not stuck: an edit to row 1 reached the connector, the held row did not, every PUT the page made
  got 200, and the held row survived a reload.
- Two PUTs raised the version with the hash unchanged (2 to 3, 4 to 5), so they changed no content; the hash covers
  only board, bible, episodes, draft request and ledger (`CONTENT`, `mcp/storyline-mcp.mjs:199`), not the current
  episode. Which field moved was not traced (not verified); it is not a ledger change and not part of this branch.
- Screenshots in the same temp folder: `ledgercap-six.png`, `ledgercap-threads.png`, `ledgercap-held.png`.

After both runs nothing listened on 3161, 4791 or 4792 (`netstat -ano`: only `TIME_WAIT` entries).
