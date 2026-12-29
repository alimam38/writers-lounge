# Storyline connector (MCP)

Lets an AI assistant read and edit your series, while the editor in your browser stays in step.

## Set it up once

1. **Node.js** must be installed: Node 22.13 or newer for the repo's tooling (the connector alone runs on Node 20). Check by typing `node --version` in a terminal.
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

### Other assistants

Gemini CLI, Kimi Code CLI, Grok Build and Codex CLI start the connector the same way Claude does: each runs `node` on `mcp\storyline-mcp.mjs` and talks to it over stdio. These four are **documented, not yet rehearsed**: State on 2026-12-16: every config file holds both servers (Craft Anything and Storyline). Codex CLI is installed and `codex mcp list` shows both; the Gemini, Grok and Kimi command-line tools are not installed yet (their config folders come from desktop apps), so those entries wait for an install. The connector answers a tool list (15 actions) when started with the configured command. No command below has been run against the connector. The steps come from each tool's own documentation, read on 2026-12-16. Ready-to-copy config files are in `docs/operations/clients/` (see [`docs/operations/clients/connector-clients.md`](../docs/operations/clients/connector-clients.md)). As everywhere, if the project folder moves, update the path.

- **Gemini CLI.** Install it with `npm install -g @google/gemini-cli` (not run here; https://github.com/google-gemini/gemini-cli), then run once in a terminal:

  ```
  gemini mcp add -s user storyline node "C:\Users\alima\Code\writers-lounge\mcp\storyline-mcp.mjs"
  ```

  `-s user` writes it for every project to `~/.gemini/settings.json` as `mcpServers.storyline = { command: "node", args: [path] }`; you can paste `docs/operations/clients/gemini-settings.json` there instead (merge it with anything already under `mcpServers`). Inside Gemini, `/mcp` lists the servers. Source: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/tools/mcp-server.md

- **Kimi Code CLI.** The original `kimi-cli` is archived (its README says so); the current tool is Kimi Code CLI. On Windows, install it in PowerShell with `irm https://code.kimi.com/kimi-code/install.ps1 | iex` (not run here), then run `kimi`. It has no add command: put the server in `~/.kimi-code/mcp.json`, in the shape of `docs/operations/clients/kimi-code-mcp.json` (`{"mcpServers": {"storyline": {"command": "node", "args": [path]}}}`), or run `/mcp-config` inside the TUI. `/mcp` shows each server's status. Sources: https://raw.githubusercontent.com/MoonshotAI/kimi-cli/main/README.md and https://moonshotai.github.io/kimi-code/en/customization/mcp.md

- **Grok Build (xAI).** The TUI is the `grok` command. On Windows, install it in PowerShell with `irm https://x.ai/cli/unified/install.ps1 | iex` (not run here); the first launch signs you in through the browser. Then:

  ```
  grok mcp add storyline -- node "C:\Users\alima\Code\writers-lounge\mcp\storyline-mcp.mjs"
  ```

  `grok mcp list` shows the servers and `grok mcp doctor storyline` checks this one. The config file is `~/.grok/config.toml`, a `[mcp_servers.storyline]` table with `command = "node"` and `args = [path]` (`docs/operations/clients/grok-config.toml`). Grok also reads the `mcpServers` in `~/.claude.json` by default, so it may already see a server registered there. Sources: https://docs.grok.com/build/features/mcp-servers.md and https://docs.grok.com/build/agents-window/help/getting-started/install.md. Those pages carry "SpaceXSI Docs" branding, and it could not be fully verified that the docs host is xAI's, so check the install command against xAI's own site before running it.

- **Codex CLI (OpenAI).** The command is `codex`. Install it with `npm install -g @openai/codex` (or, on Windows, `powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"`), then run `codex`. Add the connector with:

  ```
  codex mcp add storyline -- node "C:\Users\alima\Code\writers-lounge\mcp\storyline-mcp.mjs"
  ```

  `codex mcp list` shows the configured servers. The config file is `~/.codex/config.toml`, which the Codex desktop app and IDE extension share; the server is a `[mcp_servers.storyline]` table with `command = "node"`, `args = [path]` (doubled backslashes inside the quotes) and `startup_timeout_sec = 30` (the default is 10 seconds), in `docs/operations/clients/codex-config.toml`. A project may also carry its own `.codex/config.toml` (trusted projects only). Sources, fetched 2026-12-16: https://developers.openai.com/codex/mcp (config file, `codex mcp add` and `codex mcp list`, `[mcp_servers.<name>]`, `command`, `args`, `env`, `startup_timeout_sec`) and https://raw.githubusercontent.com/openai/codex/main/README.md (install lines).

**When more than one assistant is attached** (any mix of Claude, Gemini, Kimi, Grok and Codex):

- Each client starts its own connector process. They all read and write the same `%USERPROFILE%\.storyline\series.json` unless `STORYLINE_DATA` points them at different folders (`mcp/storyline-mcp.mjs:35`).
- The first process to start holds the editor link on `127.0.0.1:4723` (`STORYLINE_PORT`, `mcp/storyline-mcp.mjs:36`). A later one logs "Port 4723 is in use, so the editor link is off in this copy (the assistant's actions still work)" (`EADDRINUSE`, `mcp/storyline-mcp.mjs:1068`) and runs its actions over stdio only (`:1076-1086`).
- There is no file lock. Writes that carry a version are checked against the current one, but two assistants should not write at the same moment: let one finish before the other starts.

## What the assistant can do

| Action | What it does |
|---|---|
| `get_series` | Reads the storyboard, cast, story bible, the list of episodes (id, number, title, words) and one episode in full (title, words, text; the current one unless the assistant names another) with the version number, plus that episode's last co-writer review from the assistant, its plan, any draft the writer has asked for (`draftRequest`, which says which episode it is for), the series ledger (`ledger`: character and power state and open threads), and `packet` for the episode being read (that episode's plan, the previous episode's last 150 words, state as of this episode or earlier, threads still open) |
| `list_episodes` | Lists the episodes in order: id, number, title, words, which is current, whether each has a plan and a review, and which one the draft request is for. Reads only |
| `set_current_episode` | Chooses the episode the reading actions show when none is named. Changes no words |
| `update_storyboard` | Changes storyboard answers (idea, main character, cast, world, tone, themes, series name) |
| `set_episode_title` | Renames one episode |
| `write_episode` | Appends to one episode, or replaces it (replacing needs the current version). A successful write to the episode the draft request names fulfils and clears it and records that in the series history; a write to another episode leaves it open |
| `set_plan` | Revises one episode's plan (scenes, beats, cliffhanger, target length); needs the current version. The writer's next outline choice in the editor replaces it |
| `replace_passage` | Replaces one exact passage that appears once in one episode |
| `review_episode` | The same counted review as the Feedback tab, of one episode |
| `check_continuity` | Flags draft names that drift from the story bible, the same check the Feedback rail runs. It uses your stored bible unless the assistant passes a different one |
| `post_review` | The attached assistant posts its real three-tier review of one episode into the series for the studio to show; items stay open until you act on them. It must pass `base_version`, the version it read: if the series changed since (you typed, or anything else was saved), nothing is posted and it is refused and the answer carries the current text ("The series changed since you read it (version 1 to 2). The current text is included; read it, then post with base_version 2."); without `base_version` the post is refused |
| `plan_vertical_cut` | The same 9:16 clip plan as the Vertical cut view, for one episode |
| `get_contest_brief` | Reads the writer's Contest Brief (saved at `/create/contest/` in the studio and sent over the link): the contest's name, genre, required and forbidden elements, disqualifiers, content rating, word target, episode length band, dates, judging notes, rubric checklist and supplied premises, never its prizes; plus summary lines, `progress` (what the studio reports as published: `publishedWords`, counted as of each Publish, `publishedEpisodes` and `startedOn`) when the studio has sent it, and, when the assistant passes `today` (YYYY-MM-DD), the 100,000-word schedule, worked out from that progress, or from a standing start (0 words, 0 episodes) with a fixed `note` when there is none. `{ brief: null, note }` when there is no brief. Reads only; nothing can change the brief but the studio |
| `list_restore_points` | Lists, newest first, every earlier state the series can go back to: `series.bak`, the daily snapshots, the file's history, the copies earlier restores kept (`series.pre-restore-*`), the file as it was before episodes (`series.pre-migration-*`), the file as it was before words an older connector left outside the episodes were recovered (`series.pre-recovery-*`) and any damaged file moved aside (`series.corrupt-*`, which failed to parse and is usable only through `file:<path>` after it has been repaired, or if it is really a browser backup), each with its id, version, title, how many episodes and their words, story bible entries and plan scenes. A point saved before episodes reads as one episode. A file that can't be read is listed as unreadable. Reads only |
| `restore_series` | Puts the series back to one of those points, or to a file you name (a connector series file or a studio backup `.json`, schema 1 or 2), only when you ask: the assistant runs it as a dry run first and shows you what changes, and it restores only after you type `RESTORE`. It first keeps the series as it was in `series.pre-restore-<time>.json`, and tells you how to undo |

**Episodes.** Every action that changes an episode (`set_episode_title`, `write_episode`, `replace_passage`, `set_plan`, `post_review`) takes `episode`: its id, or its number from 1. With more than one episode and no `episode`, the action is refused and the answer lists the episodes, so the assistant never writes into the wrong one. Reading actions (`get_series`, `review_episode`, `check_continuity`, `plan_vertical_cut`) default to the current episode.

## Safety and your words

- The editor link listens on `127.0.0.1:4723` only: other computers can't reach it, and other websites are refused.
- Every change raises a version number. If you and the assistant edit at the same moment, the assistant's version is shown and your episode text and title are copied into **Notes**. Only those two are copied: notes, settings and the series map never travel, and a storyboard you had not sent yet is kept in the browser as your previous storyboard.
- The series is kept in `%USERPROFILE%\.storyline\series.json` (outside Dropbox). Set `STORYLINE_DATA` to keep it elsewhere, or `STORYLINE_PORT` to use another port (the editor expects 4723).
- The file holds `episodes: [{ id, title, text, plan, aiReview, createdAt, updatedAt }]` and `currentEpisodeId`; the storyboard, story bible, version, history, draft request, `ledger`, `contest` (the Contest Brief, optional) and `publishProgress` (the studio's publish aggregate, optional) belong to the whole series. A file saved before episodes (title and text at the top) is moved to episodes the first time the connector reads it: it first copies the file, byte for byte, to `series.pre-migration-<time>.json`, never writes the file without that copy, and does not change the version. A migrated file is never migrated again.
- A connector process still running the code from before episodes (an assistant window open since before the update) writes `title` and `text` at the top of a file that holds episodes. The next read recovers them (`recoverStray` in `mcp/series-file.mjs`): it copies the file, byte for byte, to `series.pre-recovery-<time>.json`, adds a last episode titled "Recovered from older connector" (or the stray title) with the words, removes the stray keys and records the recovery in history (`recoveredEpisode`, `preRecovery`); the version goes up by one. The default title, blank text and a null plan and review on their own are not stray (the older connector saves them on every write) and cause no write. If the copy can't be written the file is left byte for byte and every write is refused with the reason until it can.
- The file's `history` holds the last 20 versions, each a copy of the whole series (every episode's text, title, plan and co-writer review, the storyboard and story bible), so it grows with the episodes: about 12 KB per entry for each 2,000-word episode. A save that changes nothing adds no entry. The studio doesn't read the history; ask the assistant to restore an entry (`restore_series source=history:<version>`), or open the file.
- Every save first copies the previous file to `series.bak` beside it, and the first save of each day also copies it to `snapshots/series-YYYY-MM-DD.json`. The newest 14 snapshots are kept; older ones are deleted. Only files named that way are touched.
- A `series.json` that isn't valid JSON, or has no version number, is never overwritten: it is renamed to `series.corrupt-<time>.json` (the time with `-` for `:`), the connector logs where it went, and starts from a blank series. A file it can't read at all (locked, a folder) stops saves until it is fixed.
- **Restoring through the assistant** (`list_restore_points`, `restore_series`): a restore needs the current version and the exact word `RESTORE`; a dry run (`dry_run: true`) shows the change without writing and needs no `RESTORE`. `parts` restores only some of `text`, `title`, `board`, `bible`, `plan` (of the current episode, or the series), `episodes` (every episode, the whole list), `episode:<id>` (one episode, put back in its place or added at the end) or `ledger` (the STATE ledger, `docs/decisions/0005-ledger-restore-part.md`); the default is `text`, `title`, `board`, `bible` and `plan`, as the source has them, and never the other episodes or the ledger unless asked. A restored ledger is checked against the episodes the restore leaves: rows naming an episode that will not exist, half-typed cards (a state with no name or text, a thread with no description) and rows over the row caps are left out and the summary counts them ("2 state rows and 1 thread name episodes that will not exist and are left out."); every source has a ledger part, and a source without a ledger (no `ledger` key, `null`, or empty) has an empty one, so naming `ledger` from it clears the series' ledger (the summary reads "... now, none after."); only a ledger whose rows still fail the checks (a repeated id, text over its limit) refuses a real restore that names `ledger` (the dry run says so). The connector adds the `ledger` key to `series.json` only when something sets a ledger, so a series that never had one has no key in any copy of it, and undoing a ledger restore on it works the same way. A browser backup's `storyline-ledger` is a source for it. The undo the restore answers with names the parts when the restore named any (`restore_series source=pre-restore:<time> parts=["ledger"]`); an undo of a restore of `episodes`, `episode:<id>` or `ledger` needs those parts. Everything else in the series stays. Before writing, the connector copies `series.json` to `series.pre-restore-<time>.json` (the time with `-` for `:`); the connector never deletes those copies, and `restore_series source=pre-restore:<time>` undoes the restore. A restore raises the version, records `restored from <source>` in the history and clears an open draft request. A restore that would change nothing writes nothing. A `file:` source must be an absolute path to a file under 20 MB. With the editor linked, the studio shows the restored version at its next check, and your differing episode text and title go to Notes. Step by step, with the sentences to type: `docs/operations/recovery.md`.
- A co-writer review is stamped against the text at the version the co-writer names, never the text stored when the post arrives: `post_review` needs `base_version`, and a post at any other version than the current one is refused (`code` 409 in the answer, 400 when `base_version` is missing, not a whole number, or too large to be a version) with nothing written. The 409 hands the current episode text and title back, so a careful co-writer has the text it must read; a client that echoes the version without reading cannot be caught by any connector. The check is series-wide, so a bible save or another post also asks the assistant to read again; it can refuse a review whose episode text did not change, never accept one whose text did.
- An edit made without a version check (`update_storyboard`, `set_episode_title`, `write_episode` append, `replace_passage`) still saves, and its answer carries a `warning` when the writer changed the series since the assistant last read it.
- The editor link's `GET /series` keeps `title`, `text`, `plan` and `aiReview` as the current episode's and adds every episode in full with `currentEpisodeId`. Its `PUT` changes only the episodes it carries (an unknown id is added, at the end or where `order` puts it); a refused `PUT` (409) answers with the whole series; a `PUT` over 2 MB is refused with 413.
- The editor link's `GET /series` answers with a `hash` of the content (the storyboard, the story bible, every episode, the draft request, the ledger, the contest brief and the publish progress; the brief and the progress count only when set, so with neither the hash is the one a connector from before the brief gives, and with a brief and no progress the one a connector from before progress gives). The studio sends back the version and hash it has; the connector answers `204` (nothing new) only when both match, so a file edited by hand at the same version still reaches the editor.
- The link `PUT` may send `contest`, the writer's Contest Brief. It is checked with `validateBrief` (`app/lib/contest.mjs`) and refused whole with 400 ("The contest brief was not saved. ..." with every problem) or stored as sent at the top of the file as `contest`; `null` clears it. It rides the version, the content hash and every history entry like the ledger, and `restore_series` leaves it as it is. Only the studio writes it. Its prizes never reach the assistant: `get_contest_brief` builds its brief from a list of fields without them, and a restore refused on an old version returns the brief the same way (`docs/decisions/0004-contest-brief-through-the-connector.md`).
- The link `PUT` may send `publishProgress`: `{ "publishedWords": 3300, "publishedEpisodes": 2, "startedOn": "2026-11-02" }` (two whole numbers, 0 or more, and a real `YYYY-MM-DD` day or `null`; exactly those keys; no published words or start day without a published episode). It is checked with `cleanPublishProgress` (`app/lib/packet.mjs`) and refused whole with 400 ("The publish progress was not saved. ..." with every problem, the rest of that PUT with it) or stored at the top of the file as `publishProgress`; `null` clears it. `GET /series` always has the field (`null` when none), so a studio can tell this connector from an older one. It rides the version, the content hash and every history entry, `restore_series` leaves it as it is, and only the studio writes it; each episode's status never reaches the connector.
- The link `PUT` may send `ledger`. A bad ledger (blank names, unknown episode ids, repeated state) is refused with 400 and the file is not written. So is one over the row cap: more than 6 state rows as of one episode, more than 3 threads opened in one, or more than 400 state rows or 200 threads in all (`docs/decisions/0003-ledger-row-cap.md`). A restore leaves the connector ledger as it is unless the part `ledger` is named (above).

## Check it works

From the project root: `npm run test:mcp` starts the connector, calls every action and checks the link's rules (200 checks with a non-loopback network address, or 199 without one, because one check is skipped). The restore rules (`mcp/restore.mjs`) and the episode rules (`mcp/series-file.mjs`) are pure functions, tested directly in the same run, and a third connector run checks the migration, the episode refusals and the link's episode PUT; a fourth checks the recovery of words an older connector left outside the episodes, including a pre-recovery copy that can't be written (staged by denying file creation in its folder; skipped where the account can still create files there). A fifth checks the episode ledger and a sixth the contest brief (the link PUT, `get_contest_brief` with no prizes, history and restore).

`npm run test:gate` checks the rules behind the editor's publish gate (`app/lib/gate.mjs`): the name check that keeps gating beside the co-writer's review, which draft a review is current for, what holds publishing, the Fix on a span and what Publish shows after a refused save (93 checks).

## Limits of this version

- One series, with as many episodes as the editor holds. Episode status (draft, published), beat and arc stay in the studio.
- The editor must be open on this computer for the live link; the assistant's edits are saved either way and appear the next time the link is on.
- Hosting it for many writers (accounts, sign-in, a server online) is a separate, larger step.
