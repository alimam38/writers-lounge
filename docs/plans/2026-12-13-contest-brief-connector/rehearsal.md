---
title: Contest Brief through the connector, rehearsal record
type: history
created: 2026-12-13
updated: 2026-12-13
sources:
  - code: mcp/storyline-mcp.mjs
  - code: app/assistant-link.js
verified_at: 1ef259f
---

# Contest Brief through the connector, rehearsal record

CONTRIBUTING rule 10. Both runs at 1ef259f (clean tree; `out/` built from the same app code) on 2026-12-13, Node
v24.22.1, from scripts outside the repository (`C:\Users\alima\AppData\Local\Temp\wl-rehearsal\contest-live.mjs` and
`contest-browser.mjs`). Neither touched `~/.storyline` or port 4723: each started its own connector on a fresh temp
folder (ports 4791 and 4793) and removed the folder at the end. Output is verbatim.

## Note, 2026-12-13: the payload shape changed after this rehearsal

The two runs below were made at 1ef259f, when `get_contest_brief` still returned `publishedWords` and
`publishedEpisodes` (always 0) and a note about them. The owner's later decision (plan, decision 6) removed both and
changed the note: the schedule is now worked out from a standing start. The output below is the record of that run and
is not edited. Only live step 5 was run again afterwards, with the same script (`contest-live.mjs`) and the same
brief, on a fresh temp folder (port 4791), at the commit "get_contest_brief: no published counts; schedule from a
standing start". Its output differs from the run below only in these lines, verbatim:

```text
   payload keys: brief, summary, schedule, note
   publishedWords undefined, publishedEpisodes undefined
   note: Schedule from a standing start: the connector does not track published words. Progress lives in the studio's dashboard card.
```

Steps 1 to 4 and 6 to 9 gave the same output as below; the browser run is not affected (the editor link and the page
never read these two fields).

## Live: connector over its link and MCP stdio

Command: `node contest-live.mjs C:\Users\alima\Code\wl-contest3`

```text
connector: node C:\Users\alima\Code\wl-contest3\mcp\storyline-mcp.mjs  STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\wl-contest-live-1aabZo  STORYLINE_PORT=4791
stderr: [storyline] Editor link on http://127.0.0.1:4791/series; series file C:\Users\alima\AppData\Local\Temp\wl-contest-live-1aabZo\series.json

1. GET /series -> 200; version 0; contest null; hash 26bd7188
2. PUT /series { base_version: 0, contest: <brief with prizes> } -> 200 {"version":1,"hash":"abeb1c75"}
3. GET /series -> 200; version 1; contest identical to what was PUT: true; prizes ["1st $2,000","2nd $1,200","3rd $800"]
   series.json top-level keys: version, updated, by, board, bible, episodes, currentEpisodeId, draftRequest, history, contest

4. MCP tools/list -> 15 tools; get_contest_brief annotations {"readOnlyHint":true}
5. MCP tools/call get_contest_brief { today: "2026-12-13" } -> isError false
   payload keys: brief, summary, publishedWords, publishedEpisodes, schedule, note
   brief keys: name, genre, requiredElements, forbiddenElements, disqualifiers, contentRating, wordTarget, episodeWords, dates, judging, rubric, premises, sourceUrl, readOn
   "prizes" in brief: false; payload text contains "$": false; contains "prize": false
   summary: [
 "The Billionaire Next Door is a Drama contest.",
 "Join by 29 Dec 2026; publish 100,000 words by 29 Jan 2027; results 2 Mar 2027.",
 "Episodes of 1,500 to 1,800 words are advised; 1,000 to 5,000 are allowed.",
 "Required: the Secret Billionaire trope and dramatic status reversals.",
 "Not allowed: magic.",
 "The contest page does not state a content rating.",
 "Rubric checkpoints: Chapter 1, Chapter 5 and Hour 5 (1 checklist item)."
]
   publishedWords 0, publishedEpisodes 0
   schedule: ok true, daysLeft 47, episodesNeeded 61, joinToday {"date":"2026-12-13","days":47,"episodesPerDay":1.3,"wordsPerDay":2128,"open":true}, joinOnJoinBy {"date":"2026-12-29","days":31,"episodesPerDay":2,"wordsPerDay":3226,"open":true}, milestones 8
   note: Publish status stays in the studio and the connector holds none, so publishedWords and publishedEpisodes read 0 and any schedule plans from nothing published. Ask the writer how much is published before you speak about their pace.
6. get_contest_brief {} -> schedule present: false

7. PUT /series { contest: <genre blank, join-by after the due date> } -> 400 {"error":"The contest brief was not saved. The contest needs a genre (a genre change removes a series from a contest). The join-by date (10 Feb 2027) is after the date the words are due (29 Jan 2027)."}
8. GET /series -> version 1 (unchanged: true); stored brief unchanged: true
9. PUT { contest: null } -> 200 {"version":2,"hash":"26bd7188"}; GET contest null; get_contest_brief -> {"brief":null,"note":"No contest brief yet. The writer fills one in at /create/contest/ in the studio."}

temp folder removed: C:\Users\alima\AppData\Local\Temp\wl-contest-live-1aabZo
```

