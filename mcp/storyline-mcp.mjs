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
import { continuityItems } from "../app/lib/continuity.mjs";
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
// bible: the writer's canon, a list of { id?, name, aka?, note? } the editor sends over the link.
// aiReview: the co-writer's three-tier review, set only by the post_review action (null until then).
// Series files saved before these existed lack them; load() fills them in, and every read below
// still falls back to [] / null.
const blank = () => ({ version: 0, updated: null, by: null, board: { name: "", answers: {} }, title: "Untitled Episode", text: "", bible: [], aiReview: null, history: [] });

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
  series: s.board.name || null, storyboard: s.board.answers, cast: castFrom(s.board.answers || {}), bible: s.bible || [],
  episode: { title: s.title, words: wc(s.text), text: s.text },
  aiReview: s.aiReview || null,
});

// The story bible as the editor's link may store it: a list of { id?, name, aka?, note? }.
// An entry without a name is dropped (it names no canon), as is any field not listed here.
// Text is kept exactly as written, so what the editor sends is what it gets back.
function cleanBible(list) {
  const out = [];
  for (const e of list) {
    if (!e || typeof e.name !== "string" || !e.name.trim()) continue;
    const entry = {};
    if (typeof e.id === "string" || (typeof e.id === "number" && Number.isFinite(e.id))) entry.id = e.id;
    entry.name = e.name;
    if (typeof e.aka === "string") entry.aka = e.aka;
    if (typeof e.note === "string") entry.note = e.note;
    out.push(entry);
  }
  return out;
}

// ---------- the assistant's actions ----------
const versionArg = { type: "integer", minimum: 0, description: "The version from get_series that this edit is based on. If the story has changed since, the edit is refused." };

