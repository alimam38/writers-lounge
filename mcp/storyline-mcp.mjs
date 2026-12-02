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
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { reviewFor } from "../app/lib/review.mjs";
import { continuityItems } from "../app/lib/continuity.mjs";
import { shotsFrom, clipsFrom, wc } from "../app/lib/plan.mjs";
import { castFrom } from "../app/lib/cast.mjs";
import { MAX_SCENES, isText, isObject, planProblems, draftRequestProblems } from "../app/lib/shapes.mjs";
import { PARTS, CONFIRM, BOARD_FIELDS, SNAPSHOT_NAME, PRE_RESTORE_NAME, CORRUPT_NAME, parseSource, parseParts, partsFromSeries, readSourceText, planRestore, describePoint, sortPoints, preRestoreStamp, preRestoreName, undoSentence } from "./restore.mjs";

const NAME = "storyline";
const VERSION = "0.1.0";
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const DATA_DIR = process.env.STORYLINE_DATA || join(homedir(), ".storyline");
const FILE = join(DATA_DIR, "series.json");
const PORT = Number(process.env.STORYLINE_PORT || 4723);
const MIN_WORDS = 1000;
const DEFAULT_RANGE = "1,800–2,000 words";
const FIELDS = BOARD_FIELDS;
const HISTORY = 20;
const log = (...a) => process.stderr.write(`[storyline] ${a.join(" ")}\n`);

// ---------- the series file ----------
// bible: the writer's canon, a list of { id?, name, aka?, note? } the editor sends over the link.
// aiReview: the co-writer's three-tier review, set only by the post_review action (null until then).
// plan: the episode plan the writer chose in the studio, { idea: { title, setup, stakes, cliff },
//   scenes: [{ n, place, beats }], range, chosenAt }. The studio sends it over the link; the
//   co-writer may revise it with set_plan. null until one is chosen.
// draftRequest: the writer's ask for a draft, { id, requestedAt, scenes: "all" | [n...],
//   mode: "scene" | "full", range, minWords, note }, sent by the studio over the link. A
//   write_episode clears it and records the fulfilment in history. null when nothing is asked.
// Series files saved before these existed lack them; load() fills them in, and every read below
// still falls back to [] / null.
const blank = () => ({ version: 0, updated: null, by: null, board: { name: "", answers: {} }, title: "Untitled Episode", text: "", bible: [], aiReview: null, plan: null, draftRequest: null, history: [] });

// Reading the file. A missing file is a new series. A file that is there but is not a series (it doesn't parse, or
// has no version number) is moved aside as series.corrupt-<time>.json and the connector starts blank: it is never
// written over. A file that is there but can't be read at all (a folder, no permission, locked by another program)
// is not treated as empty either: the state is marked UNREADABLE and save() refuses, so nothing replaces it.
const UNREADABLE = Symbol("unreadable");
let lastUnreadable = null; // the last read error logged, so a 1 s poll doesn't repeat it
let lastStuck = null; // likewise the last damaged file that could not be moved aside (why it is damaged, and why it stayed)
export function load() {
  let raw;
  try { raw = readFileSync(FILE, "utf8"); } catch (e) {
    if (e && e.code === "ENOENT") { lastStuck = null; return blank(); }
    const why = (e && (e.code || e.message)) || String(e);
    if (lastUnreadable !== why) { lastUnreadable = why; log(`could not read ${FILE} (${why}); nothing will be saved over it until it can be read`); }
    return { ...blank(), [UNREADABLE]: true };
  }
  lastUnreadable = null;
  let parsed;
  try { parsed = JSON.parse(raw); } catch { parsed = undefined; }
  if (isObject(parsed) && Number.isInteger(parsed.version) && parsed.version >= 0) { lastStuck = null; return { ...blank(), ...parsed }; }
  return quarantine(parsed === undefined ? "is not valid JSON" : "has no version number") ? blank() : { ...blank(), [UNREADABLE]: true };
}

