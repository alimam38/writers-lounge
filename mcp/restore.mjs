// Restoring the connector's series from a restore point: the rules, with no file access. Pure, so mcp/test.mjs tests
// every function directly; mcp/storyline-mcp.mjs reads the files and writes the result.
//
// A restore point is a series as it was: series.bak, a daily snapshot, an entry of the current file's history, a
// series.pre-restore-<time>.json a restore wrote, a quarantined series.corrupt-<time>.json, or any file the writer names
// (a connector series file, or a studio browser backup, schema 1 of app/lib/backup.mjs). A restore takes some or all of
// its five parts (text, title, board, bible, plan) and leaves everything else in the current series as it is.

import { wc } from "../app/lib/plan.mjs";
import { isObject, isText, planProblems } from "../app/lib/shapes.mjs";
import { parseBackup, APP as BACKUP_APP } from "../app/lib/backup.mjs";
import { KEYS } from "../app/lib/store-core.mjs";

export const PARTS = Object.freeze(["text", "title", "board", "bible", "plan"]);
export const CONFIRM = "RESTORE";
export const BOARD_FIELDS = Object.freeze(["idea", "characters", "cast", "world", "tone", "themes"]);
export const MAX_TITLE = 120;

// The browser backup's keys that map onto the connector's parts. Every other key in a backup is ignored (and listed).
export const BACKUP_KEY_PART = Object.freeze({
  [KEYS.episode]: "text",
  [KEYS.episodeTitle]: "title",
  [KEYS.storyboard]: "board",
  [KEYS.bible]: "bible",
  [KEYS.plan]: "plan",
});

// File names the connector writes beside series.json. The time in a pre-restore or corrupt name is an ISO time with
// ':' replaced by '-' (Windows forbids ':'), optionally followed by -2, -3 when two land in the same millisecond.
export const SNAPSHOT_NAME = /^series-(\d{4}-\d{2}-\d{2})\.json$/;
export const PRE_RESTORE_NAME = /^series\.pre-restore-([0-9A-Za-z.\-]+)\.json$/;
export const CORRUPT_NAME = /^series\.corrupt-[0-9A-Za-z.\-]+\.json$/;
const STAMP = /^[0-9A-Za-z.\-]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// The time part of a pre-restore file name: 2026-11-30T10:15:30.123Z becomes 2026-11-30T10-15-30.123Z.
export const preRestoreStamp = (date = new Date()) => date.toISOString().replace(/:/g, "-");
export const preRestoreName = (stamp) => `series.pre-restore-${stamp}.json`;
export const undoSentence = (stamp) => `The writer can undo this with restore_series source=pre-restore:${stamp}.`;

// A source as the assistant names it: "bak", "snapshot:YYYY-MM-DD", "history:<version>", "pre-restore:<time>" or
// "file:<absolute path>". isAbsolute is passed in (node:path's), so this stays pure.
// Returns { ok: true, kind, date | version | stamp | path } or { ok: false, error }.
export function parseSource(source, isAbsolute = (p) => /^([A-Za-z]:[\\/]|[\\/])/.test(p)) {
  const usage = 'Give the source as bak, snapshot:YYYY-MM-DD, history:<version>, pre-restore:<time> or file:<absolute path> (list_restore_points shows each one\'s id).';
  if (typeof source !== "string" || !source.trim()) return { ok: false, error: `source is missing. ${usage}` };
  const s = source.trim();
  if (s === "bak") return { ok: true, kind: "bak" };
  const at = s.indexOf(":");
  const kind = at < 0 ? s : s.slice(0, at);
  const rest = at < 0 ? "" : s.slice(at + 1);
  if (kind === "snapshot") return DATE.test(rest) ? { ok: true, kind, date: rest } : { ok: false, error: `snapshot needs a date as YYYY-MM-DD (got ${JSON.stringify(rest)}). ${usage}` };
  if (kind === "history") return /^\d+$/.test(rest) ? { ok: true, kind, version: Number(rest) } : { ok: false, error: `history needs a version number (got ${JSON.stringify(rest)}). ${usage}` };
  if (kind === "pre-restore") return STAMP.test(rest) ? { ok: true, kind, stamp: rest } : { ok: false, error: `pre-restore needs the time from the file's name, such as 2026-11-30T10-15-30.123Z (got ${JSON.stringify(rest)}). ${usage}` };
  if (kind === "file") {
    if (/^(\\\\|\/\/)/.test(rest)) return { ok: false, error: `file can't be a network (UNC) path (got ${JSON.stringify(rest)}). Copy the file to this computer and give its local absolute path. ${usage}` };
    return rest && isAbsolute(rest) ? { ok: true, kind, path: rest } : { ok: false, error: `file needs an absolute path (got ${JSON.stringify(rest)}). ${usage}` };
  }
  return { ok: false, error: `${JSON.stringify(s)} is not a restore source. ${usage}` };
}

