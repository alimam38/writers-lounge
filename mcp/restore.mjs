// Restoring the connector's series from a restore point: the rules, with no file access. Pure, so mcp/test.mjs tests
// every function directly; mcp/storyline-mcp.mjs reads the files and writes the result.
//
// A restore point is a series as it was: series.bak, a daily snapshot, an entry of the current file's history (rebuilt
// from the newest entry through the diffs between: historyPoints, mcp/history.mjs), a series.pre-restore-<time>.json a
// restore wrote, a series.pre-migration-<time>.json, a series.pre-recovery-<time>.json, a
// series.pre-history-<time>.json, a quarantined series.corrupt-<time>.json, or any file the writer names (a connector
// series file, or a studio browser backup, schema 1 or 2 of app/lib/backup.mjs). Files and history entries saved
// before episodes (flat: text and title at the top) are read as one episode, with the id of the series' first episode
// (the older link synced episode 1 by place).
//
// The parts: text, title and plan of the current episode; board, bible and ledger of the series; episodes (every
// episode, the whole list); and episode:<id> (one episode, put back in its place or added at the end). A restore takes
// some of them and leaves everything else in the current series as it is. By default it takes text, title, board,
// bible and plan (those the source has), never the other episodes and never the ledger unless asked
// (docs/decisions/0005-ledger-restore-part.md).

import { wc } from "../app/lib/plan.mjs";
import { isObject, isText, planProblems } from "../app/lib/shapes.mjs";
import { parseBackup, APP as BACKUP_APP } from "../app/lib/backup.mjs";
import { KEYS } from "../app/lib/store-core.mjs";
import { cleanLedger, ledgerProblems, STATE_PER_EPISODE, THREADS_PER_EPISODE, STATES_MAX, THREADS_MAX } from "../app/lib/packet.mjs";
import { BLANK_EPISODE_ID, DEFAULT_TITLE, isEpisodeId, isFlat } from "./series-file.mjs";
import { decodeHistory, entryMeta } from "./history.mjs";

export const PARTS = Object.freeze(["text", "title", "board", "bible", "plan", "episodes", "ledger"]);
const EPISODE_FIELDS = ["text", "title", "plan"];
const DEFAULT_PARTS = ["text", "title", "board", "bible", "plan"];
export const CONFIRM = "RESTORE";
export const BOARD_FIELDS = Object.freeze(["idea", "characters", "cast", "world", "tone", "themes"]);
export const MAX_TITLE = 120;

// The browser backup's keys the connector reads. The episodes come from storyline-series (or, in a backup made before
// it, from the older episode keys through the same migration); every other key is ignored (and listed).
export const BACKUP_KEY_PART = Object.freeze({
  [KEYS.episode]: "text",
  [KEYS.episodeTitle]: "title",
  [KEYS.storyboard]: "board",
  [KEYS.bible]: "bible",
  [KEYS.plan]: "plan",
  [KEYS.ledger]: "ledger",
});
const BACKUP_USED = new Set([KEYS.series, KEYS.episode, KEYS.episodeTitle, KEYS.storyboard, KEYS.bible, KEYS.plan, KEYS.episodes, KEYS.ledger]);

// File names the connector writes beside series.json. The time in a pre-restore, pre-migration, pre-recovery or corrupt
// name is an ISO time with ':' replaced by '-' (Windows forbids ':'), optionally followed by -2, -3 when two land in the
// same millisecond.
export const SNAPSHOT_NAME = /^series-(\d{4}-\d{2}-\d{2})\.json$/;
export const PRE_RESTORE_NAME = /^series\.pre-restore-([0-9A-Za-z.\-]+)\.json$/;
export const PRE_MIGRATION_NAME = /^series\.pre-migration-([0-9A-Za-z.\-]+)\.json$/;
export const PRE_RECOVERY_NAME = /^series\.pre-recovery-([0-9A-Za-z.\-]+)\.json$/;
export const PRE_HISTORY_NAME = /^series\.pre-history-([0-9A-Za-z.\-]+)\.json$/;
export const CORRUPT_NAME = /^series\.corrupt-[0-9A-Za-z.\-]+\.json$/;
const STAMP = /^[0-9A-Za-z.\-]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// The time part of a pre-restore file name: 2026-11-30T10:15:30.123Z becomes 2026-11-30T10-15-30.123Z.
export const preRestoreStamp = (date = new Date()) => date.toISOString().replace(/:/g, "-");
export const preRestoreName = (stamp) => `series.pre-restore-${stamp}.json`;
export const preMigrationName = (stamp) => `series.pre-migration-${stamp}.json`;
export const preRecoveryName = (stamp) => `series.pre-recovery-${stamp}.json`;
export const preHistoryName = (stamp) => `series.pre-history-${stamp}.json`;

