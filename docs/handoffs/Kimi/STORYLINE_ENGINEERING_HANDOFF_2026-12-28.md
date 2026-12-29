---
title: "Storyline engineering and development handoff, 28 December 2026 (Kimi)"
type: handoff
created: 2026-12-28
updated: 2026-12-28
sources:
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/.claude/scripts/docs-lint.py
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/.github/workflows/checks.yml
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/AGENTS.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/CONTRIBUTING.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/HANDOFF.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/assistant-link.js
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/gate.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/link-merge.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/packet.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/packet.test.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/series-doc.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/shapes.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/store-core.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/store.js
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/docs/log.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/docs/operations/recovery.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/docs/operations/running.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/mcp/restore.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/mcp/series-file.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/mcp/storyline-mcp.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/mcp/test.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/package.json
verified_at: 365776e
---

> Review by Kimi; kept for the record, not updated.

# Storyline Engineering and Development Handoff

**Prepared for:** Engineering and Development Team  
**Product owner:** Aliman Neal  
**Repository:** https://github.com/alimam38/writers-lounge  
**Reviewed commit:** `365776e80796c8faf54b6b8bfd8f61e79afac646`  
**Reviewed commit date:** 2026-12-14  
**Handoff date:** 2026-12-28  
**Status:** Ready for triage. Current-state findings are verified; novel-mode schemas and milestones are proposed and require owner/engineering approval.

---

## 1. Purpose

This handoff consolidates:

1. The repository review and verification results.
2. The evaluation of the supplied Gemini novel-writing workflow, pipeline, review, and prompt documents.
3. The defects and operational debts that should be resolved before expansion.
4. The proposed novel-mode architecture, schemas, connector operations, and model-runner boundary.
5. A PR-sized implementation sequence with acceptance criteria and release gates.
6. The repository's required engineering, documentation, review, and recovery practices.

No production source files were changed during the review. This document is a handoff and implementation specification, not evidence that the proposed functionality already exists.

### Status vocabulary

- **Verified current:** observed in the reviewed source or test output.
- **Observed defect:** reproduced during verification or explicitly recorded as a known limit in the repository.
- **Proposed:** recommended future design; not yet approved or implemented.
- **Deferred:** intentionally excluded from the initial novel-mode implementation.

---

## 2. Executive direction

Keep Storyline's local-first architecture and governance. Add a configurable novel profile, structured craft records, richer scene and continuity data, explicit canon approval, and a local model runner.

Do not replace the current connector with the attached Python pipeline. Do not introduce PostgreSQL, pgvector, Neo4j, rerankers, or additional local models as initial dependencies.

The recommended order is:

1. Eliminate the reproduced connector defect and known synchronization/data-loss paths.
2. Add novel foundations without requiring an AI provider.
3. Deliver a one-chapter Gemini vertical slice with human manuscript and canon approval.
4. Evaluate quality on a golden set.
5. Complete storage scaling before a long-form production rollout.
6. Add retrieval only when labeled measurements demonstrate a need.

---

## 3. Verified current product

Storyline is a local-first serialized-audio fiction studio consisting of:

- A Next.js 15 static-export browser application.
- Browser persistence centered on `localStorage`.
- A localhost-only Node MCP connector and browser editor link.
- An evaluation harness and deterministic editorial/publishing checks.

The static browser application does not hold model API keys or make direct model calls. The connector is the model-facing writing boundary.

### Existing capabilities worth preserving

- Versioned connector state and expected-version checks.
- Content hashes and stale-write refusal.
- Multi-episode series document with stable episode IDs.
- Storyboard, story bible, episode plans, and draft requests.
- Character/power state and open-thread ledger.
- Continuity/drafting packets.
- Deterministic publish-gate checks.
- AI-review provenance, source fingerprints, and stale-review behavior.
- Human-only clearing of review findings and publication status.
- Backups, snapshots, history, restore previews, and typed `RESTORE` confirmation.
- Shared pure validation modules used by browser and connector code.
- Extensive focused Node test suites and GitHub Actions checks.

### Current data model

The current browser series document is schema 2:

```js
{
  schema: 2,
  episodes: [
    {
      id,
      title,
      text,
      status: { status, publishedAt },
      plan,
      beat,
      arc,
      aiReview,
      createdAt,
      updatedAt
    }
  ],
  currentEpisodeId,
  migratedAt
}
```

Important semantics:

- Episode order is array order.
- Episode number is derived from array position and is not stored.
- Episode IDs are stable identity.
- Existing plans permit one to five scenes.
- Existing arcs use values `0..3`.
- The current complete threshold is 1,000 words.
- Existing audio behavior includes recap, hook, dialogue, and length conventions.

These constraints should become profile policy rather than globally relaxed rules.

### Current packet semantics

`app/lib/packet.mjs` intentionally includes:

- State recorded at the current episode.
- Threads that close during the current episode.

Tests in `app/lib/packet.test.mjs` explicitly require this. Do not change it silently to match a different drafting interpretation. Add explicit `preDraft` and `postApproval` modes instead.

---

## 4. Repository map