// parts as the assistant gave them: undefined (every part the source has) or a list of part names.
// Returns { ok: true, parts: [...] | null } or { ok: false, error } naming every unknown or repeated part.
export function parseParts(parts) {
  if (parts === undefined || parts === null) return { ok: true, parts: null };
  if (!Array.isArray(parts) || parts.length === 0) return { ok: false, error: `parts must be a list of one or more of ${PARTS.join(", ")}, or left out to restore every part the source has.` };
  const unknown = parts.filter((p) => !PARTS.includes(p));
  if (unknown.length) return { ok: false, error: `Unknown part${unknown.length === 1 ? "" : "s"}: ${unknown.map((p) => JSON.stringify(p)).join(", ")}. The parts are ${PARTS.join(", ")}. Nothing was restored.` };
  return { ok: true, parts: PARTS.filter((p) => parts.includes(p)) };
}

// A storyboard as the connector keeps it: { name, answers } with the six answers as text, nothing else.
export function normalizeBoard(b) {
  if (!isObject(b) || !isObject(b.answers)) return null;
  const answers = {};
  for (const f of BOARD_FIELDS) if (typeof b.answers[f] === "string") answers[f] = b.answers[f];
  return { name: typeof b.name === "string" ? b.name : "", answers };
}

// The parts a connector-format series (series.json, .bak, a snapshot, a pre-restore file, or one history entry) holds.
// A part that is missing is left out; one with the wrong shape is left out with a warning, so a restore never writes
// a shape the connector would refuse. Returns { parts, warnings }.
export function partsFromSeries(obj) {
  const parts = {};
  const warnings = [];
  if (!isObject(obj)) return { parts, warnings: ["it is not a series"] };
  if (typeof obj.text === "string") parts.text = obj.text;
  else if (obj.text != null) warnings.push("its text is not text, so it is left out");
  if (isText(obj.title)) parts.title = obj.title.trim().slice(0, MAX_TITLE);
  else if (obj.title != null && obj.title !== "") warnings.push("its title is not text, so it is left out");
  if (obj.board != null) {
    const board = normalizeBoard(obj.board);
    if (board) parts.board = board; else warnings.push("its storyboard has no answers, so it is left out");
  }
  if (Array.isArray(obj.bible)) parts.bible = obj.bible;
  else if (obj.bible != null) warnings.push("its story bible is not a list, so it is left out");
  if ("plan" in obj) {
    if (obj.plan === null) parts.plan = null;
    else {
      const problems = planProblems(obj.plan);
      if (problems.length) warnings.push(`its plan is left out (${problems.slice(0, 3).join("; ")})`);
      else parts.plan = obj.plan;
    }
  }
  return { parts, warnings };
}

