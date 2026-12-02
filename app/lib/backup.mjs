// Backups of the studio's saved data: one JSON file the writer downloads, and reads back to restore. Pure: it works
// on a snapshot (key -> raw stored string, as app/store.js snapshot() returns) and on file text, never on the browser.
//
// The file: { schema: 1, app: "storyline", exportedAt, summary, keys }. keys holds every durable key that was present
// (lib/store-core.mjs DURABLE), JSON keys parsed and text keys as text, so the file reads plainly and restores exactly.
// summary is for people (title, words, episodes) and is ignored on restore.

import { KEYS, SPEC, DURABLE, isKnown, labelOf, deserialize, validate, byteLength } from "./store-core.mjs";
import { cleanPlanned, isObject } from "./shapes.mjs";

export const SCHEMA = 1;
export const APP = "storyline";
export const CONFIRM_WORD = "RESTORE";
const MAX_FILE_BYTES = 20 * 1024 * 1024; // far above anything a browser's storage holds; a bigger file is not a backup

const pad = (n) => String(n).padStart(2, "0");
// storyline-backup-YYYY-MM-DD-HHMM.json, in the local time of the date given.
export function backupFileName(date = new Date()) {
  return `storyline-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.json`;
}

export const countWords = (t) => (typeof t === "string" ? (t.match(/\S+/g) || []).length : 0);

// Title, words and episodes of a set of parsed keys. meta.title wins (the page knows the studio's own title rule).
export function summarize(keys, meta = {}) {
  const plan = isObject(keys[KEYS.plan]) ? keys[KEYS.plan] : null;
  const board = isObject(keys[KEYS.storyboard]) ? keys[KEYS.storyboard] : null;
  const idea = board && isObject(board.answers) && typeof board.answers.idea === "string" ? board.answers.idea.trim() : "";
  const title = (typeof meta.title === "string" && meta.title.trim()) || (plan && isObject(plan.idea) && typeof plan.idea.title === "string" && plan.idea.title)
    || (idea ? idea.split(/\s+/).slice(0, 6).join(" ") : "") || "Untitled series";
  const planned = cleanPlanned(keys[KEYS.episodes]).length;
  return {
    title,
    episodeTitle: typeof keys[KEYS.episodeTitle] === "string" ? keys[KEYS.episodeTitle] : "",
    words: countWords(keys[KEYS.episode]),
    episodes: 1 + planned,
    planned,
    bible: Array.isArray(keys[KEYS.bible]) ? keys[KEYS.bible].length : 0,
  };
}

// snapshot: { key: raw string } (anything not durable is left out). meta: { exportedAt?: Date | ISO text, title? }.
// Returns { schema, app, exportedAt, keys, summary, text, bytes, fileName, warnings }: text is the file's content and
// bytes its size in UTF-8. A JSON key whose stored text doesn't parse is left out, with a warning.
export function buildBackup(snapshot, meta = {}) {
  const when = meta.exportedAt instanceof Date ? meta.exportedAt : meta.exportedAt ? new Date(meta.exportedAt) : new Date();
  const exportedAt = Number.isNaN(when.getTime()) ? new Date().toISOString() : when.toISOString();
  const keys = {};
  const warnings = [];
  for (const key of DURABLE) {
    const raw = snapshot && Object.prototype.hasOwnProperty.call(snapshot, key) ? snapshot[key] : undefined;
    if (raw == null) continue;
    const r = deserialize(key, raw);
    if (r.ok) keys[key] = r.value;
    else warnings.push(`${labelOf(key)} could not be read, so it is not in the backup (${r.error}).`);
  }
  const summary = summarize(keys, meta);
  const file = { schema: SCHEMA, app: APP, exportedAt, summary, keys };
  const text = JSON.stringify(file, null, 2) + "\n";
  return { ...file, text, bytes: byteLength(text), fileName: backupFileName(Number.isNaN(when.getTime()) ? new Date() : when), warnings };
}

