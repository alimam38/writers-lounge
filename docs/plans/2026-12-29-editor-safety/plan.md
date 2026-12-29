---
title: Editor safety (publish checks its save, guarded leaving, Unicode Fix, Replace storyboard)
type: decision
created: 2026-12-29
updated: 2026-12-29
status: built
size: Small
branch: fix/editor-safety
sources:
  - code: app/create/episode/page.jsx
  - code: app/lib/gate.mjs
  - code: app/lib/gate.test.mjs
  - code: app/create/dashboard/page.jsx
  - code: app/dashboard.css
  - code: app/lib/series-doc.mjs
verified_at: 190b0ae
---

# Editor safety (publish checks its save, guarded leaving, Unicode Fix, Replace storyboard)

## Goal

Four places where the editor or the dashboard could tell the writer something that was not true, or let text go
without a word. Each is a fix to an existing path; no storage key, schema or connector change.

1. **Publish ignored its own save.** `doPublish` set the Published badge and opened the voice step before it knew
   whether the browser had kept the status (`setEpStatus(s); saveField("status", s); setVoiceStep("intro")`). With
   storage refused, the page said Published while the stored episode stayed a draft (rehearsal, control run, A).
2. **Only New episode was guarded.** Back, Previous, Next and the episode menu were plain links. With unsaved text
   and a refused write (or a draft streaming in), they left the page and the text was lost; the `pagehide` flush
   tries one more save, but a refused one fails silently (rehearsal, control run, B).
3. **Fix could not find spans with punctuation or accents.** `wordRe` wrapped the span in `\b`, which knows only
   A to Z. A span that starts or ends with a curly quote, a period (`Mr.`) or an accented letter (`café`) never
   matched, so the editor said "isn't in the draft" for a span that was there (control run, C); and "caf" matched
   inside "café". Separately, the counted review's Fix (the co-writer's review not shown) did no presence check at
   all: a span edited away since the count ran was "fixed" with nothing changed, clearing a blocker for nothing.