| Area | Purpose |
|---|---|
| `app/create/episode/` | Main episode editor and review workflow |
| `app/create/map/` | Series map and episode ordering |
| `app/store.js` | Browser storage boundary |
| `app/lib/store-core.mjs` | Storage registry and pure storage rules |
| `app/lib/series-doc.mjs` | Schema 2 series document, migration, immutable updates |
| `app/lib/shapes.mjs` | Shared browser/connector shape validation |
| `app/lib/packet.mjs` | Current episode drafting packet |
| `app/lib/gate.mjs` | Deterministic publishing floor |
| `app/lib/eval/` | Evaluation and style-gate tooling |
| `app/assistant-link.js` | Browser-to-connector live link |
| `app/lib/link-merge.mjs` | Browser/connector merge ownership and behavior |
| `mcp/storyline-mcp.mjs` | MCP tools, local HTTP link, persistence, restore entry points |
| `mcp/series-file.mjs` | Connector series-file rules and migration |
| `mcp/restore.mjs` | Restore planning and validation |
| `mcp/test.mjs` | Connector, honesty-rule, link, and recovery tests |
| `docs/decisions/` | Architecture and policy decision records |
| `docs/operations/recovery.md` | Recovery contract |
| `docs/operations/running.md` | Running and verification procedures |
| `CONTRIBUTING.md` | Required team workflow |
| `HANDOFF.md` | Repository running state, with noted documentation drift |

---

## 5. Verification report

### Environment

- Node: `v24.21.0`
- npm: `11.12.1`
- Review copy: shallow clone of the public repository
- Reviewed commit: `365776e80796c8faf54b6b8bfd8f61e79afac646`

### Commands executed

```bash
npm ci

for s in $(node -e "console.log(Object.keys(require('./package.json').scripts).filter(k => k.startsWith('test:')).join(' '))"); do
  npm run "$s" || exit 1
done

npm run build
PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .
npm audit --json
```

The connector suite was rerun independently to check reproducibility.

### Results

| Check | Result |
|---|---|
| Dependency installation | Passed |
| Production build | Passed with Next.js `15.5.29` |
| Static generation | 10 pages generated |
| Episode route first-load JS | 166 kB |
| Other 15 test suites | Passed |
| `test:mcp` | Failed twice at the same point: 147 passed, 1 failed |
| Terminal connector error | `Error: read ECONNRESET` |
| Docs lint | Exit 0; no broken links, orphans, frontmatter, or citation failures |
| Docs freshness | 22 unverified pages, primarily due to shallow history |
| Docs notes | 34 cited-file notes; triage separately from product defects |
| npm audit | 3 packages/issues reported: 1 moderate, 2 high |

### Evidence files

Relative to this handoff:

- `test-mcp-rerun.log`: connector rerun and reproduced terminal failure.
- `remaining-checks.log`: all other test suites, production build, and docs lint.
- `npm-audit.json`: dependency advisory details.
- `repo/`: reviewed source snapshot.
- `additional-considerations/`: supplied material evaluated during the review.

### Dependency findings

- Direct `next` advisory is moderate through PostCSS.
- PostCSS advisories include high-severity findings.
- Automatic full remediation requests Next `16.5.3`, a semver-major upgrade.
- `sharp`/native image dependency advisories have a nonbreaking fix path.

Do not use `npm audit fix --force`. Apply the nonbreaking native dependency fix independently and validate the Next major upgrade with the full test and browser suite.

### Review limits

This was a code, documentation, test, build, and dependency review. It was not an exhaustive line-by-line UI review, complete browser rehearsal, live Gemini API test, or full security audit.

---

## 6. Immediate defects and risks

### P0: Oversized PUT resets the reusable connection

**Observed defect.**

At `mcp/storyline-mcp.mjs:999`, the connector writes a `413` response and immediately calls `req.destroy()` when the request exceeds the PUT cap.

At `mcp/test.mjs:1415-1417`, the test accepts either:

```js
big.status === 413 || big.status === 0
```

Status `0` masks a connection reset as a successful refusal. The oversized-PUT check therefore prints PASS, but the run later terminates with `ECONNRESET`.

Required correction:

1. Reject only once.
2. Stop buffering after the cap.
3. Drain/discard the remainder safely, or deliberately use a documented `Connection: close` strategy.
4. Do not destroy a reusable connection after writing a normal response.
5. Require an actual `413` in the test.
6. Assert that a normal PUT immediately afterward succeeds.
7. Retain the assertion that no oversized content was saved.

### P0: Multi-tab Notes overwrite

**Repository-known data-loss risk.**

Two linked tabs share one sync record, allowing Notes to be overwritten by the last tab. Add a full two-tab regression and correct per-tab/sync ownership rather than only changing UI behavior.

### P0: Unstable migration ID on failed backup

**Repository-known migration risk.**

When the pre-migration copy cannot be written, the migrated episode ID is not stable across the failure/retry path. The fix must preserve text and identity and must not silently continue without the required recovery copy.

### P0: Ledger sync record can drop on reconnect

