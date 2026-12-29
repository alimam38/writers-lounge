## Summary

<!-- What changes and why, in a few lines. -->

## Plan file

<!-- Path, for example docs/plans/2026-12-07-multi-episode-phase2/plan.md. "Not needed, it is a fix" is allowed. -->

## Checks

<!-- Fresh output, quoted, not summarised (CONTRIBUTING.md, rules 5 and 18). npm run lint:js, the build, every test:* script in package.json (today eighteen) and docs-lint. Paste the final lines of each; a SKIP from test:harness is not a pass. -->

```
npm run lint:js
npm run build
for s in $(node -e "console.log(Object.keys(require('./package.json').scripts).filter(k=>k.startsWith('test:')).join(' '))"); do npm run "$s" || break; done
PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .
```

Output (one line per suite: script, pass count, exit code; then the build and docs-lint lines):

```
npm run lint:js     : exit 0
npm run build       : exit 0
npm run test:<name> : N checks, exit 0
...
docs-lint           : N problems, N stale (no new ones)
```

## Rehearsals

<!-- Required for any change to the connector, the editor link, restore or backups (CONTRIBUTING.md, rule 10):
a live rehearsal and a browser rehearsal. Link the saved outputs. Otherwise write "not needed, because ...". -->

Outputs path:

## Docs updated

<!-- List the pages touched, plus the docs/log.md entry and the HANDOFF.md update if behaviour changed. -->

-

## Known limits

<!-- What this does not do, what was not verified. Write "not verified" rather than guess. -->

## Decision record

<!-- Path under docs/decisions/, or "not needed, because ...". -->

## Independent review

<!-- Who, or which model, other than the author. "pending" until it happens. Required before merge on the data-loss surface. -->

---

Files read: <!-- list them (CONTRIBUTING.md, rule 17) -->

🤖 Generated with [Claude Code](https://claude.com/claude-code)
