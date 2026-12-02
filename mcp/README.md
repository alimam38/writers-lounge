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
| `list_restore_points` | Lists, newest first, every earlier state the series can go back to: `series.bak`, the daily snapshots, the file's history, the copies earlier restores kept (`series.pre-restore-*`) and any damaged file moved aside (`series.corrupt-*`, which failed to parse and is usable only through `file:<path>` after it has been repaired, or if it is really a browser backup), each with its id, version, title, words, story bible entries and plan scenes. A file that can't be read is listed as unreadable. Reads only |
| `restore_series` | Puts the series back to one of those points, or to a file you name (a connector series file or a studio backup `.json`), only when you ask: the assistant runs it as a dry run first and shows you what changes, and it restores only after you type `RESTORE`. It first keeps the series as it was in `series.pre-restore-<time>.json`, and tells you how to undo |

## Safety and your words

- The editor link listens on `127.0.0.1:4723` only: other computers can't reach it, and other websites are refused.
- Every change raises a version number. If you and the assistant edit at the same moment, the assistant's version is shown and your episode text and title are copied into **Notes**. Only those two are copied: notes, settings and the series map never travel, and a storyboard you had not sent yet is kept in the browser as your previous storyboard.
- The series is kept in `%USERPROFILE%\.storyline\series.json` (outside Dropbox). Set `STORYLINE_DATA` to keep it elsewhere, or `STORYLINE_PORT` to use another port (the editor expects 4723).
- The file's `history` holds the last 20 versions (text, title, storyboard, story bible, plan and co-writer review). A save that changes nothing adds no entry. The studio doesn't read the history; ask the assistant to restore an entry (`restore_series source=history:<version>`), or open the file.
- Every save first copies the previous file to `series.bak` beside it, and the first save of each day also copies it to `snapshots/series-YYYY-MM-DD.json`. The newest 14 snapshots are kept; older ones are deleted. Only files named that way are touched.
- A `series.json` that isn't valid JSON, or has no version number, is never overwritten: it is renamed to `series.corrupt-<time>.json` (the time with `-` for `:`), the connector logs where it went, and starts from a blank series. A file it can't read at all (locked, a folder) stops saves until it is fixed.
- **Restoring through the assistant** (`list_restore_points`, `restore_series`): a restore needs the current version and the exact word `RESTORE`; a dry run (`dry_run: true`) shows the change without writing and needs no `RESTORE`. `parts` restores only some of `text`, `title`, `board`, `bible`, `plan` (default: every part the source has); everything else in the series stays. Before writing, the connector copies `series.json` to `series.pre-restore-<time>.json` (the time with `-` for `:`); the connector never deletes those copies, and `restore_series source=pre-restore:<time>` undoes the restore. A restore raises the version, records `restored from <source>` in the history and clears an open draft request. A restore that would change nothing writes nothing. A `file:` source must be an absolute path to a file under 20 MB. With the editor linked, the studio shows the restored version at its next check, and your differing episode text and title go to Notes. Step by step, with the sentences to type: `docs/operations/recovery.md`.
- An edit made without a version check (`update_storyboard`, `set_episode_title`, `write_episode` append, `replace_passage`) still saves, and its answer carries a `warning` when the writer changed the series since the assistant last read it.
- The editor link's `GET /series` answers with a `hash` of the content. The studio sends back the version and hash it has; the connector answers `204` (nothing new) only when both match, so a file edited by hand at the same version still reaches the editor.

## Check it works

From the project root: `npm run test:mcp` starts the connector, calls every action and checks the link's rules (114 checks, or 113 when the computer has no network connection, because one check is skipped). The restore rules are pure functions in `mcp/restore.mjs`, tested directly in the same run.

`npm run test:gate` checks the rules behind the editor's publish gate (`app/lib/gate.mjs`): the name check that keeps gating beside the co-writer's review, which draft a review is current for, and what holds publishing (64 checks).

## Limits of this version

- One series and one episode, matching the editor in this preview.
- The editor must be open on this computer for the live link; the assistant's edits are saved either way and appear the next time the link is on.
- Hosting it for many writers (accounts, sign-in, a server online) is a separate, larger step.
