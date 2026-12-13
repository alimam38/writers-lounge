---
status: built
size: Medium
branch: cursor/gate-packet-ledger-6bcc
---

# Countable publish-gate floor, episode packet, and STATE ledger

## Goal

Ship the listener-science floor in the live counted review, the episode packet the drafter reads, and the editor fields that record character and power state and open threads. No emotion, causality, or sentence-length checks in the browser.

## Decisions (taken before the work; not reopened)

| # | Decision |
|---|---|
| 1 | House draft range defaults to 1,500 to 1,800 words. The platform floor to publish stays 1,000. |
| 2 | Counted in the browser review (`app/lib/review.mjs`, helpers in `app/lib/serial.mjs`): word bounds, recap opener, last-paragraph hook over 80 words when already in range (block); four or more pipe-table lines (warn). Name-drift already hard-blocks. |
| 3 | Power cooldown and open-thread contradictions are not invented by the floor. They live on the STATE tab and in the packet so a co-writer can catch them. |
| 4 | The ledger is series-level (`storyline-ledger` in the browser; `ledger` on the connector), like the bible. Rows are as-of an episode. |
| 5 | `get_series` returns `packet` for the episode being read: that episode's plan, the previous episode's last 150 words, state recorded at this episode or earlier, and threads still open. Later-episode state is omitted. |
| 6 | Half-typed STATE cards stay in the browser. Only complete rows go to the connector (`sendableLedger` in `app/lib/packet.mjs`). |
| 7 | Vale, stylometric distance, `styles/gold/`, and owner handoff pages stay uncommitted until they have an npm script and tests (`HANDOFF.md` open item 8). |

## Choices made while building

