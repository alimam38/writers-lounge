---
title: Connector config files for Gemini CLI, Kimi Code CLI, Grok Build and Codex CLI
type: operation
created: 2026-12-16
updated: 2026-12-16
sources:
  - code: mcp/storyline-mcp.mjs
  - code: mcp/README.md
  - code: docs/operations/clients/gemini-settings.json
  - code: docs/operations/clients/kimi-code-mcp.json
  - code: docs/operations/clients/grok-config.toml
  - code: docs/operations/clients/codex-config.toml
  - ext: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/tools/mcp-server.md
  - ext: https://raw.githubusercontent.com/MoonshotAI/kimi-cli/main/README.md
  - ext: https://moonshotai.github.io/kimi-code/en/customization/mcp.md
  - ext: https://docs.grok.com/build/features/mcp-servers.md
  - ext: https://docs.grok.com/build/agents-window/help/getting-started/install.md
  - ext: https://developers.openai.com/codex/mcp
  - ext: https://raw.githubusercontent.com/openai/codex/main/README.md
verified_at: 90c1161
---

# Connector config files for Gemini CLI, Kimi Code CLI, Grok Build and Codex CLI

Ready-to-copy config for the four assistants beyond Claude. Each file registers the Storyline connector the same way:
run `node` on `mcp\storyline-mcp.mjs`. The setup steps, install lines and the notes on several assistants sharing one
`series.json` are in `mcp/README.md`, "Other assistants"; the short version is in [[running]], section 2.

> ⚠️ **Documented, not yet rehearsed.** State on 2026-12-16: every config file holds both servers (Craft Anything and Storyline). Codex CLI is installed and `codex mcp list` shows both; the Gemini, Grok and Kimi command-line tools are not installed yet (their config folders come from desktop apps), so those entries wait for an install. The connector answers a tool list (15 actions) when started with the configured command.
> These files have not been loaded by their tools. They follow each tool's own documentation, read on 2026-12-16
> (sources above; the Codex pages were fetched and read on 2026-12-16, https://developers.openai.com/codex/mcp). Grok's docs pages carry "SpaceXSI Docs" branding and it could not be fully verified that the host is
> xAI's.

> ⚠️ **The path is this machine's.** Every file holds `C:\Users\alima\Code\writers-lounge\mcp\storyline-mcp.mjs`. If the
> project folder moves, or you copy these to another computer, change it. JSON needs the backslashes doubled
> (`\\`); `grok-config.toml` uses single quotes so it does not, but `codex-config.toml` uses double quotes and doubles them, like the JSON files.

## Where each file goes

| File | Tool | Goes to | How |
|---|---|---|---|
| `gemini-settings.json` | Gemini CLI | `~/.gemini/settings.json` | Merge its `mcpServers.storyline` into the file (keep any other servers and settings). Or run `gemini mcp add -s user storyline node "<path>"`, which writes the same entry. `/mcp` inside Gemini lists servers |
| `kimi-code-mcp.json` | Kimi Code CLI | `~/.kimi-code/mcp.json` | Merge its `mcpServers.storyline` in, or use `/mcp-config` inside the TUI. There is no add command. `/mcp` shows status |
| `grok-config.toml` | Grok Build | `~/.grok/config.toml` | Append the `[mcp_servers.storyline]` table. Or run `grok mcp add storyline -- node "<path>"`. Check with `grok mcp list` and `grok mcp doctor storyline` |
| `codex-config.toml` | Codex CLI (OpenAI) | `~/.codex/config.toml` | Append the `[mcp_servers.storyline]` table (keep any other tables, such as the Craft Anything server). Or run `codex mcp add storyline -- node "<path>"`, which writes the same table. `codex mcp list` shows the servers. `startup_timeout_sec = 30` is set because the default is 10 seconds. The same file is shared by the Codex desktop app and IDE extension. A project can also carry its own `.codex/config.toml` (trusted projects only) |

`~` is your user folder (`%USERPROFILE%` on Windows).

## With more than one assistant

Each tool starts its own connector process over the same `%USERPROFILE%\.storyline\series.json`. Only the first holds
the editor link on `127.0.0.1:4723`; later ones run actions over stdio only. Every save takes a lock file, `series.lock`, so two
assistants saving at once never lose each other's change: one waits for the other, and after 5 s it is refused with
nothing changed ([[0008-history-as-changes]]). A connector from before that lock does not take it: quit assistant
windows opened before an update. Detail and code lines: `mcp/README.md`, "Other assistants".