// The parts a studio browser backup holds, read with app/lib/backup.mjs (which checks every key's shape with
// app/lib/store-core.mjs and app/lib/shapes.mjs). Returns { ok, parts, ignored, warnings, errors, exportedAt }:
// ignored lists the backup's keys that are not one of the five parts (notes, settings and so on stay in the browser).
export function partsFromBackupText(text) {
  const read = parseBackup(text);
  if (!read.ok) return { ok: false, parts: {}, ignored: [], warnings: read.warnings, errors: read.errors, exportedAt: null };
  let rawKeys = [];
  try { rawKeys = Object.keys(JSON.parse(text.replace(/^﻿/, "")).keys || {}); } catch { rawKeys = Object.keys(read.data.keys); }
  const ignored = rawKeys.filter((k) => !(k in BACKUP_KEY_PART)).sort();
  const series = {};
  for (const [key, part] of Object.entries(BACKUP_KEY_PART)) if (key in read.data.keys) series[part] = read.data.keys[key];
  const { parts, warnings } = partsFromSeries(series);
  const mappedSkipped = (read.data.skipped || []).filter((k) => k in BACKUP_KEY_PART);
  const extra = read.warnings.filter((w) => !/is not something this studio restores/.test(w));
  const errors = Object.keys(parts).length ? [] : ["The backup holds none of the parts the connector restores (episode text, title, storyboard, story bible, plan)."];
  return { ok: errors.length === 0, parts, ignored, warnings: [...extra, ...warnings, ...mappedSkipped.map((k) => `${k} was damaged in the backup and is left out`)], errors, exportedAt: read.data.exportedAt };
}

// Any restore point's text: a connector series file or a studio browser backup.
// Returns { ok, format: "series" | "backup", parts, ignored, warnings, error, version, updated }.
export function readSourceText(text) {
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "the file is empty" };
  let parsed;
  try { parsed = JSON.parse(text.replace(/^﻿/, "")); } catch { return { ok: false, error: "the file is not valid JSON" }; } // the parser's message is not echoed: it can quote part of any file named
  if (isObject(parsed) && parsed.app === BACKUP_APP && "schema" in parsed) {
    const b = partsFromBackupText(text);
    if (!b.ok) return { ok: false, error: `the browser backup can't be restored: ${b.errors.join(" ")}`, warnings: b.warnings };
    return { ok: true, format: "backup", parts: b.parts, ignored: b.ignored, warnings: b.warnings, version: null, updated: b.exportedAt };
  }
  if (isObject(parsed) && Number.isInteger(parsed.version) && parsed.version >= 0) {
    const { parts, warnings } = partsFromSeries(parsed);
    return { ok: true, format: "series", parts, ignored: [], warnings, version: parsed.version, updated: typeof parsed.updated === "string" ? parsed.updated : null };
  }
  return { ok: false, error: "it is neither a connector series file (no version number) nor a Storyline browser backup" };
}

// The few numbers a person compares: version, title, words, story bible entries and plan scenes.
export function summaryOf(s) {
  const plan = s && isObject(s.plan) ? s.plan : null;
  return {
    version: s && Number.isInteger(s.version) ? s.version : null,
    title: s && typeof s.title === "string" ? s.title : null,
    words: s && typeof s.text === "string" ? wc(s.text) : 0,
    bible: s && Array.isArray(s.bible) ? s.bible.length : 0,
    scenes: plan && Array.isArray(plan.scenes) ? plan.scenes.length : 0,
  };
}

// Equal whatever the order of an object's keys (arrays keep their order). A board is compared as the connector keeps it
// (answers in BOARD_FIELDS order, extra keys dropped), the same way a source's board is cleaned.
const stable = (v) => (Array.isArray(v) ? v.map(stable) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v);
const comparable = (part, v) => (part === "board" ? normalizeBoard(v) : v);
const same = (part, a, b) => JSON.stringify(stable(comparable(part, a) ?? null)) === JSON.stringify(stable(comparable(part, b) ?? null));
const n = (x) => x.toLocaleString("en-US");
const more = (a, b) => (b > a ? `${n(b - a)} more` : b < a ? `${n(a - b)} fewer` : "no change");

