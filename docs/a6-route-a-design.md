---
title: "A6 Route A real-AI layer: build design"
type: history
created: 2026-11-12
updated: 2026-12-29
sources:
  - code: mcp/storyline-mcp.mjs
  - code: app/assistant-link.js
  - code: app/create/episode/page.jsx
  - code: app/feedback.jsx
  - code: app/lib/review.mjs
  - code: app/voice.css
verified_at: a399ffa
---

# A6 — Route A real-AI layer: build design

Historical design note from 2026-11-10; kept for the record, not updated.

**Status:** design, approved to build 2026-11-10. Scope: full A6 (real draft + real judgment items + round-trip), model-agnostic.
**Repo:** `C:\Users\alima\Code\writers-lounge` (the Next.js static-export app). NOT the Dropbox single-HTML studio.

## The shape of Route A (why this design)

Two surfaces meet only through the series file:
- the **studio** (browser, static export, cannot call a model), and
- the **attached Claude** driving the **MCP connector** (`mcp/storyline-mcp.mjs`).

`app/assistant-link.js` is already a two-way loop: it pushes the writer's `text/title/board` and, via `adopt(s) -> apply(s)`, pulls the assistant's changes back into the editor. So the **draft round-trip already works for `text`**. What does not cross the link today: the **bible** (canon) and the **real review items** the co-writer produces. A6 closes those two gaps and keeps an honest fallback.

## Non-negotiable honesty rules (the thesis)

The real-AI layer must do **less, visibly, with receipts** — never more than the deterministic layer was allowed.

1. **Nothing auto-applies.** Every change to the draft is a human click (existing Fix/Keep/Route/Discuss). The co-writer never edits the draft except through `write_episode`/`replace_passage`, which the human sees via the link and can reject (kept in Notes).
2. **The co-writer never clears its own items.** `post_review` writes items with `status:"open"` only. It may not write `fixed`/`keep`/`routed`/`reviewed`. Only the human, in the studio, moves an item out of `open`.
3. **Provenance is visible.** When the rail renders co-writer items it shows a banner naming the source as the real-AI co-writer; when it renders the deterministic count it says so. A reader can always tell which engine produced an item.
4. **Unverifiable stays unverified.** Narrative-continuity and factual claims the co-writer is unsure of go to **tier 3** (human), not tier 2 auto-fix. The co-writer must not invent a correction it cannot ground; tier-2 items must carry a concrete `source`.
5. **Fallback says so.** With no connector/aiReview present, the studio shows the deterministic count (or scripted draft) and states plainly that it is the counted/scripted demo, with how to get the real layer.

## Data shapes

### Series file (`mcp/storyline-mcp.mjs` `blank()`)
Add two fields (keep version/history/commit semantics unchanged):
```
bible: []        // array of { id?, name, aka?, note? } — canon the co-writer and review read
aiReview: null   // null until the co-writer posts; then the object below
```
`aiReview` object (the A3 three-tier shape, plus provenance):
```
{
  tier1: [ { id, label, why } ],
  tier2: [ { id, span, wrong, right, why, source, status:"open", blocks? } ],
  tier3: [ { id, line, why, source, status:"open" } ],
  words,                 // number, optional
  by: "assistant",       // provenance
  at: <epoch ms>,        // when posted
  baseVersion: <number>  // series version the review was run against (staleness signal)
}
```
Item shapes are identical to `app/lib/review.mjs` so the rail renders them unchanged. `status` is always `"open"` on post (rule 2).

## Connector changes (`mcp/storyline-mcp.mjs`)

