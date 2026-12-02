---
status: done
size: Medium
branch: feat/connector-restore (stacked on feat/data-layer, PR #6)
---

# Restore through the connector, the rule-of-truth decision record, and the recovery runbook

## Goal

The writer can get any earlier state of the connector's series back by asking Claude, safely: every restore point is
listed, a dry run shows what would change, nothing is written until the writer types RESTORE at the current version,
and every restore keeps a full copy of what it replaced so it can be undone. The rule of truth behind it is recorded
as an ADR, and the owner has a runbook with the exact sentences to type.

## Decisions, with reasons

| Decision | Reason |
|---|---|
| Two tools: `list_restore_points` (read-only) and `restore_series` (write). | Listing is safe to call any time; the write is one tool with every guard in it. |
| Restore points: `bak`, `snapshot:<date>`, `history:<version>`, `pre-restore:<time>`, `file:<absolute path>`; corrupt files are listed, never directly restorable (they failed to parse): usable only through `file:<path>` after repair, or when the file is really a browser backup. `file:` refuses network (UNC) paths. | Every copy the connector already keeps becomes reachable without opening files by hand. |
| `restore_series` needs `expected_version` (refused with the current state, as the link's 409, when it differs) and, unless `dry_run`, `confirm` exactly `RESTORE`. A dry run does not need `RESTORE`. | The writer must see the dry run before typing RESTORE, so the dry run cannot require it. The version check stops a restore based on a summary that is out of date. |
| Parts: text, title, board, bible, plan; default every part the source has; a requested part the source lacks is refused. | These are what the connector and the link carry; nothing else is touched. |
| Before writing, `series.json` is copied to `series.pre-restore-<ISO with - for :>.json`; if that copy fails, nothing is restored. The copies are never pruned. | The undo must exist before the change; ':' is not allowed in Windows file names. |
| A restore goes through `commit`: version up, by `assistant`, a history entry with note `restored from <source>` and `preRestore`, and the draft request cleared. | One save path, so `series.bak`, snapshots and history work as for every other change, and the studio sees a higher version and adopts it (the writer's differing text and title go to Notes). |
| A restore that would change nothing writes nothing. | No version bump, no copy, nothing for the studio to adopt. |
| A browser backup (schema 1) is read with `app/lib/backup.mjs` `parseBackup` (shapes checked by `store-core.mjs` and `shapes.mjs`); its five keys map to the parts, the rest are listed as `ignored`. | One reader for backup files, so the connector never accepts a shape the studio would refuse. |
| The pure rules live in `mcp/restore.mjs`; `mcp/storyline-mcp.mjs` does the file work. | Every rule is tested directly in `mcp/test.mjs` without a running connector. |
| Reading a restore point never throws; a file over 20 MB is not read; a parse error's message is not echoed. | An unreadable point is listed as such; a `file:` path can't make the connector load a huge file or quote part of an arbitrary file back. |
| The HTTP link is unchanged. | The studio already adopts a higher version from the connector. |

## Files

New: `mcp/restore.mjs`, `docs/decisions/README.md`, `docs/decisions/0001-rule-of-truth-for-series-data.md`,
`docs/operations/recovery.md`, this plan.

Changed: `mcp/storyline-mcp.mjs` (two tools, `INSTRUCTIONS`, `ToolError` carries data), `mcp/test.mjs` (restore checks,
twelve actions), `mcp/README.md`, `docs/operations/running.md`, `docs/index.md`, `docs/log.md`, `HANDOFF.md`,
`AGENTS.md`, `CLAUDE.md`.

## Review round 1

1. No-op and change detection ignore key order: `planRestore` normalises boards with `normalizeBoard` and compares the
   bible and plan with a recursive, key-sorted deep-equal. Test: a board saved as tone then idea is a no-op against a
   copy that holds idea then tone (`noop: true`, no pre-restore file, version unchanged). The restore result now carries `noop`.
2. Dry-run and real summaries say when an open draft request will be cleared ("The open draft request (id <id>) will be
   cleared; undo does not bring it back."). Tested on the pure rule, the dry run and the real restore.
3. `docs/operations/recovery.md`: scenario 4 uses today's snapshot date (yesterday's is for "yesterday's work went
   wrong"); scenario 5 lists all five parts and says undo does not restore the draft request; scenario 3 says a
   quarantined file is never directly restorable (routes: `series.bak`, newest snapshot, browser backup, or a
   hand-repaired copy through `file:<path>`). `list_restore_points` describes `corrupt` points the same way, and the test
   fixture is now realistic (truncated JSON, and a browser backup in the corrupt slot).
4. Tests added: a file of 20 MB + 1 byte is refused ("larger than 20 MB", nothing written); the undo test also checks
   plan, board, bible, a null draft request, the first pre-restore file unchanged and exactly one more pre-restore file;
   `pre-restore:..\..\x` is refused (pure rule and through the tool).
5. `file:` rejects UNC paths (starting with two backslashes or two slashes) with a clear message; tested in the pure
   rule and through the tool.

## Not done

- No restore screen in the studio for the connector's points; restores go through Claude.
- Pre-restore and corrupt copies are never pruned; the writer deletes them by hand.
- A restore leaves the co-writer review in place; it reads stale when the text changed (the fingerprint rule).
- The live rehearsal used a copied snapshot to stand in for yesterday's, since a second-day save can't happen in one
  sitting (transcript: `C:\Users\alima\tasks\writers-lounge-studio\data-layer\restore-rehearsal.md`).

## Completion command

```bash
npm run test:mcp && npm run test:store && npm run test:backup && npm run test:gate && npm run test:map \
  && npm run test:pack && npm run test:scaffold && npm run test:eval && npm run build
```
