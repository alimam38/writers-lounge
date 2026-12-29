---
title: Editor safety, rehearsal record
type: history
created: 2026-12-29
updated: 2026-12-29
sources:
  - code: app/create/episode/page.jsx
  - code: app/create/dashboard/page.jsx
  - code: app/lib/gate.mjs
verified_at: b0fca41
---

# Editor safety, rehearsal record

The branch was first built on `main` at 365776e (code commit f7146d4) and rehearsed there with a control build of 365776e; PR #29 then merged into `main`, the code commit was cherry-picked onto dc7afec as a36c24a (no conflict; PR #29 touches none of the four fixes' files), and both runs were made again. The output below is from the second pair; the first pair differed only in ports and temp folder names. PR #28 (documentation only) merged after that and the commit was cherry-picked once more, onto 3b4dde7 as 190b0ae: `git diff a36c24a 190b0ae -- app mcp/storyline-mcp.mjs` and `git diff dc7afec 3b4dde7 -- app mcp/storyline-mcp.mjs` are both empty, so the builds below are the app of 190b0ae and of `main` at 3b4dde7.

CONTRIBUTING rule 10. Browser rehearsal on 2026-12-29, Node v24.22.1, Chrome (installed, headless) driven by
playwright-core 1.66.1. The script is outside the repository:
`C:\Users\alima\AppData\Local\Temp\wl-rehearsal\editor-safety.mjs`. The brief named
`C:\Users\alima\AppData\Local\Temp\wl-rehearsal\node_modules`; that folder has no `node_modules`, so the script
loads playwright-core from `C:\Users\alima\AppData\Local\Temp\wl-reconnect-rehearsal\node_modules` (same loopback
pattern: it serves the built `out/` on a random 127.0.0.1 port). For scenario C it imports this worktree's connector
in-process with a fresh temp `STORYLINE_DATA` and starts its link on a random port from 4800 to 4899; it never touched
`~/.storyline` or port 4723.

Two builds, same script:

