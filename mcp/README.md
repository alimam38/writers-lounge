# Storyline connector (MCP)

Lets an AI assistant read and edit your series, while the editor in your browser stays in step.

## Set it up once

1. **Node.js** must be installed (version 18 or newer). Check by typing `node --version` in a terminal.
2. **Add Storyline to your assistant.**
   - **Claude Desktop:** Settings → Developer → Edit config. Add this inside the file (merge it with anything already under `mcpServers`), save, and restart Claude Desktop:

     ```json
     {
       "mcpServers": {
         "storyline": {
           "command": "node",
           "args": ["C:\\Users\\alima\\Code\\writers-lounge\\mcp\\storyline-mcp.mjs"]
         }
       }
     }
     ```

   - **Claude Code:** run this once in a terminal:

     ```
     claude mcp add storyline -- node "C:\Users\alima\Code\writers-lounge\mcp\storyline-mcp.mjs"
     ```

   If the project folder moves, update the path.
3. **Open the editor**, choose ⋮ → **Connect AI assistant**, and turn the switch on. The top bar shows **ASSISTANT LINKED** once your assistant has started the connector.

Then ask the assistant things like "Read my series and tighten the opening paragraph" or "Plan the vertical cut and tell me which clips end weakly".

## What the assistant can do

| Action | What it does |
|---|---|
| `get_series` | Reads the storyboard, cast, story bible, and episode 1 (title, words, text) with its version number, plus the last co-writer review the assistant posted, the episode plan the writer chose, and any draft the writer has asked for (`draftRequest`) |
| `update_storyboard` | Changes storyboard answers (idea, main character, cast, world, tone, themes, series name) |
| `set_episode_title` | Renames episode 1 |
| `write_episode` | Appends to episode 1, or replaces it (replacing needs the current version). A successful write fulfils and clears the writer's draft request and records that in the series history |
| `set_plan` | Revises the episode plan (scenes, beats, cliffhanger, target length); needs the current version. The writer's next outline choice in the editor replaces it |
| `replace_passage` | Replaces one exact passage that appears once |
| `review_episode` | The same counted review as the Feedback tab |
| `check_continuity` | Flags draft names that drift from the story bible, the same check the Feedback rail runs. It uses your stored bible unless the assistant passes a different one |
| `post_review` | The attached assistant posts its real three-tier review into the series for the studio to show; items stay open until you act on them |
| `plan_vertical_cut` | The same 9:16 clip plan as the Vertical cut view |

## Safety and your words

- The editor link listens on `127.0.0.1:4723` only: other computers can't reach it, and other websites are refused.
- Every change raises a version number. If you and the assistant edit at the same moment, the assistant's version is shown and your text is copied into **Notes**, so nothing is lost.
- The series is kept in `%USERPROFILE%\.storyline\series.json` (outside Dropbox) with its last 20 versions. Set `STORYLINE_DATA` to keep it elsewhere, or `STORYLINE_PORT` to use another port (the editor expects 4723).

## Check it works

From the project root: `npm run test:mcp` starts the connector, calls every action and checks the link's rules (83 checks, or 82 when the computer has no network connection, because one check is skipped).

`npm run test:gate` checks the rules behind the editor's publish gate (`app/lib/gate.mjs`): the name check that keeps gating beside the co-writer's review, which draft a review is current for, and what holds publishing (64 checks).

## Limits of this version

- One series and one episode, matching the editor in this preview.
- The editor must be open on this computer for the live link; the assistant's edits are saved either way and appear the next time the link is on.
- Hosting it for many writers (accounts, sign-in, a server online) is a separate, larger step.