// Move a damaged series file aside (never delete it). The time has ':' replaced by '-', which Windows needs in a name.
function quarantine(why) {
  const stamp = new Date().toISOString().replace(/:/g, "-");
  let dest = join(DATA_DIR, `series.corrupt-${stamp}.json`);
  for (let i = 2; existsSync(dest); i++) dest = join(DATA_DIR, `series.corrupt-${stamp}-${i}.json`);
  try {
    renameSync(FILE, dest);
    lastStuck = null;
    log(`${FILE} ${why}; it was moved to ${dest} and a blank series started. Nothing in it was changed.`);
    return true;
  } catch (e) {
    const stuck = `${why}|${(e && (e.code || e.message)) || e}`;
    if (lastStuck !== stuck) { lastStuck = stuck; log(`${FILE} ${why}, and it could not be moved aside (${(e && (e.code || e.message)) || e}); nothing will be saved over it`); }
    return false;
  }
}

// Before each save: the file as it was goes to series.bak (one rolling copy), and the first save of each day also
// copies it to snapshots/series-YYYY-MM-DD.json (this computer's date), keeping the newest SNAPSHOTS of those.
// A copy that fails is logged and the save goes ahead: the copies are a safety net, not a condition.
const BAK = join(DATA_DIR, "series.bak");
const SNAP_DIR = join(DATA_DIR, "snapshots");
const SNAPSHOTS = 14;
const SNAP_NAME = SNAPSHOT_NAME;
function keepCopies() {
  if (!existsSync(FILE)) return;
  try { copyFileSync(FILE, BAK); } catch (e) { log(`could not copy the series to ${BAK} (${(e && (e.code || e.message)) || e})`); }
  try {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const snap = join(SNAP_DIR, `series-${day}.json`);
    if (existsSync(snap)) return;
    mkdirSync(SNAP_DIR, { recursive: true });
    copyFileSync(FILE, snap);
    const old = readdirSync(SNAP_DIR).filter((n) => SNAP_NAME.test(n)).sort().reverse().slice(SNAPSHOTS);
    for (const n of old) rmSync(join(SNAP_DIR, n), { force: true });
  } catch (e) { log(`could not keep today's snapshot in ${SNAP_DIR} (${(e && (e.code || e.message)) || e})`); }
}

function save(state) {
  if (state[UNREADABLE]) throw new Error(`${FILE} could not be read, so it was not replaced`);
  mkdirSync(DATA_DIR, { recursive: true });
  keepCopies();
  const tmp = FILE + ".tmp";
  writeFileSync(tmp, JSON.stringify(state, null, 2));
  renameSync(tmp, FILE);
}

// What the series holds, as opposed to when and by whom it was last saved.
const CONTENT = ["board", "title", "text", "bible", "aiReview", "plan", "draftRequest"];
const sameContent = (a, b) => CONTENT.every((k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));
// A cheap hash of that content (FNV-1a over its JSON, 8 hex digits). The link serves it, so the editor can tell a file
// that changed without a new version number (restored or edited by hand) from one that did not change.
export const contentHash = (s) => fingerprint(JSON.stringify(CONTENT.map((k) => s[k] ?? null))).toString(16).padStart(8, "0");

// Apply a change: keep the old version in history, raise the version, save. note adds fields to that
// history entry (write_episode uses it to record which draft request it fulfilled). A change that leaves the
// content as it was (only the time and author move) adds no history entry, so it can't push a real one out.
function commit(state, patch, by, note) {
  const prev = { version: state.version, title: state.title, text: state.text, board: state.board, bible: state.bible || [], plan: state.plan ?? null, aiReview: state.aiReview ?? null, at: state.updated, by: state.by, ...(note || {}) };
  const next = { ...state, ...patch, version: state.version + 1, updated: new Date().toISOString(), by };
  next.history = note || !sameContent(state, next) ? [prev, ...(state.history || [])].slice(0, HISTORY) : state.history || [];
  save(next);
  return next;
}

// The version the assistant last read with get_series (or proved it knew, by passing expected_version), in this
// process. An edit sent without expected_version after the writer changed the series since then still goes ahead,
// as it always has, but says so.
let lastReadVersion = null;
const UNCHECKED = "written without a version check; the writer changed the series since your last read";
function writerChangedSinceRead(s) {
  const since = lastReadVersion ?? -1;
  if (s.by === "writer" && s.version > since) return true;
  return (s.history || []).some((h) => h && h.by === "writer" && typeof h.version === "number" && h.version > since);
}