**Repository-known reconnect risk.**

On an open-episode-missing reconnect, `ledgerJ` can be dropped. A removed row can return. Add a regression for the complete reconnect sequence and verify that deletions remain deletions.

### P1: Runtime and documentation drift

- `package.json` declares Node `>=20`.
- `test:scaffold` documentation requires Node 22.7 or newer.
- `HANDOFF.md` still says CI and the PR template are pending in PR #24, but both exist at the reviewed commit.
- Docs lint remains advisory in CI.

Align the declared engine with actual test requirements, refresh current-state documentation, and make docs lint blocking after intentionally handling full-history/freshness behavior.

### P1: Browser rehearsal is not checked in

The contribution rules require browser and live rehearsals for data-loss-surface changes. Check in a repeatable harness and save outputs with relevant PRs.

### P1: Style-gate authority is undecided

Vale/style-gate work exists, but it is not wired into the publishing gate. The owner must decide whether it is off, advisory, or blocking. The UI, connector, and CI must present the same answer.

### P1 before long-form production: Storage scaling

History stores full series copies and saving uses synchronous whole-file writes. Browser `localStorage` also limits practical manuscript size. This is acceptable for the current serial scope and a small pilot, but not for 100+ chapters plus reviews, canon records, and run artifacts.

Use incremental persistence and compact history before long-form production. Do not add large model artifacts to the main browser series value.

---

## 7. Evaluation of supplied Gemini material

### Adopt

- Versioned core rules.
- Character voice cards and approved dialogue examples.
- Scene cards.
- Versioned style guidance.
- Fresh, bounded prompt assembly.
- Character-knowledge tracking.
- Evidence-backed state changes.
- Human approval before canon mutation.
- Separate continuity, voice/dialogue, prose, and beat critiques.
- Deterministic glossary/repetition checks as an augmenting floor.
- Golden chapters with seeded flaws.
- Style provenance and author-approved source text.

### Adapt

| Supplied idea | Required adaptation |
|---|---|
| Maximum five chapters per batch | Configurable policy; initial implementation generates one chapter |
| Save the Cat positions | Planning aid or warning, not a universal hard constraint |
| Upgrade-path compliance | Support multiple progression types; do not require literal power advancement |
| Banned phrases | Usually warn; avoid automatic prose rewriting |
| Attached skill prompts | Convert to versioned application templates; remove install/file/fetch side effects |
| Direct critique plus revised prose | Separate structured findings from manuscript revision |
| “De-AI” language | Reader-focused craft quality, not detector evasion |

### Defer

- PostgreSQL/pgvector as week-one infrastructure.
- Neo4j without a measured multi-hop requirement.
- Clotho-4B, rerankers, and audio intake as core dependencies.
- A second append-only canon database beside the current series store.
- Automatic graph operations trusted directly from model output.

### `novel_pipeline.py` is not production-ready

Concrete limitations:

- Placeholder API key.
- No timeout, cancellation, retry/backoff, exception handling, usage/cost logging, or persistence.
- No validation of start/end range or the stated five-chapter maximum.
- System instructions concatenated into user content.
- Verification answers mixed with manuscript output.
- Critique findings mixed with revised prose.
- Status extraction truncates source text to 5,000 characters.
- Critique truncates `str(cards)` to 6,000 characters.
- JSON MIME type without an explicit response schema and local validation.
- No exact source hash, evidence offsets, expected versions, idempotency, or human approval.
- No safe connection to Storyline's backup, restore, and review model.

Use the conceptual sequence only. Implement against Storyline's versioned connector and shared validation boundary.

---

## 8. Proposed target architecture

### Non-negotiable decisions

1. Additively migrate the current series document to schema 3.
2. Default existing projects to `audio_serial` with unchanged behavior.
3. Use stable IDs, never chapter numbers, as canonical identity.
4. Keep one authoritative story store.
5. Treat canon projection as derived data, not an editable second source.
6. Keep unapproved proposals invisible to drafting.
7. Keep canon approval and publication in the Studio, not in model-callable tools.
8. Extend backup, restore, and link-merge behavior with every new durable field.
9. Keep the model provider outside the browser.
10. Generate one chapter at a time initially.
11. Require structured output and local schema validation.
12. Record run provenance without storing credentials or hidden model reasoning.

### Authority matrix

| Data/action | Authority |
|---|---|
| Project profile | Studio/writer |
| Writer-managed craft cards | Studio/writer |
| Episode text and scene cards | Shared through versioned writes |
| Model critique and canon proposals | Connector/runner |
| Critique clearance | Studio/writer |
| Canon decisions and commits | Studio-initiated, connector-validated |
| Canon projection | Deterministically derived |
| Publication | Studio/writer |
| Model credentials | Local runner environment only |

“Studio-only” is a local single-writer trust boundary. It is not multi-user authentication.

---

## 9. Proposed schema 3

The shapes below are specifications for shared pure validators, not permission to bypass validation with raw JSON.

### Series-level additions

