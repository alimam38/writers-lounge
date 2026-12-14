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
verified_at: dcec768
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
| 2 | New read-only tool `get_contest_brief` (15th): the brief without `prizes` (stripped server-side), `summary` (`briefSummary`), `schedule` (`planSchedule`) only when `today` is passed, `publishedWords` and `publishedEpisodes` from the connector's episodes with status published. No brief: `{ brief: null, note }`. |
| 3 | `prompts/premise.md` with the brief's variables (not prizes): three variants, a rationale each against the judging criteria, then wait. `fillPrompt(template, brief)` substitutes, joins lists with `joinList`, refuses `{{prizes}}` and reports unknown variables. |
| 4 | One INSTRUCTIONS rule: for contest premises call `get_contest_brief`, offer exactly three variants with rationale, wait for the choice. |
| 5 | Docs: `mcp/README.md`, `mcp/series-file.mjs` header, `CLAUDE.md` and `AGENTS.md` (14 to 15 tools, the key "sent over the link"). |

## Choices made in the build (the brief left them open)

| # | Choice | Reason |
|---|---|---|
| A | The link rule has a record (`contestJ` in `storyline-link-sync`, like `ledgerJ`): "the browser copy wins" means the copy changed here since the link last had it. A brief cleared here while the link was off sends `null` instead of being taken back; a brief changed only on the connector (another browser) is taken. | Without the record, a clear made with the link off would be undone at the next link by the take rule, and two profiles could never hand the brief over. |
| B | A brief that fails `validateBrief` in the browser (an older-shape brief, a damaged value) is neither sent nor replaced. | Sending it would make the connector refuse the whole PUT, the writer's words with it (the ledger's review fix 4 for the same reason). |
| C | The editor link reads `storyline-contest` from storage on every turn rather than from page state, so a brief saved on `/create/contest/` in another tab goes across without the editor page changing. | The link lives only in the episode editor; storage is shared by every tab. |
| D | `get_contest_brief` builds its brief from a list of fields (`COWRITER_FIELDS`) rather than deleting `prizes`. | A field added to the brief later (say a prize note) would otherwise reach the co-writer silently. |
| E | A restore refused on an old version returned the whole series, brief included, to the co-writer as `structuredContent`; it now returns the brief without prizes too. | Found while checking every path a brief can reach the co-writer; it would have leaked prizes. |
| F | With no brief, the content hash is computed as before the brief existed. | Adding a key to `CONTENT` would change every file's hash once on update and make every linked editor reconnect with a "changed outside the studio" notice. |
| G | `get_contest_brief` adds a `note` when no connector episode carries a publish status, saying the counts read 0. | See risks: the connector holds no status, so decision 2's counts are always 0 today. |
| H | `fillPrompt` writes an empty list as "none listed" and no checklist as "no rubric checklist"; `{{contentRating}}` is the summary's rating sentence; `{{wordTarget}}` is the number with separators. | A blank in a prompt reads as an instruction to invent. |
| I | Link rules live in `app/lib/link-merge.mjs` and are tested in `npm run test:series`, beside the other link rules; `fillPrompt` has its own script, `npm run test:prompts`. | One new script, not two. |

## Files

| File | Change |
|---|---|
| `mcp/storyline-mcp.mjs` | `contest` in `CONTENT`, history entries and the GET body; PUT check; `get_contest_brief`; `toolState` for the refused restore; INSTRUCTIONS rule |
| `mcp/series-file.mjs` | Header comment: `contest?` |
| `mcp/test.mjs` | Tool list (15), the tool's schema, the INSTRUCTIONS rule, a sixth connector with 13 contest checks |
| `mcp/README.md` | The tool, the `contest` field, the hash, the check count |
| `app/assistant-link.js` | `contestJ` in the sync record; `pullContest` on connect, on a read and on a 409; the send in `step` |
| `app/lib/link-merge.mjs` | `sendableContest`, `connectorContest`, `contestAction` |
| `app/lib/series-doc.test.mjs` | 11 link-rule checks |
| `app/lib/contest.mjs`, `contest.test.mjs` | `COWRITER_FIELDS`, `briefForCoWriter`; `RATING_SENTENCE` and `SECTION_WORDS` exported; 4 checks |
| `app/lib/prompts.mjs`, `prompts.test.mjs` | New: `fillPrompt`, `promptValues`, `templateVariables`; `npm run test:prompts` |
| `prompts/premise.md` | New prompt file |
| `package.json` | `test:prompts` |

## Risks

- **Published counts are always 0 (disagreement with decision 2, for the owner).** The connector's episodes hold no
  publish status: `mcp/series-file.mjs` says "Status stays in the browser", `episodeList` writes `status: "unknown"`,
  and the link sends only id, title, text and plan. The tool counts episodes whose status is published, as asked, so
  it reads 0 until status crosses the link, and its note says so. Two ways to fix it, neither taken here: send each
  episode's status over the link (a change to what the connector stores), or have the browser send its published
  words and episodes with the brief.
- **The brief crosses only with an editor tab open and linked** (choice C).
- **Last writer wins between browsers; a rebuilt or hand-edited connector file drops the record** (decision 0004,
  Consequences).
- **Restore leaves the brief** (as it leaves the ledger); an older brief comes back only by hand or from a browser
  backup.

## Verification

Run on this branch at dcec768, 2026-12-13, Node v24.22.1. Gate output is quoted in the PR's Checks section.

| Check | Result |
|---|---|
| `npm run test:mcp` | 171 passed, 0 failed (157 before) |
| `npm run test:series` | 98 passed, 0 failed (87 before) |
| `npm run test:contest` | 68 passed, 0 failed (64 before) |
| `npm run test:prompts` | 31 passed, 0 failed (new) |
| Every other `test:*` script | unchanged counts, 0 failed |
| `npm run build` | exit 0 |
| Mutation spot checks (connector) | Serving the stored brief (2 checks red), returning the full series on a refused restore (1), skipping `validateBrief` on PUT (8), leaving `contest` out of history entries (1), returning a schedule without `today` (1), leaving `contest` out of `CONTENT` (2): each turned checks red |
| Live rehearsal | `rehearsal.md` beside this plan: PUT, GET unaltered, `get_contest_brief` over MCP stdio with no prizes, 400 on an invalid brief, null clears |
| Browser rehearsal | `rehearsal.md`: save on `/create/contest/` reaches the connector through the linked editor tab; Clear sends null; a damaged brief is not sent and the words still go; a fresh profile takes the connector's brief |
