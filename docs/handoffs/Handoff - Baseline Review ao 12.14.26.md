---
title: "Baseline review as of 14 December 2026 (model not named)"
type: handoff
created: 2026-12-14
updated: 2026-12-14
sources:
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/AGENTS.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/CLAUDE.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/CONTRIBUTING.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/HANDOFF.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/clipboard.js
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/page.jsx
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/package.json
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/scripts/serve.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/scripts/stylometric_distance.py
verified_at: 365776e
---

> Review by a model the page does not name; kept for the record, not updated.

### **Baseline Health**

The architecture and engineering discipline are unusually strong:

* **Test gates:** All 16 suites pass (**1,077 passed, 0 failed, 1 machine-conditional SKIP** in `test:mcp`).
* **Wiki integrity:** docs-lint.py exits `0` (**0 broken links, 0 orphans, 0 citation/frontmatter errors**).
* **Co-writer & data-loss boundaries:** The static Next.js 15 export + zero-dependency MCP loopback connector (storyline-mcp.mjs) cleanly enforces ungameable AI review state (`status: "open"`, required sources, FNV-1a draft fingerprinting, prize stripping on contest.mjs, and dry-run + `RESTORE` confirmation on restores).

* * *

### **1. Changes That Need to Be Made (Bugs, Edge Cases & Hygiene)**