4. **"New series" did not start a new series.** The studio keeps one series per browser; the dashboard's "New series"
   only leads to a new storyboard (the chat keeps the old one as the previous storyboard), and the episodes, the
   story bible, the STATE ledger and the contest brief stay.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | The publish decision is a pure rule, `publishOutcome({ saved, before, next })` in `app/lib/gate.mjs`. Only `saved === true` shows the new status and the voice step; anything else keeps the status as it was and returns `refused`, and the page shows "Not published. " plus the existing storage-refused sentence (the NOT SAVED badge's title, now one constant `REFUSED_SAVE`). | The rule is tested on its own (`test:gate`); it fails closed. It lives with the other publish-gate rules rather than a new `publish.mjs`, so no new script or suite count is needed. |
| 2 | Back, Previous, Next and the episode menu items call `leaveTo(href)`: the New episode guard (`beforeLeave`, `app/lib/series-doc.mjs`, already tested in `test:series`), lifted into `saveBeforeLeaving()`, then `window.location.assign(href)`. They stay `<a href>` links. | A link keeps Enter from the keyboard and shows the address. A click that opens a new tab or window (Ctrl, Cmd, Shift, Alt, or not the main button) is left to the browser: this page stays open, so nothing is lost. The guard closes the episode menu either way. |
| 3 | `wordRe` puts a Unicode boundary (`(?<![\p{L}\p{M}\p{N}_])`, `(?![\p{L}\p{M}\p{N}_])`) only at an edge where the span's own character is a letter, mark, digit or underscore; an edge that is punctuation needs nothing. The u flag is always added. | This is what `\b` meant, made Unicode-aware: punctuation cannot be the middle of a word, so a curly quote or a period at the edge must not require a word break beside it. Marks count as letters, so "cafe" does not match the decomposed "café". Digits and underscores stay word characters, as with `\b`. |
| 4 | `applyFix(text, wrong, right, all)` in `app/lib/gate.mjs` does the replace and the presence check for every item; `fixItem` refuses with "isn't in the draft" whenever it returns `ok: false`, the counted review included. The right text goes in through a function replacer. | The key decision "fixItem refuses to mark fixed if span absent from draft" now holds for the counted review too. A string replacer read `$&` and `$$` in the right text as patterns. |
| 5 | Notices quote a span only when it does not already carry its own quotes (`quoted` in the page). | "Changed ““Hello”” to ““Hi””." read badly (first rehearsal run). |
| 6 | Owner decision E3: the dashboard action is "Replace storyboard", with one line under it: "Starts a new storyboard. Your episodes, story bible, STATE ledger and contest brief stay." No series library. | The owner's call. The note says exactly what the chat page keeps (checked in `app/create/chat/page.jsx`: it writes only the storyboard, the previous storyboard, the recent chats list and the tip flag). The editor reads a stored bible before it seeds one from the storyboard's cast (`loadBible() || bibleFromAnswers(...)`), so the bible stays too. |
| 7 | The action and its note show only when there is a storyboard (the same condition as the series card). With none, the empty card's "Start your first series" is the way in. | "Replace storyboard" with nothing to replace would be untrue. Flagged for the owner below. |

## Files

- `app/lib/gate.mjs`: `wordRe` (Unicode boundaries), `applyFix`, `publishOutcome`.
- `app/lib/gate.test.mjs`: 24 new checks (64 to 88): curly quotes, accents (precomposed and combining), `Mr.`,
  mid-word, plane-1 letters, regex characters under the u flag, `applyFix` (first place, every place, absent,
  mid-word only, `$&`, bad input, the real name slip), `publishOutcome` (kept, refused, fails closed, republish).
- `app/create/episode/page.jsx`: `doPublish` follows `publishOutcome`; `REFUSED_SAVE`; `saveBeforeLeaving` and
  `leaveTo` on the four kinds of link; `fixItem` uses `applyFix` for every item; `quoted`.
- `app/create/dashboard/page.jsx`, `app/dashboard.css`: the renamed action, its note (`.dash-note`, `:root` tokens).
- Docs: `HANDOFF.md`, `docs/log.md`, [[co-writer-governance]], `docs/operations/running.md`, `mcp/README.md`; this
  plan and `rehearsal.md`.

## Known risks and limits

- **The name check's own tokenizer is still ASCII** (`continuityItems`, `app/lib/continuity.mjs`, `\b[A-Z][a-z]{3,}\b`).
  It can still raise a slip for "Marra" out of "Marraé"; the Fix on it now says "isn't in the draft" (the span is
  not there as a word) instead of changing "Marraé" to "Marinaé". Making the name check Unicode-aware is a separate
  change to what the gate flags (the `docs/CLAUDE.md` table row for the publish gate).
- **Unicode normalisation is not done.** A span in precomposed form (`café`, U+00E9) does not match a draft in
  decomposed form (`cafe` + U+0301), or the reverse. Normalising would shift the positions the replace works on;
  left out.
- **Clear episode** (the More menu) still sets Draft on screen before its save; a refused save there shows Draft
  while the stored status stays Published. Same pattern as fix 1, not in this scope.
- **Other ways off the page are not guarded**: the browser's own Back button, closing the tab, and links in other
  panels. Those go through the existing `pagehide` flush only. A `beforeunload` prompt is a separate decision.
- **The `/create/` page header still reads "New series"**, and the chat's confirm says "Start a new series from this
  idea? It replaces your storyboard..." Both are reached from "Replace storyboard". Left for the owner (E3 named the
  dashboard action).
- Lookbehind needs Safari 16.4 or newer (other current browsers have it). Not tested on Safari.

## Verification

- `npm run test:gate`: 88 passed, 0 failed. Mutation: the old `\b` boundaries back fail 13 checks; a publish rule that
  ignores the refusal fails 3; a string replacer fails 1.
- Every `test:*` script, the build, docs-lint and the em dash check: quoted in the log entry and the PR.
- Browser rehearsal (CONTRIBUTING rule 10) against this branch's build and a control build of `main` at dc7afec:
  `rehearsal.md`.

## Open for the owner

1. Decision 7: hide "Replace storyboard" when there is no storyboard (built), or show it always.
2. The `/create/` page title and the chat's "Start a new series" confirm (Known limits).
3. Clear episode's save check, and whether the browser Back button or tab close should prompt.