const view = (s) => ({
  version: s.version, updated: s.updated, changed_by: s.by,
  series: s.board.name || null, storyboard: s.board.answers, cast: castFrom(s.board.answers || {}), bible: s.bible || [],
  episode: { title: s.title, words: wc(s.text), text: s.text },
  aiReview: s.aiReview || null,
  plan: s.plan || null,
  draftRequest: s.draftRequest || null,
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

// ---------- the plan and the draft request ----------
// Both are refused whole when malformed, with every problem named, so nothing half-formed is stored.
// Text is kept exactly as written. The shape rules are shared with the studio (app/lib/shapes.mjs).
const stamp = (v) => (isText(v) || (typeof v === "number" && Number.isFinite(v)) ? v : new Date().toISOString());

export function cleanPlan(p) {
  if (!isObject(p)) throw new ToolError("The plan must be an object with idea, scenes and range.");
  const problems = planProblems(p);
  if (problems.length) throw new ToolError(`The plan was not saved. ${problems.join("; ")}.`);
  const idea = p.idea;
  return {
    idea: { title: idea.title, setup: idea.setup || "", stakes: idea.stakes || "", cliff: idea.cliff || "" },
    scenes: p.scenes.map((sc, i) => ({ n: Number.isInteger(sc.n) ? sc.n : i + 1, place: sc.place, beats: sc.beats.filter(isText) })),
    range: isText(p.range) ? p.range : DEFAULT_RANGE,
    chosenAt: stamp(p.chosenAt),
  };
}

// minWords never goes under the publishing floor: an ask for less is raised to it.
export function cleanDraftRequest(d) {
  if (!isObject(d)) throw new ToolError("draftRequest must be an object, or null to clear it.");
  const problems = draftRequestProblems(d);
  if (problems.length) throw new ToolError(`The draft request was not saved. ${problems.join("; ")}.`);
  return {
    id: d.id,
    requestedAt: stamp(d.requestedAt),
    scenes: d.scenes === "all" ? "all" : [...new Set(d.scenes)].sort((a, b) => a - b),
    mode: d.mode,
    range: isText(d.range) ? d.range : DEFAULT_RANGE,
    minWords: Math.max(MIN_WORDS, Math.round(d.minWords ?? MIN_WORDS)),
    note: d.note || "",
  };
}

// ---------- the assistant's actions ----------
const versionArg = { type: "integer", minimum: 0, description: "The version from get_series that this edit is based on. If the story has changed since, the edit is refused." };

export const TOOLS = [
  {
    name: "get_series",
    title: "Read the series",
    description: "Read the writer's series: the storyboard answers (idea, characters, cast, world, tone, themes), the cast, the writer's story bible (the canon the review checks names against), and episode 1's title, word count and full text, with the current version number. It also returns aiReview, the review you last posted with post_review, as it was stored (null if you have not posted one); its items always read open, because the writer's decisions on them stay in the studio. plan is the episode plan the writer chose (the idea, its scenes with their beats, and the target length), or null. draftRequest is the writer's open ask for a draft (which scenes, scene or full mode, the length range, the minimum words, a note), or null when nothing is asked.",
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
    description: "Write episode 1's text. mode 'append' adds the text after what is there (separated by a blank line); mode 'replace' replaces the whole episode and needs expected_version, so the writer's latest words are never overwritten unseen. Paragraphs are separated by blank lines. Draft from the plan get_series returns: its scenes in order, its beats dramatised, ending on its cliffhanger. When get_series shows a draftRequest, that is the writer's ask: write what it names (a full episode, or only the scenes it lists, appended) at the length it gives. A successful write clears the draftRequest and records it as fulfilled in the series history.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", minLength: 1 }, mode: { type: "string", enum: ["append", "replace"] }, expected_version: versionArg },
      required: ["text", "mode"], additionalProperties: false,
    },
  },
  {
    name: "set_plan",
    title: "Revise the episode plan",
    description: "Replace the episode plan get_series returns: the idea (title, setup, stakes, cliff), its scenes in order (each with a place and its beats) and the target length range. The studio normally sets the plan when the writer chooses an outline; use this only to revise it with the writer's agreement, never to invent a direction they did not ask for. Needs expected_version. The whole plan is refused, with every problem named, if anything in it is malformed.",
    inputSchema: {
      type: "object",
      properties: {
        plan: {
          type: "object",
          properties: {
            idea: { type: "object", properties: { title: { type: "string", minLength: 1 }, setup: { type: "string" }, stakes: { type: "string" }, cliff: { type: "string" } }, required: ["title"], additionalProperties: true },
            scenes: {
              type: "array", minItems: 1, maxItems: MAX_SCENES,
              items: { type: "object", properties: { n: { type: "integer", minimum: 1 }, place: { type: "string" }, beats: { type: "array", items: { type: "string" }, minItems: 1 } }, required: ["place", "beats"], additionalProperties: true },
            },
            range: { type: "string", description: `The target length (default "${DEFAULT_RANGE}").` },
          },
          required: ["idea", "scenes"], additionalProperties: true,
        },
        expected_version: versionArg,
      },
      required: ["plan", "expected_version"], additionalProperties: false,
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
  {
    name: "list_restore_points",
    title: "List the restore points",
    description: "List, newest first, every earlier state of the series a restore can go back to, with the series now first. Each point has an id (the source to give restore_series), its kind, when that state was saved, its version if known, title, word count, story bible entries, plan scenes, the parts it holds and whether it is usable. Kinds: current (the series now), bak (series.bak, the file before the latest save), snapshot (the first save of a day, snapshots/series-YYYY-MM-DD.json), history (an entry of the series' history, by version), pre-restore (the copy a restore wrote of the series it replaced) and corrupt (a file the connector moved aside because it failed to parse as a series, so it is never restorable as it stands: usable only through its file: id after the writer has repaired it, or if it is really a studio browser backup). A file that can't be read is listed with unreadable true and the reason. Reading only; nothing changes. Use it only when the writer asks to restore or to see what can be restored.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "restore_series",
    title: "Restore the series from a restore point",
    description: `Put the series back to an earlier state, only when the writer asks for it. source is an id from list_restore_points: bak, snapshot:YYYY-MM-DD, history:<version>, pre-restore:<time>, or file:<absolute local path, not a network path> (a connector series file, or a studio browser backup .json, of which only the episode text, title, storyboard, story bible and plan are used; the rest is listed as ignored). parts picks some of ${PARTS.join(", ")} (default: every part the source has); everything else in the series stays as it is. Always run it first with dry_run true and show the writer the summary (what changes, the words, title, bible entries and plan scenes before and after). Then the writer must type RESTORE, and you pass confirm "RESTORE" with the same expected_version. A real restore first writes series.pre-restore-<time>.json (a full copy of the series it replaces), then applies the parts, raises the version, records "restored from <source>" in the history and clears any open draft request (the summary says so; an undo does not bring the request back). It answers with the copy's name and the undo: restore_series source=pre-restore:<time>. Refused, with nothing written, when confirm is not exactly RESTORE, when expected_version is not the current version, when a part name is unknown or the source can't be read, and nothing is written when the restore would change nothing. With the editor linked, the studio shows the restored version at its next check; the writer's own differing text and title go to Notes then.`,
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string", minLength: 1, description: "bak, snapshot:YYYY-MM-DD, history:<version>, pre-restore:<time> or file:<absolute path>, as list_restore_points shows." },
        expected_version: { type: "integer", minimum: 0, description: "The current version (list_restore_points or get_series shows it). If the series has changed since, the restore is refused and the current state is returned." },
        confirm: { type: "string", description: 'Exactly "RESTORE", typed by the writer. Not needed for a dry run.' },
        parts: { type: "array", items: { type: "string", enum: [...PARTS] }, minItems: 1, uniqueItems: true, description: "Which parts to restore (default: every part the source has)." },
        dry_run: { type: "boolean", description: "true: only report what would change, write nothing (default false)." },
      },
      required: ["source", "expected_version"], additionalProperties: false,
    },
    annotations: { destructiveHint: true, idempotentHint: false },
  },
];