1. **Fix STATE ledger sync reset on `openMissing` reconnects (data regression bug)**
   
   * In assistant-link.js, line 331 resets `synced.current.ledgerJ = undefined` whenever `s.version === 0 || pre`.
   * When an open episode is missing on the connector (line 460, line 500), `connect(s)` is called with `pre` truthy and `wentBack: false`. Wiping `ledgerJ` causes `ledgerUnsent` (packet.mjs) to treat existing browser rows as unsent and re-push rows that were deleted on the connector (the exact flaw PR #27 fixed for `contestJ` on line 332 via `contestHadOnConnect`).
   * **Fix:** Guard `ledgerJ` reset on `{ version: s.version, wentBack }` instead of `pre`.

2. **Fix `wordRe` / `fixItem` failing on Tier-2 corrections with punctuation, quotes, or non-ASCII characters**
   
   * gate.mjs wraps every `it.wrong` pattern in `\b...\b`, and episode/page.jsx uses `wordRe(it.wrong)` for all co-writer `tier2` fixes—not just ASCII name-drift slips.
   * In JS regexes, `\b` only matches ASCII `[A-Za-z0-9_]` boundaries. If the co-writer posts a valid correction whose `wrong` span starts or ends with punctuation, curly quotes, currency/section symbols (`\$500`, `§ 12`), or accented characters (`"Mara,"`, `“Hello”`, `café`), `\b` never matches and clicking **Fix** fails with `"isn't in the draft, so nothing changed"`.
   * **Fix:** Apply `\b` at the start/end of `w` only when the leading/trailing character matches `/\w/`.

3. **Run `beforeLeave` on Episode Switcher & Back links in the editor**
   
   * Prose edits save on a 900 ms debounce (episode/page.jsx). While `newEpisode()` (lines 1218-1227) runs `beforeLeave` and blocks navigation if storage fails or a draft is streaming, the Previous/Next/Episode dropdown links (lines 1249-1262) and Back link (line 1237) are raw `<a href>` tags. If `localStorage` is full (`NOT SAVED`) or streaming, `pagehide` cannot prevent data loss.
   * **Fix:** Route episode-navigation clicks through the same `beforeLeave` guard.

4. **Harden `scripts/serve.mjs` for public hosting (`PORT` mode)**
   
   * **Protocol-relative redirect:** In serve.mjs, `GET //create` resolves inside `out/create` (a directory) and returns `301 Location: //create/`, which browsers interpret as an external redirect (`http://create/`). Collapse leading slashes (`url.pathname.replace(/^\/+/, "/")`) before redirecting.
   * **Headers & caching:** serve.mjs sends `Cache-Control: no-cache` on every response (including content-hashed `/_next/static/*` bundles and `.woff2` fonts) and omits `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy`.

5. **Fix `runAudioStyleGate` Windows/CWD portability and `wordCount` fallback**
   
   * style-gate.mjs hardcodes `"python3"` (which can hit the Windows Store stub or fail where only `python` is on `PATH`) and relative `"scripts/stylometric_distance.py"`, while stylometric_distance.py also resolves `styles/gold` relative to CWD instead of `__file__`.
   * Because `styles/gold/` currently has no `.md` gold corpus files in git, `stylometric_distance.py` returns `SKIPPED` without `word_count`, leaving `report.wordCount` at `0`.

6. **Finish unifying clipboard paths onto `app/clipboard.js`**
   
   * `RequestCard` (episode/page.jsx) and `SherpaExportDialog` (sherpa-export.jsx) still carry bespoke clipboard/selection logic rather than using clipboard.js + copy-dialog.jsx.

7. **Refresh stale docs, scripts, and build-time `npm audit` dependencies**
   
   * HANDOFF.md and engineering-brief-2026-12-07.md still describe PR #24 (CI workflow & PR template), PR #25 (`test:clipboard`), and PR #27 (`feat/contest-brief-connector`) as unmerged on `main`.
   * CLAUDE.md and AGENTS.md cite `Next.js 15.5.29` while package.json specifies `"next": "^15.5.9"`.
   * Add `"dev": "next dev"` and a cross-platform `"test"` script in package.json so Windows terminals don't need the bash loop from checks.yml, and apply `npm audit fix` for `sharp`.

* * *

### **2. Architectural, Performance & UX Recommendations**

1. **Cache `series.json` in memory on `mtime` + move `history` to deltas before 60-episode contest runs**
   
   * Right now storyline-mcp.mjs calls `load()` (`readFileSync` + `JSON.parse`) on **every 1-second `GET /series?since=` poll**, and commit() embeds 20 full copies of every episode inside `series.json`. At 60 episodes (~100K words), `series.json` reaches ~15–20 MB parsed every second and rewritten every 700 ms pause.
   * **Quick win:** Cache `{ mtimeMs, size, state, hash }` in `storyline-mcp.mjs` so 204 polls only `statSync(FILE)`.
   * **Scale fix:** Store only changed episodes (or diff entries / separate `~/.storyline/history/` files) per history version.

2. **Make `migrateFlat` deterministic & make `Notes` conflict-append multi-tab safe**
   
   * Derive `migrateFlat`'s provisional episode ID in series-file.mjs from an FNV hash of the flat file bytes (just as `recoverStray` does on line 89) so read-only migration retries don't churn IDs every second.
   * In episode/page.jsx, read the latest `localStorage.getItem(NOTES_KEY)` inside `keepInNotes` before appending and subscribe `NOTES_KEY` across tabs so two linked tabs cannot overwrite each other's conflict notes.

3. **Skip the 1.8s artificial splash delay when switching episodes & replace `execCommand("undo")`**
   
   * episode/page.jsx unconditionally waits `1800 ms` (`Storyline is getting ready...`) on every mount—including clicking Next/Previous between episodes (`?n=1` -> `?n=2`). Skipping that delay when `storyline-series` already exists makes multi-episode navigation instant.
   * Toolbar Undo/Redo (line 1193) calls `document.execCommand("undo" | "redo")`, which browsers clear whenever React updates `<textarea value={text}>` programmatically (such as clicking **Fix** on a review item or adopting a co-writer edit). A small bounded undo ring in React state makes Undo work reliably across `fixItem` edits too.

4. **Check in the browser rehearsal harness & make `docs-lint` blocking in CI**
   
   * Move `scratchpad/harness/serve.mjs` (referenced in `CLAUDE.md`) into `scripts/` with an automated browser smoke test so `CONTRIBUTING.md` Rule 10 is reproducible from git alone, and drop `continue-on-error: true` on `docs-lint` in checks.yml.
   * Clean up the duplicate `<main>` landmarks and 8x nested `<div className="dw">` wrappers on the home page (app/page.jsx, L333), and add `Escape` / focus trapping to `LaserIntro` (episode/page.jsx).

* * *

### **3. What Could Add to the Current Build**

These additions fit Storyline's **static-browser + local-MCP + deterministic-gate** thesis without adding servers or browser API keys:

1. **Finish the 100K Contest Pipeline on the Series Map + Read-Only Progress Sync**
   
   * schedule.mjs already calculates episode-level milestones (`hook`, `episode2`, `hour1_rubric`, `review_25k`, `hour5_rubric`, `gold_50k`, `target`) and steady-pace due dates.
   * Render a **Contest Pace & Checkpoint Banner + Milestone Markers** directly on seriesmap.jsx, add arc/act collapsing so a **60-episode (100K-word) map** stays scannable, sync browser-authored `{ status, publishedAt }` read-only over the link so `get_contest_brief` reports real pace instead of a standing start, and add a `reorder_episodes` MCP tool.

2. **Cliffhanger Hook-Rotation Matrix & Episode 1 130-Word Hook Check**
   
   * cliffhanger-ledger.md specifies rotating four cliffhanger types (_Revelation, Reversal, Deadline, Intrusion_) and paywall readiness gates, while schedule.mjs defines `HOOK_WORDS = 130` for Episode 1.
   * Adding a `hookType` tag per episode (in the Series Map / Episode header) lets `review_episode` and `sequenceWarnings` deterministically flag back-to-back repeated hook types and check Episode 1's opening 130 words.

3. **Full Browser + MCP Audio Style Gate (`check_audio_style`)**
   
   * Port the remaining countable Vale checks (`NotXButY.yml`, `StockEmotional.yml`, `ActionSentenceLength.yml`, `SystemAlertLength.yml`) into serial.mjs so browser-only writers get instant audio-prose craft warnings, expose style-gate.mjs as an MCP tool (`check_audio_style`), and commit a small baseline set of gold `.md` passages under `styles/gold/`.

4. **Zero-Key Browser "Table Read" (Web Speech TTS + Spoken Rhythm Highlighter)**
   
   * For serialized audio fiction, hearing the draft aloud catches clunky phrasing faster than reading. Using the browser's built-in `window.speechSynthesis` (matching the Voice Picker persona in voice.jsx) to read the current scene aloud while highlighting sentences over 25–30 words turns the voice preview into a practical editing tool with zero API cost.

5. **In-Editor Version Diff Drawer**
   
   * Wire the existing toolbar **Version history** button (episode/page.jsx) to a lightweight paragraph diff comparing the current text against the last pre-assistant snapshot / `Notes` backup, so writers can inspect exactly what `write_episode` or `replace_passage` changed.

6. **Multi-Series Slots & Production Exports (Manuscript + Vertical-Cut CSV/SRT)**
   
   * Support named series slots (`~/.storyline/series/<slug>.json` + a dashboard series switcher, since the dashboard header already has a chevron next to `{series.title}` at dashboard/page.jsx) so starting a new contest series doesn't overwrite the active one.
   * Add clean Markdown/manuscript export (including exporting episodes to `episodes/` for `npm run lint:prose`) and CSV/SRT download from verticut.jsx alongside `Copy shot list`.
