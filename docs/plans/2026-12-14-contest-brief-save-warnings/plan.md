---
title: Contest brief save warnings
type: decision
created: 2026-12-14
updated: 2026-12-29
status: built
size: Small
branch: feat/save-warnings-and-publish-progress
sources:
  - code: app/create/contest/page.jsx
  - code: app/lib/brief-card.mjs
  - code: app/lib/brief-card.test.mjs
  - code: app/contest.css
verified_at: 547358b
---

# Contest brief save warnings

## Status, corrected 2026-12-29

The first version of this plan (2026-12-14, uncommitted on `feat/ledger-reconnect-map-pace`) said "built". Only the
pure rule was: `briefWarnings` and its 14 checks were in `app/lib/brief-card.mjs`, but `/create/contest/` imported
`briefWarnings` and `localDate` and never called them, and `app/contest.css` had no warning panel. The page wiring was
done on 2026-12-29 on `feat/save-warnings-and-publish-progress` (owner decision E1, "finish, do not park"), with a
browser rehearsal; status "built" is true from that commit on.

## Goal

Warn the writer when a valid Contest Brief contains data that could cause problems, without confusing that advice
with the validation that prevents an incomplete or contradictory brief being saved. The roadmap's warnings are
advisory (`contest-to-100k-plan.md`, section 5: the pace display exists so the writer can decline a contest).

## Decisions

1. **Validation and advice stay separate.** `validateBrief` continues to block malformed data. `briefWarnings` is
   called only after validation succeeds and the write lands, and its advice never prevents a valid brief being saved.
2. **Warn on five useful cases.** Passed entry or word deadlines; contest rules last read over 30 days ago; a chosen
   rubric with no checklist items; and a pace above two episodes a day. The two-episode roadmap example is not a
   defect. Advice appears below the form; Clear and the next Save remove it.
3. **Use one pure function.** `briefWarnings(brief, today)` lives beside the other form text in `brief-card.mjs` and
   uses `planSchedule`. The page supplies the local day (`localDate(new Date())`) when Save is pressed. Before opening,
   the pace starts on the opening day; a closed contest gives no impossible pace advice.
4. **The write's result decides the message.** A browser storage refusal is still "Not saved" and shows no warnings.
   A save with advice says "Saved with warnings. The dashboard card now shows this brief." and lists it in a panel
   (`.cb-warnings`) in the existing purple token. Nothing is sent anywhere by the page; the link sends the brief as
   before.

## Changed files

- `app/lib/brief-card.mjs`: `briefWarnings` and its shared pace message.
- `app/create/contest/page.jsx`: `onSave` calls it after a successful write; the note and the panel; Clear empties it.
- `app/contest.css`: `.cb-warnings` beside the existing `.cb-problems` panel.
- `app/lib/brief-card.test.mjs`: 14 checks (60 to 74), including deadline boundaries and the two-episode case.
- `docs/concepts/contest-brief.md`, `docs/operations/running.md`, `HANDOFF.md`, `docs/log.md`: the rule and counts.

## Verification

| Check | Result |
|---|---|
| `npm run test:briefcard` | 81 passed, 0 failed on 2026-12-29 (the 14 warning checks plus 7 for publish progress) |
| `npm run test:contest`, `npm run test:schedule` | 68 and 58 passed |
| Browser rehearsal | `docs/plans/2026-12-29-publish-progress/rehearsal.md`, step 1: a brief read on 1 Oct 2026 saved on 29 Dec 2026 shows "Saved with warnings" and the stale-page advice, and `storyline-contest` holds it |
| Build, docs-lint, all suites | quoted in `docs/log.md` (2026-12-29) and the PR |
