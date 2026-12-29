---
title: Ledger reconnect record and the series map pace card
type: decision
created: 2026-12-14
updated: 2026-12-29
status: built
size: Small
branch: fix/ledger-reconnect-map-pace (commit 924072c, first made on feat/ledger-reconnect-map-pace)
sources:
  - code: app/lib/packet.mjs
  - code: app/lib/packet.test.mjs
  - code: app/assistant-link.js
  - code: app/create/map/page.jsx
  - code: app/seriesmap.css
  - code: app/lib/seriesmap.mjs
  - code: app/lib/brief-card.mjs
  - code: mcp/series-file.mjs
verified_at: 924072c
---

# Ledger reconnect record and the series map pace card

## Goal

Finish the two next pieces the owner chose on 14 December 2026: stop a STATE row this browser removed coming back
after an open-episode-missing reconnect, and show the Contest Brief's pace on the series map as well as the dashboard.

## Decisions

| # | Decision | Reason |
|---|---|---|
| 1 | `ledgerHadOnConnect({ version, wentBack })` in `app/lib/packet.mjs` returns a marker to keep the ledger's record unless the connector's file starts blank or went back. `connect()` in `app/assistant-link.js` uses it instead of clearing the record whenever it is handed a series. | The same rule PR #27 gave the Contest Brief. A reconnect because the open episode is missing (a 409, or the read that finds it gone) is not a new connector: its ledger is still the one this browser sent to, so unsent changes must stay unsent. |
| 2 | The rule is tested in `app/lib/packet.test.mjs`: an ordinary reconnect keeps the record; a blank or went-back file drops it; with a kept record a removed row is sent again, an unsent row is kept and an unchanged one is not adopted. | The old behaviour was the flaw recorded in the contest brief connector plan's Known limits. The test names the missing-episode case so the two reconnect reasons cannot be merged again by accident. |
| 3 | The map renders the dashboard's card markup, with `briefCard({ brief, series, today })` and `localDate(new Date())`, above the map. Its link reads "Set up brief" with no brief and "Edit brief" otherwise. | One set of rules and one word count on both pages. No second pace calculation and no new brief storage. |
| 4 | The card reuses the dashboard's classes (`.dash-card`, `.dash-info`, `.contest-lines`, `.contest-pace`); `app/seriesmap.css` adds only the map spacing and the small-screen button alignment. | The two cards should look like the same card. No new colours or font values. |

## Files

| File | Change |
|---|---|
| `app/lib/packet.mjs` | New pure `ledgerHadOnConnect` beside `ledgerUnsent` |
| `app/assistant-link.js` | `connect()` clears the ledger record only for a blank or went-back connector file |
| `app/lib/packet.test.mjs` | Three reconnect checks (53 to 55; the suite had 52) |
| `app/create/map/page.jsx` | Reads the saved brief, builds the same card as the dashboard, renders it above the map |
| `app/seriesmap.css` | `.smap-contest` spacing and the small-screen button alignment, from tokens |
| `app/lib/seriesmap.mjs` | A comment pointing at the shared card rule |

## Risks and known limits