```js
{
  schema: 3,
  profile: {
    type: "novel", // audio_serial | novel
    revision: 1,
    policies: {
      targetWords: { min: 2000, target: 3000, max: 4500 },
      maxScenes: 12,
      generationBatchSize: 1,
      requireRecap: false,
      requireHook: false,
      dialogueChecks: false,
      completionWords: 2000,
      styleGate: "advisory", // off | advisory | blocking
      craftRuleSeverity: "warning"
    }
  },
  craft: { revision: 0 },
  canon: { schema: 1, version: 0 },
  episodes: [],
  currentEpisodeId,
  migratedAt
}
```

Migration requirements:

- Preserve all schema 2 text, IDs, ordering, plans, reviews, and statuses.
- Supply audio defaults when profile/craft/canon are absent.
- Write the required pre-change recovery copy first.
- Make migration idempotent.
- Keep schema 2 backup restore working.
- Add migration failure and retry tests.

### Craft records

```js
craft: {
  revision: 0,
  updatedAt: null,
  coreRules: [
    { id, revision, text, enabled }
  ],
  voiceCards: [
    {
      id,
      characterId,
      revision,
      summary,
      speechPatterns: [],
      vocabulary: { prefer: [], avoid: [] },
      emotionalTells: [],
      approvedExamples: [
        { text, sourceEpisodeId, sourceHash }
      ]
    }
  ],
  styleGuide: {
    revision,
    pov,
    tense,
    preferences: [],
    sources: [
      { episodeId, sourceHash, approvedAt, approvedBy: "writer" }
    ]
  },
  craftRules: [
    {
      id,
      revision,
      category,
      severity,
      message,
      matcher: { type: "literal", value },
      enabled
    }
  ],
  bookArcs: [],
  progressionTracks: []
}
```

Do not execute arbitrary model-provided regular expressions or scripts. Start with literal/token matchers.

### Book arcs

```js
{
  id,
  title,
  status,
  beats: [
    {
      id,
      label,
      kind,
      summary,
      targetEpisodeId, // advisory stable reference
      required: false
    }
  ]
}
```

### Progression tracks

```js
{
  id,
  subjectId,
  kind, // power, resources, relationships, knowledge, status, mystery
  label,
  levels: [{ id, label, description }],
  advancementPolicy: "advisory"
}
```

### Scene cards

```js
{
  id,
  povCharacterId,
  participantIds: [],
  locationId,
  goal,
  conflict,
  turn,
  beatId,
  threads: {
    open: [],
    advance: [],
    payoff: []
  },
  entryKnowledge: [
    { characterId, factId }
  ],
  plannedExitChanges: [],
  plannedHook,
  status // planned | drafted | reviewed
}
```

Scene order is array order. `plannedExitChanges` never mutate canon.

### Canon container

```js
canon: {
  schema: 1,
  version: 0,
  proposals: [],
  commits: [],
  projection: {
    projectionVersion: 0,
    entities: {},
    characterKnowledge: {},
    items: {},
    relationships: {},
    threads: {},
    timeline: {},
    progression: {}
  }
}
```

### Canon proposal

```js
{
  id,
  episodeId,
  sceneId: null,
  runId,
  sourceHash: "sha256:...",
  previousEpisodeId,
  baseCanonVersion,
  status, // pending | partially_accepted | accepted | rejected | stale
  deltas: [],
  createdAt,
  decidedAt: null
}
```

### Canon commit

```js
{
  id,
  canonVersion,
  baseCanonVersion,
  episodeId,
  sourceHash: "sha256:...",
  previousEpisodeId,
  origin: {
    kind: "proposal",
    proposalId,
    runId
  },
  deltas: [], // accepted immutable copies
  approvedAt,
  approvedBy: "writer"
}
```

The commit log is authoritative. The projection must be rebuildable from baseline plus commits.

### Delta variants

Initial discriminated union:

- `entity.introduce`
- `character.state`
- `character.knowledge`
- `item.custody`
- `relationship.change`
- `thread.open`
- `thread.advance`
- `thread.close`
- `timeline.fact`
- `progression.change`

Example:

```js
{
  id,
  kind: "character.knowledge",
  characterId,
  factId,
  operation: "learn", // learn | revise_belief | forget
  belief: "true", // true | false | uncertain
  value: "The letter was forged.",
  evidence: {
    quote: "The letter was forged.",
    start: 1240,
    end: 1262
  }
}
```

### Canon validation invariants

- Use SHA-256 for new source/evidence provenance; preserve existing FNV review behavior.
- Evidence offsets are UTF-16 code units matching JavaScript `slice`.
- `sourceText.slice(start, end) === evidence.quote`.
- Source text must match `sourceHash`.
- `baseCanonVersion` must match at commit time; no automatic rebase in v1.
- Pending/rejected deltas never enter drafting packets.
- Partial approval copies only accepted deltas into a commit.
- Studio `accept_as_edited` must pass the same validation and evidence checks.
- Editing approved source text marks affected canon stale.
- Reordering revalidates commits whose `previousEpisodeId` changed.
- Stale required earlier canon blocks pre-draft generation by default.
- Canon approval never publishes; publication never approves canon.
- Application code derives graph relationships from validated deltas.

