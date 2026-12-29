---
title: "Baseline review as of 14 December 2026 (Claude, Fable 5.2)"
type: handoff
created: 2026-12-14
updated: 2026-12-14
sources:
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/CONTRIBUTING.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/HANDOFF.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/assistant-link.js
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/mcp/restore.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/mcp/storyline-mcp.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/package.json
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/scripts/serve.mjs
verified_at: 365776e
---

> Review by Claude (Fable 5.2); kept for the record, not updated.

I reviewed `main` at `365776e` and changed nothing. The build is in good shape: all 16 test suites pass here (1,077 checks), the site builds, the docs linter is clean, and the last five CI runs on GitHub are green. The connector (the local program that lets Claude edit your story) is carefully defended against other websites and against overwriting a damaged file.

I did not click through the pages in a browser or read every file line by line, so this covers code, tests, docs and GitHub settings, not visual design.

`★ Insight ─────────────────────────────────────`

* The repo's strongest habit is keeping rules in small pure modules (`app/lib/*.mjs`, mcp/restore.mjs) with tests, and keeping React files as thin wiring. That is why 1,077 checks run in seconds with no browser.
* The weak spots are where that habit stops: the browser wiring and anything that only shows up at size.  
  `─────────────────────────────────────────────────`

### What needs to change

1. **Backups stop working on a long series.** The connector keeps 20 full copies of the whole series inside `series.json`, and refuses to read any restore file over 20 MB (mcp/storyline-mcp.mjs:587). I built test series to measure it:
   
   | Series size   | File size | Restore from `series.bak` or daily snapshot               |
   | ------------- | --------- | --------------------------------------------------------- |
   | 100,000 words | 14.7 MB   | works                                                     |
   | 160,000 words | 23.6 MB   | refused: "larger than 20 MB, so not a series or a backup" |
   
   The crossover is around 135,000 words of plain text, lower once plans, reviews and the ledger are added. At 100,000 words each save also rewrites about 15 MB and copies another 15 MB.
   
   * **Quick fix:** raise the limit.
   * **Real fix:** store history as changed episodes only, or as separate files.

2. **`main` is not protected on GitHub.** `CONTRIBUTING.md` says `main` changes only through a pull request with checks, but GitHub reports protection off, so a direct push or a merge with failing checks would go through. Turning on branch protection with "Checks" required is a settings change, no code.

3. **`HANDOFF.md` is out of date, against its own rule.**
   
   * It says CI is "not on `main` until PR [#24](https://github.com/alimam38/writers-lounge/pull/24) merges"; CI is on `main`.
   * It says the contest connector step is "not merged"; PR [#27](https://github.com/alimam38/writers-lounge/pull/27) merged it.
   * Its PR list stops at #21.

4. **One dependency fix is free.** `npm audit` reports 3 issues. The `sharp` one is fixed by `npm audit fix` with no breaking change. The PostCSS one needs Next.js 16 and can wait, as your handoff says.

5. **The repo has no front door.** There is no root `README.md`, and `package.json` still names the project `story-studio-landing`.

### Recommendations

* **Commit a browser test.** app/assistant-link.js (531 lines, the sync loop between editor and connector) has no direct test, and your own notes record a case where unit tests passed while browser wiring was broken. Your notes mention a harness in a scratch folder; a Playwright test (a script that drives a real browser) in the repo would make that a CI gate.
* **Split the episode editor.** `EpisodePage` is one component of about 1,060 lines with 54 pieces of state, and there is no error boundary, so one crash blanks the editor. Add the boundary first, then extract panels gradually.
* **Cut the docs restamping.** 42 of 91 commits are docs-only, and 21 exist only to update a `verified_at` hash by hand. The linter could work out staleness from git history instead.
* **Add a linter.** There is no ESLint or type checking; even a minimal ESLint setup catches unused variables and React hook mistakes.
* **Before the GoDaddy deploy,** scripts/serve.mjs needs compression, long-lived caching for the hashed files, and basic security headers. None of this matters for local use.

### What could add to the build

* The two items your handoff already names as next: the pace card on the series map, and the ledger reconnect flaw fixed for the contest brief in PR [#27](https://github.com/alimam38/writers-lounge/pull/27).
* A series map that handles 30 to 74 episodes, which is where the 100,000-word target lands and is on your "not built" list.
* A backup nudge for hosted visitors, whose only copy is browser storage. I did not check whether one exists.

### Questions that change the priorities

* Is this for you alone on your computer, or for other writers on the hosted site? The hosting items only matter for the second.
* Is one series really meant to pass 100,000 words? If yes, the backup limit is the first fix; if series stay small, it drops down the list.