// The series' history as restore points. The newest entry is whole and every older one is stored as a diff against the
// one just newer (mcp/history.mjs, docs/decisions/0008-history-as-changes.md), so a point is rebuilt by applying the
// diffs from the newest down to it. historyPoints: every entry with a version, in order, as { ok: true, entry } (the
// entry whole) or { ok: false, entry: { version, at, by, note }, error } when it can't be rebuilt. historyPoint: the one
// with that version, or { ok: false, missing: true, have } when there is none.
export function historyPoints(history) {
  const list = Array.isArray(history) ? history : [];
  return decodeHistory(list).flatMap((d, i) => {
    const raw = list[i];
    if (d.ok) return Number.isInteger(d.entry.version) ? [{ ok: true, entry: d.entry }] : [];
    const { version, at, by, note } = entryMeta(raw); // a diff entry keeps its version as of
    if (!Number.isInteger(version)) return [];
    return [{ ok: false, entry: { version, at, by, note }, error: `it could not be rebuilt from the history (${d.error})` }];
  });
}
export function historyPoint(history, version) {
  const points = historyPoints(history);
  const p = points.find((x) => x.entry.version === version);
  return p || { ok: false, missing: true, have: points.map((x) => x.entry.version) };
}
// parts: the parts the restore named (null for the default parts). A restore that named parts is undone with the same
// parts, so the sentence says them; without them the undo would restore the defaults (text, title, board, bible, plan).
export const undoSentence = (stamp, parts = null) => `The writer can undo this with restore_series source=pre-restore:${stamp}${Array.isArray(parts) && parts.length ? ` parts=${JSON.stringify(parts)}` : ""}.`;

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

// parts as the assistant gave them: undefined (the default parts the source has) or a list of part names: text, title,
// board, bible, plan, episodes, ledger, or episode:<id>. ledger combines with any of them.
// Returns { ok: true, parts: [...] | null } or { ok: false, error } naming every unknown part.
export function parseParts(parts) {
  const names = `${PARTS.join(", ")} or episode:<id>`;
  if (parts === undefined || parts === null) return { ok: true, parts: null };
  if (!Array.isArray(parts) || parts.length === 0) return { ok: false, error: `parts must be a list of one or more of ${names}, or left out to restore text, title, board, bible and plan.` };
  const isOne = (p) => typeof p === "string" && p.startsWith("episode:") && isEpisodeId(p.slice(8));
  const unknown = parts.filter((p) => !PARTS.includes(p) && !isOne(p));
  if (unknown.length) return { ok: false, error: `Unknown part${unknown.length === 1 ? "" : "s"}: ${unknown.map((p) => JSON.stringify(p)).join(", ")}. The parts are ${names}. Nothing was restored.` };
  const ones = [...new Set(parts.filter(isOne))];
  if (parts.includes("episodes") && (ones.length || EPISODE_FIELDS.some((p) => parts.includes(p)))) return { ok: false, error: "episodes already restores every episode, so it can't be given with text, title, plan or episode:<id>. Nothing was restored." };
  return { ok: true, parts: [...PARTS.filter((p) => parts.includes(p)), ...ones] };
}

// A storyboard as the connector keeps it: { name, answers } with the six answers as text, nothing else.
export function normalizeBoard(b) {
  if (!isObject(b) || !isObject(b.answers)) return null;
  const answers = {};
  for (const f of BOARD_FIELDS) if (typeof b.answers[f] === "string") answers[f] = b.answers[f];
  return { name: typeof b.name === "string" ? b.name : "", answers };
}

// One episode of a source, as a restore would put it back. A plan with the wrong shape is left out (null) with a
// warning, so a restore never writes a shape the connector would refuse.
function sourceEpisode(e, id, warnings, where) {
  let plan = null;
  if (isObject(e.plan)) {
    const problems = planProblems(e.plan);
    if (problems.length) warnings.push(`${where}'s plan is left out (${problems.slice(0, 3).join("; ")})`);
    else plan = e.plan;
  }
  return { id, title: isText(e.title) ? e.title.trim().slice(0, MAX_TITLE) : DEFAULT_TITLE, text: typeof e.text === "string" ? e.text : "", plan, aiReview: isObject(e.aiReview) ? e.aiReview : null };
}

