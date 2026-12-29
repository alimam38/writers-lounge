---
title: "Plan: hygiene and gates (review handoffs, lint:js, server headers, browser harness)"
type: plan
created: 2026-12-29
updated: 2026-12-29
sources:
  - code: package.json
  - code: eslint.config.mjs
  - code: scripts/serve-core.mjs
  - code: scripts/serve.mjs
  - code: scripts/harness.mjs
  - code: scripts/harness.smoke.mjs
  - code: .github/workflows/checks.yml
  - code: next.config.mjs
verified_at: f492f9b
---

# Plan: hygiene and gates

Branch `chore/hygiene-and-gates`, from `main` (rebased onto 3b4dde7). Written with the work, from the task the
orchestrator set; it records what was decided and why, for the reviewer.

## Goal

Act on the hygiene items the December review handoffs agree on: file those handoffs, correct stale "not merged" lines,
give the repository a front door, and turn the house rules that were only written down into gates (a code lint, a
blocking docs-lint, a browser rehearsal anyone can rerun, and server headers with tests).

## Decisions

| Choice | Why |
|---|---|
| Handoff pages get `type: handoff`, the reviewed commit as `verified_at`, and GitHub permalinks (`ext:`) to the files they cite, not `code:` sources | They are frozen records ("kept for the record, not updated"). With `code:` sources every later commit would mark them stale, and `/docs-sync` would ask for updates nobody may make |
| The Gemini page's own `code:` list moves to `reviewed_files` | Same reason; its commit (924072c) was local when written, so no permalink |
| The 12.16 "gemini-review" file is not copied | Byte-for-byte the same as the Astra 6.3 page |
| ESLint 10 with two rules, `ignoreRestSiblings`, a stub for `react-hooks/exhaustive-deps` | The task asked for `no-undef` and `no-unused-vars` only. ESLint 10 tracks JSX references, so no React plugin; the stub keeps the editor's existing disable comments valid |
| `next.config.mjs` `eslint.ignoreDuringBuilds` | With ESLint installed, `next build` linted part of the tree again and warned about the Next plugin |
| `npm audit fix` not run | Its dry run also moves `next` 15.5.29 to 15.5.31; the task allowed it only for sharp alone |
| Server rules in a pure `scripts/serve-core.mjs`; `serve.mjs` exports `studioHandler` behind an `isMain` check | Testable headers and redirect, and the harness serves `out/` with the production handler |
| `Referrer-Policy: strict-origin-when-cross-origin` | Stricter values can send `Origin: null` on some cross-origin requests; the connector checks Origin |
| The harness spawns the connector with a temporary `STORYLINE_DATA` and a spare port | Never the writer's `~/.storyline` or port 4723 (CONTRIBUTING.md, "PR #14 lessons") |
| No browser: SKIP and exit 0 locally, FAIL under `CI` | The task's rule for local runs, without letting CI pass on a skip |
| CI builds before the test loop and installs Chromium with `npx playwright-core install` | `test:harness` serves `out/`; playwright-core's own CLI matches its browser build |

## Files

`package.json`, `package-lock.json`, `eslint.config.mjs`, `next.config.mjs`, five dead-code fixes (`app/lib/backup.test.mjs`,
`app/lib/schedule.mjs`, `app/page.jsx`, `app/ui.jsx`, `mcp/storyline-mcp.mjs`), `scripts/serve-core.mjs`,
`scripts/serve-core.test.mjs`, `scripts/serve.mjs`, `scripts/harness.mjs`, `scripts/harness.smoke.mjs`,
`.github/workflows/checks.yml`, `.github/pull_request_template.md`; docs: `README.md`, `HANDOFF.md`, `CONTRIBUTING.md`,
`docs/index.md`, `docs/log.md`, `docs/operations/running.md`, `docs/engineering-brief-2026-12-07.md`,
`docs/concepts/contest-brief.md` (three `schedule.mjs` line numbers moved by one), the handoff pages and the owner's
plan `docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md`.

## Known risks

- `engines` `>=22.7` while ESLint 10 wants 22.13 or newer on the 22 line: `lint:js` fails on Node 22.7 to 22.12. CI
  uses the newest 22.x. Raising `engines` to `>=22.13` would make the two agree (owner's call).
- npm only warns when the host's Node is older than `engines`; which Node versions GoDaddy offers is not verified.
- The handoff pages keep the owner's text unchanged, so two of them still contain em dashes (CI checks only `app/`,
  `mcp/` and `scripts/`).
- `eslint.config.mjs` gives every file the browser and the node globals together, so `no-undef` cannot tell a browser-only
  name used in `mcp/` (or a node-only name in `app/`) from a defined one. Known limit from the independent review,
  left as it is: splitting the globals per folder is more config than two rules are worth.
- Branch size: well over the 500-line guide (CONTRIBUTING.md rule 2), mostly the copied handoff pages and the
  lockfile; the code change itself is a few hundred lines in six commits.

## Verification

Every `test:*` script, `npm run lint:js`, `npm run build`, docs-lint and an em dash count, quoted in `docs/log.md`
(29 December). The redirect fix and the header rules were mutation-checked (the old Location rule fails 13 of the 58 checks, the old request parse 4).
The harness's no-browser path was run both ways (SKIP and exit 0 locally, FAIL and exit 1 with `CI` set).