| Choice | Reason |
|---|---|
| Recap and pipe-table counts live in JS even though Vale already has them. | The browser cannot run Vale. The publish review has to count them here. Vale still lints exported manuscripts and does not hold a publish. |
| Hook check is last-paragraph word count, not cliffhanger type. | Type rotation is still a house rule on [[cliffhanger-ledger]], unverified, not implemented. |
| Ledger is not a `restore_series` part. | Restore parts stay `text`, `title`, `board`, `bible`, `plan`, `episodes`. Adding `ledger` is a later restore change. A restore currently leaves the connector ledger as it is. |
| `test:packet` is a tenth npm script. | Packet rules are pure and should not hide inside `test:eval`. CONTRIBUTING.md now names it in the gate list. |
| Review fix 1: a connector body with no `ledger` field leaves the browser's ledger alone (`connectorLedger` in `app/lib/packet.mjs`). | The link read a missing field as an empty ledger (`s.ledger ?? empty`), so linking to a connector started before this PR deleted every complete STATE row in the browser. Test: `test:packet` "review 1". |
| Review fix 2: the link keeps its record of the ledger in `storyline-link-sync` (`ledgerJ`), and with no record a non-empty browser ledger that differs counts as unsent (`ledgerUnsent`). A connector at version 0 or one that went back drops the record. | With no record (first link, any reload) the connector's ledger replaced the browser's whenever the open episode was adopted, so rows typed with the link off, or in the quiet window before a reload, were lost; a rebuilt connector's empty ledger also won. Tests: `test:packet` "review 2", "review 2b"; browser rehearsal B2 to B4. |
| Review fix 3: ledger rows are sent only for episodes the connector has or this PUT sends (`ledgerIds`), and no ledger is sent while the episodes document cannot be read. | A row naming an episode the connector lacks (after a restore of `episodes`, another browser's remove, or a kept-only-here episode) made the connector refuse the whole PUT (400) every turn, so the writer's words stopped reaching it and the link showed waiting. Test: `test:packet` "review 3". |
| Review fix 4: taking the connector's ledger keeps every browser row the link does not send (`mergeLedgerIn`), and the STATE text boxes stop at the connector's limits (`maxLength`). | The page kept only half-typed cards, so a repeat, an over-long row or one naming a missing episode was deleted from the browser at the next connector change. Test: `test:packet` "review 4". |
| Review fix 5: the recap item is a craft note with no `wrong` or `right`. | The rail offers Fix whenever an item has both, and Fix writes `right` into the draft: "Previously" became "open inside the scene" in the prose. Test: `test:eval` "live review: a Previously opener blocks ... no Fix". |
| Review fix 6: `.ledger-h` uses tokens (`--sp-3xl`, `--sp-lg`, `--text-sm`, `--c-neutral-900`). | It had `#c8c8c8` and px sizes (house rule: CSS tokens only). |
| Review: `docs/reference/audio-style-rules.md` gets back the fb08fa7 content 63f33bb dropped. | 63f33bb dropped the Exposition Ceiling row, the "why it matters" reasons, the System Notification Format section and the No Blue-Box and Distinct Voice Signatures guardrails, with no reason in this plan, and added 4 em dashes. Restored, em dashes replaced, Vale rule names kept; the word-count reason follows decision 1. |
| Hard gate: "Earlier", "It had been" and "It was only" are removed from the recap blockers (`RECAP` in `app/lib/serial.mjs`). | They also start ordinary cold opens ("It had been a long night"), so they held Publish on good drafts. "Previously", "Last time" and the other recap phrases still block. There is no advisory list, so they now raise nothing here; the Vale `RecapOpening` rule is unchanged. Test: `test:eval` "recap openers". |
| The ledger as an additive field outside restore is recorded as [[0002-publish-gate-ledger]]. | CONTRIBUTING.md rule 13: hard to reverse. |

## Known risks

- Connector plus browser ledger round-trip **passed** 2026-12-13. Record: `docs/plans/2026-12-13-gate-packet-ledger/rehearsal.md`. HTTP GET has `ledger` but not `packet`; packet was computed with `episodePacket` on that GET body. `restore_series` still has no `ledger` part. That rehearsal ran against the owner's live connector on port 4723 (marker rows `Rehearse-mxm64ptx`, `Verify-mxlkodd0`); the review rehearsal used a temp data folder on port 4753 only.
- `restore_series` does not restore `ledger` ([[0002-publish-gate-ledger]]). A restore of episodes leaves the ledger as it is (tested: `test:mcp` "ledger:" checks, review rehearsal A4), and it can then name episodes the series no longer has; the browser holds those rows back (review fix 3) instead of having every PUT refused.
- The new counted items hold the Publish button only under the hard gate (Story settings); under the default soft gate they are a warning. Under the hard gate an existing episode now waits for a person's Keep when it is outside the series range (default range now 1,500 to 1,800), opens with a recap phrase (the list no longer includes "It had been", "It was only" or "Earlier", which also start ordinary cold opens), or ends on a last paragraph over 80 words while in range.
- Two linked tabs still share one `storyline-link-sync` record (Phase 2 known limit). Ledger sync uses that same record (`ledgerJ`).
- This PR is over the "about 500 changed lines" guideline in CONTRIBUTING.md (code commit already 626 insertions). Docs for the build path add more. Split was not done after the code landed.

## Files

New: `app/ledger.jsx`, `app/lib/packet.mjs`, `app/lib/packet.test.mjs`, `app/lib/serial.mjs`, this plan.

Review: `docs/decisions/0002-publish-gate-ledger.md` (new), `docs/decisions/README.md`.

Touched: `app/assistant-link.js`, `app/create/episode/page.jsx`, `app/episode.css`, `app/story.js`, `app/lib/review.mjs`, `app/lib/store-core.mjs`, `app/lib/store.test.mjs`, `app/lib/eval/eval.test.mjs`, `app/lib/eval/fixtures.mjs`, `app/lib/eval/score.mjs`, `mcp/storyline-mcp.mjs`, `mcp/test.mjs`, `mcp/README.md`, `package.json`, `CONTRIBUTING.md`, `HANDOFF.md`, `AGENTS.md`, `docs/log.md`, `docs/CLAUDE.md`, `docs/index.md`, `docs/operations/running.md`, `docs/co-writer-governance.md`, `docs/concepts/episode-architecture.md`, `docs/reference/audio-style-rules.md`, `docs/reference/cliffhanger-ledger.md`.

## Verification

Named in the PR Checks section, quoted from a fresh run, not summarised. Browser STATE persist: screenshots under the project store `media/state-tab-*.png` (not in this repo).