// The parts a connector-format series (series.json, .bak, a snapshot, a pre-restore or pre-migration file, or one
// history entry) holds, flat or with episodes. A part that is missing is left out; one with the wrong shape is left
// out with a warning. text, title and plan are the source's own current episode (they say what it holds; a restore
// takes them from the episode that matches the one it changes). opts.firstId: the id a flat source's one episode takes
// (the current series' first episode). Returns { parts, warnings, currentEpisodeId }.
export function partsFromSeries(obj, opts = {}) {
  const parts = {};
  const warnings = [];
  if (!isObject(obj)) return { parts, warnings: ["it is not a series"], currentEpisodeId: null };
  let own = obj;
  let currentEpisodeId = null;
  if (!isFlat(obj)) {
    const seen = new Set();
    const eps = [];
    obj.episodes.forEach((e, i) => {
      if (!isObject(e) || !isEpisodeId(e.id) || seen.has(e.id)) { warnings.push(`its episode ${i + 1} has no usable id, so it is left out`); return; }
      seen.add(e.id);
      eps.push(sourceEpisode(e, e.id, warnings, `episode ${i + 1}`));
    });
    if (eps.length) parts.episodes = eps;
    currentEpisodeId = eps.some((e) => e.id === obj.currentEpisodeId) ? obj.currentEpisodeId : eps[0]?.id ?? null;
    own = obj.episodes.find((e) => isObject(e) && e.id === currentEpisodeId) || {};
    if (eps.length) { parts.text = own.text ?? ""; if (isText(own.title)) parts.title = own.title.trim().slice(0, MAX_TITLE); parts.plan = eps.find((e) => e.id === currentEpisodeId).plan; }
  } else {
    if (typeof obj.text === "string") parts.text = obj.text;
    else if (obj.text != null) warnings.push("its text is not text, so it is left out");
    if (isText(obj.title)) parts.title = obj.title.trim().slice(0, MAX_TITLE);
    else if (obj.title != null && obj.title !== "") warnings.push("its title is not text, so it is left out");
    if ("plan" in obj) {
      if (obj.plan === null) parts.plan = null;
      else {
        const problems = planProblems(obj.plan);
        if (problems.length) warnings.push(`its plan is left out (${problems.slice(0, 3).join("; ")})`);
        else parts.plan = obj.plan;
      }
    }
    if ("text" in parts || "title" in parts || "plan" in parts) {
      const id = isEpisodeId(opts.firstId) ? opts.firstId : BLANK_EPISODE_ID;
      parts.episodes = [{ id, title: parts.title ?? DEFAULT_TITLE, text: parts.text ?? "", plan: parts.plan ?? null, aiReview: isObject(obj.aiReview) ? obj.aiReview : null }];
      currentEpisodeId = id;
    }
  }
  if (obj.board != null) {
    const board = normalizeBoard(obj.board);
    if (board) parts.board = board; else warnings.push("its storyboard has no answers, so it is left out");
  }
  if (Array.isArray(obj.bible)) parts.bible = obj.bible;
  else if (obj.bible != null) warnings.push("its story bible is not a list, so it is left out");
  // The ledger as the source holds it (planRestore checks it against the episodes the restore leaves). Every source
  // provides a ledger part: a source without a ledger (no key, null, or empty) provides an EMPTY one, so naming ledger
  // restores to the source's rows or to none (docs/decisions/0005-ledger-restore-part.md). The connector adds the key
  // only when something sets a ledger, so a series that never had one is keyless in every copy of it.
  if (isObject(obj.ledger)) parts.ledger = obj.ledger;
  else {
    parts.ledger = { states: [], threads: [] };
    if (obj.ledger != null) warnings.push("its ledger is not an object with states and threads, so it is read as an empty ledger");
  }
  return { parts, warnings, currentEpisodeId };
}

