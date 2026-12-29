# Storyline docs/ wiki contract

> This directory is a **wiki maintained by an LLM**: linked markdown pages, not a pile of
> flat documents and not a separate site.
> This file defines the rules. **Change the structure only with the user's approval.**

The repository root `CLAUDE.md` tells the agent *how to work*. This file says *how to
keep the documentation*. Where they overlap, link -- do not copy the text across.

## Why this shape

A single large document loses three things.

1. **Progressive disclosure** -- answering one question means reading all of it.
   `index.md` (small) then 2-3 relevant pages is far cheaper
2. **A sync mechanism** -- no way to compute which document drifted from the code
3. **A single source of truth** -- the same fact in several documents will diverge

So every page carries `verified_at` (the commit it was checked against), and an update
reads **only what changed since that commit** instead of re-reading everything.

## Language

Pages are written in **English**. Frontmatter keys, `[[link]]` targets, file paths and the
`/docs-*` commands stay as they are, whatever the language of the prose. Page file names
may be in English; the linter and hooks handle non-ASCII names. To change the language,
change this line -- every agent working on this repository reads it before writing.

## Pages are categorised by access pattern

| | Categories |
|---|---|
| **Exploratory** | `concepts` `architecture` `subsystems` `decisions` |
| **Lookup** | `reference` `operations` |
| **Historical** | `history` |

**Exploratory** pages are read when you do not know where to look, so `index.md` and
`[[links]]` must be dense. **Lookup** pages are opened when you already know -- tables,
kept short. Decide which kind a new page is before writing it.

## Layout

```
docs/
├── CLAUDE.md      this file
├── index.md       table of contents + reading order
├── log.md         work log (append-only)
├── raw/           source material that exists neither in code nor in pages
│
├── concepts/       Domain and product concepts. Mostly survive code changes
├── architecture/   System structure, data model, main flows
├── subsystems/     Per-subsystem implementation
├── decisions/      Why it was decided that way (ADRs, known defects)
├── reference/      Schemas, APIs, env vars -- documents you look values up in
├── operations/     Install, deploy, checks, incident response
├── history/        Development history, lessons, migrated records
```

## Page format

```yaml
---
title: Page title
type: concept | architecture | subsystem | decision | reference | operation | history | handoff
created: YYYY-MM-DD
updated: YYYY-MM-DD          # the day the body actually changed
sources:
  - code: src/services/search.py      # path from the repository root
  - raw:  YYYY-MM-DD_meeting-notes.md
  - ext:  https://...
verified_at: <short sha>              # the commit this page was checked against
---
```

## Rules

- Mentioning another page means linking it: `[[page-name]]` (file name, no path)
- No claim without a source. If there is no evidence, write `(unverified)`
- Cite code as `path/to/file:line`. **Do not paste code in.**
  Describe what it does and why, and point at where it lives
- **Write every trap as its own `> ⚠️` paragraph.** A trap is something that bit, or will
  bite, whoever changes this code: an ordering that matters, a setting that must stay, a
  fix that looks wrong but is right. Before a file is edited, the plugin's hook shows the
  `⚠️` paragraphs of the pages that cover it, and nothing else. A trap written as plain
  prose is never shown at the moment it matters
- `updated` is the day the body changed. If you only confirmed the sha and the prose
  still holds, move `verified_at` alone
  - Note that `/docs-lint` reports such a page as **unverified**
    ("sha moved past N code commits with no body change"). That is not a prohibition --
    it marks a *weak* verification. `verified_at` is a declaration, not proof, and this
    is the one place where "did you actually read it?" becomes visible
- **One fact lives on one page.** Link from anywhere else that needs it.
  In particular, a lookup page and an exploratory page must not each carry the same table

## What counts as code

This is how `/docs-sync` and `/docs-status` decide "did the code change".

```
code = the whole repository - { docs , .claude , CLAUDE.md }
```

It is an **exclude list**, not an include list. When a new code directory appears an
include list silently misses it; an exclude list picks it up automatically. If you
change this definition, fix the pathspec in
`.claude/commands/{docs-sync,docs-status}.md` as well.

