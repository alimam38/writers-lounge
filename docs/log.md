# Work log

Append-only. Newest entries at the bottom.

---

## [2026-11-13] setup | docs/ wiki scaffolded

- Categories: concepts - architecture - subsystems - decisions - reference - operations - history
- Baseline commit: `d9a737e`
- Created: `docs/{CLAUDE,index,log}.md`, `raw/`, 4 `.claude/commands/docs-*`,
  and `.claude/scripts/docs-lint.py`

## [2026-11-13] grow | first page: operations/running

- Started in grow mode (`docs-mode: grow`).
- Wrote `operations/running.md` from the code (not from the existing design docs):
  `package.json`, `mcp/storyline-mcp.mjs`, `mcp/README.md`, `.claude/launch.json`,
  `next.config.mjs`, `app/lib/eval/capture.mjs`. Covers running the studio (static export),
  the MCP connector (stdio + `:4723` link, registration), the eval harness, and the test
  gates. Verified_at `d9a737e`.
- Traps recorded: `.claude/launch.json` runs `npm run dev` but no `dev` script exists;
  `:4723` port-in-use silently drops the editor link; absolute Windows registration path;
  `capture.mjs` exits 0 even on a CONCERN scorecard.
- The five pre-existing `docs/*.md` design documents were left as-is (listed under "Design
  notes" in `index.md`); a later full `/project-docs-setup` would fold them into pages.
- Filled `CLAUDE.md`: change->page table, security notes, release-commands left empty
  (static export, no deploy command).

## [2026-11-30] grow | restore through the connector: decisions/0001, operations/recovery

- `mcp/restore.mjs` (pure) and two connector tools, `list_restore_points` and `restore_series` (dry run, then confirm
  RESTORE at expected_version; `series.pre-restore-<time>.json` written first). `npm run test:mcp` 114 checks.
- New pages: `decisions/0001-rule-of-truth-for-series-data.md` (first ADR, `decisions/README.md` explains the
  folder) and `operations/recovery.md` (owner runbook). `running.md` "Where your writing lives" gains the RESTORE rule
  and links both. Plan: `docs/plans/2026-11-30-connector-restore/plan.md`.

## [2026-12-07] grow | serialized audio framework: concepts, reference, raw source

- Five new pages from the owner's serialized audio framework: `concepts/episode-architecture.md`,
  `concepts/dopamine-and-stakes.md`, `reference/audio-style-rules.md`, `reference/cliffhanger-ledger.md`, and the
  source spec `raw/serialized-audio-framework.md`. Written by the owner, not from the code.
- `index.md` edited to list the new pages under concepts and reference and to tidy its layout. `docs/CLAUDE.md` was
  refined in earlier commits on this branch (the previous copy is `docs/_superseded/CLAUDE.md`).
- Superseded copies moved into `docs/_superseded/`: `CLAUDE_superseded.md` became `_superseded/CLAUDE.md`, and
  `_superseded/index.md` holds a superseded copy of the index. `docs-lint.py` now skips `_superseded` by default, like `raw`.