// The parts a studio browser backup holds, read with app/lib/backup.mjs (which checks every key's shape with
// app/lib/store-core.mjs and app/lib/shapes.mjs). The episodes come from its episodes document (storyline-series: each
// episode's id, title, text and plan; the status and the writer's review decisions stay in the browser). A backup made
// before that document has its older episode keys migrated into one, and its first episode takes opts.firstId.
// Returns { ok, parts, ignored, warnings, errors, exportedAt, currentEpisodeId }: ignored lists the backup's keys the
// connector does not read (notes, settings and so on stay in the browser).
export function partsFromBackupText(text, opts = {}) {
  const read = parseBackup(text);
  if (!read.ok) return { ok: false, parts: {}, ignored: [], warnings: read.warnings, errors: read.errors, exportedAt: null, currentEpisodeId: null };
  let rawKeys = [];
  try { rawKeys = Object.keys(JSON.parse(text.replace(/^﻿/, "")).keys || {}); } catch { rawKeys = Object.keys(read.data.keys); }
  const ignored = rawKeys.filter((k) => !BACKUP_USED.has(k)).sort();
  const keys = read.data.keys;
  const series = {};
  if (KEYS.storyboard in keys) series.board = keys[KEYS.storyboard];
  if (KEYS.bible in keys) series.bible = keys[KEYS.bible];
  if (KEYS.ledger in keys) series.ledger = keys[KEYS.ledger];
  const hadDoc = rawKeys.includes(KEYS.series);
  const hadEpisodeKeys = [KEYS.episode, KEYS.episodeTitle, KEYS.plan, KEYS.episodes].some((k) => rawKeys.includes(k));
  const doc = isObject(keys[KEYS.series]) && Array.isArray(keys[KEYS.series].episodes) ? keys[KEYS.series] : null;
  if (doc && (hadDoc || hadEpisodeKeys)) {
    const firstId = !hadDoc && isEpisodeId(opts.firstId) ? opts.firstId : null;
    series.episodes = doc.episodes.map((e, i) => ({ id: i === 0 && firstId ? firstId : e.id, title: e.title, text: e.text, plan: e.plan ?? null }));
    series.currentEpisodeId = !hadDoc && firstId && doc.currentEpisodeId === doc.episodes[0].id ? firstId : doc.currentEpisodeId;
  }
  const { parts, warnings, currentEpisodeId } = partsFromSeries(series, opts);
  const mappedSkipped = (read.data.skipped || []).filter((k) => BACKUP_USED.has(k));
  const extra = read.warnings.filter((w) => !/is not something this studio restores/.test(w));
  const errors = Object.keys(parts).some((p) => p !== "ledger") || KEYS.ledger in keys ? [] : ["The backup holds none of the parts the connector restores (episodes, storyboard, story bible, ledger)."];
  const damaged = (k) => (k === KEYS.ledger ? `${k} was damaged in the backup, so its ledger part is empty` : `${k} was damaged in the backup and is left out`);
  return { ok: errors.length === 0, parts, ignored, warnings: [...extra, ...warnings, ...mappedSkipped.map(damaged)], errors, exportedAt: read.data.exportedAt, currentEpisodeId };
}

// Any restore point's text: a connector series file or a studio browser backup. opts: { firstId } as above.
// Returns { ok, format: "series" | "backup", parts, ignored, warnings, error, version, updated, currentEpisodeId }.
export function readSourceText(text, opts = {}) {
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "the file is empty" };
  let parsed;
  try { parsed = JSON.parse(text.replace(/^﻿/, "")); } catch { return { ok: false, error: "the file is not valid JSON" }; } // the parser's message is not echoed: it can quote part of any file named
  if (isObject(parsed) && parsed.app === BACKUP_APP && "schema" in parsed) {
    const b = partsFromBackupText(text, opts);
    if (!b.ok) return { ok: false, error: `the browser backup can't be restored: ${b.errors.join(" ")}`, warnings: b.warnings };
    return { ok: true, format: "backup", parts: b.parts, ignored: b.ignored, warnings: b.warnings, version: null, updated: b.exportedAt, currentEpisodeId: b.currentEpisodeId };
  }
  if (isObject(parsed) && Number.isInteger(parsed.version) && parsed.version >= 0) {
    const { parts, warnings, currentEpisodeId } = partsFromSeries(parsed, opts);
    return { ok: true, format: "series", parts, ignored: [], warnings, version: parsed.version, updated: typeof parsed.updated === "string" ? parsed.updated : null, currentEpisodeId };
  }
  return { ok: false, error: "it is neither a connector series file (no version number) nor a Storyline browser backup" };
}

// A series as episodes: one already in that shape as it is; a flat one (a current series saved before episodes, or a
// test's plain object) as one episode with id ep-1.
function episodic(s) {
  if (s && Array.isArray(s.episodes) && s.episodes.length) return s;
  const ep = { id: BLANK_EPISODE_ID, title: s && typeof s.title === "string" ? s.title : DEFAULT_TITLE, text: s && typeof s.text === "string" ? s.text : "", plan: s && isObject(s.plan) ? s.plan : null, aiReview: null };
  return { ...(s || {}), episodes: [ep], currentEpisodeId: ep.id };
}
const targetOf = (s) => s.episodes.find((e) => e.id === s.currentEpisodeId) || s.episodes[0];

