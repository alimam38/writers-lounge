# Export for Sherpa

Goal: a dashboard action that turns the saved series into one Markdown pack the writer uploads to Sherpa's "Upload your story" step.

Design facts (sources are the owner's review notes in `C:\Users\alima\tasks\writers-lounge-studio\sherpa-review\`):
- Sherpa accepts one .md file as the whole message (3 files max, 5 MB each, no epub): `upload-feature.md`, `upload-run.md`.
- It maps Synopsis, Characters, World and Tone onto its storyboard, and ignores bullet lists of beats, so the arc and cliffhanger go into the synopsis as prose: `upload-run.md` ("What this means", points 3 to 5).
- It does not import episodes; its Arc stays empty until episodes are written in its editor: `upload-run.md`, point 4.
- The pack that worked (12 KB, synopsis 226 words, title 16 characters) and the script that built it: `pack/a-door-left-open-pack.md`, `scripts/build-pack.mjs`.
- The studio's saved series (storyboard answers, bible, plan, episode 1, planned episodes): `app/story.js`, `app/lib/seriesmap.mjs`, `mcp/storyline-mcp.mjs`.

Files touched: `app/lib/sherpa-pack.mjs` (new, pure), `app/lib/sherpa-pack.test.mjs` (new), `app/sherpa-export.jsx` (new panel),
`app/create/dashboard/page.jsx` (card), `app/dashboard.css` (tokens only), `package.json` (`test:pack`),
`docs/operations/running.md`, `HANDOFF.md`.

Out of scope: any call to Sherpa, splitting a pack across several files, writing an episode, changing the connector.

Completion command: `npm run test:pack && npm run build`

## Open items

- The tag regexes in `app/story.js` (`TAG_WORDS`) have no word boundaries, so `/son/` matches "person" and `/war/` matches "toward". The pack limits genre inference to the idea, cast and world and flags it (`genre-inferred`), but the regexes themselves are not changed in this branch.
- Sherpa's "5 MB" limit may be decimal. The pack guard uses 5 MiB (5,242,880 bytes), so packs between 5,000,000 and 5,242,880 bytes are a grey zone: built here, possibly refused by Sherpa.
- Download and clipboard behaviour were verified only in headless Chrome. The `execCommand("copy")` fallback and the "Selected. Press Ctrl+C" line have not been tried in Safari, Firefox or a phone browser.