> Because the docs live in the same repository as the code, **editing only docs still
> moves HEAD.** Without this filter `/docs-status` keeps reporting "N commits behind"
> when there is nothing to do, and then nobody believes it any more.
>
> This is **a filter for judgement, not a version-control exclusion.** `docs/` and
> `.claude/` are committed alongside the code on purpose -- documentation has to travel
> with the repository for whoever clones it to keep it up.

## Workflow

- `/docs-sync` -- read only what changed and update affected pages. **Stop immediately if
  no code changed**
- `/docs-lint` -- orphans, broken links, broken sources, stale, unverified
- `/docs-query` -- answer from the docs only. If it is not there, say so
- `/docs-status` -- commits not yet reflected, stale pages, recent work

## When you change code

| What changed | Page to update |
|---|---|
| The MCP connector (`mcp/`) — tools, ports, launch | [[running]] |
| The eval harness (`app/lib/eval/`): scripts, flags, or its six scored dimensions (catch, grounding, routing, bible, fabrication, flattery) | [[running]], [[audio-style-rules]] |
| The publish gate or the counted review (`app/lib/gate.mjs`, `app/lib/review.mjs`): what runs today: length (1,000 words to publish; series range, house default 1,500 to 1,800), recap opener, last-paragraph hook over 80 words when in range, dialogue share, misspellings, repeats, money and percentage figures, name slips, pipe-table dumps (warn). The drafting brief (`mcp/storyline-mcp.mjs`) is advisory text to the co-writer, not a check. Cliffhanger *type* rotation, sentence length, and stock emotion stay in Vale / house rules, not the browser ([[episode-architecture]], [[cliffhanger-ledger]]) | [[audio-style-rules]], [[episode-architecture]], [[cliffhanger-ledger]] |
| The episode packet or STATE ledger (`app/lib/packet.mjs`, `app/ledger.jsx`, connector `ledger`) | [[running]], [[audio-style-rules]] |
| Run/build scripts (`package.json`) or `next.config.mjs` | [[running]] |
| The Contest Brief or the 100K scheduler (`app/lib/contest.mjs`, `app/lib/schedule.mjs`): fields, validation, pace or milestones; the brief over the link, `get_contest_brief`, `app/lib/prompts.mjs` or `prompts/` | [[contest-brief]] |

(Grow mode: the studio UI, the publish gate internals, and the connector internals are not yet
covered by pages. Add one when you next work in that area.)

**Rhythm**: run `/docs-sync` right after a deploy or a release -- the moments when
changes pile up. Do not wait to be asked.

**Releases**: a deploy or a release moves no commit, so the plugin cannot see one unless
the line below names it. Write the commands that deploy or release this project as one
regular expression (for example `fastlane|docker compose .* up|npm publish`). When an
agent runs a matching command, the commit hook says `/docs-sync` is due. Leave it empty if
there are none.

release-commands:

(The studio is a static export built by `next build`; the repository documents no deploy or
publish command, so this is left empty. If a deploy step is added later, name it here.)

## Security

**Never record secret values.** Variable names at most.

- The eval's model key is `POE_API_KEY`, read from `.env` and set per-terminal. Never
  commit `.env`; never write a key value into a page.
- The connector's registration path and its data dir
  (`%USERPROFILE%\.storyline\series.json`) contain the local Windows username. The MCP
  registration JSON with that absolute path already lives in `mcp/README.md`; keep the
  repository private if that matters.

## This wiki grows as you work

docs-mode: grow

It was started small: a skeleton and a page or two. It is filled in where work happens,
not all at once.

- **When you finish work in an area no page covers, add a page for it, or extend the
  nearest page.** What the code does, why it is that way, and every trap you hit as a
  `> ⚠️` paragraph, with `sources` pointing at the files you worked in. Keep it short;
  it will grow. The commit hook names files a commit touched that no page covers yet.
- **Do not document areas you did not work in.** That is what `/project-docs-setup`
  does later, when someone wants the whole picture: it fills the uncovered areas and
  leaves the pages written here alone.
