---
title: Decisions (index of the decision records)
type: decision
created: 2026-11-30
updated: 2026-12-29
sources: []
verified_at: 47a988b
---

# Decisions

Each file here is an architecture decision record (ADR): one decision that is hard to reverse, with the context that forced it, the options weighed and what it costs, so a later reader learns why the code is the way it is instead of undoing it. Records are numbered in the order they were taken (`0001-...`), written in MADR style, and never rewritten after acceptance: a changed decision gets a new record that supersedes the old one.

| Record | Status |
|---|---|
| [0001: The rule of truth for series data](0001-rule-of-truth-for-series-data.md) | accepted, 2026-11-30 |
| [0002: The episode ledger is an additive series field outside restore](0002-publish-gate-ledger.md) | accepted, 2026-12-13 |
| [0003: The episode ledger has a row cap per episode and a stop for the series](0003-ledger-row-cap.md) | accepted, 2026-12-13 |
| [0004: The Contest Brief crosses to the connector over the link, without its prizes](0004-contest-brief-through-the-connector.md) | accepted, 2026-12-13 |
| [0005: The episode ledger is a restore part, restored only when named](0005-ledger-restore-part.md) | accepted, 2026-12-13 |
| [0006: Two tabs of one browser merge by episode and field, and Notes by appending](0006-two-tab-document-merge.md) | accepted, 2026-12-29 |
| [0008: The connector keeps its history as changes, and saves under a lock shared by every connector process](0008-history-as-changes.md) | accepted, 2026-12-29 |

There is no 0007. The craft roadmap plan (`docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md`) names `0007-ledger-proposals.md` for work that waits on the owner's sign-off; it was never written, and the numbers were not shifted.
