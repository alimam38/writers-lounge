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

## Known risks

- Connector plus browser ledger round-trip (link on, STATE edit, connector `get_series.packet`, reload) is **not verified** live. Unit tests cover packet, store, MCP GET packet, and PUT ledger validation. Browser STATE persist after reload was verified on this machine (local Chrome, CDP 9222).
- `restore_series` does not restore `ledger`. A restore of episodes without a later ledger part can leave state/threads that name old ids; PUT then refuses a bad ledger. Not verified against a live restore.
- Two linked tabs still share one `storyline-link-sync` record (Phase 2 known limit). Ledger sync uses that same record (`ledgerJ`).
- This PR is over the "about 500 changed lines" guideline in CONTRIBUTING.md (code commit already 626 insertions). Docs for the build path add more. Split was not done after the code landed.

## Files

New: `app/ledger.jsx`, `app/lib/packet.mjs`, `app/lib/packet.test.mjs`, `app/lib/serial.mjs`, this plan.

Touched: `app/assistant-link.js`, `app/create/episode/page.jsx`, `app/episode.css`, `app/story.js`, `app/lib/review.mjs`, `app/lib/store-core.mjs`, `app/lib/store.test.mjs`, `app/lib/eval/eval.test.mjs`, `app/lib/eval/fixtures.mjs`, `app/lib/eval/score.mjs`, `mcp/storyline-mcp.mjs`, `mcp/test.mjs`, `mcp/README.md`, `package.json`, `CONTRIBUTING.md`, `HANDOFF.md`, `AGENTS.md`, `docs/log.md`, `docs/CLAUDE.md`, `docs/index.md`, `docs/operations/running.md`, `docs/co-writer-governance.md`, `docs/concepts/episode-architecture.md`, `docs/reference/audio-style-rules.md`, `docs/reference/cliffhanger-ledger.md`.

## Verification

Named in the PR Checks section, quoted from a fresh run, not summarised. Browser STATE persist: screenshots under the project store `media/state-tab-*.png` (not in this repo).
