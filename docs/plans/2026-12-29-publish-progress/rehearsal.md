---
title: Save-time warnings and publish progress, rehearsal record
type: history
created: 2026-12-29
updated: 2026-12-29
sources:
  - code: mcp/storyline-mcp.mjs
  - code: app/assistant-link.js
  - code: app/create/contest/page.jsx
  - code: app/create/episode/page.jsx
verified_at: 1a3b5e5
---

# Save-time warnings and publish progress, rehearsal record

CONTRIBUTING rule 10, for `docs/plans/2026-12-29-publish-progress/plan.md` and
`docs/plans/2026-12-14-contest-brief-save-warnings/plan.md`. Both runs on 2026-12-29, Node v24.22.1, at the code of
commit 547358b, rebased onto `main` as 16cd5ed with the same patch (`git patch-id` c07dae424d38) (`out/` built from the same app code before the commit; the commit added no app change after the
build), from scripts outside the repository. Neither touched `~/.storyline` or port 4723: each started its own
connector on a fresh temp folder and a spare port and removed the folder at the end. Output is verbatim. A later
commit on the branch changed only how `publishProgress` picks the start day (times that make no real day are
skipped); every time in these runs is a real day, so the runs stand for it.

## Live connector

Script `C:\Users\alima\AppData\Local\Temp\wl-rehearsal\live\live.mjs`, run as
`node live.mjs C:\Users\alima\Code\wl-progress\mcp\storyline-mcp.mjs`. It PUTs a brief, then progress, reads it back
over GET and the `get_contest_brief` tool, sends a bad aggregate with words in the same PUT, and clears it. Step 11's
hash equals step 3's: clearing the progress gives back the hash the series had before it.

```text
$ STORYLINE_DATA=C:\Users\alima\AppData\Local\Temp\wl-live-progress-9OnFRF STORYLINE_PORT=56767 node C:\Users\alima\Code\wl-progress\mcp\storyline-mcp.mjs
[stderr] [storyline] Editor link on http://127.0.0.1:56767/series; series file C:\Users\alima\AppData\Local\Temp\wl-live-progress-9OnFRF\series.json
1 GET (blank series): {"version":0,"hash":"26bd7188","publishProgress":null,"contest":null}
2 PUT episodes + contest: {"status":200,"body":{"version":1,"hash":"a8ddc8d7"}}
3 GET: {"version":1,"hash":"a8ddc8d7","publishProgress":null,"contest":"The Billionaire Next Door"}
4 get_contest_brief today=2026-12-29 (no progress yet): {"progress":"(none)","note":"Schedule from a standing start: the connector does not track published words. Progress lives in the studio's dashboard card.","publishedWords":0,"remainingWords":100000}
5 PUT publishProgress: {"status":200,"body":{"version":2,"hash":"19d3240b"}}
6 GET: {"version":2,"hash":"19d3240b","publishProgress":{"publishedWords":1650,"publishedEpisodes":1,"startedOn":"2026-12-29"},"contest":"The Billionaire Next Door"}
7 get_contest_brief today=2026-12-29: {"progress":{"publishedWords":1650,"publishedEpisodes":1,"startedOn":"2026-12-29"},"note":"(no note)","publishedWords":1650,"publishedEpisodes":1,"remainingWords":98350,"episodesNeeded":60,"prizesInPayload":false}
8 PUT invalid publishProgress (startedOn not a real day): {"status":400,"body":{"error":"The publish progress was not saved. publishProgress.startedOn must be a date written YYYY-MM-DD, or null (it is \"2026-12-32\")."}}
9 GET (unchanged): {"version":2,"hash":"19d3240b","publishProgress":{"publishedWords":1650,"publishedEpisodes":1,"startedOn":"2026-12-29"},"contest":"The Billionaire Next Door","episodeText":"Mara walks the pier."}
10 PUT publishProgress null: {"status":200,"body":{"version":3,"hash":"a8ddc8d7"}}
11 GET: {"version":3,"hash":"a8ddc8d7","publishProgress":null,"contest":"The Billionaire Next Door"}
12 get_contest_brief after the clear: {"progress":"(none)","note":"Schedule from a standing start: the connector does not track published words. Progress lives in the studio's dashboard card.","publishedWords":0}
done; connector stopped and its data folder removed
```

## Browser

Script `C:\Users\alima\AppData\Local\Temp\wl-rehearsal\browser\run.mjs` (playwright-core 1.66.1 driving the installed
Chrome headless; a loopback static server for `out/`; the link pointed at the rehearsal connector with
`storyline-link-url`), run as `node run.mjs` in that folder. Steps: save a brief with a warning on `/create/contest/`;
seed one 1,100-word episode, link, click Publish; replace the text with 50 words; read the connector, the tool, the
dashboard and the series map. Screenshots are beside the script. Every expectation passed; no console or page errors.

