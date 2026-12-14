---
title: Ledger row cap rehearsals (live connector and browser)
type: operation
created: 2026-12-13
updated: 2026-12-13
sources:
  - code: app/lib/packet.mjs
  - code: app/ledger.jsx
  - code: app/assistant-link.js
  - code: app/create/episode/page.jsx
  - code: mcp/storyline-mcp.mjs
  - code: scripts/serve.mjs
verified_at: 1ecc530
---

# Ledger row cap rehearsals (2026-12-13, America/New_York)

Rule 10 in `CONTRIBUTING.md`: a change on the connector or the editor link needs a live rehearsal and a browser
rehearsal, with the outputs saved. Plan: [plan.md](plan.md); decision record: [[0003-ledger-row-cap]].

The review-fix runs (two tabs, single-tab cases) are in the last section, against 1ecc530. The first two below
ran on 2026-12-13 at about 18:45 EST, Windows 11, Node v24.22.1, against the worktree at 7f4df59 (branch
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

## Review fixes: two tabs and the single-tab cases (2026-12-13, about 19:20 EST)

The independent review (verdict CONDITIONAL) found that two linked tabs could lose a row held by a cap (finding F1;
fixes in [plan.md](plan.md), decisions 7 to 10, and [[0003-ledger-row-cap]], "Review fixes"). Its scripts were
copied out of the repository into `C:\Users\alima\AppData\Local\Temp\wl-ledgercap-fix\` (`twotabs.mjs`,
`browser.mjs`), with the site moved to 127.0.0.1:3173 and 3174 and the connector to 4795 and 4796, each connector on
a fresh data folder under that temp folder (the scripts leave it there). `browser.mjs` case A now expects the new Add
note (F2). `twotabs.mjs` gains a mode: `ui` moves X with `selectOption` as the reviewer did; `forced` sets the select's
value in the page and fires `change`, because the fix no longer offers the full episode by hand, and stands for a held
row that arrives another way (a ledger stored before the cap, an episode the connector lacks). It also prints Tab 2's
STATE tab before its reload: Tab 2 does not read the saved ledger by itself, so what it shows is its copy after the
take. Windows 11, Node v24.22.1, Chrome headless through `playwright-core`, against `out/` built from 1ecc530. The
owner's `~/.storyline` and port 4723 were not touched.

Two tabs, `node twotabs.mjs C:/Users/alima/Code/wl-ledgercap forced`:

```
mode: forced
connector after tab 2 linked: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-2
tab 1, X's True as of, option ep-1: {"disabled":true,"text":"1. One (full)","title":"Episode 1 already holds 6 state rows","ariaLabel":"1. One. Episode 1 already holds 6 state rows."}
tab 1 shows X held: true
storage after tab 1 move: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-1
connector after tab 1 move: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1
storage after tab 2 took the new version: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-1
tab 2's STATE tab before its reload: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-1(held)
storage after reload: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-1
connector at the end: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1
RESULT: row X survives
stopped 3173 and 4795; data left at C:/Users/alima/AppData/Local/Temp/wl-ledgercap-fix/twotabs-data-Yat3D4
```

The same `forced` run against a build of 7f4df59 (extracted with `git archive` into the temp folder, not a checkout),
as a control, printed:

```
mode: forced
connector after tab 2 linked: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-2
tab 1, X's True as of, option ep-1: {"disabled":false,"text":"1. One","title":null,"ariaLabel":null}
tab 1 shows X held: true
storage after tab 1 move: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1
connector after tab 1 move: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1
storage after tab 2 took the new version: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1
tab 2's STATE tab before its reload: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1
storage after reload: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1
connector at the end: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1
RESULT: row X IS LOST (not in the browser, not on the connector)
stopped 3173 and 4795; data left at C:/Users/alima/AppData/Local/Temp/wl-ledgercap-fix/twotabs-data-KlJ7VT
```

Two tabs, `node twotabs.mjs C:/Users/alima/Code/wl-ledgercap ui` (the reviewer's move by hand):

```
mode: ui
connector after tab 2 linked: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-2
tab 1, X's True as of, option ep-1: {"disabled":true,"text":"1. One (full)","title":"Episode 1 already holds 6 state rows","ariaLabel":"1. One. Episode 1 already holds 6 state rows."}
ui: selectOption(ep-1) refused: locator.selectOption: Timeout 3000ms exceeded.
tab 1 shows X held: false
storage after tab 1 move: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-2
connector after tab 1 move: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-2
storage after tab 2 took the new version: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-2
tab 2's STATE tab before its reload: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-2
storage after reload: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-2
connector at the end: A@ep-1,B@ep-1,C@ep-1,D@ep-1,E@ep-1,F@ep-1,X@ep-2
RESULT: row X survives
stopped 3173 and 4795; data left at C:/Users/alima/AppData/Local/Temp/wl-ledgercap-fix/twotabs-data-WizbDx
```

Single tab, `node browser.mjs` (cases A, B, C, D and E as the reviewer wrote them):

```
OK   seeded schema-2 doc passes validateDoc
seed PUT {"status":200,"body":{"version":1,"hash":"0f9cfb49"}}
OK   A: Add state disabled at 6
OK   A: note text  :: Episode 1 already has 6 state cards. Finish, edit or remove one.
OK   A: aria-describedby points at the note
OK   A: 7th cannot be added (forced click)
A: keyboard after last textarea: Tab -> "Remove", Tab -> "BUTTON:Add thread" (disabled Add is skipped)
OK   A: connector holds 6  :: ["A1","A2","A3","A4","A5","A6"]
OK   B: 7th row dashed (is-held)  :: bible-entry is-held
OK   B: held note  :: Kept in this browser, not sent: episode 1 already has 6 state rows.
OK   B: first six not dashed
OK   B: every ledger PUT carried 6 rows and not B7  :: [["B1","B2","B3","B4","B5","B6"]]
OK   B: connector holds B1..B6  :: B1,B2,B3,B4,B5,B6
OK   B: localStorage still has B7 last  :: B1,B2,B3,B4,B5,B6,B7
OK   E: after removing B1, B7 is sent  :: B2,B3,B4,B5,B6,B7
OK   E: no held row on screen
OK   E: reload keeps 6
C: 5 complete + 1 half-typed: Add disabled=true note="Episode 1 already has 6 state cards. Finish, edit or remove one." (connector would accept a 6th complete row)
D: rows on screen 7, 7th class "bible-entry is-held"
OK   D: the browser takes all 7 stored rows, 7th dashed
D: connector after link: 7 rows; ledger PUTs: []
OK   D: after an edit the connector holds 6 and D7 stays in the browser  :: D1,D2,D3,D4,D5,D6 | ls D1,D2,D3,D4,D5,D6,D7
page errors: []
stopped site 3174 and connector 4796; data folder left at C:/Users/alima/AppData/Local/Temp/wl-ledgercap-fix/browser-data-A4Xk8m
ALL OK
```

What it shows:

- With the fix, X (held in Tab 1 after the move) is still in the saved ledger after Tab 2 takes the connector's next
  version, Tab 2's own STATE tab shows it dashed, and it survives Tab 2's reload. On 7f4df59 the same steps lose it.
- By hand the move no longer happens: episode 1 is disabled in X's "True as of", shown as "1. One (full)" with the
  title and accessible name above, and Playwright's `selectOption` times out on it. X stays on episode 2 and on the
  connector.
- Case C is the strict count F2 kept: 5 complete rows and a half-typed card rest Add state, and the note now says
  cards and asks the writer to finish one.
- The thread "Opened" guard was not exercised in a browser; `fullEpisodes` and `fullEpisodesByRow` for threads are
  covered by `npm run test:packet`, and the select is the same `EpisodeField` as "True as of".

After the runs nothing listened on 3173, 3174, 4795 or 4796 (`netstat -ano`).