// The few numbers a person compares: version, the current episode's title, words and plan scenes, the number of
// episodes and the words in all of them, and story bible entries.
export function summaryOf(s) {
  if (!s) return { version: null, title: null, words: 0, episodes: 0, totalWords: 0, bible: 0, scenes: 0 };
  const e = episodic(s);
  const ep = targetOf(e);
  const plan = ep && isObject(ep.plan) ? ep.plan : null;
  return {
    version: Number.isInteger(s.version) ? s.version : null,
    title: ep && typeof ep.title === "string" ? ep.title : null,
    words: ep && typeof ep.text === "string" ? wc(ep.text) : 0,
    episodes: e.episodes.length,
    totalWords: e.episodes.reduce((t, x) => t + (typeof x.text === "string" ? wc(x.text) : 0), 0),
    bible: Array.isArray(s.bible) ? s.bible.length : 0,
    scenes: plan && Array.isArray(plan.scenes) ? plan.scenes.length : 0,
  };
}

// Equal whatever the order of an object's keys (arrays keep their order). A board is compared as the connector keeps it
// (answers in BOARD_FIELDS order, extra keys dropped), the same way a source's board is cleaned. An episode is compared
// by its id, title, text, plan and review, not its times.
const stable = (v) => (Array.isArray(v) ? v.map(stable) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v);
const epKey = (e) => (e ? { id: e.id, title: e.title, text: e.text, plan: e.plan ?? null, aiReview: e.aiReview ?? null } : null);
const comparable = (part, v) => (part === "board" ? normalizeBoard(v) : part === "ledger" ? (ledgerRows(v) ? v : null) : part === "episodes" ? (v || []).map(epKey) : part.startsWith("episode:") ? epKey(v) : v);
const same = (part, a, b) => JSON.stringify(stable(comparable(part, a) ?? null)) === JSON.stringify(stable(comparable(part, b) ?? null));
const n = (x) => x.toLocaleString("en-US");
const more = (a, b) => (b > a ? `${n(b - a)} more` : b < a ? `${n(a - b)} fewer` : "no change");

// "2 state rows and 1 thread", "1 state row", "none".
const rowCount = (states, threads) => [states && `${n(states)} state row${states === 1 ? "" : "s"}`, threads && `${n(threads)} thread${threads === 1 ? "" : "s"}`].filter(Boolean).join(" and ") || "none";
const ledgerRows = (l) => (isObject(l) ? (Array.isArray(l.states) ? l.states.length : 0) + (Array.isArray(l.threads) ? l.threads.length : 0) : 0);
const ledgerCount = (l) => (isObject(l) ? rowCount(Array.isArray(l.states) ? l.states.length : 0, Array.isArray(l.threads) ? l.threads.length : 0) : "no ledger");

// A source's ledger as a restore would store it, checked against episodeIds, the episodes that will exist after the
// restore. Rows naming an episode not in episodeIds are dropped (a thread whose opened, due or closed names one), then,
// in array order, rows over the row caps (docs/decisions/0003-ledger-row-cap.md, counted as the link counts: a dropped
// row takes no place). Anything else ledgerProblems finds, before or after cleanLedger trims the rows, refuses the
// part whole. A half-typed card (a state with no name or no text, a thread with no what) is left out and counted, as the
// link leaves it out: the STATE tab saves them, so a browser backup can hold one. A blank due or closed is none (null), as cleanLedger stores it: the STATE tab saves a new thread with
// closed "", so a browser backup's threads hold it.
// Returns { ok: true, ledger, missing, capped, unfinished } (each { states, threads }) or { ok: false, problems }.
export function restoredLedger(raw, episodeIds) {
  if (!isObject(raw) || !Array.isArray(raw.states) || !Array.isArray(raw.threads)) return { ok: false, problems: ledgerProblems(raw, episodeIds) };
  const none = (v) => (typeof v === "string" && !v.trim() ? null : v);
  const source = { states: raw.states, threads: raw.threads.map((r) => (isObject(r) ? { ...r, due: none(r.due), closed: none(r.closed) } : r)) };
  const ids = new Set(episodeIds || []);
  const gone = (v) => isText(v) && !ids.has(v);
  const missing = { states: 0, threads: 0 };
  const capped = { states: 0, threads: 0 };
  const unfinished = { states: 0, threads: 0 };
  const keep = (rows, kind, key, per, max, half, ghost) => {
    const out = [];
    const count = new Map();
    for (const row of rows) {
      if (isObject(row) && half(row)) { unfinished[kind]++; continue; }
      if (isObject(row) && ghost(row)) { missing[kind]++; continue; }
      const at = isObject(row) ? row[key] : undefined;
      if (out.length >= max || (count.get(at) || 0) >= per) { capped[kind]++; continue; }
      count.set(at, (count.get(at) || 0) + 1);
      out.push(row);
    }
    return out;
  };
  const kept = {
    states: keep(source.states, "states", "asOf", STATE_PER_EPISODE, STATES_MAX, (r) => !isText(r.name) || !isText(r.text), (r) => gone(r.asOf)),
    threads: keep(source.threads, "threads", "opened", THREADS_PER_EPISODE, THREADS_MAX, (r) => !isText(r.what), (r) => gone(r.opened) || gone(r.due) || gone(r.closed)),
  };
  const problems = ledgerProblems(kept, [...ids]);
  if (problems.length) return { ok: false, problems };
  const ledger = cleanLedger(kept);
  const trimmed = ledgerProblems(ledger, [...ids]); // "Sera" and "Sera " at one episode are one state once trimmed
  return trimmed.length ? { ok: false, problems: trimmed } : { ok: true, ledger, missing, capped, unfinished };
}

