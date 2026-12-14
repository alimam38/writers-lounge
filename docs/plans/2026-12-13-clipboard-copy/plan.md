---
title: Clipboard copy (one copy path, a fallback dialog, test:clipboard)
type: decision
created: 2026-12-13
updated: 2026-12-13
status: built
size: Small
branch: feat/clipboard-copy
sources:
  - code: app/clipboard.js
  - code: app/copy-dialog.jsx
  - code: app/lib/clipboard.test.mjs
  - code: app/create/chat/page.jsx
  - code: app/create/episode/page.jsx
  - code: app/verticut.jsx
  - code: app/globals.css
  - code: package.json
verified_at: 5e758b2
---

# Clipboard copy (one copy path, a fallback dialog, test:clipboard)

## Goal

Every Copy button in the studio gave a dead end when the browser refused the clipboard (the old code called
`navigator.clipboard?.writeText(...)` and, when the clipboard was missing, did nothing at all; on a plain HTTP
address such as the local `http://127.0.0.1:3000/` the clipboard can be absent or refused). The goal is one copy path
that tries the clipboard, then the older copy command, and as a last resort shows the exact text in a box that is
already selected, so the writer can always get their words out.

The code is the owner's finished work, carried over from the main working tree by copy (the owner's tree was not
touched). This branch adds the test script, the docs and two house-rule token swaps in the stylesheet.

## What exists

| Piece | What it does |
|---|---|
| `copyText(text)` in `app/clipboard.js` | Tries `navigator.clipboard.writeText`; if that is missing or throws, copies from a temporary off-screen text box with `document.execCommand("copy")`; returns `{status: "copied"}` or `{status: "manual", text}`. Plain JavaScript, no `innerHTML`. |
| `CopyDialog` in `app/copy-dialog.jsx` | Shown only on `manual`. A dialog with the text selected in a read-only box, a "Select all text" button, Escape and the close button to leave. |
| Chat page (`app/create/chat/page.jsx`) | The "Copy reply" button under each reply uses `copyText`; toast "Copied." or the dialog. |
| Episode editor (`app/create/episode/page.jsx`) | One `copy` function for: Copy episode text (menu), Copy idea, Copy outline, Copy reply, and the assistant dialog's copy buttons. It is also passed to the vertical cut as `onCopy`. |
| Vertical cut (`app/verticut.jsx`) | "Copy shot list" calls the editor's `onCopy` when given; used on its own it runs `copyText` itself and shows the same dialog and the same "Copied." notice. |
| `.copy-overlay`, `.copy-dialog`, `.copy-text` in `app/globals.css` | Styling of the dialog. |
| `app/lib/clipboard.test.mjs` | Fourteen checks (see Verification), run by `npm run test:clipboard`. |

## Files

| File | Change |
|---|---|
| `app/clipboard.js`, `app/copy-dialog.jsx` | New (owner's work, unchanged) |
| `app/create/chat/page.jsx`, `app/create/episode/page.jsx`, `app/verticut.jsx` | Modified (owner's work, unchanged) |
| `app/globals.css` | Owner's rules, plus three token swaps: `gap: var(--sp-2xl)`, `max-height: calc(100vh - var(--sp-5xl))`, `font: var(--text-md)/1.55 ...` |
| `app/lib/clipboard.test.mjs` | New. The owner's four `node:test` cases rewritten into the house `PASS`/`FAIL` format with a final `N passed, M failed` line and a non-zero exit on failure; same browser doubles, same four scenarios, eight checks |
| `package.json` | `test:clipboard` (with `--disable-warning=MODULE_TYPELESS_PACKAGE_JSON`, as `test:store`, because `app/clipboard.js` is an ES module in a package with no `"type"`) |
| `HANDOFF.md`, `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`, `docs/operations/running.md`, `.github/pull_request_template.md`, `docs/log.md` | Suite count fourteen to fifteen, the new script, and where the copy buttons appear |

## Risks and known limits

- The last resort is a manual copy: where the browser refuses both routes the writer presses Ctrl+C (or Cmd+C) on a
  selected box. Nothing is sent anywhere.
- The vertical cut has two paths (the editor's `onCopy`, and its own fallback for standalone use). Only the editor
  uses it today; the standalone branch is covered by reading, not by a test (no component tests exist in the repo).
- The tests use doubles for `navigator` and `document`; they check the decisions, not a real browser's permission
  prompt. A browser rehearsal of the dialog is not recorded here (not verified).
- Literal values left in the new CSS for review: `680px` (dialog width), `220px` (box height), `14px` (box padding),
  `1px` and `2px` (border and focus outline), `1.55` (line height), `z-index: 100`. The stylesheet has no tokens for
  these; the existing `.toast` rule also uses literals.
- The old `copyPrompt` in the episode editor (the request prompt, `app/create/episode/page.jsx:179` to `205`) keeps its
  own clipboard check and "Select and copy" label; it was not part of the owner's change.

## Verification

Run on this branch, 2026-12-13, Node v24.22.1.

| Check | Result |
|---|---|
| `npm run test:clipboard` | 14 passed, 0 failed (8 before the review fixes) |
| A deliberate wrong expectation in a throwaway copy of the test | 7 passed, 1 failed, exit code 1 |
| Every other `test:*` script | unchanged counts, 0 failed (quoted in the PR) |
| `npm run build` | exit 0 |
| House rules on the added lines | no em dashes, no `innerHTML`, no hex colours added |

## Review

A review of the branch found six problems; they are fixed in one commit ("Clipboard copy: Escape stays in the dialog, focus returns, textarea always removed, toast above the vertical cut").

| Finding | Fix |
|---|---|
| Escape in the copy dialog also closed the vertical cut and the assistant dialog underneath (all listen on `window`; the copy dialog's listener ran in the bubble phase and did not stop the event) | `app/copy-dialog.jsx` listens on `window` in the capture phase and stops Escape (`preventDefault`, `stopPropagation`); ArrowLeft and ArrowRight pressed inside the dialog are stopped too, so they no longer step the vertical cut's shots. `verticut.jsx` and `assistant.jsx` are unchanged. |
| Focus was lost after copying | `copyText` remembers `document.activeElement` before it focuses the off-screen box and puts focus back in a `finally`; the dialog remembers the element focused when it opened and focuses it again on close (Escape, Close button or any other unmount) if it is still in the page. |
| The off-screen box could linger if a step threw | `area.remove()` is in a `finally`; the `execCommand` catch stays, and `appendChild`, `focus` and `select` are now inside the same `try`, so a throw there also ends in the manual dialog. |
| Test gaps | `app/lib/clipboard.test.mjs` now counts `remove()` calls (the old no-op stub hid the gap), covers a rejected `writeText` followed by a working `execCommand`, and checks focus return with a fake `document.activeElement`. 8 checks became 14. |
| The vertical cut's own path said "Copy your shot list" and "Shot list copied." while the shared path says "Copy your text" and "Copied." | Both places use the shared wording. |
| "Copied." was hidden under the vertical cut (`.toast` z-index 60 under 65) | `.toast` is z-index 110, above the copy dialog's 100. |

Known limits left:

- There is no focus trap: Tab can leave the dialog for the page behind it.
- "Copy prompt" in the episode editor and the Sherpa export keep their own visible fallback; they do not use `copyText`.
- The tests still use doubles; the Escape and focus behaviour was re-checked in a real browser (headless Chrome, no clipboard, `127.0.0.1`), recorded in the commit report, not in a repeatable script in the repo.
