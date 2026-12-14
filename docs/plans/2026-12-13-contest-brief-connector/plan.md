---
title: Contest Brief through the connector (contest pipeline, step 2)
type: decision
created: 2026-12-13
updated: 2026-12-13
status: built
size: Medium
branch: feat/contest-brief-connector
sources:
  - code: mcp/storyline-mcp.mjs
  - code: mcp/test.mjs
  - code: app/assistant-link.js
  - code: app/lib/link-merge.mjs
  - code: app/lib/contest.mjs
  - code: app/lib/prompts.mjs
  - code: prompts/premise.md
verified_at: 846e9da
---

# Contest Brief through the connector (contest pipeline, step 2)

## Goal

Step 2 of the contest pipeline (roadmap `contest-to-100k-plan.md`, outside this repo, section 4 row 2 and section 6
item 2): the co-writer can read the writer's Contest Brief through the connector, fill a premise prompt from it, and
is told to offer exactly three premise variants and wait. Step 1 (the brief record, the scheduler, the page and the
card) is in PRs #16 and #21; concept page `docs/concepts/contest-brief.md`. Decision record:
`docs/decisions/0004-contest-brief-through-the-connector.md`.

## Decisions (owner, before the build)

| # | Decision |
|---|---|
| 1 | Transport follows the ledger: the editor link PUTs the brief as a `contest` field; the connector checks it with `validateBrief` (400 "The contest brief was not saved. ..."; `null` clears) and stores it as top-level `contest` in `series.json`, in `CONTENT`, in history entries and in the GET payload. The browser is the author; the browser copy always wins; a browser with none takes the connector's on link connect. |
| 2 | New read-only tool `get_contest_brief` (15th): the brief without `prizes` (stripped server-side), `summary` (`briefSummary`), `schedule` (`planSchedule`) only when `today` is passed. No brief: `{ brief: null, note }`. As first built it also returned `publishedWords` and `publishedEpisodes` from the connector's episodes with status published; see decision 6. |
| 3 | `prompts/premise.md` with the brief's variables (not prizes): three variants, a rationale each against the judging criteria, then wait. `fillPrompt(template, brief)` substitutes, joins lists with `joinList`, refuses `{{prizes}}` and reports unknown variables. |
| 4 | One INSTRUCTIONS rule: for contest premises call `get_contest_brief`, offer exactly three variants with rationale, wait for the choice. |
| 5 | Docs: `mcp/README.md`, `mcp/series-file.mjs` header, `CLAUDE.md` and `AGENTS.md` (14 to 15 tools, the key "sent over the link"). |
| 6 | (Owner's architect decision, after the build and the rehearsal.) `get_contest_brief` returns no `publishedWords` or `publishedEpisodes`: the connector never learns publish status, so they were always 0. The schedule, when `today` is passed, is computed with 0 words and 0 episodes, and the payload carries the fixed `note` "Schedule from a standing start: the connector does not track published words. Progress lives in the studio's dashboard card." Sending progress over the link is a later step (roadmap row 9). |

## Choices made in the build (the brief left them open)

| # | Choice | Reason |
|---|---|---|
| A | The link rule has a record (`contestJ` in `storyline-link-sync`, like `ledgerJ`): "the browser copy wins" means the copy changed here since the link last had it. A brief cleared here while the link was off sends `null` instead of being taken back; a brief changed only on the connector (another browser) is taken. | Without the record, a clear made with the link off would be undone at the next link by the take rule, and two profiles could never hand the brief over. |
| B | A brief that fails `validateBrief` in the browser (an older-shape brief, a damaged value) is neither sent nor replaced. | Sending it would make the connector refuse the whole PUT, the writer's words with it (the ledger's review fix 4 for the same reason). |
| C | The editor link reads `storyline-contest` from storage on every turn rather than from page state, so a brief saved on `/create/contest/` in another tab goes across without the editor page changing. | The link lives only in the episode editor; storage is shared by every tab. |
| D | `get_contest_brief` builds its brief from a list of fields (`COWRITER_FIELDS`) rather than deleting `prizes`. | A field added to the brief later (say a prize note) would otherwise reach the co-writer silently. |
| E | A restore refused on an old version returned the whole series, brief included, to the co-writer as `structuredContent`; it now returns the brief without prizes too. | Found while checking every path a brief can reach the co-writer; it would have leaked prizes. |
| F | With no brief, the content hash is computed as before the brief existed. | Adding a key to `CONTENT` would change every file's hash once on update and make every linked editor reconnect with a "changed outside the studio" notice. |
| G | Replaced by decision 6. The first build added a `note` when no connector episode carried a publish status, saying the counts read 0. | The connector holds no status, so the counts were always 0; they and that note are gone. |
| H | `fillPrompt` writes an empty list as "none listed" and no checklist as "no rubric checklist"; `{{contentRating}}` is the summary's rating sentence; `{{wordTarget}}` is the number with separators. | A blank in a prompt reads as an instruction to invent. |
| I | Link rules live in `app/lib/link-merge.mjs` and are tested in `npm run test:series`, beside the other link rules; `fillPrompt` has its own script, `npm run test:prompts`. | One new script, not two. |

