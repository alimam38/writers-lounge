#!/usr/bin/env node
// Storyline connector: lets an AI assistant (Claude Desktop, Claude Code or any MCP client)
// read and edit the writer's series, while the editor in the browser stays in step.
//
// - Speaks MCP over stdio (newline-delimited JSON-RPC 2.0), with no dependencies.
// - Keeps the series in one JSON file (STORYLINE_DATA folder, default ~/.storyline).
// - Opens a link for the editor on 127.0.0.1 only (STORYLINE_PORT, default 4723).
//   It answers only this computer, only pages served from this computer, and only requests
//   that carry the x-storyline header, so other websites can't read or change the story.
// - Every change raises a version number. An edit made against an older version is refused,
//   so neither the writer nor the assistant can silently overwrite the other. The last
//   versions are kept in the file's history.

import { createServer } from "node:http";
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { reviewFor } from "../app/lib/review.mjs";
import { shotsFrom, clipsFrom, wc } from "../app/lib/plan.mjs";
import { castFrom } from "../app/lib/cast.mjs";

const NAME = "storyline";
const VERSION = "0.1.0";
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const DATA_DIR = process.env.STORYLINE_DATA || join(homedir(), ".storyline");
const FILE = join(DATA_DIR, "series.json");
const PORT = Number(process.env.STORYLINE_PORT || 4723);
const MIN_WORDS = 1000;
const DEFAULT_RANGE = "1,800–2,000 words";
const FIELDS = ["idea", "characters", "cast", "world", "tone", "themes"];
const HISTORY = 20;
const log = (...a) => process.stderr.write(`[storyline] ${a.join(" ")}\n`);

// ---------- the series file ----------
const blank = () => ({ version: 0, updated: null, by: null, board: { name: "", answers: {} }, title: "Untitled Episode", text: "", history: [] });

export function load() {
  try { return { ...blank(), ...JSON.parse(readFileSync(FILE, "utf8")) }; } catch { return blank(); }
}

function save(state) {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + ".tmp";
  writeFileSync(tmp, JSON.stringify(state, null, 2));
  renameSync(tmp, FILE);
}

// Apply a change: keep the old version in history, raise the version, save.
function commit(state, patch, by) {
  const prev = { version: state.version, title: state.title, text: state.text, board: state.board, at: state.updated, by: state.by };
  const next = { ...state, ...patch, version: state.version + 1, updated: new Date().toISOString(), by };
  next.history = [prev, ...(state.history || [])].slice(0, HISTORY);
  save(next);
  return next;
}

const view = (s) => ({
  version: s.version, updated: s.updated, changed_by: s.by,
  series: s.board.name || null, storyboard: s.board.answers, cast: castFrom(s.board.answers || {}),
  episode: { title: s.title, words: wc(s.text), text: s.text },
});

// ---------- the assistant's actions ----------
const versionArg = { type: "integer", minimum: 0, description: "The version from get_series that this edit is based on. If the story has changed since, the edit is refused." };