1. **`blank()`**: add `bible: []`, `aiReview: null`.
2. **GET `/series`**: include `bible` and `aiReview` in the JSON the browser receives (same handler that returns text/title/version/by).
3. **PUT `/series`**: accept `bible` when `body.bible` is an array of entries (validate each has a string `name`; drop unknown fields); store it on the series via the existing patch/commit. Do NOT let PUT write `aiReview` (that is the co-writer's channel, not the browser's).
4. **`review_episode` dispatch**: pass the stored bible — `reviewFor(s.text, s.board.answers||{}, range, MIN_WORDS, s.bible || [])` — so the connector review matches the editor (fixes the current no-bible gap).
5. **New tool `post_review`** (mutating; bumps version via `commit` so the link pulls it):
   - title: "Post a co-writer review"
   - description: states it writes the real three-tier review into the series for the studio to show; items must carry a source; it may only set status "open"; narrative/continuity and unverifiable claims go to tier 3; it never applies changes or clears items.
   - inputSchema: `{ review: { tier1?, tier2?, tier3?, words? } }` with the item shapes above; `additionalProperties:false`.
   - dispatch: sanitize — force every item `status:"open"`, drop any `status` the caller sent; require tier-2 items to have a non-empty `source` (else reject with a clear message); stamp `by:"assistant"`, `at:Date.now()`, `baseVersion:s.version`; store as `s.aiReview`; `commit`.
   - A companion is handled by existing tools: `check_continuity` already returns deterministic name slips. A6 first had the co-writer merge those into the tier-2 it posts (documented in the tool description); superseded by the governance layer (`docs/co-writer-governance.md`, Decision 1): the studio now runs that deterministic name-drift floor itself and puts its unresolved slips beside the co-writer's review (deduped against the co-writer's tier-2), so the co-writer no longer folds them in and the `post_review` description no longer says to. `check_continuity` stays available to see the current drift state.
6. **Tests (`mcp/test.mjs`)**: bible round-trips through PUT→GET; `review_episode` returns continuity items once a bible is stored; `post_review` stores items, forces status open (reject a sneaked-in `fixed`), rejects a tier-2 item with no source; tool count/name-list assertion updated (now 9 tools).

## Browser changes

### `app/assistant-link.js`
- PUT payload: include `bible` so the writer's canon reaches the connector (send on connect and when the bible changes).
- `apply(s)`: the page's apply handler also ingests `s.bible` and `s.aiReview` (see page).

### `app/create/episode/page.jsx`
- The link `apply` callback (currently sets text/title) also: if `s.bible` present and differs, set the bible state + persist; if `s.aiReview` present, set it into a new `aiReview` state.
- **Active review selection:** the Feedback rail shows the co-writer review when `aiReview` exists (and is not stale vs the current text — if stale, label it stale and offer re-review), else the deterministic `reviewData`, else the pre-review `feedbackFor` list.
- **Gate:** `openBlockers` counts blockers from the **active** review object (aiReview when shown, else reviewData). Same Fix/Keep/Route/Discuss handlers operate on whichever is active (they patch by tier+id; point them at the active set).
- **Provenance + fallback copy** passed to the rail:
  - co-writer active: banner "Review by your co-writer — a real AI read this draft. You approve every change."
  - deterministic active: line "Counted review (no AI read this). Turn on the assistant link and ask your co-writer to review for real continuity and judgment."
- Fix the stale toasts: with the link ON, routing/discuss text reflects that the co-writer will see it through the link; with the link OFF, say the link is off and how to turn it on. No copy may promise a "thread" that does not exist — describe the link, which does.

### `app/feedback.jsx`
- Accept an optional `provenance` prop ({ kind: "cowriter"|"counted", stale?, note }) and render the banner/fallback line above the tiers. Items themselves already carry `source`; no per-item shape change.

## Drafting (mostly already wired)

- Link ON: the writer asks their attached Claude to draft; `write_episode` lands it; the link adopts it into the editor. The studio's "Write" button keeps producing the **scripted** draft as the studio's own capability, now labeled: "Scripted demo draft. With the assistant link on, ask your co-writer to write the episode and it appears here."
- Link OFF: scripted `draftScenes`, labeled scripted demo.
- No new generation path in the browser (it cannot call a model); A6 drafting = honest labeling + the existing adopt path.

## Build batches (each browser- or test-verifiable)

1. **Connector + series file + tests** — all `mcp/` changes above. Gate: `npm run test:mcp` green.
2. **Link + rail provenance/fallback** — `assistant-link.js`, `page.jsx` active-review + gate + copy, `feedback.jsx` banner. Gate: `npm run build`; browser-verify by seeding `aiReview` (and the counted fallback).
3. **Drafting disclosure + stale-copy fix** — labels on Write + routing/discuss copy. Gate: build + browser.

## Verification notes

- The studio can be fully verified for: bible round-trip, rendering seeded `aiReview` with provenance, the counted fallback and its disclosure, the gate reading the active review, and all human-approval handlers.
- What only the owner can verify (by running the connector with a live Claude): the *quality* of the real draft and the real items. The wiring, provenance, fallback, and gate are verified here; the model output is verified by use.

