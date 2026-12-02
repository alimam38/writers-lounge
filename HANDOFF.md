# Writer's Lounge: handoff

Written 9 November 2026. This is where the project stands, how to use it, and what's left.

## What you have

**The website ("Storyline").** An original look-alike of a story-writing dashboard, with its own name, wording and artwork. It has five pages:

| Page | What it does |
|---|---|
| Home | Story-idea box, writing-contest cards, audio-drama rows, testimonials and an invite panel |
| Create | Starts a new story |
| Chat | Takes your idea and asks five follow-up questions (main character, cast, world, tone, themes) to build a storyboard |
| Dashboard | Your storyboard and series |
| Episode | The editor: write or draft an episode, feedback review, voice picker for audio, vertical-cut (9:16 video) plan, notes, settings, and the AI assistant link |

- The finished site is the `out` folder. It's plain web pages, so it needs no server or database.
- The source the site is built from is in the `app` folder.
- Your writing is saved in the browser you use (its local storage). It isn't sent anywhere, and sign-in is pretend.

**The AI assistant connector (MCP).** This lets Claude read and edit your story while the editor stays in step.
- The connector is `mcp/storyline-mcp.mjs`, and its setup guide is `mcp/README.md`.
- It gives Claude twelve actions: read the series, update the storyboard, rename the episode, write or append to it, replace one exact passage, run the feedback review, check continuity against the story bible, post a co-writer review, plan the vertical cut, revise the episode plan, list the restore points, and restore the series (only when you ask, after a dry run and your typed RESTORE).
- When something is lost, follow `docs/operations/recovery.md`: each case with its steps and the exact sentences to type to Claude.
- The studio doesn't write prose itself. When you ask for a draft with the assistant linked, the editor saves your chosen outline as the plan and sends a draft request; Claude writes the episode, the request clears, and a "Waiting for co-writer draft" pill shows until it lands (Cancel stops it). With the assistant off, "Scaffold from outline" fills in a demo frame with each beat as a `[Beat: ...]` note for you to replace.
- It runs on your computer only (127.0.0.1, port 4723) and refuses other websites and other computers.
- Every change gets a version number. If you and Claude edit at the same moment, your episode text and title are copied into Notes (only those two).
- The story is kept in `.storyline/series.json` in your user folder. Its history holds the last 20 versions (read by opening the file), with `series.bak` and daily `snapshots/` beside it. Where each piece of your writing lives, and how backups work, is in `docs/operations/running.md` ("Where your writing lives").

**Many episodes per series (Phase 1, branch feat/multi-episode).** Episodes live in one browser document (`storyline-series`, migrated from the older keys on first load); open one at `/create/episode/?n=<number>`, add, switch, publish and map each; the co-writer link still syncs Episode 1 only until the connector update (`docs/plans/2026-12-02-multi-episode/plan.md`).

**Export for Sherpa.** The dashboard card builds a Markdown story pack to upload to Sherpa (`app/lib/sherpa-pack.mjs`, `npm run test:pack`; steps and limits in `docs/operations/running.md`).

**Research.** `docs/site-comparison.md` compares DramaBox, ReelShort, NetShort, ShortTV (shown as ShortMax), DesignCraft and FilmCraft with Storyline. It keeps what the sites showed apart from my suggestions.

**Artwork.** `public/art/night.svg` is my own drawing of a lighthouse at night, used behind the home page. The poster tiles are blurred colour placeholders.

## How close it is to the original

The last check scored it **78% alike**: 75% on a wide screen, 73–74% on a tablet and 85% on a phone. The rest of the gap comes from things left out on purpose:
- the poster pictures, which you chose to skip (picture generation is off and there's no fal.ai key);
- the original's background video;
- the original's paid headline font (Season Mix), with Newsreader standing in;
- the original's brand name and real people's names.

The check also repeats "6 per row vs 3" for the page's outer frame. I couldn't find any visible difference behind it.

## How to use it

Run these from the project root in a terminal. They need Node.js 20 or newer.

| Command | What it does |
|---|---|
| `npm install` | Fetches the building blocks (only needed once, or after copying the folder) |
| `npm run build` | Rebuilds the site into `out` |
| `npm run test:mcp` | Tests the assistant connector, restore included (114 checks, all passing; 113 on a computer with no network connection) |
| `npm run test:scaffold` | Tests the offline scaffold in `app/story.js`: beats as `[Beat: ...]` notes, names keeping their capitals (14 checks, all passing; needs Node.js 22.7 or newer) |
| `npm run test:gate` | Tests the rules behind the publish gate in `app/lib/gate.mjs`: the name-check floor, which draft a co-writer review is current for, and the hard-gate count (64 checks, all passing) |
| `npm run test:map` | Tests the rules behind the Series map in `app/lib/seriesmap.mjs`: episode status, published-word totals, the milestone scale, the draft limit, publishing order and card layout, episodes from the episodes document and moves (53 checks, all passing) |
| `npm run serve` | Shows the built site in your browser at http://127.0.0.1:3000/create/dashboard/ (run `npm run build` first; Ctrl+C stops it). Double-clicking `Open Studio.cmd` does build, serve and open in one step |
| `npm run mcp` | Starts the connector by hand (Claude normally starts it for you) |

Hosting: decision taken 2026-11-20 (studio now, Node.js hosting with GitHub push).
Repo side done: `npm start` serves `out/` on PORT; owner side: connect the repo in GoDaddy, see `docs/operations/running.md`.

## Open items and risks

1. **The code lives on GitHub.** This repo's `origin` is https://github.com/alimam38/writers-lounge.git and `main` is pushed and matches it. Pull request #3 ("Add the series map and the co-writer draft request flow") was merged on 2026-11-20. The owner commits and opens pull requests from this folder.
2. **Security notices from npm.** `npm audit` reports 3 known issues (1 moderate, 2 high).
   - **PostCSS** (used by Next.js): fixing it needs Next.js 16, a breaking upgrade.
   - **sharp** (an image tool): `npm audit fix` fixes it without breaking changes.
   - Both are used while the site is built, not by the finished pages in `out`. Neither fix has been applied; each should be followed by a rebuild and a re-check.
3. **The project card says TypeScript.** The app is plain JavaScript.
4. **The connector handles one series and one episode,** the same as the editor. More episodes would need changes to both.
5. **Ideas from the research, not built:** an episode map for 30–74 episodes, a "store card" preview of your pitch, and sending the vertical cut to a video editor. That last one needs checking what files an editor such as FilmCraft can import.
6. **Not checked:** what ShortMax's "Upload Drama" link asks for, episode lengths, and prices on the drama sites.