- The card is built on mount, like the dashboard's. Another tab saving the brief while the map is open does not
  refresh it until the page is opened again (the map's storage subscription covers the episodes document only).
- The map page has no component test; the card's rules, including the invalid-brief and no-published-words states,
  are covered by `test:briefcard`, and the page compiles in `npm run build`. The browser rehearsal below shows the
  card with a brief, with none and with an unreadable one.
- The two linked tabs still share one `storyline-link-sync` record (the Phase 2 known limit), now including the
  ledger record this change preserves.
- A connector restore that names the `ledger` part and also drops the open episode now behaves like any other
  restore of the ledger: a browser with no unsent rows takes the restored ledger, so rows naming the open episode that
  the restored ledger lacks go, while the episode's words are sent back. Before, the browser's whole ledger was sent
  over the restore. The restore keeps a pre-restore copy, so this is undoable. A plain episode remove does not
  touch the connector's ledger (`mcp/series-file.mjs`, `applyLinkEpisodes`), so no row is lost that way.

## Verification

Run on `main` at 365776e with the working-tree changes, 2026-12-14, Node v24.22.1.

| Check | Result |
|---|---|
| `npm run test:packet` | 55 passed, 0 failed (52 before) |
| `npm run test:map` | 56 passed, 0 failed |
| `npm run test:briefcard` | 60 passed, 0 failed |
| `npm run test:series` | 103 passed, 0 failed |
| Every `test:*` script in `package.json` | 16 suites, 1,081 checks, 0 failed (1,078 before) |
| `npm run build` | exit 0; `/create/map` exported as a static page |
| `npm run lint:prose` | exit 0; no manuscript folders to lint |
| docs-lint | `python .claude/scripts/docs-lint.py --root .` exit 0: 22 pages, 63 citations, 0 problems |

The owner committed the work as 924072c on `feat/ledger-reconnect-map-pace`. It ships alone from a worktree on
`fix/ledger-reconnect-map-pace` (924072c already sits on `main` at 365776e, so the rebase was a no-op); the owner's
later uncommitted work on the first branch (save-time warnings for the brief, publish progress over the link) is not
part of it.

### Ship run, 2026-12-29 (branch `fix/ledger-reconnect-map-pace` at 924072c, Node v24.22.1)

| Check | Result |
|---|---|
| Every `test:*` script in `package.json` | 16 suites, 1,081 checks, 0 failed: mcp 186, gate 64, map 56, scaffold 14, eval 158, style 23, pack 63, packet 55, store 68, backup 60, series 103, contest 68, schedule 58, briefcard 60, clipboard 14, prompts 31 |
| `npm run build` | exit 0; `/create/episode` and `/create/map` exported as static pages |
| docs-lint | see the log entry for this ship (run after the docs stamps) |

### Browser rehearsal, 2026-12-29 (CONTRIBUTING rule 10)

Script outside the repo (`%TEMP%\wl-reconnect-rehearsal\rehearse.mjs`, playwright-core 1.66.1 driving the installed
Chrome): `out/` served on a loopback port, the worktree's connector on a spare port with a temp `STORYLINE_DATA`, the
link pointed at it with `storyline-link-url`. Two episodes (ep-a published, 1,650 words; ep-b a draft), one STATE row
("Mara", as of ep-a), a valid brief. Tab 1 opens ep-b, tab 2 opens ep-a (run A) or ep-b too (run B). Tab 1 removes
its only STATE row; at once another client PUTs `remove: ["ep-b"]`, so tab 1's next send gets the 409 with its open
episode missing and reconnects. A control build of the parent's `app/assistant-link.js` ran the same script.

| Build | Run | Connector after | Tabs, storage | Result |
|---|---|---|---|---|
| 924072c | A, B | v4 ep-a only, ledger ["Mara"]; v5 ep-a,ep-b, ledger [] | tab 1 rows 0, tab 2 rows 0 live and after reload; storage [] | the removed row stayed removed |
| control (pre-fix link) | A, B | v4 ep-a only, ledger ["Mara"]; v5 ep-a,ep-b, ledger ["Mara"] | tab 1 rows 1, tab 2 rows 1; storage ["Mara"] | the removed row came back |

In every run tab 1 sent ep-b back to the connector (v5). Series map: with the brief, the card sits above the map with
"Edit brief" and the pace line "Behind by 11,207 words (7 episodes) against a steady line to 28 Feb 2027.", the same
text as the dashboard's; with no brief it reads "No contest brief yet." with "Set up brief"; with unreadable JSON in
`storyline-contest` it reads "The saved brief has problems. Open it to fix them." No page errors.

### Review (CONTRIBUTING rule 11)

Reviewed by a model other than the author's session. `ledgerHadOnConnect` mirrors `contestHadOnConnect`: `wentBack:
true` is passed only from the poll that finds an older version or other content under the same version
(`app/assistant-link.js:494`); the 409 with the open episode missing (`:460`) and the read that finds it missing
(`:500`) now keep the record. Without a record an empty ledger never counts as unsent (`ledgerUnsent`), which is why
removing the last row was the case that came back. No defect found; the restore case is recorded under Risks.