// What a restore would do. current: the series now. available: the source's parts (already cleaned the way the
// connector stores them). requested: a list of parts, or null for the default parts the source has.
// text, title and plan change the current episode, from the source's episode with the same id, or from the source's
// only episode when it has one; a source with several episodes and none matching is refused (name episode:<id>).
// Returns { ok: false, error } when a requested part is not in the source, or
// { ok: true, parts, changes, unchanged, patch, apply, before, after, noop, lines }: changes are the parts whose value
// differs, patch holds each changed part's new value, apply holds the series fields a restore writes (board, bible,
// ledger, episodes, currentEpisodeId), and lines are plain sentences to show the writer. ledger is restored from
// restoredLedger against the episodes after the restore; ledger (the result's) says what the source has and what is
// left out and why, and refused is the sentence a real restore that names ledger answers with when the source's rows
// can't be stored (null when it may go ahead). Every source has a ledger part: one without a ledger (no key, null or
// empty) has an empty one.
export function planRestore(currentIn, available, requested) {
  const current = episodic(currentIn);
  const av = { ...(available || {}) };
  if (!isObject(av.ledger)) av.ledger = { states: [], threads: [] };
  const srcEps = Array.isArray(av.episodes) ? av.episodes : EPISODE_FIELDS.some((p) => Object.prototype.hasOwnProperty.call(av, p))
    ? [{ id: targetOf(current).id, title: av.title ?? DEFAULT_TITLE, text: av.text ?? "", plan: av.plan ?? null, aiReview: null }] : [];
  const base = PARTS.filter((p) => p !== "episodes" && p !== "ledger" && Object.prototype.hasOwnProperty.call(av, p));
  if (srcEps.length) base.push("episodes");
  // The ledger is listed as a part the source has only when it has rows; naming it works either way.
  const shown = ledgerRows(av.ledger) ? [...base, "ledger"] : base;
  const has = [...base, "ledger", ...srcEps.map((e) => `episode:${e.id}`)];
  // A source with nothing at all is not a restore point; naming ledger still restores it (to none).
  if (!shown.length && !(requested && requested.includes("ledger"))) return { ok: false, error: `The source holds none of the parts a restore can use (${PARTS.join(", ")}). Nothing was restored.` };
  const parts = requested || base.filter((p) => DEFAULT_PARTS.includes(p));
  if (!parts.length) return { ok: false, error: `The source holds none of the parts restored by default (${DEFAULT_PARTS.join(", ")}); it has ${shown.join(", ")}. Name the parts to restore. Nothing was restored.` };
  const missing = parts.filter((p) => !has.includes(p));
  if (missing.length) return { ok: false, error: `The source has no ${missing.join(", ")} (it has ${shown.join(", ")}${srcEps.length ? `; its episodes are ${srcEps.map((e) => e.id).join(", ")}` : ""}). Nothing was restored.` };
  const target = targetOf(current);
  const srcEp = srcEps.find((e) => e.id === target.id) || (srcEps.length === 1 ? srcEps[0] : null);
  const fieldParts = parts.filter((p) => EPISODE_FIELDS.includes(p));
  if (fieldParts.length && !srcEp) return { ok: false, error: `The source has no episode ${target.id} (the current one), and it holds ${srcEps.length} episodes, so it can't tell which to take ${fieldParts.join(", ")} from. Name one with episode:<id>, or restore episodes. Nothing was restored.` };

  const changes = [];
  const patch = {};
  let episodes = current.episodes.map((e) => ({ ...e }));
  const keepFlag = (e) => { const was = current.episodes.find((c) => c.id === e.id); return was && was.provisional === true ? { ...e, provisional: true } : e; };
  for (const p of parts) {
    if (p === "ledger") continue; // below, once the episodes after the restore are known
    if (p === "board" || p === "bible") {
      if (!same(p, current[p], av[p])) { changes.push(p); patch[p] = av[p]; }
    } else if (EPISODE_FIELDS.includes(p)) {
      const value = p === "text" ? srcEp.text : p === "title" ? srcEp.title : srcEp.plan ?? null;
      if (!same(p, target[p] ?? null, value)) { changes.push(p); patch[p] = value; episodes = episodes.map((e) => (e.id === target.id ? { ...e, [p]: value } : e)); }
    } else if (p === "episodes") {
      const next = srcEps.map((e) => keepFlag({ ...e, createdAt: current.episodes.find((c) => c.id === e.id)?.createdAt ?? null, updatedAt: current.episodes.find((c) => c.id === e.id)?.updatedAt ?? null }));
      if (!same(p, current.episodes, next)) { changes.push(p); patch.episodes = next; episodes = next; }
    } else {
      const id = p.slice(8);
      const src = srcEps.find((e) => e.id === id);
      const was = episodes.find((e) => e.id === id);
      if (!same(p, was, src)) {
        changes.push(p);
        patch[p] = src;
        const put = keepFlag({ ...src, createdAt: was?.createdAt ?? null, updatedAt: was?.updatedAt ?? null });
        episodes = was ? episodes.map((e) => (e.id === id ? put : e)) : [...episodes, put];
      }
    }
  }
  // The ledger last, against the episodes that will exist after this restore. refused: why a real restore that names
  // ledger is refused (the source's rows still fail ledgerProblems once the dropped rows are out).
  const ledger = { requested: parts.includes("ledger"), source: ledgerCount(av.ledger), now: ledgerCount(current.ledger), after: ledgerCount(current.ledger), missing: null, capped: null, unfinished: null, refused: null };
  const ledgerLines = [];
  if (ledger.requested) {
    const r = restoredLedger(av.ledger, episodes.map((e) => e.id));
    if (!r.ok) {
      ledger.refused = `The source's ledger can't be restored: ${r.problems.join(". ")}. Nothing was restored.`;
      ledgerLines.push(`The source's ledger can't be restored (${r.problems.slice(0, 3).join("; ")}), so a real restore that names ledger is refused.`);
    } else {
      Object.assign(ledger, { missing: r.missing, capped: r.capped, unfinished: r.unfinished, after: ledgerCount(r.ledger) });
      const total = (c) => c.states + c.threads;
      if (total(r.unfinished)) ledgerLines.push(`${rowCount(r.unfinished.states, r.unfinished.threads)} ${total(r.unfinished) === 1 ? "is" : "are"} unfinished and ${total(r.unfinished) === 1 ? "is" : "are"} left out.`);
      if (total(r.missing)) ledgerLines.push(`${rowCount(r.missing.states, r.missing.threads)} ${total(r.missing) === 1 ? "names an episode that will not exist and is" : "name episodes that will not exist and are"} left out.`);
      if (total(r.capped)) ledgerLines.push(`${rowCount(r.capped.states, r.capped.threads)} ${total(r.capped) === 1 ? "is" : "are"} over the row caps (${STATE_PER_EPISODE} state rows and ${THREADS_PER_EPISODE} threads per episode, ${STATES_MAX} and ${THREADS_MAX} in all) and ${total(r.capped) === 1 ? "is" : "are"} left out.`);
      // An empty result is stored as null, as a cleared ledger is (a source with no rows clears the series' ledger).
      const next = ledgerRows(r.ledger) ? r.ledger : null;
      if (!same("ledger", current.ledger ?? null, next)) { changes.push("ledger"); patch.ledger = next; }
    }
  } else if (ledgerRows(av.ledger)) ledgerLines.push(`The source also has a ledger (${ledger.source}); it is restored only when the part ledger is named.`);
  const unchanged = parts.filter((p) => !changes.includes(p) && !(p === "ledger" && ledger.refused));
  const currentEpisodeId = episodes.some((e) => e.id === current.currentEpisodeId) ? current.currentEpisodeId : episodes.some((e) => e.id === av.currentEpisodeId) ? av.currentEpisodeId : episodes[0].id;
  const apply = {};
  if ("board" in patch) apply.board = patch.board;
  if ("bible" in patch) apply.bible = patch.bible;
  if ("ledger" in patch) apply.ledger = patch.ledger;
  if (changes.some((p) => !["board", "bible", "ledger"].includes(p))) { apply.episodes = episodes; apply.currentEpisodeId = currentEpisodeId; }
  const before = summaryOf(current);
  const next = { ...current, ...apply, version: (current.version ?? 0) + 1 };
  const after = summaryOf(next);
  const noop = changes.length === 0 && !ledger.refused;
  if (noop) after.version = before.version;
  const num = current.episodes.findIndex((e) => e.id === target.id) + 1;
  const lines = [
    `Episode ${num}: ${n(before.words)} words now, ${n(after.words)} after the restore (${more(before.words, after.words)}).`,
    `Title: ${JSON.stringify(before.title)} now, ${JSON.stringify(after.title)} after.`,
    `Story bible entries: ${before.bible} now, ${after.bible} after.`,
    `Plan scenes: ${before.scenes} now, ${after.scenes} after.`,
    `Episodes: ${before.episodes} now, ${after.episodes} after; ${n(before.totalWords)} words in all now, ${n(after.totalWords)} after.`,
    `Ledger: ${ledger.now} now, ${ledger.after} after.`,
    ...ledgerLines,
  ];
  if (noop) lines.push(`Nothing would change: the source's ${parts.join(", ")} already match${parts.length === 1 ? "es" : ""} what is saved now.`);
  else {
    if (changes.length) lines.push(`Replaced: ${changes.join(", ")}.`);
    if (unchanged.length) lines.push(`Already the same: ${unchanged.join(", ")}.`);
    const untouched = PARTS.filter((p) => !parts.includes(p) && !(p === "episodes" && parts.some((x) => x.startsWith("episode:"))));
    if (untouched.length) lines.push(`Not touched: ${untouched.join(", ")}.`);
    if (!parts.includes("episodes") && current.episodes.length > 1) lines.push("Every other episode stays as it is (add the part episodes to restore every episode, or episode:<id> for one).");
    if (isObject(current.draftRequest)) lines.push(`The open draft request (id ${current.draftRequest.id ?? "unknown"}) will be cleared; undo does not bring it back.`);
    lines.push(ledger.refused ? "Nothing can be restored with the part ledger named; leave it out to restore the rest." : `The version goes from ${before.version} to ${after.version}.`);
  }
  return { ok: true, parts, changes, unchanged, patch, apply, before, after, noop, lines, ledger, refused: ledger.refused };
}