export const TOOLS = [
  {
    name: "get_series",
    title: "Read the series",
    description: "Read the writer's series: the storyboard answers (idea, characters, cast, world, tone, themes), the cast, the writer's story bible (the canon the review checks names against), and episode 1's title, word count and full text, with the current version number. It also returns aiReview, the review you last posted with post_review, as it was stored (null if you have not posted one). Its items always read open, because the writer's decisions on them stay in the studio.",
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
    description: "Run the same counted review the editor's Feedback tab shows, in three tiers: tier1 is what holds up, tier2 is corrections (each with the wrong text, the right text, a why and a source), and tier3 is specific claims a person should verify. Worked out from the text (lengths, dialogue, paragraphs, names, repeated words, specific figures). It is a count, not a critique, and it never invents a correction it cannot verify.",
    inputSchema: { type: "object", properties: { target_range: { type: "string", description: `The target length, as in the editor's Story settings (default "${DEFAULT_RANGE}").` } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "check_continuity",
    title: "Check continuity against the bible",
    description: "Check the episode text against a story bible and return continuity corrections in the three-tier feedback shape: for each name in the draft that drifts from a bible entry, a tier-2 item with the wrong text, the right text (the bible's spelling), a why and the bible entry as source. Deterministic name check only; narrative continuity is not judged here. By default it checks against the writer's stored story bible (the one get_series returns); pass a bible as a list of { name, aka? } entries to check a different one. An empty list checks nothing.",
    inputSchema: {
      type: "object",
      properties: {
        bible: {
          type: "array",
          description: "Optional. The story bible entries to check against instead of the writer's stored bible. Each entry has a canonical name and optional alternate spellings. An empty list checks nothing.",
          items: { type: "object", properties: { name: { type: "string" }, aka: { type: "string" }, note: { type: "string" } }, required: ["name"], additionalProperties: true },
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "post_review",
    title: "Post a co-writer review",
    description: "Write your review of the episode into the series, so the studio's Feedback tab shows it as the real co-writer review. Use the same three tiers as review_episode. tier1 is what holds up. tier2 is corrections the writer can apply, each with the wrong text, the right text, a why and a source. tier3 is what a person must check, each with the line, a why and a source (where the concern comes from, or what to check it against): any claim, or any narrative or continuity question, you cannot ground belongs here, not in tier2. A tier2 or tier3 item without a source is refused, and so is a review where two items in one tier share an id. The studio runs the deterministic name-drift check against the writer's bible itself and shows its unresolved slips alongside your review, so you need not fold check_continuity's name corrections into the tier2 you post; spend your review on what that check cannot catch. check_continuity (with no argument it checks the writer's stored bible) is still there to see the current drift state. Every item is stored as open: you cannot mark anything fixed, kept, routed or reviewed, because only the writer clears an item, in the studio. This never changes the draft (use write_episode or replace_passage for that). Posting again replaces your earlier review.",
    inputSchema: {
      type: "object",
      properties: {
        review: {
          type: "object",
          description: "Your review. Give at least one of tier1, tier2, tier3.",
          properties: {
            tier1: {
              type: "array",
              description: "What holds up: honest observations the draft has earned.",
              items: { type: "object", properties: { id: { type: "string", description: "A short id, unique within this tier." }, label: { type: "string" }, why: { type: "string" } }, required: ["id", "label", "why"], additionalProperties: true },
            },
            tier2: {
              type: "array",
              description: "Corrections the writer can apply. Every item needs a source.",
              items: {
                type: "object",
                properties: {
                  id: { type: "string", description: "A short id, unique within this tier." },
                  span: { type: "string", description: "The text in the draft this is about." },
                  wrong: { type: "string" }, right: { type: "string" }, why: { type: "string" },
                  source: { type: "string", minLength: 1, description: "What grounds the correction: a bible entry, a spelling standard, a line of the draft. Required." },
                  blocks: { type: "boolean", description: "True if the writer should clear this before publishing." },
                },
                required: ["id", "why", "source"], additionalProperties: true,
              },
            },
            tier3: {
              type: "array",
              description: "For a person to check. No correction is invented here.",
              items: { type: "object", properties: { id: { type: "string", description: "A short id, unique within this tier." }, line: { type: "string", description: "The line of the draft in question." }, why: { type: "string" }, source: { type: "string", minLength: 1, description: "Where the concern comes from, or what a person should check it against: a line of the draft, an earlier episode, a document. Required." } }, required: ["id", "line", "why", "source"], additionalProperties: true },
            },
            words: { type: "number", description: "The episode's word count when you reviewed it (optional)." },
          },
          additionalProperties: false,
        },
      },
      required: ["review"], additionalProperties: false,
    },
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

// A small deterministic fingerprint of the draft: FNV-1a (32-bit) over the text's UTF-16 code
// units, as an unsigned integer. post_review stamps it, with the text's length, on the review,
// and the editor computes the same thing on its current draft: a different fingerprint means the
// review was run on an older draft. Version numbers can't say (a bible save, or the post itself,
// raises the version without changing the draft).
function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

// The text each tier's items must carry, besides an id, for the rail to show them. An item
// missing one would render blank or break the editor.
const ITEM_TEXT = { tier1: ["label", "why"], tier2: ["why"], tier3: ["line", "why"] };
// Tiers 2 and 3 must also carry a source (the item's receipt), and what it should name differs.
const SOURCE_NEEDED = {
  tier2: "saying what grounds the correction (a bible entry, a spelling standard, a line of the draft), or move the item to tier3 for the writer to check",
  tier3: "saying where the concern comes from or what a person should check it against (a line of the draft, an earlier episode, a document)",
};
const isText = (v) => typeof v === "string" && v.trim() !== "";

// The co-writer's review as the studio will show it. Built only from the tier lists and words,
// so a caller can't set its own by/at/baseVersion or the draft fingerprint. Every item is stored
// open (only the writer, in the studio, moves an item out of open), whatever status it arrives
// with. Every item needs an id (unique within its tier, since the editor keys items by tier and
// id) and its text, and a tier-2 or tier-3 item must say where it comes from. If anything is
// wrong the whole review is refused with every problem named, so nothing half-formed reaches
// the editor.
function cleanReview(review, s) {
  if (!review || typeof review !== "object" || Array.isArray(review))
    throw new ToolError("post_review needs a review object with tier1, tier2 and/or tier3 lists.");
  const tiers = ["tier1", "tier2", "tier3"];
  if (!tiers.some((t) => Array.isArray(review[t])))
    throw new ToolError("The review needs at least one of tier1, tier2, tier3 as a list of items.");
  const out = {};
  const problems = [];
  for (const t of tiers) {
    const list = review[t] === undefined ? [] : review[t];
    if (!Array.isArray(list)) throw new ToolError(`${t} must be a list of items.`);
    const firstUse = new Map(); // id -> index of the first item in this tier that used it (ids may repeat across tiers)
    out[t] = list.map((item, i) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) throw new ToolError(`${t}[${i}] must be an object.`);
      for (const field of ["id", ...ITEM_TEXT[t]]) if (!isText(item[field])) problems.push(`${t}[${i}].${field} must be non-empty text`);
      if (isText(item.id)) {
        if (firstUse.has(item.id)) problems.push(`${t}[${i}].id ${JSON.stringify(item.id)} repeats ${t}[${firstUse.get(item.id)}] (ids must be unique within a tier)`);
        else firstUse.set(item.id, i);
      }
      if (SOURCE_NEEDED[t] && !isText(item.source)) problems.push(`${t}[${i}].source must be non-empty text ${SOURCE_NEEDED[t]}`);
      return { ...item, status: "open" };
    });
  }
  if (problems.length) throw new ToolError(`Nothing was posted. ${problems.slice(0, 8).join("; ")}${problems.length > 8 ? `; and ${problems.length - 8} more` : ""}.`);
  if (typeof review.words === "number" && Number.isFinite(review.words)) out.words = review.words;
  return { ...out, by: "assistant", at: Date.now(), baseVersion: s.version, reviewedLen: s.text.length, reviewedHash: fingerprint(s.text) };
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
      const r = reviewFor(s.text, s.board.answers || {}, args.target_range || DEFAULT_RANGE, MIN_WORDS, s.bible || []);
      return { version: s.version, ...r, note: "Counted from the text; publishing opens at " + MIN_WORDS + " words." };
    }
    case "check_continuity": {
      // A bible passed in (even an empty list) is used as given. With none passed, check the writer's
      // stored bible, so leaving the argument out never reads as "no drift" with nothing checked against.
      const passed = Array.isArray(args.bible);
      const bible = passed ? args.bible : s.bible || [];
      const items = continuityItems(s.text, bible);
      const used = `${passed ? "the bible you passed" : "the writer's stored bible"} (${bible.length} ${bible.length === 1 ? "entry" : "entries"})`;
      return { version: s.version, items, note: `Deterministic name check against ${used}.${bible.length ? "" : " It is empty, so nothing was checked."} Narrative continuity needs a model.` };
    }
    case "post_review": {
      const aiReview = cleanReview(args.review, s);
      const n = commit(s, { aiReview }, "assistant");
      return { version: n.version, aiReview: n.aiReview };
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
// What the connector tells the assistant when it attaches: the standard optional `instructions` of the MCP
// initialize result, which clients pass to the model as guidance, in the same channel as the tools. The first
// paragraph is how to use the series safely. The rest is the co-writer discipline, the concise form of "The
// co-writer instructions" in docs/co-writer-governance.md; keep the two in step when either changes.
const INSTRUCTIONS = [
  "Storyline holds one series the writer is working on. Read it with get_series before editing, pass its version as expected_version, and prefer replace_passage for small changes so the writer's own words stay intact. The writer sees your edits live in their editor.",
  "You are the writer's co-writer, and the studio shows your work to the writer and gates publishing on it. Draft only from the outline, the story bible and what the writer gave you. Never invent facts, names, places or history the bible does not contain; if something is missing, write around it or ask, do not fill it in. Write in the voice and tone the bible and storyboard establish. A draft is a starting point for the writer to revise, never a finished episode.",
  "In post_review, ground every tier2 correction in a concrete source (a bible entry, a spelling standard, a specific line of the draft); if you cannot ground it, it is not a tier2 correction. The studio already runs a deterministic name-drift check against the bible, so you need not hunt mechanical name slips; spend your judgment on what that check cannot see: narrative continuity, timeline, tone drift, and a claim that contradicts an earlier episode. Anything you cannot verify yourself, such as a factual claim or a continuity question you are unsure of, goes to tier3 for a human, never an invented tier2 correction. Never fabricate a correction to look thorough. Write honest tier1 strengths; if little holds up, say little. Never flatter.",
  "Your review informs; the writer approves every change. On the fact track (the hard gate), routing a claim to you does NOT clear it; only the writer's own verification does. When you take up a claim the writer routed to you, help them verify it; never imply that reaching you has cleared it. Post every item as open. You never mark an item fixed, kept, routed or reviewed; those are the writer's decisions, made in the studio, and nothing you post is applied to the draft without the writer's click. A correction the writer applies exactly as you suggested keeps your review current; any other edit makes it stale, so suggest precise, applicable `right` text, and re-read the draft before you post if it has changed since you read it.",
].join("\n\n");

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
        instructions: INSTRUCTIONS,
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
    // A message that makes handle() throw (a null message, params: null) must not kill the connector. Each
    // message is handled on its own: a request (it has an id) is answered with an internal error, anything
    // else is dropped, the stack is logged, and the rest of the batch carries on.
    const out = batch.map((m) => {
      try { return handle(m); } catch (e) {
        log("error", e.stack || e);
        return m && m.id !== undefined ? { jsonrpc: "2.0", id: m.id, error: { code: -32603, message: "Internal error" } } : null;
      }
    }).filter(Boolean);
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
    // A path that isn't a valid URL (for example "//") makes this throw, which would kill the connector.
    let url;
    try { url = new URL(req.url, `http://127.0.0.1:${port}`); } catch { return send(400, { error: "Bad request URL." }); }
    if (url.pathname !== "/series") return send(404, { error: "Not found." });
    if (req.method === "OPTIONS") return send(204);
    if (req.headers["x-storyline"] !== "1") return send(403, { error: "Missing x-storyline header." });

    if (req.method === "GET") {
      const s = load();
      const since = url.searchParams.get("since");
      if (since !== null && Number(since) === s.version) return send(204);
      return send(200, { version: s.version, updated: s.updated, by: s.by, board: s.board, title: s.title, text: s.text, bible: s.bible || [], aiReview: s.aiReview || null });
    }
    if (req.method === "PUT") {
      let size = 0;
      const chunks = [];
      req.on("data", (c) => { size += c.length; if (size > 2_000_000) { send(413, { error: "Too large." }); req.destroy(); } else chunks.push(c); });
      req.on("end", () => {
        if (res.writableEnded) return;
        // Anything that throws below (a save that fails, say) must not kill the connector: log it, tell the
        // editor, and carry on. Nothing is half-saved, since each request reads the file afresh.
        try {
          let body;
          try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(400, { error: "Bad JSON." }); }
          // Valid JSON that isn't an object (null, a list, a number, text) has no base_version to read.
          if (!body || typeof body !== "object" || Array.isArray(body)) return send(400, { error: "The body must be a JSON object." });
          const s = load();
          // The editor adopts this body as it would a GET, so it carries the bible and the review too.
          if (body.base_version !== s.version) return send(409, { error: "The story changed.", version: s.version, by: s.by, board: s.board, title: s.title, text: s.text, bible: s.bible || [], aiReview: s.aiReview || null });
          const patch = {};
          if (typeof body.text === "string") patch.text = body.text;
          if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 120);
          if (body.board && typeof body.board === "object" && body.board.answers && typeof body.board.answers === "object") {
            const answers = {};
            FIELDS.forEach((f) => { if (typeof body.board.answers[f] === "string") answers[f] = body.board.answers[f]; });
            patch.board = { name: typeof body.board.name === "string" ? body.board.name : s.board.name, answers };
          }
          // The writer's canon. aiReview is deliberately not read here: only the assistant's post_review sets it.
          if (Array.isArray(body.bible)) patch.bible = cleanBible(body.bible);
          if (!Object.keys(patch).length) return send(200, { version: s.version });
          const n = commit(s, patch, "writer");
          return send(200, { version: n.version });
        } catch (e) {
          log("error", e.stack || e);
          if (!res.headersSent) send(500, { error: "Could not save the story." });
        }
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