## Addendum A — Batch 1 outcome & refinement decisions (2026-11-10)

Batch 1 landed: `blank()` has `bible`/`aiReview`; GET returns them; PUT accepts a sanitized `bible` (never `aiReview`); `review_episode` uses `s.bible`; `post_review` forces `status:"open"`, rejects unsourced tier-2, stamps `by/at/baseVersion` after the caller's fields. `test:mcp` = 50 (49 where no non-loopback IPv4). Stress-tested with 10 mutants (9 caught, 1 equivalent).

Decisions on the heads-ups, folded into the remaining batches:

**Batch 1.5 — connector refinements (test-verified):**
1. **`get_series` (`view()`) exposes `bible` and `aiReview`.** The co-writer must read canon and its own prior review. Additive to the tool output.
2. **Keep the 409 body carrying `bible`+`aiReview`** (Batch-1 deviation is correct): `adopt(data)` on 409 advances the browser version, so the review must ride that body or it is lost.
3. **Staleness fingerprint.** `post_review` stamps `reviewedLen` (= `s.text.length`) and `reviewedHash` (a cheap deterministic hash of `s.text`) into `aiReview`. The page marks a review stale when the current draft's fingerprint differs. Version numbers are NOT a staleness signal (bible PUTs and the post itself bump version).
4. **Null / non-object PUT body → 400**, not a process crash (pre-existing bug; one guard after `JSON.parse`). Add a test.
5. **Per-item validation in `post_review`:** every item needs a string `id`; tier-1 needs `label`+`why`; tier-2 needs `why`+`source`; tier-3 needs `line`+`why`. Reject with a clear message (nothing stored). Keeps malformed model output off the UI.
6. Tier-1 items keep `status:"open"` harmlessly (rail ignores tier-1 status); no change.

**Batch 2 — browser (link + rail), honesty-critical rules:**
- **Human-status merge, persisted.** The page keeps a map `{ id -> { status, sig } }` of human-resolved items in localStorage (key `storyline-ai-review-status`), where `sig` is a signature of the item's identifying content (tier-2: `wrong|right|why`; tier-3: `line|why`). On each incoming `aiReview` (all items arrive `open`), apply the map: if an id has a human status AND the incoming item's `sig` is unchanged, restore that status; otherwise the item is `open` (new or changed by the co-writer). Items the co-writer dropped simply vanish. This preserves human decisions across re-reviews AND reloads (also closes the old "hard gate re-blocks on reload" gap for the AI path). Fix/Keep/Route/Reviewed write both the in-memory item and this map.
- **`connect()` ingests `bible`+`aiReview` from the initial GET on every branch** (incl. `fresh`/`resumed`), so a review posted while the link was off is pulled on reconnect.
- **Non-text 409:** when a 409 `data.text === synced.current.text` (a bible/review bump, not a text change), re-PUT on the new version and keep typing, instead of adopting + "assistant changed the story" + Notes.
- **Empty-card-safe bible diff:** the page compares the *sanitized* local bible (drop `name:""` cards, as the connector does) against the server bible when deciding to push/pull, so a half-typed "Add character" card is never overwritten.
- **PUT sends `bible`** on connect and when the (sanitized) bible changes.
- **Active review + provenance + fallback + gate** as in the main doc; `openBlockers` reads the active review (co-writer when shown, else deterministic).

## Addendum B — Batch 1.5 outcome & Batch 1.6 decisions (2026-11-10)

Batch 1.5 landed: `get_series` exposes `bible`+`aiReview`; `post_review` stamps `reviewedLen`+`reviewedHash` (FNV-1a 32-bit over UTF-16 code units, unsigned int — editor must match: `h=0x811c9dc5; for each charCode: h=Math.imul(h^c,0x01000193); return h>>>0`; vectors `""`->0x811c9dc5, `"foobar"`->0xbf9cf968); null/non-object PUT body -> 400 (no crash); per-item validation (id + tier core fields). `test:mcp` = 59 (58 where no non-loopback IPv4). 29 mutants, all caught.

