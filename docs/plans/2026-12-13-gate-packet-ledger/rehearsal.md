---
title: Live ledger rehearsal
type: operation
created: 2026-12-13
updated: 2026-12-13
sources:
  - code: app/ledger.jsx
  - code: app/assistant-link.js
  - code: mcp/storyline-mcp.mjs
  - code: app/lib/packet.mjs
verified_at: 0c6bf9d
---

# Live ledger rehearsal (2026-12-13, America/New_York)

Rule 10 in `CONTRIBUTING.md`: a change on the connector or editor link needs a live rehearsal and a browser rehearsal, with outputs saved and linked from the PR.

Ran on this machine against the already-open studio (`node scripts/serve.mjs --open` on pid 73092 serving `out/` at `http://127.0.0.1:3000/`), Chrome CDP `9222`, connector `http://127.0.0.1:4723/series`. Driver: Playwright `connectOverCDP`. Not Browserless (localhost URLs are refused there).

Marker: `Rehearse-mxm64ptx`. Episode 1 `ep-2adf4a51-265c-4168-9005-398167de01dd` "A Door Left Open". Link showed **ASSISTANT LINKED** before and after.

## Quoted connector GET (no episode text)

Before fill:

```
version=22 hash=c1ed6ef9 by=writer ledger=null
```

After fill (poll0, ~500ms):

```
version=25 hash=b41d789e by=writer
ledger.states[0] = { name: "Rehearse-mxm64ptx Sera", asOf: "ep-2adf4a51-265c-4168-9005-398167de01dd", text: "Rehearse-mxm64ptx cooldown still counting" }
ledger.threads[0] = { id: "t1797185994715-0", what: "Rehearse-mxm64ptx who holds the spare key", opened: "ep-2adf4a51-265c-4168-9005-398167de01dd", due: "ep-2adf4a51-265c-4168-9005-398167de01dd", closed: null }
```

After reload, GET still held the same ledger (`version=26`, `hash=b41d789e`).

HTTP `GET /series` has `ledger` and does **not** include `packet`. `packet` was computed with `episodePacket()` from `app/lib/packet.mjs` (the same function `get_series` uses) on that GET body:

```
packet.n=1 previous=null
packet.state[0].name="Rehearse-mxm64ptx Sera"
packet.threads[0].what="Rehearse-mxm64ptx who holds the spare key" dueNow=true
```

A second MCP stdio process was not started (the live connector already holds the file).

## Browser after reload (quoted locator values)

```
linked=true
names=["Rehearse-mxm64ptx Sera"]
texts=["Rehearse-mxm64ptx cooldown still counting"]
threads=["Rehearse-mxm64ptx who holds the spare key"]
```

## Screenshots (project store, not this repo)

- `media/ledger-rehearse-01-editor.png`
- `media/ledger-rehearse-03-filled.png`
- `media/ledger-rehearse-04-reload.png`
- `media/ledger-rehearse-result.json`

Viewport screenshot of the empty STATE tab timed out waiting for fonts (Playwright); fill, GET, and reload still ran.

## Result

**Pass.** Linked editor wrote one complete state row and one complete thread; connector `GET /series` gained that ledger; reload still showed it; `episodePacket` on the connector body carried both.

Left in Ali's series on purpose. Remove the `Rehearse-mxm64ptx` rows in STATE if they are not wanted.

## Not this run

Independent review (CONTRIBUTING.md rule 11). `restore_series` with no `ledger` part.