// Read a backup file's text. { ok, data, errors, warnings }: data is { schema, exportedAt, keys, skipped, summary } when
// ok. errors stop a restore (not a backup, a newer or unknown schema, nothing in it). A key whose value has the wrong
// shape is not restored (it goes in skipped, and the writer's current value for it stays), with a warning naming it;
// a key this studio doesn't keep is ignored, with a warning.
export function parseBackup(text) {
  const errors = [];
  const warnings = [];
  const fail = (msg) => ({ ok: false, data: null, errors: [msg], warnings });
  if (typeof text !== "string" || !text.trim()) return fail("The file is empty.");
  if (byteLength(text) > MAX_FILE_BYTES) return fail("The file is too large to be a Storyline backup.");
  let file;
  try { file = JSON.parse(text.replace(/^﻿/, "")); } catch (e) { return fail(`The file is not valid JSON (${e && e.message ? e.message : "it could not be read"}).`); }
  if (!isObject(file)) return fail("The file is not a Storyline backup: it holds no backup object.");
  if (file.app !== APP) return fail(`The file is not a Storyline backup (its app is ${JSON.stringify(file.app ?? null)}).`);
  if (!Number.isInteger(file.schema)) return fail("The backup has no schema number, so it can't be read safely.");
  if (file.schema > SCHEMA) return fail(`This backup was made by a newer Storyline (schema ${file.schema}); this studio reads schema ${SCHEMA}. Nothing was changed.`);
  if (file.schema < 1) return fail(`The backup's schema ${file.schema} is not one Storyline ever wrote. Nothing was changed.`);
  if (!isObject(file.keys)) return fail("The backup has no keys to restore.");
  const keys = {};
  const skipped = [];
  for (const [key, value] of Object.entries(file.keys)) {
    if (!isKnown(key) || !SPEC[key].durable) { warnings.push(`${key} is not something this studio restores, so it is ignored.`); continue; }
    const problems = validate(key, value);
    if (problems.length) { skipped.push(key); warnings.push(`${labelOf(key)} is not restored (${problems.slice(0, 3).join("; ")}); your current one stays.`); continue; }
    keys[key] = value;
  }
  if (!Object.keys(keys).length) errors.push("The backup holds nothing that can be restored.");
  const at = typeof file.exportedAt === "string" && !Number.isNaN(Date.parse(file.exportedAt)) ? file.exportedAt : null;
  if (!at) warnings.push("The backup does not say when it was made.");
  if (errors.length) return { ok: false, data: null, errors, warnings };
  return { ok: true, data: { schema: file.schema, exportedAt: at, keys, skipped, summary: summarize(keys) }, errors, warnings };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Keys a restore never removes when the backup lacks them: the kept previous storyboard (a safety copy an older backup
// knows nothing about), the writer's name and the narrator voice (this browser's, not the story's). A backup that
// holds one still replaces it.
export const KEEP_IF_ABSENT = Object.freeze(new Set([KEYS.storyboardPrev, KEYS.demoUser, KEYS.voice]));

// What a restore would change, from the current keys (parsed, as buildBackup(...).keys holds them) to the backup's
// (parseBackup(...).data). A durable key the backup lacks is removed on restore, unless it was skipped as damaged or
// is in KEEP_IF_ABSENT (then it is listed as kept).
// Returns { changed, added, removed, kept, unchanged, words: { current, incoming, delta }, current, incoming, lines }:
// the first four are lists of labels, lines are plain sentences for the confirm panel.
export function diffBackup(current, incoming) {
  const cur = current || {};
  const inc = (incoming && incoming.keys) || {};
  const skipped = new Set((incoming && incoming.skipped) || []);
  const changed = [], added = [], removed = [], kept = [];
  let unchanged = 0;
  for (const key of DURABLE) {
    if (skipped.has(key)) continue;
    const has = own(cur, key);
    const will = own(inc, key);
    if (has && will) { if (same(cur[key], inc[key])) unchanged++; else changed.push(labelOf(key)); }
    else if (will) added.push(labelOf(key));
    else if (has && KEEP_IF_ABSENT.has(key)) kept.push(labelOf(key));
    else if (has) removed.push(labelOf(key));
  }
  const now = summarize(cur);
  const then = summarize(inc);
  const delta = then.words - now.words;
  const sign = (n) => (n > 0 ? `${n.toLocaleString("en-US")} more` : n < 0 ? `${(-n).toLocaleString("en-US")} fewer` : "no change");
  const lines = [
    `Episode 1: ${now.words.toLocaleString("en-US")} words now, ${then.words.toLocaleString("en-US")} in the backup (${sign(delta)}).`,
    `Episodes in the series map: ${now.episodes} now, ${then.episodes} in the backup.`,
    `Story bible entries: ${now.bible} now, ${then.bible} in the backup.`,
  ];
  if (changed.length) lines.push(`Replaced: ${changed.join(", ")}.`);
  if (added.length) lines.push(`Added: ${added.join(", ")}.`);
  if (removed.length) lines.push(`Removed (not in the backup): ${removed.join(", ")}.`);
  if (kept.length) lines.push(`Kept as they are (not in the backup): ${kept.join(", ")}.`);
  if (!changed.length && !added.length && !removed.length) lines.push("The backup matches what is saved now.");
  return { changed, added, removed, kept, unchanged, words: { current: now.words, incoming: then.words, delta }, current: now, incoming: then, lines };
}

// The writes a restore makes, in order: [key, value] to write, or [key, null] to remove. Skipped keys are left alone,
// and so are KEEP_IF_ABSENT keys the backup lacks.
export function restorePlan(incoming) {
  const inc = (incoming && incoming.keys) || {};
  const skipped = new Set((incoming && incoming.skipped) || []);
  return DURABLE.filter((k) => !skipped.has(k) && (own(inc, k) || !KEEP_IF_ABSENT.has(k))).map((k) => [k, own(inc, k) ? inc[k] : null]);
}

// The whole write sequence of a restore. With linkOff (the assistant link is on and the writer chose to turn it off),
// the link switch goes to "0" first, so the connector can't replace the restored story at the next link.
export function planRestoreWrites(incoming, { linkOff = false } = {}) {
  return [...(linkOff ? [[KEYS.assistantLink, "0"]] : []), ...restorePlan(incoming)];
}

// Runs a restore's writes, all or nothing. plan: [[key, value | null]] (planRestoreWrites). ops: { write(key, value),
// remove(key), writeRaw(key, raw) }, each returning true when the browser kept it. before: { key: raw string | null }
// read before any write, for every key in the plan (null: the key was not there).
// If any write is refused, every key changed so far is put back as it was, newest first: each step back returns the
// browser to a state it already held, so the undo fits in the space the restore had. The refused key itself is not
// touched (a refused write leaves the stored value as it was). A key that can't be put back on the first pass is tried
// once more at the end; a key that had a value is never removed to make room. Nothing is written when before lacks a
// key of the plan.
// Returns { ok, failedKey, rolledBack, rollbackFailed }: ok true when every write landed; otherwise failedKey is the
// write that was refused (null when before was incomplete), rolledBack is true when every changed key is back as it
// was, and rollbackFailed lists the keys that could not be put back.
export function applyPlan(plan, ops, before) {
  const steps = Array.isArray(plan) ? plan : [];
  if (!before || steps.some(([k]) => !own(before, k))) return { ok: false, failedKey: null, rolledBack: true, rollbackFailed: [] };
  const changed = [];
  const putBack = (k) => (before[k] == null ? ops.remove(k) : ops.writeRaw(k, before[k]));
  for (const [key, value] of steps) {
    const ok = value === null ? ops.remove(key) : ops.write(key, value);
    if (ok) { if (!changed.includes(key)) changed.push(key); continue; }
    const again = [...changed].reverse().filter((k) => !putBack(k));
    const rollbackFailed = again.filter((k) => !putBack(k));
    return { ok: false, failedKey: key, rolledBack: rollbackFailed.length === 0, rollbackFailed };
  }
  return { ok: true, failedKey: null, rolledBack: false, rollbackFailed: [] };
}
