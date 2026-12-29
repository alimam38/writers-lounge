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
verified_at: a81bc63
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
    (get_series returns it; the story is at version N). Nothing was posted."
  - not a whole number or below 0: refused, `code` 400, "base_version must be the version number you read ...
    Nothing was posted."
  - older than the current version: refused, `code` 409, "The text changed since you read it (version 1 to 2). Read
    it again, then post."
  - newer than the current version: refused, `code` 409, "base_version N is newer than the story (version M). Pass
    the version get_series returned, then post."
  - equal: accepted; the assistant's last-read version is set, as `checkVersion` does.
- Each refusal is a `ToolError` (an MCP result with `isError` true), so nothing is written; `structuredContent`
  carries `code` (mirroring the link's 400 and 409), `version`, and for 409 also `base_version`, `episode` and `n`.
- The stamp (`baseVersion`, `reviewedLen`, `reviewedHash`) is taken from the text at `base_version`. Because any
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
| `mcp/test.mjs` | Schema check requires `base_version`; instructions rule "post a review with the version read"; every existing `post_review` call passes the version; five new checks (stale 409 with the exact sentence and the file byte for byte, newer 409, missing or malformed 400, matching accepted and stamped from the re-read text, two reviewers on one version) |
| `app/lib/gate.test.mjs` | Its connector post passes `base_version` |
| `mcp/README.md` | `post_review` row, a safety bullet, check count 191 / 190 |
| `docs/operations/running.md` | A bullet on the version check, count 191, two line cites into the connector moved to the current lines |
| `docs/co-writer-governance.md` | Dated note, 2026-12-29 |
| `HANDOFF.md` | Connector paragraph, `test:mcp` 191 / 190 |
| `docs/log.md` | Entry |
| `docs/a6-route-a-design.md` | Dated closing note under its "Known limitation" paragraph, which predicted this gap |
| The 13 pages docs-lint marked stale by the fix commit a81bc63 | Read for claims the change touches; `verified_at` to a81bc63; line cites into the connector moved in [0003](../../decisions/0003-ledger-row-cap.md) (`:608`), the engineering brief (`:1011`, `:1031`) and the 2026-12-07 handoff (`:1033`) |

## Risks

| Risk | Status |
|---|---|
| A stale post writes anything (partial write) | Not exposed: the check throws before `cleanReview` and `commit`; the test compares the series file byte for byte before and after the 409 and the 400s |
| An older co-writer client that does not send `base_version` | Its posts are refused (400) with a sentence naming the argument, so it learns at once; this is the intended break, the old behaviour is the bug |
| Frequent false refusals: a linked editor saves as the writer types, and a post raises the version itself, so two critics on one read collide | Accepted for now (series-wide, conservative). Pinned by the "two reviewers" check. If retries become a nuisance, the review suggests a revision tied to the episode and its review inputs |
| The 409 sentence says "the text changed" when only the bible or another episode changed | Wording as the owner asked; the refusal is still right (the review's inputs changed or may have). Open point below |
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
   link's word, the owner's ask), or accept both.
2. The 409 sentence could read "The series changed since you read it" to be exact when only the bible changed.
3. A per-episode review revision, if series-wide refusals prove frequent.
