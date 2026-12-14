---
title: Ledger reconnect record and the series map pace card
type: decision
created: 2026-12-14
updated: 2026-12-14
status: built
size: Small
branch: feat/ledger-reconnect-map-pace
sources:
  - code: app/lib/packet.mjs
  - code: app/lib/packet.test.mjs
  - code: app/assistant-link.js
  - code: app/create/map/page.jsx
  - code: app/seriesmap.css
  - code: app/lib/seriesmap.mjs
  - code: app/lib/brief-card.mjs
  - code: app/lib/packet.test.mjs
verified_at: 365776e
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
| `app/lib/packet.test.mjs` | Three reconnect checks (52 to 55) |
| `app/create/map/page.jsx` | Reads the saved brief, builds the same card as the dashboard, renders it above the map |
| `app/seriesmap.css` | `.smap-contest` spacing and the small-screen button alignment, from tokens |
| `app/lib/seriesmap.mjs` | A comment pointing at the shared card rule |

## Risks and known limits

- The card is built on mount, like the dashboard's. Another tab saving the brief while the map is open does not
  refresh it until the page is opened again (the map's storage subscription covers the episodes document only).
- The map page has no component test; the card's rules, including the invalid-brief and no-published-words states,
  are covered by `test:briefcard`, and the page compiles in `npm run build`. No browser rehearsal is recorded here.
- The two linked tabs still share one `storyline-link-sync` record (the Phase 2 known limit), now including the
  ledger record this change preserves.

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

Not committed at the time the gates were run: the owner asked for the work to move forward, not for a commit or a
merge. The changes are on branch `feat/ledger-reconnect-map-pace`, with `investigation.cany/` (Craft Anything's own
records) left out.