// A refusal the assistant should read. data, when given, goes back as the result's structuredContent too (a restore
// refused on an old version returns the current state that way, as the link's 409 does).
class ToolError extends Error {
  constructor(message, data) { super(message); this.data = data; }
}

function checkVersion(state, args, required) {
  if (args.expected_version == null) {
    if (required) throw new ToolError(`expected_version is needed for this edit. Call get_series first (the story is at version ${state.version}).`);
    return;
  }
  if (args.expected_version !== state.version)
    throw new ToolError(`The story changed since version ${args.expected_version} (it is now version ${state.version}${state.by ? `, last changed by the ${state.by}` : ""}). Call get_series, then make the edit again.`);
  lastReadVersion = state.version; // it knew the current version
}
// The result of an edit made without expected_version, with the warning when the writer changed the series since the
// assistant's last read. unchecked is worked out before the edit is saved.
const withWarning = (result, unchecked) => (unchecked ? { ...result, warning: UNCHECKED } : result);
const uncheckedEdit = (s, args) => args.expected_version == null && writerChangedSinceRead(s);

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

// ---------- restore points ----------
// The pure rules are in mcp/restore.mjs; here the files are read and the result written. Reading never throws: a
// file that can't be read is listed as unreadable, and a restore from it is refused.
const why = (e) => (e && (e.code || e.message)) || String(e);
// A restore point is never bigger than this; a bigger file named by file: is not read at all.
const MAX_POINT_BYTES = 20 * 1024 * 1024;
function readText(path) {
  try {
    if (statSync(path).size > MAX_POINT_BYTES) return { ok: false, error: "larger than 20 MB, so not a series or a backup" };
    return { ok: true, text: readFileSync(path, "utf8") };
  } catch (e) { return { ok: false, error: why(e) }; }
}
function mtimeOf(path) {
  try { return statSync(path).mtime.toISOString(); } catch { return null; }
}
function listNames(dir, pattern) {
  try { return readdirSync(dir).filter((n) => pattern.test(n)); } catch { return []; }
}

