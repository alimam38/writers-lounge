---
title: "0003: The episode ledger has a row cap per episode and a stop for the series"
type: decision
created: 2026-12-13
updated: 2026-12-29
sources:
  - code: app/lib/packet.mjs
  - code: app/ledger.jsx
  - code: mcp/storyline-mcp.mjs
  - code: app/assistant-link.js
  - code: app/create/episode/page.jsx
verified_at: cc16c1e
---

# 0003: The episode ledger has a row cap per episode and a stop for the series

## Status

Accepted, 2026-12-13 (the owner's decision; built on branch `feat/ledger-row-cap`). It adds to
[[0002-publish-gate-ledger]] and changes nothing that record decided.

Updated 2026-12-29: the two size consequences below ("The ceiling is still large" and "The restore-point size
limit is in reach") describe a history whose 20 entries are each the whole series. [[0008-history-as-changes]] keeps
only the newest whole and the rest as changes; its measured 100,000-word series with the full ledger is 1,882,943 bytes,
not 19,816,111, and the cap rules here are unchanged.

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
  is refused whole with 400 "The ledger was not saved. ..." as for any other ledger problem, the problems joined as
  sentences. Nothing is written.
- **The browser holds.** The link never sends a ledger the connector would refuse: counting in array order, the 7th
  and later state rows of an episode, the 4th and later threads opened in an episode, and anything past the series
  stops are held in the browser and left out of the PUT, like a half-typed card (0002, review fix 4). The STATE tab
  dashes a held card and says "Kept in this browser, not sent: ..." (naming the series stop when that is what holds
  it). Add state and Add thread rest at the current episode's cap or the series stop, with a note ("Episode <n>
  already has 6 state cards. Finish, edit or remove one."); they count every card, half-typed ones too, which is
  stricter than the connector. "True as of" and "Opened" do not offer an episode already at its cap, counted as the
  connector counts (complete rows, the row being moved left out), with the note "Episode <n> already holds 6 state
  rows" (or "already opens 3 threads") on the disabled choice.
- **A held row survives another tab.** When a tab takes the connector's ledger it merges in the ledger saved in this
  browser, read fresh, as well as its own copy (review fixes, below).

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
  null, 2)` in `save()` of `mcp/storyline-mcp.mjs`, the ledger in the current copy and in each history entry, `commit()`): 74
  episode ids of the `ep-<uuid>` form, 400 states and 200 threads with every text at its maximum (400 and 240
  characters), names like "Mara 1", thread ids in the link's `t<time>-<n>` form. Result: 268,914 bytes (about 263 KB)
  of compact JSON, 299,335 bytes (about 292 KB) per indented copy, and 6,558,435 bytes (about 6.3 MB) for the current
  copy plus 20 history entries. The measured figure is higher than the estimate because the file is indented and
  every text was at its maximum. Names have no length cap (`ledgerProblems` checks only that a name is non-empty
  text), so a ledger with long names is larger still.
- **The restore-point size limit is in reach at the extremes (sized from synthetic JSON, not from a live file).** The
  connector does not read a restore point larger than 20 MB (`MAX_POINT_BYTES`, `mcp/storyline-mcp.mjs:738`), so
  `series.bak` or a snapshot of that size would be listed as unreadable. History entries also carry every episode.
  The same script with 74 episodes of 1,800 short words (about 4.6 bytes a word), no plans and no reviews, measured
  13,310,387 bytes (about 12.7 MB) over the current copy and 20 history entries, and 19,870,427 bytes (about 19 MB)
  with the full ledger: just under the limit. At the connector's own estimate of about 12 KB per 2,000-word episode
  per entry (`mcp/storyline-mcp.mjs:214` at 6516812, a comment [[0008-history-as-changes]] removed), the episodes alone come to about 16.8 MB and the full ledger takes the
  file past 20 MB. Not changed here; the episodes alone are already most of the way there. Both measurements are one
  byte per character: the synthetic text is plain ASCII. The connector writes the file as UTF-8, where a character
  outside ASCII takes 2 or 3 bytes (3 for curly quotes and for Chinese, Japanese or Korean text), so a 74-episode file
  written in such text passes the 20 MB limit sooner than these figures say.
- **A ledger stored before the cap** can hold more rows than the cap. The connector keeps serving it as it is until
  the next ledger PUT. The browser keeps all of its rows; from then on it sends only the capped ones, so the extras
  stay in the browser as held rows and leave the connector's copy at that PUT.
- A held row is not in the drafting packet: the co-writer does not see it until it is sent.

## Review fixes (2026-12-13, at 1ecc530)

An independent review found that two linked tabs could lose a held row. Tab 1 moved a complete row onto a full
episode; the row was held there and left out of Tab 1's next PUT. Tab 2, which still had the row as sendable, saw it
gone from the connector, read that as "removed in another tab", and saved its own ledger over the browser's, deleting
the row Tab 1 had saved. Only Tab 1's memory still had it. Fixed in two parts:

- **The take reads the saved ledger.** `mergeLedgerIn(local, remote, ids, { stored, base })` (`app/lib/packet.mjs`)
  keeps a row the connector does not have when it is held, or when it could be sent but was not on `base`, the
  connector's ledger as this tab last sent or took it (another tab added it and has not sent it yet). It drops a row
  that could be sent and was on `base`: the connector had it and it was removed there. `stored` is `loadLedger()`,
  read when the take happens (`app/create/episode/page.jsx`); `base` comes from the link as `ledgerBase`
  (`app/assistant-link.js`).
- **The move is not offered.** `fullEpisodes` and `fullEpisodesByRow` disable a full episode in "True as of" and
  "Opened", so the usual way to make such a row is gone. The first part still covers rows held for other reasons (a
  ledger stored before the cap, an episode the connector does not have).

Still open, not changed here: the editor does not listen for `storyline-ledger` changes from another tab. A tab that
edits its ledger before it next takes the connector's saves its own copy over the browser's, so a row another tab
holds can then live only in that tab's memory until that tab saves again. And a held row removed in one tab can come
back from another tab that still holds it in memory.

## Alternatives considered

- **One flat cap for the whole ledger.** Rejected: early episodes could use up the whole allowance and leave nothing
  for later ones, and a series-wide count says nothing about where the rows sit.
- **No cap.** Rejected: each extra row is copied into every history entry, so the file and every packet grow without
  a bound the writer can see.

## Links

- Plan: `docs/plans/2026-12-13-ledger-row-cap/plan.md`; rehearsal record: `docs/plans/2026-12-13-ledger-row-cap/rehearsal.md`.
- [[0002-publish-gate-ledger]], [[0001-rule-of-truth-for-series-data]], [[running]].
