---
title: "0003: The episode ledger has a row cap per episode and a stop for the series"
type: decision
created: 2026-12-13
updated: 2026-12-13
sources:
  - code: app/lib/packet.mjs
  - code: app/ledger.jsx
  - code: mcp/storyline-mcp.mjs
  - code: app/assistant-link.js
  - code: app/create/episode/page.jsx
verified_at: 7f4df59
---

# 0003: The episode ledger has a row cap per episode and a stop for the series

## Status

Accepted, 2026-12-13 (the owner's decision; built on branch `feat/ledger-row-cap`). It adds to
[[0002-publish-gate-ledger]] and changes nothing that record decided.

## Context

[[0002-publish-gate-ledger]] made the STATE tab's ledger one series-level field, `ledger` in `series.json` and
`storyline-ledger` in the browser. It had no cap on the number of rows. Only the text of a row was capped:
`STATE_MAX` 400 characters for a state and `THREAD_MAX` 240 for a thread (`app/lib/packet.mjs`). Every save keeps the
ledger in each of the 20 history entries as well as in the current copy (`HISTORY` in `mcp/storyline-mcp.mjs`), so a
ledger that grows without bound grows the series file about 21 times over, and every `get_series` packet reads it.

## Decision

- **Per episode first.** At most 6 state rows whose `asOf` is the same episode (`STATE_PER_EPISODE`), and at most 3
  threads whose `opened` is the same episode (`THREADS_PER_EPISODE`).
- **A stop for the whole series second.** At most 400 state rows (`STATES_MAX`) and 200 threads (`THREADS_MAX`).
- The four numbers are defined once, exported from `app/lib/packet.mjs` next to `STATE_MAX` and `THREAD_MAX`, and
  used everywhere.
- **The connector refuses.** `ledgerProblems` names each breach ("Episode <id> has more than 6 state rows",
  "Episode <id> opens more than 3 threads", "More than 400 state rows", "More than 200 threads"), and the link's PUT
  is refused whole with 400 "The ledger was not saved. ..." as for any other ledger problem. Nothing is written.
- **The browser holds.** The link never sends a ledger the connector would refuse: counting in array order, the 7th
  and later state rows of an episode, the 4th and later threads opened in an episode, and anything past the series
  stops are held in the browser and left out of the PUT, like a half-typed card (0002, review fix 4). The STATE tab
  dashes a held card and says "Kept in this browser, not sent: ...". Add state and Add thread rest at the current
  episode's cap or the series stop, with a note ("Episode <n> already holds 6 state rows. Edit or remove one.").

## Consequences

Good:

- The ledger has a ceiling. The per-episode caps bind first; the series stops bind from about 67 episodes (67 x 6 =
  402 states, 67 x 3 = 201 threads). At about 74 episodes the per-episode caps would allow 444 states and 222
  threads; the stops hold them to 400 and 200.
- A writer is never stuck: a row over a cap stays in the browser, the rest of the ledger and the episodes still go
  across, and a held row is sent once a place opens (another row removed or moved).

Bad, accepted:

- **The ceiling is still large.** The owner's estimate: about 230 KB per copy and about 5 MB with 20 history entries.
  Measured on 2026-12-13 with a script that builds the series the way the connector writes it (`JSON.stringify(state,
  null, 2)`, `mcp/storyline-mcp.mjs:194`, the ledger in the current copy and in each history entry, `:211`): 74
  episode ids of the `ep-<uuid>` form, 400 states and 200 threads with every text at its maximum (400 and 240
  characters), names like "Mara 1", thread ids in the link's `t<time>-<n>` form. Result: 268,914 bytes (about 263 KB)
  of compact JSON, 299,335 bytes (about 292 KB) per indented copy, and 6,558,435 bytes (about 6.3 MB) for the current
  copy plus 20 history entries. The measured figure is higher than the estimate because the file is indented and
  every text was at its maximum. Names have no length cap (`ledgerProblems` checks only that a name is non-empty
  text), so a ledger with long names is larger still.
- **The restore-point size limit is in reach at the extremes (sized from synthetic JSON, not from a live file).** The
  connector does not read a restore point larger than 20 MB (`MAX_POINT_BYTES`, `mcp/storyline-mcp.mjs:574`), so
  `series.bak` or a snapshot of that size would be listed as unreadable. History entries also carry every episode.
  The same script with 74 episodes of 1,800 short words (about 4.6 bytes a word), no plans and no reviews, measured
  13,310,387 bytes (about 12.7 MB) over the current copy and 20 history entries, and 19,870,427 bytes (about 19 MB)
  with the full ledger: just under the limit. At the connector's own estimate of about 12 KB per 2,000-word episode
  per entry (`mcp/storyline-mcp.mjs:208`), the episodes alone come to about 16.8 MB and the full ledger takes the
  file past 20 MB. Not changed here; the episodes alone are already most of the way there.
- **A ledger stored before the cap** can hold more rows than the cap. The connector keeps serving it as it is until
  the next ledger PUT. The browser keeps all of its rows; from then on it sends only the capped ones, so the extras
  stay in the browser as held rows and leave the connector's copy at that PUT.
- A held row is not in the drafting packet: the co-writer does not see it until it is sent.

## Alternatives considered

- **One flat cap for the whole ledger.** Rejected: early episodes could use up the whole allowance and leave nothing
  for later ones, and a series-wide count says nothing about where the rows sit.
- **No cap.** Rejected: each extra row is copied into every history entry, so the file and every packet grow without
  a bound the writer can see.

## Links

- Plan: `docs/plans/2026-12-13-ledger-row-cap/plan.md`; rehearsal record: `docs/plans/2026-12-13-ledger-row-cap/rehearsal.md`.
- [[0002-publish-gate-ledger]], [[0001-rule-of-truth-for-series-data]], [[running]].
