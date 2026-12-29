---
title: "How the development and engineering teams work together"
type: operation
created: 2026-12-07
updated: 2026-12-29
sources:
  - code: package.json
  - code: .github/workflows/checks.yml
  - code: .github/pull_request_template.md
  - code: .gitignore
  - code: .claude/scripts/docs-lint.py
  - code: eslint.config.mjs
  - code: scripts/harness.mjs
  - code: mcp/storyline-mcp.mjs
  - code: app/assistant-link.js
  - ext: https://github.com/alimam38/writers-lounge/pull/11
  - ext: https://github.com/alimam38/writers-lounge/pull/12
  - ext: https://github.com/alimam38/writers-lounge/pull/14
verified_at: 6516812
---

# How the development and engineering teams work together

Rules for everyone who changes this repository: people and AI assistants (Claude, Grok, Gemini or another). Each
rule has a one-line reason. The owner is Aliman Neal. State of the repo: `docs/engineering-brief-2026-12-07.md`;
latest handoff: `docs/handoffs/2026-12-07-update-handoff.md`; running state: `HANDOFF.md`.

## Where work lives

1. **The Git repository on GitHub (https://github.com/alimam38/writers-lounge) is the only system of record.**
   Nothing that matters lives only in Dropbox, a chat or a local folder.
   Reason: other copies of this project exist (`HANDOFF.md`, "Where things live"), and PR #10 had to carry two
   home-page tweaks back from the Dropbox copy.
2. **One branch per change, made from `main`, kept small: under about 500 changed lines.**
   Reason: PR #12 was 2,239 insertions and 443 deletions in one commit, which made review slow and rebases painful.
3. **Anything beyond a fix starts with a plan file** at `docs/plans/<date>-<slug>/plan.md` (goal, decisions,
   files, known risks, verification), as in `docs/plans/2026-12-07-multi-episode-phase2/plan.md`.
   Reason: the plan is where reviewers check intent against the diff.
4. **Parallel work uses `git worktree`, never the owner's main working tree.**
   Reason: the owner keeps uncommitted work in the main tree; a checkout or stash there can lose it.

## What every pull request carries

5. **A Checks section with fresh gate output, quoted, not summarised:** `npm run lint:js`, the build, every `test:*`
   script in package.json (today nineteen, `test:harness` and `test:history` among them) and docs-lint, on Node 22.13 or newer
   (`package.json` `engines`; `lint:js` wants 22.13 or newer on the 22 line). Build before the tests: `test:harness`
   serves `out/`.

   ```bash
   npm run lint:js
   npm run build
   for s in $(node -e "console.log(Object.keys(require('./package.json').scripts).filter(k=>k.startsWith('test:')).join(' '))"); do npm run "$s" || break; done
   PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .
   ```

   Reason: CI (`.github/workflows/checks.yml`, workflow "Checks") runs `lint:js`, the build, every `test:*` script and
   docs-lint on every PR, and every one of them blocks, but the PR is still the proof you ran them. A `SKIP` from
   `test:harness` (no browser on your computer) is not a pass; say so in the PR. Fill in
   `.github/pull_request_template.md` and quote your own output.
6. **Docs updated in the same PR**, following the wiki contract in `docs/CLAUDE.md` (frontmatter, `[[links]]`,
   the "When you change code" table). docs-lint must report no new problems.
   Reason: docs written later are docs never written; four pages are already stale.
7. **One entry in `docs/log.md`.** Reason: the log is how the next person finds what changed and why.
8. **A `HANDOFF.md` update whenever behaviour changes.**
   Reason: `HANDOFF.md` is the running state; at 50dfd6c it still described PR #12 as unmerged.
9. **No em dashes, no `innerHTML`, CSS tokens only, plain JavaScript, and every test behind an npm script.**
   Reason: these are the house rules in `AGENTS.md`, and a test no script runs is a test no one runs.

## The data-loss surface

The connector (`mcp/`), the editor link (`app/assistant-link.js`, `app/lib/link-merge.mjs`), restore and backups
are where a writer's words can be lost.

10. **A change there needs a live rehearsal and a browser rehearsal, with outputs saved and linked from the PR.**
    Reason: at the PR #12 review rerun, unit tests passed while the browser wiring of review fixes 1, 3 and 4 was
    still untested (plan, "Verification").
11. **And an independent review by someone, or some model, other than the author, before merge.**
    Reason: the PR #12 review led to review fixes 1 to 3 and found the stray-word loss from older connectors (plan,
    choices table).
12. **Decision record 0001 (`docs/decisions/0001-rule-of-truth-for-series-data.md`) and the recovery runbook
    (`docs/operations/recovery.md`) are contracts.** A schema change needs a migration that writes a pre-change
    copy first, and a test for it.
    Reason: the writer's recovery steps depend on those files existing exactly as documented.
13. **A decision that is hard to reverse gets a record in `docs/decisions/`.**
    Reason: the next team needs to know why, not only what.

## Secrets

14. **Secrets never enter the repo.** `.env`, and API keys for Grok, Gemini, Poe or any model, stay in the user's
    environment variables; `.gitignore` already excludes `.env`, `.env.*`, `*.pem` and `*.key`. Name a variable
    (for example `POE_API_KEY`), never its value.
    Reason: the repo is shared with several tools and people, and a committed key is public for good.
15. **The browser studio makes no model calls.** The two model-access paths in the repo are the local connector (the
    co-writer's own client talks to its model) and the eval capture command line (`app/lib/eval/capture.mjs`), which
    reads `POE_API_KEY` from the environment; keys stay in user environment variables and never in the repo.
    Reason: a static site cannot keep a key secret (`HANDOFF.md`, "Deliberately out").

## Rules for AI assistants

16. **Read `AGENTS.md` first** (Claude also reads `CLAUDE.md`), then `HANDOFF.md` and `docs/index.md`.
    Reason: they hold the scripts, keys and rules that are easy to get wrong.
17. **Name the files you read** in your summary and your PR. Reason: a reviewer can then check what you missed.
18. **Quote test output; do not summarise it.** Reason: "all green" hides a skipped or missing suite.
19. **Never invent a count, a file, a command or a source.** Write "not verified" instead.
    Reason: a wrong figure in a handoff spreads to every team that reads it.

## Roles

- **Development team** (people and assistants): proposes and builds on branches, writes the plan, runs the gates,
  opens the PR. Reason: builders know the change best.
- **Engineering team**: reviews, reruns the gates, merges and keeps `main` releasable.
  Reason: the person who merges answers for `main`.
- **The owner, Aliman Neal**: decides the open items listed in `HANDOFF.md` ("Open items and risks").
  Reason: product and data-policy calls are the owner's.

## Cadence

- **Merge in dependency order, and rebase on `main` before merge.** Reason: PR #12 had to be rebased onto PR #11.
- **One PR in flight per surface** (connector, studio, docs). Reason: PRs 11 and 12 both edited
  `docs/operations/running.md` and `mcp/README.md` (PR #11, "Merge note").
- **Merge with a merge commit, after checks and review; pushing deploys nothing** (`HANDOFF.md`, "GitHub flow").
  Reason: the history then shows each PR as one unit.
