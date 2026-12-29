# Storyline -- documentation

Storyline is a verified-fidelity fiction studio: a Next.js browser studio plus an MCP connector that lets an AI co-writer draft and review against a story bible, with a publish gate that never depends on the model obeying. This wiki is maintained by an LLM: linked markdown pages, nothing outside the repository. The rules are in CLAUDE.md.

This wiki was started in grow mode: it covers the areas worked in so far, not the whole codebase. Pages are added as work touches new areas; /project-docs-setup later fills the rest.

## Start here

- [[running]] -- how to run the studio, the MCP connector, the eval, and the tests.
- [[episode-architecture]] -- the 1,500 to 1,800 word (about 11 to 15 minute) audio beat engine, cold fallout opening, and serialized pacing rules.

## concepts

- [[episode-architecture]] -- serialized episode skeleton, micro-beat cadence, and anti-recap guardrails.
- [[dopamine-and-stakes]] -- high-contrast power hierarchies, earned payoffs, and system consequence rules.
- [[contest-brief]] -- a writing contest as a checked record, and the 100K scheduler that plans episodes, pace and milestones from it.

## architecture

- [[engineering-brief-2026-12-07]] -- engineering brief: the state of the repo at 50dfd6c, quality gates, risks and ranked recommendations.

## subsystems

## decisions

- [[0001-rule-of-truth-for-series-data]] -- which copy of the series is the record (browser or connector), backups as the recovery path, and RESTORE for connector restores. Index: docs/decisions/README.md.
- [[0002-publish-gate-ledger]] -- the episode ledger (STATE tab) as an additive series field that rides the version and hash, outside restore, and what a rebuilt connector file loses.
- [[0003-ledger-row-cap]] -- the ledger's row cap: 6 state rows and 3 threads per episode, 400 and 200 for the series; the connector refuses, the browser holds.
- [[0004-contest-brief-through-the-connector]] -- the Contest Brief as an optional top-level connector field sent over the link; the browser is its author; the connector strips prizes from anything the co-writer reads.
- [[0005-ledger-restore-part]] -- the ledger as a seventh restore part, restored only when named: rows naming episodes the restore leaves out, or over the caps, are dropped and counted.
- [[0006-two-tab-document-merge]] -- two tabs of one browser: saves merge by episode and field (the last save wins, the other tab's text or title copied into Notes first); Notes merge by appending, never overwritten.
- [[0008-history-as-changes]] -- the connector's history as changes (newest entry whole, older ones as diffs, rewritten once after a pre-history copy), a save lock shared by every connector process, the poll cache and the 413 that keeps the connection; measured on a 100,000-word series.
- [[README]] -- the decisions folder index: what a decision record is, and the table of records with their status.

## reference

- [[cliffhanger-ledger]] -- mandatory hook rotation matrix (Revelation, Reversal, Deadline, Intrusion) and paywall gate thresholds.
- [[audio-style-rules]] -- voice-first prose constraints, which of them the browser review counts, and Vale on exported manuscripts.

## operations

- [[running]] -- process sheet: run the studio, the MCP connector, the eval harness, and the test gates.
- [[recovery]] -- for the writer: every loss scenario with steps, the connector's files, and the sentences to type to Claude.
- [[connector-clients]] (`operations/clients/`) -- ready-to-copy connector config for Gemini CLI, Kimi Code CLI, Grok Build and Codex CLI, and where each file goes (documented, not yet rehearsed).

## history

- [[2026-12-07-update-handoff]] -- handoff for the development team: what PRs 11 and 12 changed, behaviour changes, test counts, open decisions.
- [[Handoff - Audio Fiction Style Gate (Vale + Stylometric Distance)]] -- the owner's handoff for the dual-layer style gate: Vale rules plus function-word stylometric distance, and how they combine into PASS, REVIEW or BLOCK.
- [[Handoff - Serialized Audio & Superpower Framework Integration]] -- the owner's handoff for the serialized-audio and system-fiction upgrade to the wiki traps and the eval harness, and the downstream production handoff.

## Review handoffs (December 2026)

Independent reviews of the repository, written by other models and filed by the owner. Each is kept for the record and
not updated; its frontmatter names the commit it reviewed. Their open checklists are the reviewers' suggestions, not
accepted work.

- [[Handoff - Baseline Review ao 12.14.26]] -- baseline review of `main` (the page names no model or commit), 14 December: bugs, edge cases and hygiene, recommendations, and what could be added.
- [[Handoff - Baseline Review ao 12.14.26 (Fable 5.2)]] -- Claude (Fable 5.2), 14 December, at 365776e: what needs to change, recommendations, what could be added, and questions that change the priorities.
- [[Handoff - Baseline Review ao 12.14.26 (Grok)]] -- Grok, 14 December: where the repo stands at 365776e and what is half finished in the local checkout.
- [[Handoff - Baseline Review ao 12.14.26 (Kimi 3.1)]] -- Kimi Code 3.1 Pro, 14 December, at 365776e: nine ranked fixes (new series, connector versions, multi-tab saves, ledger reconnect, restore) and six additions.
- [[Handoff - Baseline Review ao 12.17.26 (Astra 6.3)]] -- ChatGPT (Astra 6.3), 16 December, at 365776e: work items WL-01 to WL-04 (tab overwrite, publish save, ledger deletions on reconnect, what a published word counts toward).
- [[Handoff - Writers-lounge-gemini-review 12.28.26]] -- ChatGPT, 28 December: the Gemini pipeline material against Storyline, starting with tying each review to the draft the reviewer read.
- [[2026-12-28-pipeline-integration-handoff]] -- filed under Gemini, 28 December, at 924072c: the Additional Considerations packages against Storyline; the roadmap is `docs/plans/2026-12-28-craft-structure-ledger-roadmap/plan.md`.
- [[STORYLINE_ENGINEERING_HANDOFF_2026-12-28]] -- Kimi, 28 December, at 365776e: engineering and development handoff with verified current-state findings and a proposed novel mode.

## Working together

- [CONTRIBUTING.md](../CONTRIBUTING.md) (repo root) -- how the development and engineering teams work together: branches, PR checks, the data-loss surface, secrets, roles.

## Design notes

Earlier design documents, kept for the record. Each carries wiki frontmatter and says on its first line that it is a historical note and is not updated; a later /project-docs-setup run may fold them into pages.

- [[a6-route-a-design]] -- the A6 Route A co-writer layer design.
- [[co-writer-governance]] -- the governance layer (the three gate decisions).
- [[co-writer-eval]] -- the eval harness design and compare workflow.
- [[writing-studio-parity-spec]] -- the studio parity spec.
- [[site-comparison]] -- reference-site comparison notes.

## Using this wiki

- `/docs-sync`     right after a deploy or release -- reads only what changed since verified_at
- `/docs-lint`     integrity check (orphans, broken links, broken sources, stale, unverified)
- `/docs-query`    ask the docs. If it is not there, the answer says so
- `/docs-status`   commits not yet reflected, stale pages, recent work

Every page carries verified_at, the commit it was checked against. Change code, run /docs-sync.