// A restore point as list_restore_points shows it. parts: what partsFromSeries or readSourceText found (null when the
// point could not be read; problem then says why). title is the source's current episode's; words are every episode's
// words together, and episodes how many it holds. usable is false for an unreadable point and for one with no parts.
export function describePoint({ id, kind, when = null, file = null, version = null, parts = null, usable = true, problem = null, extra = {} }) {
  const has = parts ? [...PARTS.filter((p) => Object.prototype.hasOwnProperty.call(parts, p))] : [];
  const eps = parts && Array.isArray(parts.episodes) ? parts.episodes : [];
  const words = eps.length ? eps.reduce((t, e) => t + wc(e.text || ""), 0) : parts && typeof parts.text === "string" ? wc(parts.text) : 0;
  const plan = parts && isObject(parts.plan) ? parts.plan : null;
  return {
    id, kind, when, version: Number.isInteger(version) ? version : null, title: parts && typeof parts.title === "string" ? parts.title : null,
    words, episodes: eps.length, bible: parts && Array.isArray(parts.bible) ? parts.bible.length : 0, scenes: plan && Array.isArray(plan.scenes) ? plan.scenes.length : 0,
    parts: has, usable: !!(usable && !problem && (has.some((p) => p !== "ledger") || (parts && ledgerRows(parts.ledger)))),
    ...(file ? { file } : {}), ...(problem ? { unreadable: true, problem } : {}), ...extra,
  };
}

// Newest first: the current series, then by time (when), then by version; points with no time go last.
export function sortPoints(points) {
  const t = (p) => { const x = p.when ? Date.parse(p.when) : NaN; return Number.isNaN(x) ? -Infinity : x; };
  return [...points].sort((a, b) => (a.kind === "current" ? -1 : b.kind === "current" ? 1 : 0) || t(b) - t(a) || (b.version ?? -1) - (a.version ?? -1) || String(a.id).localeCompare(String(b.id)));
}