## Files

| File | Change |
|---|---|
| `mcp/storyline-mcp.mjs` | `contest` in `CONTENT`, history entries and the GET body; PUT check; `get_contest_brief`; `toolState` for the refused restore; INSTRUCTIONS rule |
| `mcp/series-file.mjs` | Header comment: `contest?` |
| `mcp/test.mjs` | Tool list (15), the tool's schema, the INSTRUCTIONS rule, a sixth connector with 13 contest checks |
| `mcp/README.md` | The tool, the `contest` field, the hash, the check count |
| `app/assistant-link.js` | `contestJ` and (review fix) `contestNo` in the sync record; `pullContest` on connect, on a read and on a 409; the send in `step`; (review fixes) the record kept on a reconnect for a missing open episode, a refused brief recorded and reported |
| `app/lib/link-merge.mjs` | `sendableContest` (review fix: `{ refused }`), `connectorContest`, `contestAction`; (review fixes) `contestHadOnConnect`, `contestRefusal` |
| `app/lib/series-doc.test.mjs` | 11 link-rule checks, plus 5 for the review fixes |
| `app/lib/contest.mjs`, `contest.test.mjs` | `COWRITER_FIELDS`, `briefForCoWriter`; `RATING_SENTENCE` and `SECTION_WORDS` exported; 4 checks |
| `app/lib/prompts.mjs`, `prompts.test.mjs` | New: `fillPrompt`, `promptValues`, `templateVariables`; `npm run test:prompts` |
| `prompts/premise.md` | New prompt file |
| `package.json` | `test:prompts` |

## Risks

- **The co-writer cannot see progress (settled by decision 6).** The connector's episodes hold no publish status:
  `mcp/series-file.mjs` says "Status stays in the browser", `episodeList` writes `status: "unknown"`, and the link
  sends only id, title, text and plan. So the tool returns no published counts and plans from a standing start, with a
  fixed note. Sending progress over the link (each episode's status, or the browser's published words and episodes
  with the brief) is a later step, roadmap row 9, and not taken here.
- **The brief crosses only with an editor tab open and linked** (choice C).
- **Last writer wins between browsers; a rebuilt or hand-edited connector file drops the record** (decision 0004,
  Consequences).
- **Restore leaves the brief** (as it leaves the ledger); an older brief comes back only by hand or from a browser
  backup.

## Known limits

- **The hook paths are covered by live rehearsal only; the pure rules by unit tests.** `contestAction`,
  `sendableContest`, `connectorContest`, `contestHadOnConnect` and `contestRefusal` are tested in `npm run test:series`.
  The wiring in `app/assistant-link.js` (when `pullContest` runs, when the record drops, the refusal path in `step`) has
  no unit test; it was exercised by the browser rehearsals in `rehearsal.md`, including the two review re-runs.
- **"Went back" is seen only while the page is polling.** The link compares versions in memory; a connector file that
  went back while this page was closed or the link was down is not detected on the next connect, so the record is kept
  then. This is the same for the ledger's record and is unchanged by this step.