**Batch 1.6 — connector honesty + robustness (test-verified):**
1. **`GET //` (bad URL) must not crash the connector.** Wrap the `new URL(req.url, base)` parse in try/catch; on failure `send(400)` and return. Test: `GET //` (and other malformed paths) -> 400, connector stays up.
2. **`check_continuity` defaults to the stored bible** when the `bible` argument is absent (explicit argument still overrides). Returning `items:[]` because no bible was passed reads as a false "no drift." Test: with a stored bible and no arg, a drifted name is flagged.
3. **Tier-3 items require a non-empty `source`** in `post_review` validation (same rule as tier-2). Keeps the "receipts" discipline on human-routed items.
4. **Reject duplicate item `id`s within a tier** in `post_review` (clear message naming the tier + id). The page's human-status merge and the rail both key by id; duplicates corrupt both.

**Known limitation, documented not fixed (governance-layer thread):** `reviewedHash` is the draft at *post* time, not the draft the co-writer *read*. It detects an edit made *after* the review posts, not one made *during* the review (before the post lands). The honest fix is an optional `expected_version` on `post_review` that fingerprints that version's text from `history`; it is deferred to the co-writer governance layer, where the skill will instruct the co-writer to pass what it read. Until then the studio's stale banner is a best-effort signal, not a guarantee.

**Closed, 2026-12-29 (dated note; the text above stays as it was):** `post_review` now requires `base_version`, the version the co-writer read, and refuses any other version with nothing stored, so the stamp is the text at the version the co-writer names. The 409 hands the current text back so a careful co-writer has it; a client that echoes the version without reading cannot be caught by any connector. It is required rather than optional, and a mismatch is refused rather than fingerprinted from `history` (the ChatGPT review of 2026-12-28 reproduced the gap). See [[co-writer-governance]] (note of 2026-12-29) and `docs/plans/2026-12-29-post-review-version-check/plan.md`.

## Addendum C — Batch 2a outcome, Batch 2b scope, deferrals (2026-11-10)

Batch 2a landed (app/assistant-link.js, app/create/episode/page.jsx, app/feedback.jsx, app/voice.css); `build` exit 0; verified e2e against the real connector via a control harness. Accepted deviations (all correctness/honesty-positive): a separate non-destructive `ingest(s)` for fresh/resumed branches (plain `apply(s)` would revert the writer's newer text); bible-pull safety (never pull empty over non-empty, never push empty over non-empty on connect, skip pull while unsent bible edits); Notes guard (bible-only collision no longer dumps the episode into Notes); `shapeReview` (defends tier arrays + span/wrong/right/blocks so malformed co-writer output can't blank the page); `fixItem` found-check on the co-writer review (refuses to mark "fixed" if the span isn't in the draft, so a blocking item can't clear the gate without a real change); `reviewAgain` on the co-writer rail toasts how to ask for a new review instead of running a counted spinner. The non-text 409 uses both conditions OR'd, title-guarded.

**Batch 2b — honesty-critical, NECESSARY (not refinement):**
- **Persisted human-status merge.** Replace 2a's `aiKey` wholesale-reset with the map rule from Addendum A: localStorage `storyline-ai-review-status` = `{ id -> { status, sig } }`, `sig` = tier-2 `wrong|right|why`, tier-3 `line|why`. On each incoming `aiReview` (all items arrive `open` from the connector), applied inside `ingest` where `setAiReview` is called: if `map[id]` exists AND `sig` matches, restore the human status; else `open`. Fix/Keep/Route/Reviewed on a co-writer item write `map[id] = {status, sig}` and persist. Preserves decisions across re-posts (content-unchanged) AND reload; only a co-writer change to that exact item reopens it. Also closes the old "hard gate re-blocks on reload" gap for the AI path.
- **Staleness.** Add `fingerprint()` to the page (exact FNV-1a, must match the connector byte-for-byte: `h=0x811c9dc5; for each charCode: h=Math.imul(h^c,0x01000193); return h>>>0`). When `aiReview` is shown, `stale = aiReview.reviewedHash != null && (fingerprint(text) !== aiReview.reviewedHash || text.length !== aiReview.reviewedLen)`. Pass `provenance.stale`; the rail shows a sub-banner ("This review was run on an earlier draft — ask your co-writer to review again"). Under the HARD gate a stale review blocks like "not reviewed" (`gateReason`: draft changed since the review; review again). Under the soft gate it warns only.