```text
# rehearsal start; today (local) = 2026-12-29; site = http://127.0.0.1:54106; connector link = http://127.0.0.1:54107/series; data = C:\Users\alima\AppData\Local\Temp\wl-rehearsal-data-hsP0JC
initialize -> {"name":"storyline","title":"Storyline","version":"0.1.0"}
connector GET at start -> status 200 keys: version,updated,by,board,bible,draftRequest,ledger,contest,publishProgress,currentEpisodeId,episodes,title,text,plan,aiReview,hash

=== 1. Save-time warnings on /create/contest/ ===
status note: "Saved with warnings. The dashboard card now shows this brief."
.cb-warnings header: "One point to check (advice only; the brief is saved):"
.cb-warnings li: ["The contest page was last checked on 1 Oct 2026. Check it again for changed rules or dates."]
.cb-problems li: []
localStorage storyline-contest: name = "Rehearsal Contest"  readOn = "2026-10-01"  wordTarget = 100000

=== 2. Publish-time count ===
seeded episode words: 1100 status: draft
link status button: "ASSISTANT LINKED"
connector GET after link: version = 1 episodes = [{"id":"ep-rehearsal-1","words":1100,"status":"unknown"}] publishProgress = null contest.name = 
editor word counter: "1100 / 1000 words" | Publish disabled: false
dialogs seen: []
publish button label now: "Published"
2a. localStorage storyline-series episodes: [{"id":"ep-rehearsal-1","words":1100,"status":{"status":"published","publishedAt":1798526448416,"publishedWords":1100}}]
2b. connector publishProgress: {"publishedWords":1100,"publishedEpisodes":1,"startedOn":"2026-12-29"}
2b. connector GET contest.name: "Rehearsal Contest"  contest.readOn: "2026-10-01"
2c. replaced editor text with 50 words
2c. connector episode words: 50 | connector status: "unknown"
2c. connector publishProgress: {"publishedWords":1100,"publishedEpisodes":1,"startedOn":"2026-12-29"}
2c. localStorage episodes: [{"id":"ep-rehearsal-1","words":50,"status":{"status":"published","publishedAt":1798526448416,"publishedWords":1100}}]
2c. localStorage status.publishedWords: 1100  full status: {"status":"published","publishedAt":1798526448416,"publishedWords":1100}
2c. connector publishProgress after extra wait: {"publishedWords":1100,"publishedEpisodes":1,"startedOn":"2026-12-29"}
2d. get_contest_brief raw (first 2500 chars): {
  "brief": {
    "name": "Rehearsal Contest",
    "genre": "Drama",
    "requiredElements": [],
    "forbiddenElements": [],
    "disqualifiers": [],
    "contentRating": "unstated",
    "wordTarget": 100000,
    "episodeWords": {
      "min": 1500,
      "max": 1800,
      "hardMin": 1000,
      "hardMax": 5000
    },
    "dates": {
      "opens": "2026-12-01",
      "joinBy": "2027-01-20",
      "wordsBy": "2027-03-01",
      "results": null
    },
    "judging": [],
    "rubric": {
      "layout": "none",
      "items": []
    },
    "premises": [],
    "sourceUrl": "",
    "readOn": "2026-10-01"
  },
  "summary": [
    "Rehearsal Contest is a Drama contest.",
    "Join by 20 Jan 2027; publish 100,000 words by 1 Mar 2027.",
    "Episodes of 1,500 to 1,800 words are advised; 1,000 to 5,000 are allowed.",
    "The contest page does not state a content rating.",
    "The contest has no rubric checklist."
  ],
  "progress": {
    "publishedWords": 1100,
    "publishedEpisodes": 1,
    "startedOn": "2026-12-29"
  },
  "schedule": {
    "ok": true,
    "problems": [],
    "warnings": [],
    "wordTarget": 100000,
    "wordsPerEpisode": 1650,
    "publishedWords": 1100,
    "publishedEpisodes": 1,
    "remainingWords": 98900,
    "episodesNeeded": 60,
    "totalEpisodes": 61,
    "daysLeft": 62,
    "closed": false,
    "episodesPerDay": 1,
    "wordsPerDay": 1596,
    "joinToday": {
      "date": "2026-12-29",
      "days": 62,
      "episodesPerDay": 1,
      "wordsPerDay": 1596,
      "open": true
    },
    "joinOnJoinBy": {
      "date": "2027-01-20",
      "days": 40,
      "episodesPerDay": 1.5,
      "wordsPerDay": 2473,
      "open": true
    },
    "milestones": [
      {
        "id": "hook",
        "label": "Episode 1: hook a new listener inside the first 130 words.",
        "source": "academy",
        "episode": 1,
        "wordMark": null,
        "atWords": null,
        "date": null,
        "reached": true
      },
      {
        "id": "episode2",
        "label": "Episode 2 opens with a problem already moving: the biggest listener drop is from Episode 1 to Episode 2.",
        "source": "academy",
        "episode": 2,
        "wordMark": null,
        "atWords": 2750,
        "date": "2026-12-31",
        "reached": false
      },
      {
        "id": "review_25k",
        "label": "Content review near 25,000 published words: rule problems surface here.",
        "source": "platform",
        "episode": 16,
        "wordMark": 25000,

2d. schedule.publishedWords = 1100  publishedEpisodes = 1  remainingWords = 98900
2d. 'progress' in result: true | 'progress' in schedule: false | 'note' in result: false | 'note' in schedule: false
2d. top-level keys: ["brief","summary","progress","schedule"]  schedule keys: ["ok","problems","warnings","wordTarget","wordsPerEpisode","publishedWords","publishedEpisodes","remainingWords","episodesNeeded","totalEpisodes","daysLeft","closed","episodesPerDay","wordsPerDay","joinToday","joinOnJoinBy","milestones"]
2e. /create/dashboard/ .contest-lines li: ["Rehearsal Contest is a Drama contest.","Join by 20 Jan 2027; publish 100,000 words by 1 Mar 2027.","Episodes of 1,500 to 1,800 words are advised; 1,000 to 5,000 are allowed.","The contest page does not state a content rating.","The contest has no rubric checklist.","98,900 words to go: about 60 episodes of 1,650 words.","Joining today (29 Dec 2026): 62 days left, about 1 episode and 1,596 words a day.","Joining on the last day (20 Jan 2027): 40 days left, about 1.5 episodes and 2,473 words a day."]
2e. /create/dashboard/ .contest-pace: ["contest-pace on_pace :: On pace: within one episode of a steady line to 1 Mar 2027."]
2e. /create/map/ .contest-lines li: ["Rehearsal Contest is a Drama contest.","Join by 20 Jan 2027; publish 100,000 words by 1 Mar 2027.","Episodes of 1,500 to 1,800 words are advised; 1,000 to 5,000 are allowed.","The contest page does not state a content rating.","The contest has no rubric checklist.","98,900 words to go: about 60 episodes of 1,650 words.","Joining today (29 Dec 2026): 62 days left, about 1 episode and 1,596 words a day.","Joining on the last day (20 Jan 2027): 40 days left, about 1.5 episodes and 2,473 words a day."]
2e. /create/map/ .contest-pace: ["contest-pace on_pace :: On pace: within one episode of a steady line to 1 Mar 2027."]

=== 3. Console / page errors ===
(none)
dialogs: []

=== RESULTS ===
1: PASS  note="Saved with warnings. The dashboard card now shows this brief." warnings=["The contest page was last checked on 1 Oct 2026. Check it again for changed rules or dates."] stored name=Rehearsal Contest readOn=2026-10-01
2a: PASS  {"status":"published","publishedAt":1798526448416,"publishedWords":1100}
2b: PASS  publishProgress={"publishedWords":1100,"publishedEpisodes":1,"startedOn":"2026-12-29"} contest.name="Rehearsal Contest"
2c: PASS  connector words=50 publishProgress.publishedWords=1100 local publishedWords=1100 status=published
2d: PASS  publishedWords=1100 publishedEpisodes=1 remainingWords=98900 progress=true note=false
2e: PASS  [{"route":"/create/dashboard/","lines":["Rehearsal Contest is a Drama contest.","Join by 20 Jan 2027; publish 100,000 words by 1 Mar 2027.","Episodes of 1,500 to 1,800 words are advised; 1,000 to 5,000 are allowed.","The contest page does not state a content rating.","The contest has no rubric checklist.","98,900 words to go: about 60 episodes of 1,650 words.","Joining today (29 Dec 2026): 62 days left, about 1 episode and 1,596 words a day.","Joining on the last day (20 Jan 2027): 40 days left, about 1.5 episodes and 2,473 words a day."],"pace":["contest-pace on_pace :: On pace: within one episode of a steady line to 1 Mar 2027."]},{"route":"/create/map/","lines":["Rehearsal Contest is a Drama contest.","Join by 20 Jan 2027; publish 100,000 words by 1 Mar 2027.","Episodes of 1,500 to 1,800 words are advised; 1,000 to 5,000 are allowed.","The contest page does not state a content rating.","The contest has no rubric checklist.","98,900 words to go: about 60 episodes of 1,650 words.","Joining today (29 Dec 2026): 62 days left, about 1 episode and 1,596 words a day.","Joining on the last day (20 Jan 2027): 40 days left, about 1.5 episodes and 2,473 words a day."],"pace":["contest-pace on_pace :: On pace: within one episode of a steady line to 1 Mar 2027."]}]
connector stderr: "[storyline] Editor link on http://127.0.0.1:54107/series; series file C:\\Users\\alima\\AppData\\Local\\Temp\\wl-rehearsal-data-hsP0JC\\series.json\n"
removed temp data folder C:\Users\alima\AppData\Local\Temp\wl-rehearsal-data-hsP0JC
```