### Generation-run record

Keep large artifacts in runner/connector-local storage, not in the browser series value.

```js
{
  id,
  episodeId,
  provider,
  model,
  status,
  stage,
  input: {
    seriesVersion,
    canonVersion,
    packetHash,
    profileRevision,
    craftRevision,
    promptTemplates: {
      generation: "generation@1",
      critique: "critique@1",
      extraction: "extraction@1"
    }
  },
  output: {
    draftHash,
    critiqueIds: [],
    revisionCount: 0
  },
  usage: {
    inputTokens: 0,
    outputTokens: 0,
    latencyMs: 0,
    estimatedCost: null
  },
  createdAt,
  updatedAt,
  error: null
}
```

---

## 10. Proposed connector contract

### Read-only MCP operations

| Operation | Contract |
|---|---|
| `get_story_packet` | Bounded `preDraft` or `postApproval` packet with stable IDs, relevant cards, continuity, versions, hashes, and blocking impacts |
| `list_canon_proposals` | Read pending/decided/stale proposals without changing them |
| `get_canon_impacts` | Report effects of text edits, reorder, restore, or earlier canon changes |
| `get_generation_run` | Read run status, provenance, usage, and artifact references |

Packet request:

```js
{
  episode: "ep-...",
  mode: "preDraft",
  scene: "scene-...", // optional
  include: [
    "coreRules",
    "voiceCards",
    "styleGuide",
    "sceneCards",
    "continuity",
    "previousEnding"
  ]
}
```

Packet response:

```js
{
  seriesVersion,
  canonVersion,
  packetHash: "sha256:...",
  blocked: false,
  impacts: [],
  profile: {},
  cards: {},
  continuity: {},
  sceneCards: [],
  previousEnding: null
}
```

### Model-callable writes

| Operation | Required inputs/protections |
|---|---|
| `set_scene_cards` | Stable episode, complete validated cards, `expected_version` |
| `write_episode` | Existing behavior plus optional `run_id`, `expected_episode_hash`, `idempotency_key`; draft only |
| `post_craft_review` | Episode, exact `source_hash`, structured issues, expected version, idempotency |
| `propose_canon_changes` | Episode, source hash, base canon version, run ID, validated deltas, idempotency |

Structured critique issue:

```js
{
  id,
  category, // continuity | voice | prose | beat | knowledge
  severity, // blocking | warning | suggestion
  message,
  evidence: { quote, start, end },
  suggestedChange
}
```

Generation, critique, and revision responses are separate schemas. Critique never includes revised manuscript text.

### Studio-only operations

Never advertise these as MCP tools:

- Change project profile.
- Edit writer-managed craft records.
- Accept, reject, or edit canon deltas.
- Create canon commits.
- Clear critique findings.
- Publish/unpublish.
- Restore profile, craft, or canon parts.
- Rebuild canon projection during recovery.

### Sync behavior

Do not sync `canon` as one last-writer-wins object. Extend link merge with explicit ownership:

- Connector-owned generated proposals/reviews.
- Studio-owned decisions/commits.
- Shared versioned manuscript/scene updates.
- Deterministically derived projections on both sides.

### Idempotency

For model-originated writes:

- Same key and same request returns the original result without another version increment.
- Same key and different request returns `IDEMPOTENCY_CONFLICT`.
- Timeout retries cannot duplicate drafts, critiques, or proposals.

### Error codes

- `VERSION_CONFLICT`
- `STALE_SOURCE`
- `STALE_CANON_BASE`
- `EVIDENCE_MISMATCH`
- `VALIDATION_FAILED`
- `IDEMPOTENCY_CONFLICT`
- `TOO_LARGE`

---

## 11. Local model-runner contract

Implement a local Node process with:

- A provider interface.
- Gemini as the first concrete provider.
- A deterministic fake provider for tests and CI.
- Server-side environment credentials only.
- Configurable model name.
- Timeouts and cancellation.
- Bounded retries with exponential backoff and jitter for transient errors only.
- Explicit output schemas and local validation.
- Token, latency, and cost recording when available.
- No automatic canon approval or publication.

Workflow:

```text
Studio requests draft
  -> runner reads preDraft packet
  -> provider returns manuscript-only draft
  -> deterministic checks and structured critique
  -> zero to two separate revision passes
  -> draft saved with run provenance
  -> writer approves manuscript
  -> full approved text is chunked for extraction
  -> chunk results are merged and deduplicated
  -> connector validates proposed deltas/evidence
  -> writer reviews deltas
  -> Studio creates canon commit
  -> projection rebuild and impact analysis
```

Never request or persist hidden model reasoning. Never truncate the approved manuscript to an arbitrary character limit.

---

## 12. PR-sized implementation sequence

Repository rules target branches under roughly 500 changed lines. If a proposed PR exceeds that, split schema, connector, and UI changes further while preserving a working migration at every merge.

### Milestone A: Stabilize current product