// What a restore would do. current: the series now. available: the source's parts (already cleaned the way the
// connector stores them). requested: a list of parts, or null for every part the source has.
// Returns { ok: false, error } when a requested part is not in the source, or
// { ok: true, parts, changes, unchanged, patch, before, after, noop, lines }: changes are the parts whose value differs,
// patch holds only those, and lines are plain sentences to show the writer.
export function planRestore(current, available, requested) {
  const has = PARTS.filter((p) => available && Object.prototype.hasOwnProperty.call(available, p));
  if (!has.length) return { ok: false, error: "The source holds none of the parts a restore can use (text, title, board, bible, plan). Nothing was restored." };
  const parts = requested || has;
  const missing = parts.filter((p) => !has.includes(p));
  if (missing.length) return { ok: false, error: `The source has no ${missing.join(", ")} (it has ${has.join(", ")}). Nothing was restored.` };
  const changes = parts.filter((p) => !same(p, current[p], available[p]));
  const unchanged = parts.filter((p) => !changes.includes(p));
  const patch = {};
  for (const p of changes) patch[p] = available[p];
  const before = summaryOf(current);
  const next = { ...current, ...patch, version: (current.version ?? 0) + 1 };
  const after = summaryOf(next);
  const noop = changes.length === 0;
  if (noop) after.version = before.version;
  const lines = [
    `Episode 1: ${n(before.words)} words now, ${n(after.words)} after the restore (${more(before.words, after.words)}).`,
    `Title: ${JSON.stringify(before.title)} now, ${JSON.stringify(after.title)} after.`,
    `Story bible entries: ${before.bible} now, ${after.bible} after.`,
    `Plan scenes: ${before.scenes} now, ${after.scenes} after.`,
  ];
  if (noop) lines.push(`Nothing would change: the source's ${parts.join(", ")} already match${parts.length === 1 ? "es" : ""} what is saved now.`);
  else {
    lines.push(`Replaced: ${changes.join(", ")}.`);
    if (unchanged.length) lines.push(`Already the same: ${unchanged.join(", ")}.`);
    const untouched = PARTS.filter((p) => !parts.includes(p));
    if (untouched.length) lines.push(`Not touched: ${untouched.join(", ")}.`);
    if (isObject(current.draftRequest)) lines.push(`The open draft request (id ${current.draftRequest.id ?? "unknown"}) will be cleared; undo does not bring it back.`);
    lines.push(`The version goes from ${before.version} to ${after.version}.`);
  }
  return { ok: true, parts, changes, unchanged, patch, before, after, noop, lines };
}

// A restore point as list_restore_points shows it. parts: what partsFromSeries or readSourceText found (null when the
// point could not be read; problem then says why). usable is false for an unreadable point and for one with no parts.
export function describePoint({ id, kind, when = null, file = null, version = null, parts = null, usable = true, problem = null, extra = {} }) {
  const has = parts ? PARTS.filter((p) => Object.prototype.hasOwnProperty.call(parts, p)) : [];
  const s = summaryOf(parts ? { ...parts, version } : null);
  return {
    id, kind, when, version: Number.isInteger(version) ? version : null, title: parts && typeof parts.title === "string" ? parts.title : null,
    words: s.words, bible: s.bible, scenes: s.scenes, parts: has, usable: !!(usable && !problem && has.length),
    ...(file ? { file } : {}), ...(problem ? { unreadable: true, problem } : {}), ...extra,
  };
}

// Newest first: the current series, then by time (when), then by version; points with no time go last.
export function sortPoints(points) {
  const t = (p) => { const x = p.when ? Date.parse(p.when) : NaN; return Number.isNaN(x) ? -Infinity : x; };
  return [...points].sort((a, b) => (a.kind === "current" ? -1 : b.kind === "current" ? 1 : 0) || t(b) - t(a) || (b.version ?? -1) - (a.version ?? -1) || String(a.id).localeCompare(String(b.id)));
}