## Browser: the studio build, the editor link and the contest page

Command: `npm run build` in the worktree, then `node contest-browser.mjs C:\Users\alima\Code\wl-contest3` (serves
`out/` on 127.0.0.1:3181 with a small loopback server, drives the installed Chrome headless through playwright-core
from the temp folder, points the link at the connector with the test-only key `storyline-link-url`).

```text
connector http://127.0.0.1:4793/series STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\storyline-contest-browser-pEWPCC
seed PUT -> {"status":200,"body":{"version":1,"hash":"52336ec3"}}

== A. Save a brief on /create/contest/ with the link on
editor linked (connector last changed by the writer): true
connector before: version 1, contest null
storyline-contest after Save: name "The Billionaire Next Door", prizes ["1st $2,000","2nd $1,200"]
connector GET after Save: version 2, contest.name "The Billionaire Next Door", identical to storyline-contest: true
OK   A: the brief saved on /create/contest/ reaches the connector through the linked editor tab, unaltered

== B. Clear the brief
storyline-contest after Yes, clear it: null
connector GET after Clear: version 3, contest null
OK   B: clearing the brief clears the connector's (contest null)

== C. A damaged brief is not sent, and the words still go across
connector GET after typing: episode text "Mara walks the pier. The lamp is dark tonight.", contest null
OK   C: the words reached the connector; the damaged brief was never sent and the connector's stays none
connector GET after the second Save: version 5, contest.name "The Billionaire Next Door"

== D. Fresh browser context, link on, no brief
fresh storyline-contest before linking: null
fresh storyline-contest after linking: {"name":"The Billionaire Next Door","genre":"Drama","contentRating":"unstated","wordTarget":100000,"episodeWords":{"min":1500,"max":1800,"hardMin":1000,"hardMax":5000},"dates":{"opens":null,"joinBy":"2026-12-29","wordsBy":"2027-01-29","results":null},"rubric":{"layout":"none","items":[]},"sourceUrl":"","readOn":null,"requiredElements":[],"forbiddenElements":[],"disqualifiers":[],"judging":[],"premises":[],"prizes":["1st $2,000"]}
OK   D: the fresh profile took the connector's brief into storyline-contest, as the connector holds it
OK   D: the fresh profile sent no contest field (it took, it did not send)
OK   D: the connector's brief is unchanged after the take
fresh /create/contest/ name field: "The Billionaire Next Door"
fresh dashboard card: "Contest briefThe Billionaire Next Door is a Drama contest.Join by 29 Dec 2026; publish 100,000 words by 29 Jan 2027.Episodes of 1,500 to 1,800 words are advised"
OK   D: the dashboard card in the fresh profile shows the taken brief, with no prize

PUT bodies the editors sent (tag, keys, contest): [{"tag":"A-editor","keys":["base_version","episodes","currentEpisodeId","contest"],"contest":"The Billionaire Next Door"},{"tag":"A-editor","keys":["base_version","episodes","currentEpisodeId","contest"],"contest":null},{"tag":"A-editor","keys":["base_version","episodes","currentEpisodeId"]},{"tag":"A-editor","keys":["base_version","episodes","currentEpisodeId","contest"],"contest":"The Billionaire Next Door"},{"tag":"B-editor","keys":["base_version","rekey","currentEpisodeId"]}]
page errors: none
OK   no page errors

all OK; temp folder removed: C:\Users\alima\AppData\Local\Temp\storyline-contest-browser-pEWPCC
```

Notes on what the browser run shows:

- A and B: the editor tab sent `contest` in its PUT (the request list at the end) after the contest page saved or
  cleared the brief in the other tab; nothing on the editor page changed.
- C: with a brief that fails `validateBrief` in storage, the next PUT carried the words and no `contest` field.
- D: the fresh profile's only PUT carried `rekey` and `currentEpisodeId` (the link's usual first-link rename of the
  connector's provisional episode), no `contest`; its `storyline-contest` is the connector's brief byte for byte,
  prizes included (the browser is the author, so its copy keeps them); the dashboard card shows it without prizes.
