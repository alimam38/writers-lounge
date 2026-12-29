# Storyline (Writer's Lounge)

Storyline is a studio for writing serialized audio fiction. It is a static website (Next.js 15, exported to plain
pages in `out/`): your writing stays in the browser you use, and nothing needs a server or a database. An AI co-writer
works through a local connector (`mcp/storyline-mcp.mjs`) that runs on your own computer only (127.0.0.1), with the
editor in step; the browser itself never calls a model and holds no API key. A publish gate, the STATE ledger, a
Contest Brief with a 100K scheduler, backups and a typed RESTORE keep the work checked and recoverable.

Owner: Aliman Neal. Repository: https://github.com/alimam38/writers-lounge (the only system of record).

## Run it

Node.js 22.13 or newer (`node --version`). From the repository root:

```bash
npm install          # once
npm run build        # builds the site into out/
npm run serve        # shows out/ at http://127.0.0.1:3000/ (Open Studio.cmd builds, serves and opens it)
npm run mcp          # the connector by hand (your assistant normally starts it; setup in mcp/README.md)
```

## Check it

```bash
npm run lint:js      # no undefined names, no unused variables
npm run build        # before the tests: test:harness serves out/
for s in $(node -e "console.log(Object.keys(require('./package.json').scripts).filter(k=>k.startsWith('test:')).join(' '))"); do npm run "$s" || break; done
PYTHONUTF8=1 python .claude/scripts/docs-lint.py --root .
```

Every `test:*` script is a gate; GitHub runs all of them on each pull request (`.github/workflows/checks.yml`).

## Where things are

| Path | What it holds |
|---|---|
| `app/` | The studio's pages and its pure rules (`app/lib/*.mjs`, each with a test) |
| `mcp/` | The connector and its guide (`mcp/README.md`) |
| `scripts/` | The static server (`serve.mjs`), the browser harness (`harness.mjs`), the Vale wrapper |
| `docs/` | The wiki: start at `docs/index.md`; its rules are in `docs/CLAUDE.md` |
| `prompts/`, `styles/` | Prompt files for the co-writer; Vale prose rules |

## Read next

- [HANDOFF.md](HANDOFF.md): where the project stands, how to run it, and what is open.
- [CONTRIBUTING.md](CONTRIBUTING.md): how changes are made, checked and merged (people and AI assistants).
- [docs/index.md](docs/index.md): the documentation, with [docs/operations/running.md](docs/operations/running.md)
  for every command and [docs/operations/recovery.md](docs/operations/recovery.md) for getting lost work back.
- [AGENTS.md](AGENTS.md): house rules for AI assistants.