export const TOOLS = [
  {
    name: "get_series",
    title: "Read the series",
    description: "Read the writer's series: the storyboard answers (idea, characters, cast, world, tone, themes), the cast, and episode 1's title, word count and full text, with the current version number.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "update_storyboard",
    title: "Update the storyboard",
    description: "Change one or more storyboard answers in the writer's own fields. Only the fields given are changed. 'cast' lists supporting characters separated by semicolons, each as 'Name, a word on them'.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The series' working name." },
        idea: { type: "string" }, characters: { type: "string", description: "The main character: name, what they want, what stands in their way." },
        cast: { type: "string" }, world: { type: "string" }, tone: { type: "string" }, themes: { type: "string" },
        expected_version: versionArg,
      },
      additionalProperties: false,
    },
  },
  {
    name: "set_episode_title",
    title: "Rename the episode",
    description: "Set episode 1's title.",
    inputSchema: { type: "object", properties: { title: { type: "string", minLength: 1, maxLength: 120 }, expected_version: versionArg }, required: ["title"], additionalProperties: false },
  },
  {
    name: "write_episode",
    title: "Write the episode",
    description: "Write episode 1's text. mode 'append' adds the text after what is there (separated by a blank line); mode 'replace' replaces the whole episode and needs expected_version, so the writer's latest words are never overwritten unseen. Paragraphs are separated by blank lines.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", minLength: 1 }, mode: { type: "string", enum: ["append", "replace"] }, expected_version: versionArg },
      required: ["text", "mode"], additionalProperties: false,
    },
  },
  {
    name: "replace_passage",
    title: "Replace one passage",
    description: "Replace one exact passage of the episode with new text. The passage must appear exactly once; copy it from get_series.",
    inputSchema: {
      type: "object",
      properties: { find: { type: "string", minLength: 1 }, replace: { type: "string" }, expected_version: versionArg },
      required: ["find", "replace"], additionalProperties: false,
    },
  },
  {
    name: "review_episode",
    title: "Review the episode",
    description: "Run the same counted review the editor's Feedback tab shows: strengths, suggested improvements and common misspellings, each worked out from the text (lengths, dialogue, paragraphs, names, repeated words). It is a count, not a critique.",
    inputSchema: { type: "object", properties: { target_range: { type: "string", description: `The target length, as in the editor's Story settings (default "${DEFAULT_RANGE}").` } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "plan_vertical_cut",
    title: "Plan a vertical video cut",
    description: "Plan episode 1 as 9:16 short-drama clips, as the editor's Vertical cut does: one shot per paragraph with a suggested framing and screen time estimated at speaking pace, grouped into clips of about a minute, each with how it opens and how it ends. No video is made.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
];

class ToolError extends Error {}

function checkVersion(state, args, required) {
  if (args.expected_version == null) {
    if (required) throw new ToolError(`expected_version is needed for this edit. Call get_series first (the story is at version ${state.version}).`);
    return;
  }
  if (args.expected_version !== state.version)
    throw new ToolError(`The story changed since version ${args.expected_version} (it is now version ${state.version}${state.by ? `, last changed by the ${state.by}` : ""}). Call get_series, then make the edit again.`);
}

export function callTool(name, args = {}) {
  const s = load();
  switch (name) {
    case "get_series":
      return view(s);
    case "update_storyboard": {
      checkVersion(s, args, false);
      const answers = { ...(s.board.answers || {}) };
      const changed = [];
      FIELDS.forEach((f) => { if (typeof args[f] === "string") { answers[f] = args[f].trim(); changed.push(f); } });
      const name = typeof args.name === "string" ? args.name.trim() : s.board.name;
      if (!changed.length && name === s.board.name) throw new ToolError(`Give at least one of: name, ${FIELDS.join(", ")}.`);
      const n = commit(s, { board: { ...s.board, name, answers } }, "assistant");
      return { version: n.version, changed: name !== s.board.name ? ["name", ...changed] : changed, storyboard: n.board.answers };
    }
    case "set_episode_title": {
      checkVersion(s, args, false);
      const n = commit(s, { title: String(args.title).trim() }, "assistant");
      return { version: n.version, title: n.title };
    }
    case "write_episode": {
      if (args.mode !== "append" && args.mode !== "replace") throw new ToolError("mode must be 'append' or 'replace'.");
      checkVersion(s, args, args.mode === "replace");
      const add = String(args.text).replace(/\r\n/g, "\n").trim();
      const text = args.mode === "replace" || !s.text.trim() ? add : `${s.text.replace(/\s+$/, "")}\n\n${add}`;
      const n = commit(s, { text }, "assistant");
      return { version: n.version, words: wc(n.text) };
    }
    case "replace_passage": {
      checkVersion(s, args, false);
      const count = s.text.split(args.find).length - 1;
      if (count === 0) throw new ToolError("That passage isn't in the episode. Copy it exactly from get_series.");
      if (count > 1) throw new ToolError(`That passage appears ${count} times. Include more of the surrounding text so it appears once.`);
      const n = commit(s, { text: s.text.replace(args.find, () => args.replace) }, "assistant");
      return { version: n.version, words: wc(n.text) };
    }
    case "review_episode": {
      const r = reviewFor(s.text, s.board.answers || {}, args.target_range || DEFAULT_RANGE, MIN_WORDS);
      return { version: s.version, ...r, note: "Counted from the text; publishing opens at " + MIN_WORDS + " words." };
    }
    case "plan_vertical_cut": {
      const clips = clipsFrom(shotsFrom(s.text, s.board.answers || {}));
      return {
        version: s.version, aspect: "9:16", total_seconds: clips.reduce((a, c) => a + c.seconds, 0),
        clips: clips.map((c) => ({ clip: c.n, seconds: c.seconds, opens_on: c.hook.line, ending: c.ending.note, shots: c.shots.map(({ n, kind, framing, speaker, seconds, line }) => ({ shot: n, kind, framing, speaker, seconds, line })) })),
        note: "A plan only: screen time is estimated from word counts at speaking pace; no video is generated.",
      };
    }
    default:
      throw new ToolError(`Unknown action: ${name}`);
  }
}

// ---------- MCP over stdio ----------
function handle(msg) {
  const { id, method, params = {} } = msg;
  if (id === undefined) return null; // a notification: nothing to answer
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
  switch (method) {
    case "initialize":
      return ok({
        protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: NAME, title: "Storyline", version: VERSION },
        instructions: "Storyline holds one series the writer is working on. Read it with get_series before editing, pass its version as expected_version, and prefer replace_passage for small changes so the writer's own words stay intact. The writer sees your edits live in their editor.",
      });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call": {
      if (!TOOLS.some((t) => t.name === params.name)) return fail(-32602, `Unknown tool: ${params.name}`);
      try {
        const data = callTool(params.name, params.arguments || {});
        return ok({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data });
      } catch (e) {
        if (e instanceof ToolError) return ok({ content: [{ type: "text", text: e.message }], isError: true });
        log("error", e.stack || e);
        return ok({ content: [{ type: "text", text: "Something went wrong reading or saving the series: " + e.message }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${method}`);
  }
}

function startStdio() {
  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"); return; }
    const batch = Array.isArray(msg) ? msg : [msg];
    const out = batch.map(handle).filter(Boolean);
    if (out.length) process.stdout.write(JSON.stringify(Array.isArray(msg) ? out : out[0]) + "\n");
  });
  rl.on("close", () => process.exit(0));
}

// ---------- the editor's link (this computer only) ----------
const LOCAL_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/;
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export function startLink(port = PORT) {
  const server = createServer((req, res) => {
    const origin = req.headers.origin;
    const send = (code, body) => {
      const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin" };
      if (origin && LOCAL_ORIGIN.test(origin)) {
        Object.assign(headers, {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
          "Access-Control-Allow-Headers": "content-type, x-storyline",
          "Access-Control-Allow-Private-Network": "true",
          "Access-Control-Max-Age": "600",
        });
      }
      res.writeHead(code, headers);
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    const host = String(req.headers.host || "");
    if (!LOOPBACK.has(req.socket.remoteAddress)) return send(403, { error: "This link only answers this computer." });
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(403, { error: "Unexpected host." });
    if (origin && !LOCAL_ORIGIN.test(origin)) return send(403, { error: "Only pages served from this computer may connect." });
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname !== "/series") return send(404, { error: "Not found." });
    if (req.method === "OPTIONS") return send(204);
    if (req.headers["x-storyline"] !== "1") return send(403, { error: "Missing x-storyline header." });

    if (req.method === "GET") {
      const s = load();
      const since = url.searchParams.get("since");
      if (since !== null && Number(since) === s.version) return send(204);
      return send(200, { version: s.version, updated: s.updated, by: s.by, board: s.board, title: s.title, text: s.text });
    }
    if (req.method === "PUT") {
      let size = 0;
      const chunks = [];
      req.on("data", (c) => { size += c.length; if (size > 2_000_000) { send(413, { error: "Too large." }); req.destroy(); } else chunks.push(c); });
      req.on("end", () => {
        if (res.writableEnded) return;
        let body;
        try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(400, { error: "Bad JSON." }); }
        const s = load();
        if (body.base_version !== s.version) return send(409, { error: "The story changed.", version: s.version, by: s.by, board: s.board, title: s.title, text: s.text });
        const patch = {};
        if (typeof body.text === "string") patch.text = body.text;
        if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 120);
        if (body.board && typeof body.board === "object" && body.board.answers && typeof body.board.answers === "object") {
          const answers = {};
          FIELDS.forEach((f) => { if (typeof body.board.answers[f] === "string") answers[f] = body.board.answers[f]; });
          patch.board = { name: typeof body.board.name === "string" ? body.board.name : s.board.name, answers };
        }
        if (!Object.keys(patch).length) return send(200, { version: s.version });
        const n = commit(s, patch, "writer");
        return send(200, { version: n.version });
      });
      return;
    }
    return send(405, { error: "Method not allowed." });
  });
  server.on("error", (e) => log(e.code === "EADDRINUSE" ? `Port ${port} is in use, so the editor link is off in this copy (the assistant's actions still work).` : `Link error: ${e.message}`));
  server.listen(port, "127.0.0.1", () => log(`Editor link on http://127.0.0.1:${server.address().port}/series; series file ${FILE}`));
  return server;
}

// Run as a program (not when imported by the test).
const isMain = !!process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(process.argv[1]).href.toLowerCase();
if (isMain) {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (process.env.STORYLINE_NO_LINK !== "1") startLink();
  startStdio();
}