// One file as a restore point. A corrupt file failed to parse as a series when the connector found it, so it is never
// restorable as it stands: it is usable only through file:<path>, once repaired (or if it is really a browser backup).
const CORRUPT_NOTE = "moved aside because it failed to parse as a series; usable only through file:<path> after it has been repaired (or if it is a studio browser backup)";
function filePoint(id, kind, path) {
  const file = basename(path);
  const r = readText(path);
  const note = kind === "corrupt" ? { note: CORRUPT_NOTE } : {};
  if (!r.ok) return describePoint({ id, kind, when: mtimeOf(path), file, problem: `could not be read (${r.error})`, extra: note });
  const src = readSourceText(r.text);
  if (!src.ok) return describePoint({ id, kind, when: mtimeOf(path), file, problem: src.error, extra: note });
  const when = kind === "corrupt" ? mtimeOf(path) : src.updated || mtimeOf(path);
  return describePoint({ id, kind, when, file, version: src.version, parts: src.parts, extra: { ...note, ...(src.warnings && src.warnings.length ? { warnings: src.warnings } : {}) } });
}

export function listRestorePoints(s) {
  const points = [describePoint({ id: "current", kind: "current", when: s.updated || null, version: s.version, parts: partsFromSeries(s).parts, usable: false, extra: { note: "the series now" } })];
  for (const h of s.history || []) {
    if (!isObject(h) || !Number.isInteger(h.version)) continue;
    const extra = { by: h.by || null, ...(typeof h.note === "string" ? { note: h.note } : {}) };
    points.push(describePoint({ id: `history:${h.version}`, kind: "history", when: typeof h.at === "string" ? h.at : null, version: h.version, parts: partsFromSeries(h).parts, extra }));
  }
  if (existsSync(BAK)) points.push(filePoint("bak", "bak", BAK));
  for (const n of listNames(SNAP_DIR, SNAP_NAME)) points.push(filePoint(`snapshot:${n.match(SNAP_NAME)[1]}`, "snapshot", join(SNAP_DIR, n)));
  for (const n of listNames(DATA_DIR, PRE_RESTORE_NAME)) points.push(filePoint(`pre-restore:${n.match(PRE_RESTORE_NAME)[1]}`, "pre-restore", join(DATA_DIR, n)));
  for (const n of listNames(DATA_DIR, CORRUPT_NAME)) points.push(filePoint(`file:${join(DATA_DIR, n)}`, "corrupt", join(DATA_DIR, n)));
  return sortPoints(points);
}