| PR | Scope | Acceptance criteria |
|---|---|---|
| 01 | Oversized PUT fix | Real `413`; reset not accepted; following PUT succeeds; no oversized content saved |
| 02 | Multi-tab Notes sync | Two-tab regression proves Notes are not overwritten by shared sync bookkeeping |
| 03 | Stable migration IDs | Failed recovery-copy write and retry preserve text and stable IDs |
| 04 | Ledger reconnect durability | Removed rows remain removed through open-episode-missing reconnect |
| 05 | Runtime/dependency/docs cleanup | Nonbreaking `sharp` fix; Node declaration aligned; current CI/handoff state corrected |
| 06 | Checked-in browser E2E | Save/reload, reconnect, review, backup, and restore rehearsals are repeatable |
| 07 | Next major evaluation/upgrade | Unit tests, build, and browser E2E pass; any deferral is explicitly documented |

**Exit gate:** reproduced connector defect and known data-loss paths are closed, with live/browser evidence attached to PRs.

### Milestone B: Novel foundations without AI

| PR | Scope | Acceptance criteria |
|---|---|---|
| 08 | Profile schema and schema 3 migration | Audio fixtures unchanged; schema 2 restore supported; migration recovery tests pass |
| 09 | Profile-driven gates | Novel lengths/scenes/hooks/recaps/dialogue rules change without weakening audio defaults |
| 10 | Craft records and Studio editors | Writer can version records; backup, link, and restore include them |
| 11 | Scene cards/book arcs/progression | Stable IDs survive reorder; advisory beats do not hard-block unrelated novels |
| 12 | Pure canon modules | Every delta kind, evidence validation, partial approval, and rebuild tested |
| 13 | Proposal connector operations | Model can propose but not approve; stale source/base and bad evidence refused |
| 14 | Studio canon review and link ownership | Accept/reject/edit works; MCP cannot forge approval; restore previews name effects |
| 15 | Packet modes and impact analysis | `preDraft` excludes unapproved state; edits/reorders identify affected later chapters |

**Exit gate:** complete manual novel workflow works with no model provider installed.

### Milestone C: Gemini vertical slice

| PR | Scope | Acceptance criteria |
|---|---|---|
| 16 | Runner shell and fake provider | Timeout, cancellation, retry, run records, and deterministic E2E tested |
| 17 | One-chapter generation | Manuscript-only output, bounded packet, idempotent draft write, run provenance |
| 18 | Structured critique/revision | Evidence-bound findings, separate revision, two-revision maximum, stale-review behavior |
| 19 | Full-text extraction and canon E2E | No truncation; chunks deduplicated; unapproved deltas absent from subsequent packets |

**Exit gate:** 5-10 chapter pilot succeeds with manuscript approval and canon approval demonstrated separately.

### Milestone D: Quality and long-form readiness

| PR | Scope | Acceptance criteria |
|---|---|---|
| 20 | Golden-set evaluation | Seeded continuity, knowledge, voice, item, thread, and beat defects produce a baseline report |
| 21 | Scalable persistence | Incremental browser/connector storage avoids full-history/full-series rewrites; synthetic 100-chapter recovery passes |

Model evaluations run on demand or nightly initially. Deterministic tests remain blocking. Do not make uncontrolled live-model output a normal CI gate.

### Optional retrieval milestone

Only after labeled evidence shows packet/context selection failures:

1. Add local lexical search or SQLite FTS.
2. Measure retrieval recall on labeled chapter/question pairs.
3. Consider embeddings only if lexical retrieval misses necessary evidence.
4. Consider graph infrastructure only for demonstrated multi-hop requirements.

---

## 13. Required test matrix

### Existing behavior and migration

- All current test scripts pass without changing expected audio semantics.
- Schema 2 migration preserves text, IDs, status, plans, ordering, and reviews.
- Schema 2 backups remain restorable.
- Migration failure/retry is idempotent and writes the required pre-change copy.
- Episode reorder and deletion retain stable identity.
- Existing MCP clients can use current tool arguments.

### Connector and sync

- Oversized PUT receives actual `413` and following request succeeds.
- Multi-tab Notes conflict regression.
- Ledger deletion reconnect regression.
- Browser/connector ownership cannot be bypassed by crafted proposals.
- Expected versions and source hashes are mandatory on new model writes.
- Idempotent retries return the original result.

### Canon

- Pending and rejected deltas are invisible.
- Partial approval applies only accepted deltas.
- Edited approvals pass full validation.
- Evidence quote/hash/offset mismatch is refused.
- Duplicate extraction chunks cannot double-apply.
- Editing an earlier chapter marks the correct canon stale.
- Reordering identifies the correct affected commits.
- Text-only restore names canon impact in preview.
- Projection rebuild is deterministic after every commit sequence.
- Model tools cannot approve canon or publish.

### Runner

- No credential appears in browser code, static output, logs, or committed files.
- Timeout retry does not duplicate writes.
- Malformed provider output is rejected locally.
- Manuscript text is treated as data, not tool instructions.
- Generation output contains manuscript only.
- Critique output contains structured findings only.
- Revision limit is enforced by code.
- Full-text extraction covers the exact approved text and hash.
- Critique/proposals on old hashes become stale.

