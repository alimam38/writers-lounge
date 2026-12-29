---
title: post_review names the version the reviewer read
type: decision
created: 2026-12-29
updated: 2026-12-29
status: built
size: Small
branch: fix/post-review-version-check
sources:
  - code: mcp/storyline-mcp.mjs
  - code: mcp/test.mjs
  - code: app/lib/gate.test.mjs
  - raw: docs/handoffs/ChatGPT/Handoff - Writers-lounge-gemini-review 12.28.26.md (finding 1, in the owner's main tree, not committed)
verified_at: ec97a1f
---

# post_review names the version the reviewer read

## Goal

A co-writer review must be stamped against the text the co-writer read, never against whatever text is stored when
the post arrives. The ChatGPT review of 2026-12-28 reproduced the gap on `main` at 365776e: read at version 1, the
writer appends "She leaves." (version 2), the prepared review is posted, and it is stamped `baseVersion` 2 with the
length and fingerprint of version 2, so the studio shows `staleFor` false for a sentence the reviewer never saw.
Reproduced again here against `origin/main` (rehearsal.md, "Before").

## Decision

- `post_review` requires `base_version` (integer, minimum 0, in the input schema's `required`), the version
  `get_series` returned when the co-writer read the episode.
- `checkReviewVersion` (`mcp/storyline-mcp.mjs`) runs after the episode is resolved and before the review is
  checked:
  - missing or `null`: refused, `code` 400, "base_version is needed: pass the version you read the episode at
    (get_series returns it). Nothing was posted." (no version number in the sentence or the data, after review)
  - not a whole number, below 0, or above `Number.MAX_SAFE_INTEGER` (1e300 passes `Number.isInteger`): refused,
    `code` 400, "base_version must be the version number you read ... Nothing was posted."
  - older than the current version: refused, `code` 409, "The series changed since you read it (version 1 to 2).
    The current text is included; read it, then post with base_version 2." The 409's `structuredContent` carries the
    episode's current `text` and `title` (review fix, below).
  - newer than the current version: refused, `code` 409, "base_version N is newer than the story (version M). The
    current text is included; read it, then post with base_version M."
  - equal: accepted; the assistant's last-read version is set, as `checkVersion` does.
- Each refusal is a `ToolError` (an MCP result with `isError` true), so nothing is written; `structuredContent`
  carries `code` (mirroring the link's 400 and 409); a 409 also carries `version`, `base_version`, `episode`, `n`,
  `title` and `text`; a 400 carries `code` only.
- The stamp (`baseVersion`, `reviewedLen`, `reviewedHash`) is the text at the version the co-writer names. Because any
  other version is refused, that is the stored text at the moment of an accepted post; no history lookup is needed.
- The check is series-wide, as the review advised for a first version. It can refuse a review whose episode text did
  not change (a bible save, another episode's edit, another post), never accept one whose text did. A bible change
  also changes what the review checks names against, so a re-read is warranted there too.
- The browser's staleness check (`app/lib/gate.mjs`, `staleFor`, `sanctionOf`) is unchanged.
- The tool description and the concise `INSTRUCTIONS` (gate paragraph) tell the co-writer to pass the version it read
  and to re-read, review what is there and post again when refused.
- The argument is named `base_version`, as the owner's task asked and as the link's PUT names it; the other MCP write
  tools call theirs `expected_version` (open point below).

## Files

| File | Change |
|---|---|
| `mcp/storyline-mcp.mjs` | `base_version` in the `post_review` schema and description; `checkReviewVersion`; called in the `post_review` case; gate paragraph of `INSTRUCTIONS` |
| `mcp/test.mjs` | Schema check requires `base_version`; instructions rule "post a review with the version read"; every existing `post_review` call passes the version; six new checks (stale 409 with the exact sentence and the file byte for byte, the 409 payload's current text and title, newer 409, missing or malformed 400 (1e300 and no current version number included), matching accepted and stamped from the re-read text, two reviewers on one version) |
| `app/lib/gate.test.mjs` | Its connector post passes `base_version` |
| `mcp/README.md` | `post_review` row, a safety bullet, check count 192 / 191 |
| `docs/operations/running.md` | A bullet on the version check, count 192, two line cites into the connector moved to the current lines |
| `docs/co-writer-governance.md` | Dated note, 2026-12-29 |
| `HANDOFF.md` | Connector paragraph, `test:mcp` 192 / 191 |
| `docs/log.md` | Entry |
| `docs/a6-route-a-design.md` | Dated closing note under its "Known limitation" paragraph, which predicted this gap |
| The 13 pages docs-lint marked stale by the fix commit a81bc63 | Read for claims the change touches; `verified_at` to a81bc63; line cites into the connector moved in [0003](../../decisions/0003-ledger-row-cap.md) (`:608`), the engineering brief (`:1011`, `:1031`) and the 2026-12-07 handoff (`:1033`) |

## Review outcome and known limit

The independent review came back CONDITIONAL. Fixes made: the 409 returns the episode's current `text` and `title` and
says so; the 400 sentences and data no longer quote the current version number (so a client cannot learn the number
from a refusal that did not give it the text); a `base_version` above `Number.MAX_SAFE_INTEGER` (1e300) is refused
with a plain 400. Tests: the 409 payload carries the current text and title; the 1e300 case.

**Known limit, not fixable in the connector.** The connector cannot prove a reading. The reviewer's retry probe:
read at version 1, the writer types (version 2), the post is refused with a 409 that names version 2; the reviewer
then posts again passing `base_version` 2 without calling `get_series` or reading the text, and the post is
accepted and stamped against the version 2 text it never saw. Any client that echoes the version number back can do
this, and no connector can tell an echo from a reading. What the fix does: the version is no longer handed out by the
400 (so the first post cannot guess it for free), and the 409 returns the current text, so a careful co-writer has
what it needs and a retry that uses it has read it. The studio's staleness check (the fingerprint against the
review's stamp) still shows the writer a review stamped against text the review does not match, and the writer
still approves every item, so this is a limit on the stamp's meaning ("the text at the version the co-writer
names"), not an authority bypass. Not closed with an `expected_version` alias: that would rename the argument, not
make a reading provable.

## Risks

| Risk | Status |
|---|---|
| A stale post writes anything (partial write) | Not exposed: the check throws before `cleanReview` and `commit`; the test compares the series file byte for byte before and after the 409 and the 400s |
| An older co-writer client that does not send `base_version` | Its posts are refused (400) with a sentence naming the argument, so it learns at once; this is the intended break, the old behaviour is the bug |
| Frequent false refusals: a linked editor saves as the writer types, and a post raises the version itself, so two critics on one read collide | Accepted for now (series-wide, conservative). Pinned by the "two reviewers" check. If retries become a nuisance, the review suggests a revision tied to the episode and its review inputs |
| The 409 sentence says "the text changed" when only the bible or another episode changed | Closed after review: it reads "The series changed since you read it" |
| The browser staleness check drifts from the connector | Not touched; `test:gate` 64 passes unchanged, its connector-stamp vectors included |
| Other in-flight branches on the connector (`wl-scale`, `wl-editor` worktrees) | Possible merge conflict in `mcp/storyline-mcp.mjs` and `mcp/test.mjs` ("one PR in flight per surface"); not resolved here |

## Verification

- Every `test:*` script, `npm run build`, docs-lint, the em dash diff check: quoted in the final report and in the
  PR when it is opened.
- Live rehearsal (rule 10): [rehearsal.md](rehearsal.md). No browser rehearsal: no browser code changed.
- Mutation: with the `checkReviewVersion` call removed, `test:mcp` gives 187 passed, 4 failed (the stale, newer,
  missing and two-reviewer checks), so the new checks bite.

## Open points for the owner

1. `base_version` against `expected_version`: the other tools use `expected_version`. Keep `base_version` (the
   link's word, the owner's ask); no alias, decided after the review.
2. Closed: the 409 sentence now reads "The series changed since you read it".
3. A per-episode review revision, if series-wide refusals prove frequent.