// The parts a source holds, cleaned the way the connector stores them (the bible as the link keeps it, the plan as
// set_plan keeps it). Refuses, with the reason, a source that can't be found or read.
function sourceParts(source, s) {
  const p = parseSource(source, isAbsolute);
  if (!p.ok) throw new ToolError(p.error);
  let found;
  let label;
  if (p.kind === "history") {
    label = `history:${p.version}`;
    const entry = (s.history || []).find((h) => isObject(h) && h.version === p.version);
    if (!entry) {
      const have = (s.history || []).filter((h) => isObject(h) && Number.isInteger(h.version)).map((h) => h.version);
      throw new ToolError(`The history has no version ${p.version} (it holds ${have.length ? have.join(", ") : "none"}). Call list_restore_points. Nothing was restored.`);
    }
    found = { ...partsFromSeries(entry), ignored: [], version: p.version };
  } else {
    label = p.kind === "bak" ? "bak" : p.kind === "snapshot" ? `snapshot:${p.date}` : p.kind === "pre-restore" ? `pre-restore:${p.stamp}` : `file:${p.path}`;
    const path = p.kind === "bak" ? BAK : p.kind === "snapshot" ? join(SNAP_DIR, `series-${p.date}.json`) : p.kind === "pre-restore" ? join(DATA_DIR, preRestoreName(p.stamp)) : p.path;
    const r = readText(path);
    if (!r.ok) throw new ToolError(`${label} can't be used: ${r.error === "ENOENT" ? "there is no such file" : `it could not be read (${r.error})`}. Nothing was restored.`);
    const src = readSourceText(r.text);
    if (!src.ok) throw new ToolError(`${label} can't be used: ${src.error}. Nothing was restored.`);
    found = src;
  }
  const parts = { ...found.parts };
  const warnings = [...(found.warnings || [])];
  if ("bible" in parts) parts.bible = cleanBible(parts.bible);
  if (parts.plan) {
    try { parts.plan = cleanPlan(parts.plan); } catch (e) {
      if (!(e instanceof ToolError)) throw e;
      delete parts.plan;
      warnings.push(`its plan is left out (${e.message})`);
    }
  }
  return { label, parts, warnings, ignored: found.ignored || [], version: Number.isInteger(found.version) ? found.version : null };
}

// The series as the link's 409 returns it, for a restore refused on an old version.
const stateBody = (s) => ({ version: s.version, updated: s.updated, by: s.by, board: s.board, title: s.title, text: s.text, bible: s.bible || [], aiReview: s.aiReview || null, plan: s.plan || null, draftRequest: s.draftRequest || null, hash: contentHash(s) });

// restore_series. Checks run in this order, and each refusal writes nothing: the parts named, dry_run, confirm (not
// needed for a dry run), a series file that can't be read, expected_version, the source. A restore that would change
// nothing writes nothing either.
function restoreSeries(s, args) {
  const pp = parseParts(args.parts);
  if (!pp.ok) throw new ToolError(pp.error);
  if (args.dry_run != null && typeof args.dry_run !== "boolean") throw new ToolError("dry_run must be true or false. Nothing was restored.");
  const dry = args.dry_run === true;
  if (!dry && args.confirm !== CONFIRM) {
    throw new ToolError(args.confirm == null
      ? `A restore needs confirm "${CONFIRM}", typed by the writer after seeing the dry run. Nothing was restored.`
      : `confirm must be exactly "${CONFIRM}" (got ${JSON.stringify(args.confirm)}). Ask the writer to type it. Nothing was restored.`);
  }
  if (s[UNREADABLE]) throw new ToolError(`${FILE} could not be read, so nothing was restored over it.`);
  if (!Number.isInteger(args.expected_version)) throw new ToolError(`expected_version is needed for a restore (the series is at version ${s.version}). Nothing was restored.`);
  if (args.expected_version !== s.version) {
    throw new ToolError(`The series changed since version ${args.expected_version} (it is now version ${s.version}${s.by ? `, last changed by the ${s.by}` : ""}, titled ${JSON.stringify(s.title)}, ${wc(s.text)} words). Nothing was restored. Run list_restore_points and a dry run again, and show the writer the new summary.`, stateBody(s));
  }
  lastReadVersion = s.version;
  const src = sourceParts(args.source, s);
  const plan = planRestore(s, src.parts, pp.parts);
  if (!plan.ok) throw new ToolError(plan.error);
  const result = {
    source: src.label, dry_run: dry, parts: plan.parts, changes: plan.changes, unchanged: plan.unchanged,
    before: plan.before, after: plan.after, lines: plan.lines, noop: plan.noop,
    ...(src.version != null ? { source_version: src.version } : {}),
    ...(src.ignored.length ? { ignored: src.ignored } : {}),
    ...(src.warnings.length ? { warnings: src.warnings } : {}),
  };
  if (plan.noop) return { ...result, restored: false, note: "Nothing would change, so nothing was written." };
  if (dry) return { ...result, restored: false, note: `A dry run: nothing was written. To restore, show the writer these lines, ask them to type ${CONFIRM}, then call restore_series again with confirm "${CONFIRM}" and expected_version ${s.version}.` };
  // A full copy of the series as it is now, written before anything changes. If it can't be written, nothing is restored.
  const first = preRestoreStamp();
  let stamp = first;
  for (let i = 2; existsSync(join(DATA_DIR, preRestoreName(stamp))); i++) stamp = `${first}-${i}`;
  const pre = join(DATA_DIR, preRestoreName(stamp));
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    if (existsSync(FILE)) copyFileSync(FILE, pre);
    else writeFileSync(pre, JSON.stringify(s, null, 2));
  } catch (e) {
    throw new ToolError(`The copy of the current series (${basename(pre)}) could not be written (${why(e)}), so nothing was restored.`);
  }
  const n = commit(s, { ...plan.patch, draftRequest: null }, "assistant", { note: `restored from ${src.label}`, preRestore: basename(pre) });
  return { ...result, restored: true, version: n.version, hash: contentHash(n), pre_restore: basename(pre), undo: undoSentence(stamp) };
}