**Deferred to the governance-layer thread, FLAGGED to the user (thesis calls, not mine to settle silently):**
- **Deterministic floor coexistence.** When a co-writer review is shown, the deterministic continuity check no longer contributes to the gate. A6 acceptance does not require coexistence; building the merge-into-display now would be over-reach. The thesis question — should the mechanical floor always hold when the AI layer is on — is the user's. Until decided, document that the AI review replaces (not augments) the deterministic review while shown.
- **Authority-gate semantics.** "Route to co-writer" and "Discuss" on a blocking item clear the gate, but the co-writer is the same AI that raised the item; only "Mark reviewed" is human verification. Whether routing-to-AI should satisfy a fact-track authority gate is a governance decision.

**Batch 3 (copy) absorbs these small 2a leftovers:** the counted-review banner says "turn on the assistant link" even when the link is on (make it link-aware); a review-only poll still toasts "Your assistant changed the story" (assistant-link.js poll path); plus the drafting-disclosure labels.

**Infra note (not A6):** `.claude/launch.json` runs `npm run dev`, but `package.json` has no `dev` script; the dev-server preview is served from `out/` via a harness instead. A `dev`/serve script could be added later.

## Addendum D — connector complete (2026-11-10)

All connector work for A6 is done: `test:mcp` = **72** (71 where no non-loopback IPv4); 58/59 mutants caught (1 equivalent). Guarded against every request/message-reachable crash: bad URL, non-object/non-JSON PUT body, failing save (500), and malformed stdio lines (per-message isolation, id-bearing internal error). Audit: 64 HTTP probes, 284 stdio lines, 1,200 fuzzed messages, 18 corrupted files.

**Declined, documented as a known limitation (not protocol-reachable, so out of scope):**
- **Deep-nesting GET crash.** A `series.json` hand-edited to ~thousands of levels deep makes the GET `JSON.stringify` throw `RangeError` (exit 1). No request or message can create that state — `post_review` refuses deep nesting before storage, and a normal post heals the file. A verified `send()` serialize-guard exists if ever wanted; not applied. (Gold-plating: the trigger is a human corrupting their own local file.)
- **EPIPE on closed stdout.** If the MCP client closes stdout but leaves stdin open, the next write exits code 1 — that is the client having gone away; left as-is.

## Addendum E — Batch 2b outcome (2026-11-10)

*Dated note, 2026-12-29 (the text below stays as it was):* the human-status map and the sanctioned fingerprint are kept with each episode, as `aiReview.decisions` and `aiReview.sanction` in `storyline-series`; the `storyline-ai-*` keys named here are the older ones, read once at migration. `fixItem`'s found-check is now `applyFix` in `app/lib/gate.mjs` for every item, the counted review's as well as the co-writer's ([[co-writer-governance]], `docs/plans/2026-12-29-editor-safety/plan.md`).

Batch 2b landed (page.jsx, feedback.jsx, voice.css); `build` exit 0; reviewed in-source by the lead (merge helpers L76-109, ingest L385-388, setItem/handlers L494-525, gate L536-547). 16 unit checks slicing the real `fingerprint`/merge helpers (incl. page-hash == connector-stamp on 5 text kinds) + 5 e2e, all pass. Accepted deviations: map key is `<tier>:<id>` (connector only guarantees per-tier id uniqueness); a restored status must also be handler-settable (else a corrupt value is an open-looking silent gate bypass). Honesty guards confirmed present: sig+whitelist restore, `fixItem` found-check, `!stale` required under the hard gate.

**Flagged to the user (governance-tunable, not settled):** under the hard gate, a writer's own Fix changes the draft, so the co-writer review goes stale and a fresh review is required before publishing. Correct for strict fidelity; whether applying the co-writer's *own* suggested `right` should count as invalidating is a governance call. Also: the status map is never pruned and isn't scoped per series/review (~200-400 B/resolved item) — fine for the single-episode studio; revisit if it grows.

## Deferred (noted, not in this build)

- Episode `status` in the series file (spec :54) — separable; localStorage status already works.
- The co-writer **governance layer** (a skill/instruction set that makes the attached Claude follow the honesty rules above) — the next design thread after this seam lands. The connector tool descriptions carry the rules as a first line of governance; a skill is the stronger enforcement.
- Route B (backend, any provider) — deferred until public, agent-free use.