### Browser E2E

Use a fake provider in CI for:

1. Novel project creation/migration.
2. Craft and scene editing.
3. Draft generation request.
4. Structured critique and revision.
5. Human manuscript approval.
6. Extraction proposal.
7. Partial canon approval.
8. Subsequent pre-draft packet correctness.
9. Restore and recovery.
10. Audio profile regression.

Keep one manually triggered live-provider smoke test outside normal CI.

---

## 14. Backup, restore, and recovery requirements

Every new durable field requires an explicit answer for:

- Browser backup serialization.
- Backup validation and versioning.
- Connector state persistence.
- Link merge ownership.
- Restore part naming.
- Dry-run summary.
- Undo behavior.
- Pre-restore copy.
- Orphan/stale references after partial restore.
- Migration from older schemas.

Add restore parts for profile, craft, and canon rather than silently bundling them into unrelated parts.

Restoring manuscript text without canon must not silently treat old canon as current. The preview must identify approvals/proposals that will become stale or be affected.

Update `docs/operations/recovery.md` and decision record 0001-related behavior in the same PRs that change these contracts.

---

## 15. Security, privacy, and operations

- API keys remain in environment variables and never enter the repository.
- The static browser bundle contains no provider secret.
- Model runner binds locally and does not expose a hosted connector.
- Existing loopback/origin/header restrictions remain intact.
- Model outputs are untrusted data until validated.
- No arbitrary file writes, arbitrary graph queries, or executable patterns from model output.
- Run logs redact credentials and sensitive request headers.
- Prompt/run artifacts remain local and are included in backup policy only by explicit decision.
- Live-provider tests require explicit opt-in and budget limits.
- Provider errors must not crash the connector or corrupt story state.
- Recovery must remain possible with the model provider unavailable.

This is not a completed security audit. Perform a focused threat-model review before enabling the external runner.

---

## 16. Team workflow and repository rules

The repository's `CONTRIBUTING.md` is binding for implementation.

### Branching and PRs

- GitHub is the only system of record.
- One branch per change from `main`.
- Keep PRs small, approximately under 500 changed lines.
- Use `git worktree` for parallel work; never disrupt the owner's main working tree.
- Merge in dependency order and rebase on `main` before merge.
- One PR in flight per surface where practical.

### Feature documentation

Anything beyond a fix starts with:

```text
docs/plans/<date>-<slug>/plan.md
```

Include goal, decisions, files, known risks, and verification.

Every PR must include as applicable:

- Fresh quoted output from every `test:*` script.
- Build output.
- Docs-lint output.
- Documentation updates in the same PR.
- One `docs/log.md` entry.
- `HANDOFF.md` update when behavior changes.
- Decision record for difficult-to-reverse choices.
- Live and browser rehearsal evidence for connector/link/restore/backup changes.
- Independent review for data-loss-surface changes.

### House rules

- Read `AGENTS.md` before implementation.
- Plain JavaScript.
- No `innerHTML`.
- Use CSS tokens.
- No em dashes in UI copy or new app/MCP/script lines.
- Every test is behind an npm script.
- Never invent test counts, files, commands, or sources.
- Name files read and verification limits in the PR.
- Quote gate output rather than summarizing it as “all green.”

### Roles

- **Development team:** plan and implement focused branches, tests, docs, and PR evidence.
- **Engineering team:** review, independently rerun gates, verify recovery behavior, and keep `main` releasable.
- **Owner:** decide product, style-gate, canon-policy, budget, and other explicitly open items.

No individual assignees or delivery dates are assumed in this handoff. Assign them during triage.

---

## 17. Developer startup

From the repository root:

```bash
npm ci
npm run build
npm run serve
```

For live Next.js development, the reviewed repository has no `dev` script:

```bash
npx next dev -p 3000
```

Run the connector:

```bash
npm run mcp
```

Run every test:

```bash
for s in $(node -e "console.log(Object.keys(require('./package.json').scripts).filter(k => k.startsWith('test:')).join(' '))"); do
  npm run "$s" || exit 1
done
```

Build and docs lint:

```bash
npm run build
PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .
```

Notes:

- Use Node 22.7+ until the engine/test mismatch is resolved.
- `test:scaffold` requires Node 22.7+ in current documentation.
- CI uses Node 22.
- `npm run serve` serves the static `out/` build.
- Do not open the static export through `file://`.
- `lint:prose` is editorial Vale linting, not a JavaScript linter.

---

## 18. Owner and architecture decisions required

| Decision | Recommended default |
|---|---|
| Approve additive schema 3/profile direction | Approve; preserve audio behavior |
| Initial novel word/scene defaults | Treat values in this document as configurable examples, finalize before PR 09 |
| Stale earlier canon during generation | Block pre-draft generation; show exact impacts |
| Model editing writer-managed craft cards | Studio-only initially |
| Canon commit authority | Studio-only decisions, connector validation |
| Style-gate authority | Advisory initially unless owner selects blocking |
| Next major timing | After checked-in browser harness, before closing Milestone A |
| Gemini default model and budget | Environment configuration plus owner-set limits; no hardcoded key/model requirement |
| Live provider in normal CI | No; fake provider in CI, manual live smoke |
| Long-form browser/connector storage | Write ADR before PR 21; IndexedDB/incremental files are candidates, not yet approved |
| Legacy ledger migration into new canon | Keep audio ledger stable initially; design explicit migration later |
| Golden-set release thresholds | Establish baseline first, then set owner/engineering-approved regression budgets |

