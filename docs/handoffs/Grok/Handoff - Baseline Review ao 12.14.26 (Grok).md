---
title: "Baseline review as of 14 December 2026 (Grok)"
type: handoff
created: 2026-12-14
updated: 2026-12-14
sources:
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/HANDOFF.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/eval/style-gate.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/gate.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/mcp/storyline-mcp.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/package.json
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/scripts/serve.mjs
verified_at: 365776e
---

> Review by Grok; kept for the record, not updated.

##### GitHub `main` is in good shape. This checkout is ahead of it, and the newest edits on this machine are only half finished.

## Where the repo stands

[writers-lounge](https://github.com/alimam38/writers-lounge) is private. Published `main` is `365776e`, the merge of pull request #27 this morning. There are no open pull requests. Twenty-seven pull requests have landed since 12 November.

The product is **Storyline**, a studio for serialized audio fiction. It is a static Next.js 15 site: the writer's work stays in the browser, and a local connector (`mcp/storyline-mcp.mjs` on `127.0.0.1:4723`) is the only path to a model. No API keys live in the pages. Backups, a typed `RESTORE`, and decision records 0001–0005 cover the data-loss surface. CI runs every `test:*` script, the build, an advisory docs lint, and an em-dash check on each pull request. The project's own record for `main` is sixteen suites and about 1,078 checks. I did not re-run that gate for this review.

What is already built, in contest-pipeline order:

| Piece                                                                              | On GitHub                  |
| ---------------------------------------------------------------------------------- | -------------------------- |
| Contest brief, validator, 100K scheduler                                           | Yes (#16, #21)             |
| Brief card and `/create/contest/`                                                  | Yes (#21)                  |
| Brief over the connector, `get_contest_brief` with prizes stripped, premise prompt | Yes (#27)                  |
| STATE ledger, row caps, ledger as a named restore part                             | Yes (#14, #20, #26)        |
| Clipboard fallback, CI, pull request template                                      | Yes (#24, #25)             |
| Pace on the series map, ledger kept across a missing-episode reconnect             | On this machine only       |
| Save-time brief warnings, publish progress over the link                           | Started here, not finished |

## This machine is not GitHub

The checkout is on `feat/ledger-reconnect-map-pace`, one commit ahead of `main` and not pushed: `924072c`, "Keep ledger changes on reconnect and show contest pace on map." That commit is the right fix for a real bug still on GitHub. On `main`, a reconnect because the open episode is missing clears the ledger record (`if (s.version === 0 || pre) synced.current.ledgerJ = undefined`). A row this browser removed can come back. The local commit keeps that record unless the connector file is blank or went backward, the same rule the contest brief already uses, and it draws the existing pace card above the series map.

On top of that commit, nine files are still dirty. Two features are started and neither is wired through:

- `briefWarnings` is implemented and tested, and the contest page imports it. Nothing in the page calls it, so a save still shows no warning for a passed join date, a stale rules page, an empty rubric, or a pace over about two episodes a day.
- The connector accepts a `publishProgress` field and calls `cleanPublishProgress`. That function is not defined anywhere. `publishProgress()` itself is never called, so the studio never sends the counts. A link write that includes the field would throw. `get_contest_brief` on `main` still plans from zero published words.

`HANDOFF.md` in this tree already describes some of that as done. Treat the handoff as ahead of the code until those two paths actually run.

Leave the untracked agent files out of any commit: `.no-amnesia/`, `investigation.cany/`, `craft.json`, `capture/`, `checks/`, and the lock files.

## Changes to make

1. **Ship `924072c` on its own.** It is the ledger reconnect fix and the map pace card, with tests in `packet.test.mjs`. Keep the dirty publish-progress and warning edits out of that pull request.

2. **Finish or remove the dirty contest work before it is committed.** Either show `briefWarnings` on the contest form at save time, or drop the unused import. For publish progress, define a cleaner, send only the aggregate (`publishedWords`, `publishedEpisodes`, `startedOn`) from the browser, and have `get_contest_brief` schedule from those numbers. Status stays with the writer. No connector tool should publish an episode.

3. **Save before leaving an episode.** "New episode" runs `beforeLeave`. Previous, Next, the episode menu, and Back to chat are plain links. Text saves on a 900 ms debounce. If storage is full (`NOT SAVED`) or a draft is still streaming, those links can drop the latest text. Route them through the same guard.

4. **Make Fix work on more than plain ASCII words.** `wordRe` in `app/lib/gate.mjs` always wraps the span in `\b`. That is right for a name slip like "Marra". It misses a co-writer correction that starts or ends with punctuation, a curly quote, or an accented character, and the editor then says the span is not in the draft. Add the boundary only when the edge character is a word character.

5. **Restate the engineering brief against `365776e`.** Its 13 December section still talks about CI and the contest connector as if they were not on `main`. The handoff on GitHub is the closer picture. After the next merge, re-verify pages that cite `package.json` or the connector.

These can wait, and they are already written down: two linked tabs still share one sync record, so the last tab can overwrite Notes; a failed pre-migration copy makes the migrated episode id unstable and the link reconnects every second; GoDaddy deploy is still waiting on Connect GitHub and Publish Now; `npm audit` still reports the three build-time issues in the handoff (sharp is the safe fix, PostCSS wants a Next 16 upgrade).

## Recommendations

**Split the scale problem before a real 100K series.** About 61 episodes at 1,650 words is the contest case. The connector reads and parses `series.json` on every one-second poll, and each of the 20 history entries stores full episode text. Cache the parsed file on size and modification time so an unchanged poll only stats the file. Store history as changed episodes, or as files under `~/.storyline/history/`, once that cache is in. That format change needs a decision record and a migration that keeps a pre-change copy.

**Make docs-lint a required check.** It already exits clean. `continue-on-error` on that step is the remaining reason a broken wiki link can merge.

**Fix the style gate before wiring it into publish.** `app/lib/eval/style-gate.mjs` is committed and tested with a fake runner, and nothing calls it. The real runner asks for `python3` and paths relative to the current directory, and `styles/gold/` has no gold passages in git, so a live run skips and reports a word count of zero. On this PC that is a Windows failure waiting to happen.

**Drop the 1.8 second "getting ready" wait when the series is already in the browser.** It runs on every episode page load, including Previous and Next. At sixty episodes that wait is the whole navigation feel.

**Harden the public server before GoDaddy.** In `scripts/serve.mjs`, a request for `//create` redirects to `//create/`, which browsers treat as another host. Collapse extra leading slashes. Hashed `/_next/static` files are sent with `Cache-Control: no-cache`, so a hosted studio re-downloads its own bundles on every visit.

**Put a browser rehearsal in `scripts/`.** The publish gate is strong in Node. The episode editor, the link, and the contest form are still rehearsed by hand, and that harness lives outside the repo.

## What would add to this build

The studio's own contest plan is the right backlog. Steps 1 and 2 are on `main`. The additions that use code already in the repo:

1. **Real pace on the connector.** Once publish progress is a small browser-owned aggregate, `get_contest_brief` can stop saying the series is at a standing start. The dashboard card already counts published words from episode status.

2. **Milestones on the series map.** `schedule.mjs` already places the hook, episode 2, the Hour 1 rubric, the 25,000-word review, Hour 5, Gold at 50,000, and the 100,000-word target. Draw those on the map, and collapse arcs so sixty episodes stay readable. The pace card in the local commit is the header. The markers are the rest of roadmap step 4.

3. **Warnings when an episode is written, separate from the brief form.** Length band, scene order, and a closing cliffhanger line, at save time in `write_episode`. The brief's own date and pace warnings are the smaller form-level piece already sitting in `briefWarnings`.

4. **A rubric check before publish.** The brief already stores checklist layout and items. Extend `gate.mjs` to flag a missing Episode 1 hook inside 130 words, a missing required element, and a present forbidden element. Keep any second-model read local and optional.

5. **A connector reorder tool.** Order still comes only from the studio. A `reorder_episodes` action lets the co-writer move episodes without a second writer of truth. This touches the data-loss surface, so it wants the same dry-run habit as restore.

6. **Cliffhanger rotation.** The house rules already name four types (revelation, reversal, deadline, intrusion). A tag per episode lets the review warn when two in a row use the same type.

7. **A table read with the browser voice.** `voice.jsx` already picks a persona. `speechSynthesis` can read the open scene and mark sentences that run long, with no API key and no server.

8. **A diff for the version-history button.** The editor already keeps snapshots. A paragraph diff against the last pre-assistant copy shows what `write_episode` or `replace_passage` changed.

9. **A second series slot.** The connector file is one `series.json`. A second contest currently means overwriting or hand-moving that file. Named slots under `~/.storyline/series/`, with a switcher on the dashboard, match the "one contest per series" rule.

10. **An export the prose linter can see.** Vale runs on `episodes/` and `drafts/`, and those folders are empty, so `lint:prose` has never seen a real episode. A manuscript export into `episodes/`, plus a CSV or SRT from the vertical-cut planner, turns two existing tools into something a writer can use.

###### 

###### I would do them in that order: land the reconnect commit, finish or drop the half-built contest edits, guard episode navigation, then cache the series file before building the 60-episode map. I have not changed the repo.