- **The ledger's record still drops on a reconnect for a missing open episode.** The review fix split the reason for
  the brief only (owner's decision M1); the ledger's rule (`s.version === 0 || pre` in `connect`) is as it was.
- **A refused brief stays refused until it changes.** If the connector is later updated and would accept that exact
  brief, the link still holds it back until the writer edits it (any change sends it again).

## Verification

Run on this branch rebased onto `main` at 0cc0420 (code commits a1a62b4, dbdd4d8 for decision 6 and 6516812 for the review fixes), 2026-12-13, Node v24.22.1. Gate output is quoted in the PR's Checks section.

| Check | Result |
|---|---|
| `npm run test:mcp` | 186 passed, 0 failed (172 on `main` at 0cc0420) |
| `npm run test:series` | 103 passed, 0 failed (87 before) |
| `npm run test:contest` | 68 passed, 0 failed (64 before) |
| `npm run test:prompts` | 31 passed, 0 failed (new) |
| Every other `test:*` script | unchanged counts, 0 failed (sixteen suites, 1,078 checks; `main` had fifteen and 1,013) |
| `npm run build` | exit 0 |
| Mutation spot checks (connector) | Serving the stored brief (2 checks red), returning the full series on a refused restore (1), skipping `validateBrief` on PUT (8), leaving `contest` out of history entries (1), returning a schedule without `today` (1), leaving `contest` out of `CONTENT` (2): each turned checks red |
| Live rehearsal | `rehearsal.md` beside this plan: PUT, GET unaltered, `get_contest_brief` over MCP stdio with no prizes, 400 on an invalid brief, null clears. Step 5 re-run after decision 6 (payload keys brief, summary, schedule, note) |
| Browser rehearsal | `rehearsal.md`: save on `/create/contest/` reaches the connector through the linked editor tab; Clear sends null; a damaged brief is not sent and the words still go; a fresh profile takes the connector's brief |

## Review

An independent review of 4ec6638 returned CONDITIONAL. The owner's architect decisions, and what was done at 846e9da:

| # | Finding | Fix |
|---|---|---|
| M1 | A cleared brief came back: `connect` dropped the brief's record whenever it was handed a series (`pre`), which includes the reconnect for "the open episode is missing on the connector" (the 409 path and the read path); `pullContest` then saw no brief and no record and took the connector's. | The reason is split: `connect(pre, { wentBack })`, with `wentBack` passed only from the read that finds the file went back (older version, or other content under the same version). The brief's record drops only then or at version 0 (`contestHadOnConnect`). The ledger's rule is unchanged. Re-run: `rehearsal.md`, "Review re-run, M1". |
| M2 | A brief the connector refuses blocked the link: every send carried it, every send got 400, nothing else reached the connector. | On a 400 whose error starts "The contest brief was not saved" (`contestRefusal`), the link records that brief as refused (`contestNo` in `storyline-link-sync`), shows the connector's message once (the link's toast), and the next turn sends the rest without `contest`; `sendableContest(raw, { refused })` treats that exact brief as not sendable until it changes. Re-run: `rehearsal.md`, "Review re-run, M2". |
| L1 | 0004 said two profiles "keep the later save"; the later link wins. | Dated correction under 0004's Status; the Consequences bullet reworded; the concept page says it too. |
| L2 | A comment in `app/assistant-link.js` said a refused take is retried "on the next read", but a read pulls the brief only when the version changes. | The comment now says the take is tried again at the next pull: a read with a new version, a 409, or a reconnect. |
| L3 | Hook paths have no unit tests. | Stated under Known limits above. |
| - | The diff added one em dash (`app/lib/prompts.test.mjs`, inside the check that asserts no em dash). | Written as a unicode escape; the diff adds none. |

Gates at 846e9da: the sixteen `test:*` suites 0 failed (`test:series` 103, was 98; the others unchanged), `npm run
build` exit 0. Mutation spot checks on the new rules: ignoring `refused` in `sendableContest` (2 checks red), always
dropping the record in `contestHadOnConnect` (1), accepting any 400 error in `contestRefusal` (1).