- **fixed**: `C:\Users\alima\Code\wl-editor\out`, built by `npm run build` from commit a36c24a (this branch rebased on `main` at dc7afec; app code clean).
- **control**: `main` at dc7afec (PR #29 merged), exported with `git archive` into
  `C:\Users\alima\AppData\Local\Temp\wl-rehearsal\control-src` and built there with `npx next build`.

Each scenario starts from a fresh browser context seeded with two episodes (episode 1: "She said “Hello” and
left." plus 1,100 words; episode 2: "The second episode starts here."), a storyboard, and the laser and tip flags.
"Storage refused" means `Storage.prototype.setItem` is replaced in the page with a function that throws
`QuotaExceededError`; "storage back on" puts the original back.

- **A.** Publish on episode 1 with storage refused, then with storage back on.
- **B.** On episode 2, type " Unsaved line." with storage refused and wait for the 900 ms save; then Previous (click),
  Previous (Enter on the focused link), the episode menu's "1. One", and Back to chat. Then storage back on, type
  " Saved line." and click Previous before the 900 ms save.
- **C.** Link on; once the connector holds the episode, `post_review` with two blocking corrections: “Goodbye” to
  “Bye” (not in the draft) and “Hello” to “Hi”. Fix on each.
- **D.** The dashboard with a storyboard and with none.

Next is wired through the same `leaveTo` as Previous; the script does not click it.

## fixed (a36c24a)

Command: `node editor-safety.mjs "C:/Users/alima/Code/wl-editor/out" fixed`

```text
[storyline] Editor link on http://127.0.0.1:4824/series; series file C:\Users\alima\AppData\Local\Temp\wl-editor-safety-data-6uU0ZW\series.json
[fixed] A. opened /create/episode/?n=1 badge: Draft | publish enabled: true
[fixed] A. storage refused, clicked Publish -> badge: "Draft" | voice step open: 0 | top bar: "NOT SAVED" | stored status: {"status":"draft","publishedAt":null}
[fixed] A. toast: "Not published. This browser refused to save. Copy your text, or download a backup from the dashboard, before closing this page."
[fixed] A. storage back on, clicked Publish -> badge: "Published" | voice step open: 1 | stored status: published
[fixed] B. opened /create/episode/?n=2
[fixed] B. typed with storage refused; top bar: "NOT SAVED"
[fixed] B. clicked Previous -> at /create/episode/?n=2 | toast: "This episode has unsaved text; copy it first" | text kept on screen: true
[fixed] B. Enter on Previous -> at /create/episode/?n=2
[fixed] B. episode menu '1. One' -> at /create/episode/?n=2 | menu closed: true
[fixed] B. Back to chat -> at /create/episode/?n=2
[fixed] B. final at /create/episode/?n=1 | stored episode 2 text: "The second episode starts here. Unsaved line. Saved line."
[fixed] C. connector holds the episode: true
[fixed] C. post_review: ok, version 2
[fixed] C. clicked Fix on “Goodbye” (not in the draft) -> first line: "She said “Hello” and left." | toast: "“Goodbye” isn't in the draft, so nothing changed. Keep it, or ask your co-writer."
[fixed] C. clicked Fix on “Hello” -> first line: "She said “Hi” and left." | toast: "Changed “Hello” to “Hi”."
[fixed] D. dashboard with a storyboard -> action: [" Replace storyboard"] | note: "Starts a new storyboard. Your episodes, story bible, STATE ledger and contest brief stay." | empty card: "(no empty card)"
[fixed] D. dashboard with no storyboard -> action: [] | note: "(no note)" | empty card: "Start your first series"
[fixed] page errors: none
```

## control (main at dc7afec)

Command: `node editor-safety.mjs "C:/Users/alima/AppData/Local/Temp/wl-rehearsal/control-src/out" control`

The script skips a step when an earlier one already left the page or covered it, so the control output is shorter.

```text
[storyline] Editor link on http://127.0.0.1:4882/series; series file C:\Users\alima\AppData\Local\Temp\wl-editor-safety-data-ixuWAU\series.json
[control] A. opened /create/episode/?n=1 badge: Draft | publish enabled: true
[control] A. storage refused, clicked Publish -> badge: "Published" | voice step open: 1 | top bar: "NOT SAVED" | stored status: {"status":"draft","publishedAt":null}
[control] A. toast: "(no toast)"
[control] A. (the voice step is already open over the page, so the storage-on publish is not tried)
[control] B. opened /create/episode/?n=2
[control] B. typed with storage refused; top bar: "NOT SAVED"
[control] B. clicked Previous -> at /create/episode/?n=1 | toast: "(no toast)" | text kept on screen: false
[control] B. final at /create/episode/?n=1 | stored episode 2 text: "The second episode starts here."
[control] C. connector holds the episode: true
[control] C. post_review: ok, version 2
[control] C. clicked Fix on “Goodbye” (not in the draft) -> first line: "She said “Hello” and left." | toast: "““Goodbye”” isn't in the draft, so nothing changed. Keep it, or ask your co-writer."
[control] C. clicked Fix on “Hello” -> first line: "She said “Hello” and left." | toast: "““Hello”” isn't in the draft, so nothing changed. Keep it, or ask your co-writer."
[control] D. dashboard with a storyboard -> action: [" New series"] | note: "(no note)" | empty card: "(no empty card)"
[control] D. dashboard with no storyboard -> action: [" New series"] | note: "(no note)" | empty card: "Start your first series"
[control] page errors: none
```

## What the two runs show

| | control (main) | fixed |
|---|---|---|
| A. Publish, storage refused | Badge "Published", voice step open, stored status draft, no notice | Badge "Draft", no voice step, stored draft, "Not published. This browser refused to save..." |
| B. Previous with unsaved text, storage refused | Left for episode 1; episode 2's typed line is gone from storage and screen | Stayed; "This episode has unsaved text; copy it first"; Enter, the menu item and Back stayed too; with storage back on, Previous saved both lines and left |
| C. Fix on “Hello” | "isn't in the draft", nothing changed | Changed to “Hi” |
| C. Fix on “Goodbye” (absent) | "isn't in the draft" | "isn't in the draft" |
| D. Dashboard | "New series", always | "Replace storyboard" and the note, only with a storyboard |

A screenshot of the fixed dashboard header is at
`C:\Users\alima\AppData\Local\Temp\wl-rehearsal\dashboard-fixed.png` (outside the repository).

## Review fixes, 2026-12-29 (independent review CONDITIONAL)

Run after the review-fix code commit 515d956 (branch `fix/editor-safety`, rebuilt with `npm run build`). Script, outside
the repository: `C:\Users\alima\AppData\Local\Temp\wl-editor-fixes\rehearse.mjs`, the reviewer's
`review-rehearsal.mjs` with three scenarios added (B12, B13, A6). Same setup as above (seeded fresh context, storage
refused by replacing `Storage.prototype.setItem`, a temp `STORYLINE_DATA`, a random link port from 4800 to 4899; nothing
touched `~/.storyline` or port 4723). The lines are quoted as printed (the label `[fixed]` of the script is shown as
`[review-fix]`); the rest of that run (C and D, and the other A and B lines) ended with `page errors: none`.

- **A1, A2** (reviewer's A2): refused Publish, storage back on, one text save. **B11** (reviewer's): rename with storage
  refused, then Previous. **B4**: Space on a menu item with unsaved text and storage refused (the guard holds on Space).
  **B12** (added): the title refused, storage back on, `pagehide`. **B13** (added): storage on, Space and Enter on menu
  items. **A6** (added): Publish with the stored story damaged (`{not json`). **D**: stored episodes, no storyboard.

```text
[review-fix] A1. refused Publish -> badge "Draft" | voice 0 | top bar "SAVED" | stored {"status":"draft","publishedAt":null} | toast "Not published. This browser refused to save. Copy your text, or download a backup from the dashboard, before closing this page."
[review-fix] A2. storage on, typed and waited for the save -> top bar "SAVED" | stored text ends with z: true
[review-fix] A3. storage on, Publish -> badge "Published" | voice 1 | stored published | top bar "SAVED"
[review-fix] B4. Space on '3. Three' -> at /create/episode/?n=2 | menu still open false | toast "This episode has unsaved text; copy it first"
[review-fix] B11. renamed with storage refused -> top bar "NOT SAVED" | title shown "2. Renamed Two"
[review-fix] B11. click Previous -> at /create/episode/?n=2 | stored ep 2 title "Two" | toast "This episode's title is not saved; copy it first"
[review-fix] B12. title refused, storage back on, pagehide -> stored ep 2 title "Renamed Two" | top bar "SAVED"
[review-fix] B13. storage on, Space on '3. Three' -> at /create/episode/?n=3 | toast "(no toast)"
[review-fix] B13. storage on, Enter on '1. One' -> at /create/episode/?n=1
[review-fix] A6. stored story damaged, Publish -> badge "Draft" | voice 0 | top bar "SAVED" | toast "Not published. This episode could not be saved (the stored story is damaged or missing). Download a backup from the dashboard."
[review-fix] D. episodes but no storyboard -> action [] | describedby null | note "(no note)" | empty "No storyboard yet. Your episodes are kept.Start your first series"
```

What it shows: a refused title save blocks Previous with its own toast and the stored title stays "Two" (B11); after a
refused Publish, storage back on and a text save, the bar says SAVED, not NOT SAVED (A1, A2); Space on a menu item
navigates with storage on (B13) and is guarded like a click with storage refused (B4); the `pagehide` flush stores a
title that was refused earlier (B12); a damaged stored story gets its own toast (A6); stored episodes with no
storyboard get "No storyboard yet. Your episodes are kept." (D). Not run: a control build of the commit before 515d956
(the reviewer's runs on that build are the control for B11 and A2).
