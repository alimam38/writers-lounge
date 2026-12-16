---
title: Connector config files for Gemini CLI, Kimi Code CLI and Grok Build
type: operation
created: 2026-12-16
updated: 2026-12-16
sources:
  - code: mcp/storyline-mcp.mjs
  - code: mcp/README.md
  - code: docs/operations/clients/gemini-settings.json
  - code: docs/operations/clients/kimi-code-mcp.json
  - code: docs/operations/clients/grok-config.toml
  - ext: https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/tools/mcp-server.md
  - ext: https://raw.githubusercontent.com/MoonshotAI/kimi-cli/main/README.md
  - ext: https://moonshotai.github.io/kimi-code/en/customization/mcp.md
  - ext: https://docs.grok.com/build/features/mcp-servers.md
  - ext: https://docs.grok.com/build/agents-window/help/getting-started/install.md
verified_at: 3bf2649
---

# Connector config files for Gemini CLI, Kimi Code CLI and Grok Build

Ready-to-copy config for the three assistants beyond Claude. Each file registers the Storyline connector the same way:
run `node` on `mcp\storyline-mcp.mjs`. The setup steps, install lines and the notes on several assistants sharing one
`series.json` are in `mcp/README.md`, "Other assistants"; the short version is in [[running]], section 2.

> ⚠️ **Documented, not yet rehearsed.** Installed on the owner's machine and configured on 2026-12-16 (both the Craft Anything and the Storyline servers); not yet exercised: no app has been restarted and asked to list the connector's actions.
> These files have not been loaded by their tools. They follow each tool's own documentation, read on 2026-12-16
> (sources above). Grok's docs pages carry "SpaceXSI Docs" branding and it could not be fully verified that the host is
> xAI's.

> ⚠️ **The path is this machine's.** Every file holds `C:\Users\alima\Code\writers-lounge\mcp\storyline-mcp.mjs`. If the
> project folder moves, or you copy these to another computer, change it. JSON needs the backslashes doubled
> (`\\`); the TOML file uses single quotes so it does not.

## Where each file goes

| File | Tool | Goes to | How |
|---|---|---|---|
| `gemini-settings.json` | Gemini CLI | `~/.gemini/settings.json` | Merge its `mcpServers.storyline` into the file (keep any other servers and settings). Or run `gemini mcp add -s user storyline node "<path>"`, which writes the same entry. `/mcp` inside Gemini lists servers |
| `kimi-code-mcp.json` | Kimi Code CLI | `~/.kimi-code/mcp.json` | Merge its `mcpServers.storyline` in, or use `/mcp-config` inside the TUI. There is no add command. `/mcp` shows status |
| `grok-config.toml` | Grok Build | `~/.grok/config.toml` | Append the `[mcp_servers.storyline]` table. Or run `grok mcp add storyline -- node "<path>"`. Check with `grok mcp list` and `grok mcp doctor storyline` |

`~` is your user folder (`%USERPROFILE%` on Windows).

## With more than one assistant

Each tool starts its own connector process over the same `%USERPROFILE%\.storyline\series.json`. Only the first holds
the editor link on `127.0.0.1:4723`; later ones run actions over stdio only. There is no file lock, so do not let two
assistants write at the same moment. Detail and code lines: `mcp/README.md`, "Other assistants".
