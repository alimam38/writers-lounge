---
title: "0002: The episode ledger is an additive series field outside restore"
type: decision
created: 2026-12-13
updated: 2026-12-14
sources:
  - code: mcp/storyline-mcp.mjs
  - code: mcp/restore.mjs
  - code: app/lib/packet.mjs
  - code: app/lib/packet.test.mjs
  - code: app/assistant-link.js
  - code: app/lib/store-core.mjs
  - code: app/create/episode/page.jsx
verified_at: c675b0a
---

# 0002: The episode ledger is an additive series field outside restore

## Status

Accepted, 2026-12-13 (PR #14, with the review fixes recorded in its plan).

Note added 2026-12-13: the ledger's row cap is decided in [[0003-ledger-row-cap]] (6 state rows and 3 threads per
episode, 400 and 200 for the series; the connector refuses, the browser holds). This record is otherwise unchanged.

Note added 2026-12-13: the ledger is now a restore part, restored only when named; see [[0005-ledger-restore-part]].

Note added 2026-12-14: the ledger's record of what the connector had now survives an open-episode-missing reconnect,
so a row this browser removed is sent again rather than adopted back. It drops only when the connector's file went
back or starts blank (`ledgerHadOnConnect`, `app/lib/packet.mjs`; plan
`docs/plans/2026-12-14-ledger-reconnect-and-map-pace/plan.md`).

## Context

PR #14 adds the STATE tab: character and power state, and open threads, each as of an episode. The drafter needs it
through `get_series.packet` so it never uses a later episode's state or invents a cooldown. It has to live somewhere
both the studio and the connector hold, under the rule of truth in [[0001-rule-of-truth-for-series-data]]: with the
link off the browser is the record, with the link on the connector's file is the record for what it syncs, and
version numbers decide. The connector file already has a schema contract (`docs/operations/recovery.md`) and a
restore with six named parts (`mcp/restore.mjs` `PARTS`: text, title, board, bible, plan, episodes). Changing either
needs a migration with a pre-change copy (CONTRIBUTING.md rule 12).

## Decision

- **The ledger is one additive, series-level field**: `ledger` in `series.json` and `storyline-ledger` (durable) in the
  browser, `{ states: [{ name, asOf, text }], threads: [{ id, what, opened, due, closed }] }`. A file without it reads
  as before (`null`); no migration and no pre-change copy are needed because nothing existing changes shape.
- **It rides the version and the content hash.** `ledger` is in the connector's `CONTENT` list, every history entry
  carries it, and a PUT with an old `base_version` is refused (409) before anything is read from its body.
- **It is not a restore part.** `restore_series` leaves the ledger exactly as it is, on a dry run and a real restore.
  Adding a part is a later, separate change to the restore contract.
- **The browser never lets the connector's ledger delete a row the connector never had** (review fixes 1 to 4 in the
  plan): a connector with no `ledger` field leaves the browser's alone; rows typed before linking, or not yet sent
  before a reload, are kept and sent; a row naming an episode the connector does not have is held back instead of
  making the connector refuse the whole PUT; rows the link does not send (half-typed, a repeat) stay in the browser.

## Consequences

Good:

- Old connector files and old browser backups still load; nothing has to be migrated.
- A stale tab or a slow PUT cannot overwrite or empty the ledger (tested in `npm run test:mcp`, "ledger:" checks).
- The co-writer's tools and a restore of any part leave the ledger as it is.

Bad, accepted:

- **A restore cannot bring the ledger back.** The ledger survives in `series.bak`, the daily snapshots, the 20
  history entries and every `series.pre-restore-<time>.json`, but only as JSON inside those files: getting an older
  ledger back means copying it by hand, or restoring a browser backup (which holds `storyline-ledger`) with the link off.
- **A restore of `episodes` can leave rows naming episodes the series no longer has.** The packet ignores them; the
  browser keeps them and does not send them until that episode exists on the connector again.
- **If the connector file is rebuilt** (deleted, moved aside as corrupt, or started in a new data folder), the
  connector's ledger is gone. The writer's browser copy is the record then: at the next link the connector starts at
  version 0, the browser drops its record of what the connector had, and its complete rows go across again. What the
  writer loses is only what was never in this browser: rows typed in another browser or profile that this one never
  received, and every ledger change if this browser's storage was also cleared without a backup. Half-typed cards
  were never on the connector.
- The hard gate's recap-opener list no longer holds "Earlier", "It had been" or "It was only" (they also start ordinary cold opens); "Previously" and the other recap phrases still block.
- Two linked tabs still share one `storyline-link-sync` record (the Phase 2 known limit), now including the ledger's.

## Alternatives considered

- **Add `ledger` as a seventh restore part now.** Rejected for this PR: it changes the restore contract, the dry-run
  summary and the recovery runbook, and a restored ledger can name episodes the restored list does not have. Left
  as a later change with its own plan.
- **Keep the ledger per episode, inside each episode.** Rejected: a thread opens in one episode and closes in another,
  and state "as of" an episode is read across episodes; a restore of one episode would also silently change it.
- **Browser only.** Rejected: the drafter reads the connector, so the packet would never hold state or threads.

## Links

- Plan: `docs/plans/2026-12-13-gate-packet-ledger/plan.md` (decisions 4 to 6 and the review's choices).
- [[0001-rule-of-truth-for-series-data]], [[recovery]] (`docs/operations/recovery.md`), [[running]].
- Pull request #14 (https://github.com/alimam38/writers-lounge/pull/14).