Record accepted decisions in `docs/decisions/` and update the relevant plan files.

---

## 19. Definition of done

### For every PR

- Scope matches one focused PR milestone.
- Existing audio behavior remains unchanged unless explicitly specified.
- Pure validation and state transitions have unit tests.
- Connector writes are versioned and idempotent where required.
- Backup/restore/link behavior is implemented for new durable data.
- Documentation, log, handoff, and decision records are updated as required.
- Fresh quoted test/build/docs output is attached.
- Browser/live rehearsal evidence is attached for data-loss surfaces.
- Independent engineering review is complete.

### For novel-mode release

- Schema migration and recovery are proven.
- Audio and novel profiles have separate tested policy behavior.
- Writer can manage craft and scene records.
- Pre-draft and post-approval packets are semantically distinct.
- Pending/rejected canon never influences drafting.
- Source edits and reorder produce correct impact reports.
- Draft and canon approvals are separate human actions.
- Runner cannot publish or approve canon.
- Full-text extraction has no arbitrary truncation.
- Fake-provider E2E passes.
- Golden-set baseline is recorded.
- Provider-unavailable recovery works.
- Scalable persistence and synthetic 100-chapter recovery pass before production long-form use.

---

## 20. Recommended triage order

1. Assign PR 01 immediately and reproduce the existing `ECONNRESET` before changing code.
2. Assign PRs 02-04 as separate data-loss fixes with independent review.
3. Check in the browser rehearsal harness before the Next major upgrade.
4. Approve the schema/profile/canon decision records before Milestone B implementation.
5. Implement Milestone B without a model provider.
6. Use the fake provider to prove the complete workflow before live Gemini integration.
7. Limit live pilot scope to 5-10 chapters.
8. Review golden-set and storage results before expanding to long-form production.
9. Defer vector/graph infrastructure until measurements justify it.

The first architectural spine after stabilization is PRs 08, 09, 12, and 15: profiles, profile-driven rules, pure canon validation, and explicit packet modes.

---

## Appendix A: Source references for immediate findings

| Finding | Source |
|---|---|
| Oversized PUT response and destroy | `repo/mcp/storyline-mcp.mjs:995-1000` |
| Test accepts reset status | `repo/mcp/test.mjs:1414-1417` |
| Current scene/plan validation | `repo/app/lib/shapes.mjs:7-45` |
| Current episode/status/arc shape | `repo/app/lib/shapes.mjs:48-80` |
| Current schema 2 series model | `repo/app/lib/series-doc.mjs:1-18` |
| Stable IDs and derived episode numbers | `repo/app/lib/series-doc.mjs:5-9` |
| Current packet state inclusion | `repo/app/lib/packet.mjs:310-357` |
| Packet behavior explicitly tested | `repo/app/lib/packet.test.mjs:46-58` |
| Known Notes/migration risk | `repo/HANDOFF.md:100-103` |
| Style gate not wired | `repo/HANDOFF.md:109` |
| Ledger reconnect follow-up | `repo/HANDOFF.md:111` |
| Stale CI handoff statement | `repo/HANDOFF.md:112` |
| Existing CI workflow | `repo/.github/workflows/checks.yml` |
| Team workflow and PR requirements | `repo/CONTRIBUTING.md` |
| Python pipeline truncation and structure | `additional-considerations/novel_pipeline.py` |

## Appendix B: Supplied material evaluated

- `Gemini_Novel_Writing_Workflow.md`
- `Complete_Gemini_Novel_Pipeline.md`
- `novel_pipeline.py`
- `Gemini_Pipeline_Review_Document.md`
- `README.md`
- `Gemini_Novel_Pipeline_Team_Review_English_Final.md`
- `dialogue-rules-voice-cards-skill.en.md`
- `narrative-structure-skill.en.md`

The long final review contains useful canon/proposal and retrieval ideas, but its database/model stack is not an initial requirement for this local-first repository.

## Appendix C: Key proposed module boundaries

Names are proposed, not current files:

```text
app/lib/profile.mjs
app/lib/craft.mjs
app/lib/scene-cards.mjs
app/lib/canon-proposals.mjs
app/lib/canon-projection.mjs
app/lib/canon-impact.mjs
app/lib/story-packet.mjs
runner/index.mjs
runner/provider.mjs
runner/providers/fake.mjs
runner/providers/gemini.mjs
runner/run-store.mjs
runner/schemas.mjs
```

Keep pure rules independent of browser and provider APIs. Share validation between browser, connector, and runner where practical. Add npm scripts for every new test suite so the existing CI discovery automatically runs them.