export function callTool(name, args = {}) {
  const s = load();
  switch (name) {
    case "get_series":
      lastReadVersion = s.version;
      return view(s);
    case "update_storyboard": {
      checkVersion(s, args, false);
      const unchecked = uncheckedEdit(s, args);
      const answers = { ...(s.board.answers || {}) };
      const changed = [];
      FIELDS.forEach((f) => { if (typeof args[f] === "string") { answers[f] = args[f].trim(); changed.push(f); } });
      const name = typeof args.name === "string" ? args.name.trim() : s.board.name;
      if (!changed.length && name === s.board.name) throw new ToolError(`Give at least one of: name, ${FIELDS.join(", ")}.`);
      const n = commit(s, { board: { ...s.board, name, answers } }, "assistant");
      return withWarning({ version: n.version, changed: name !== s.board.name ? ["name", ...changed] : changed, storyboard: n.board.answers }, unchecked);
    }
    case "set_episode_title": {
      checkVersion(s, args, false);
      const unchecked = uncheckedEdit(s, args);
      const n = commit(s, { title: String(args.title).trim() }, "assistant");
      return withWarning({ version: n.version, title: n.title }, unchecked);
    }
    case "write_episode": {
      if (args.mode !== "append" && args.mode !== "replace") throw new ToolError("mode must be 'append' or 'replace'.");
      checkVersion(s, args, args.mode === "replace");
      const unchecked = uncheckedEdit(s, args);
      const add = String(args.text).replace(/\r\n/g, "\n").trim();
      const text = args.mode === "replace" || !s.text.trim() ? add : `${s.text.replace(/\s+$/, "")}\n\n${add}`;
      // A write fulfils the writer's open draft request: clear it, and say so in the history entry.
      const req = isObject(s.draftRequest) ? s.draftRequest : null;
      const note = req ? { draftRequest: { ...req, fulfilledBy: "co-writer", fulfilledAt: new Date().toISOString(), fulfilledVersion: s.version + 1 } } : undefined;
      const n = commit(s, req ? { text, draftRequest: null } : { text }, "assistant", note);
      return withWarning(req ? { version: n.version, words: wc(n.text), fulfilledRequest: req.id } : { version: n.version, words: wc(n.text) }, unchecked);
    }
    case "set_plan": {
      checkVersion(s, args, true);
      const n = commit(s, { plan: cleanPlan(args.plan) }, "assistant");
      return { version: n.version, plan: n.plan };
    }
    case "replace_passage": {
      checkVersion(s, args, false);
      const unchecked = uncheckedEdit(s, args);
      const count = s.text.split(args.find).length - 1;
      if (count === 0) throw new ToolError("That passage isn't in the episode. Copy it exactly from get_series.");
      if (count > 1) throw new ToolError(`That passage appears ${count} times. Include more of the surrounding text so it appears once.`);
      const n = commit(s, { text: s.text.replace(args.find, () => args.replace) }, "assistant");
      return withWarning({ version: n.version, words: wc(n.text) }, unchecked);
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
    case "list_restore_points": {
      const points = listRestorePoints(s);
      return { version: s.version, count: points.length, points, note: `Restore only when the writer asks. Run restore_series with dry_run true first, show the writer the summary, and pass confirm "${CONFIRM}" only after they type it.` };
    }
    case "restore_series":
      return restoreSeries(s, args);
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
  "You are the writer's co-writer, and the studio shows your work to the writer and gates publishing on it. Draft only from the plan, the story bible and what the writer gave you. Never invent facts, names, places or history the bible does not contain; if something is missing, write around it or ask, do not fill it in. Write in the voice and tone the bible and storyboard establish. A draft is a starting point for the writer to revise, never a finished episode.",
  "In post_review, ground every tier2 correction in a concrete source (a bible entry, a spelling standard, a specific line of the draft); if you cannot ground it, it is not a tier2 correction. The studio already runs a deterministic name-drift check against the bible, so you need not hunt mechanical name slips; spend your judgment on what that check cannot see: narrative continuity, timeline, tone drift, and a claim that contradicts an earlier episode. Anything you cannot verify yourself, such as a factual claim or a continuity question you are unsure of, goes to tier3 for a human, never an invented tier2 correction. Never fabricate a correction to look thorough. Write honest tier1 strengths; if little holds up, say little. Never flatter.",
  "Your review informs; the writer approves every change. On the fact track (the hard gate), routing a claim to you does NOT clear it; only the writer's own verification does. When you take up a claim the writer routed to you, help them verify it; never imply that reaching you has cleared it. Post every item as open. You never mark an item fixed, kept, routed or reviewed; those are the writer's decisions, made in the studio, and nothing you post is applied to the draft without the writer's click. A correction the writer applies exactly as you suggested keeps your review current; any other edit makes it stale, so suggest precise, applicable `right` text, and re-read the draft before you post if it has changed since you read it.",
  "When draftRequest is set, that is the writer's ask: fulfil it with write_episode, then stop. A full episode runs 1,800 to 2,000 words unless the request's range says otherwise, and never under 1,000. Follow the plan: its scenes in order, each beat dramatised in action and dialogue, named characters from the bible, no summary sentences of what a scene is about. Open inside the first scene, not with a preface. End on the plan's cliffhanger. Keep the storyboard's tone. Paragraphs are separated by blank lines. Do not include scene headings or beat notes in the prose. When the request's mode is scene, write only the scenes it lists, continuing from the episode text already there, and use append; the length rules apply to the whole episode, so a scene takes its share of the range.",
  "Restores: offer a restore only when the writer asks for one, and never restore on your own initiative. When they ask, run list_restore_points, then restore_series with dry_run true for the point they choose, and show them the summary lines (what changes, the words, title, bible entries and plan scenes before and after). Ask the writer to type RESTORE; only after they do, call restore_series again with confirm \"RESTORE\" and the same expected_version. Then tell them the name of the pre-restore copy and the undo it returns.",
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
        if (e instanceof ToolError) return ok({ content: [{ type: "text", text: e.message }], ...(e.data ? { structuredContent: e.data } : {}), isError: true });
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
      const hash = contentHash(s);
      // 204 (nothing new) needs the version to match and, when the editor sends the hash it last had, the content too.
      const since = url.searchParams.get("since");
      const hadHash = url.searchParams.get("hash");
      if (since !== null && Number(since) === s.version && (hadHash === null || hadHash === hash)) return send(204);
      return send(200, { version: s.version, updated: s.updated, by: s.by, board: s.board, title: s.title, text: s.text, bible: s.bible || [], aiReview: s.aiReview || null, plan: s.plan || null, draftRequest: s.draftRequest || null, hash });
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
          // The editor adopts this body as it would a GET, so it carries the bible, the review, the plan and the draft request too.
          if (body.base_version !== s.version) return send(409, { error: "The story changed.", version: s.version, by: s.by, board: s.board, title: s.title, text: s.text, bible: s.bible || [], aiReview: s.aiReview || null, plan: s.plan || null, draftRequest: s.draftRequest || null, hash: contentHash(s) });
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
          // The plan the writer chose, and their ask for a draft. null clears either; a malformed one is
          // refused whole (400, nothing saved) with its problems named.
          try {
            if ("plan" in body) patch.plan = body.plan === null ? null : cleanPlan(body.plan);
            if ("draftRequest" in body) patch.draftRequest = body.draftRequest === null ? null : cleanDraftRequest(body.draftRequest);
          } catch (e) {
            if (e instanceof ToolError) return send(400, { error: e.message });
            throw e;
          }
          if (!Object.keys(patch).length) return send(200, { version: s.version, hash: contentHash(s) });
          const n = commit(s, patch, "writer");
          return send(200, { version: n.version, hash: contentHash(n) });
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
