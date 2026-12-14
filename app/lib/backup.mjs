// Backups of the studio's saved data: one JSON file the writer downloads, and reads back to restore. Pure: it works
// on a snapshot (key -> raw stored string, as app/store.js snapshot() returns) and on file text, never on the browser.
//
// The file: { schema: 2, app: "storyline", exportedAt, summary, keys }. keys holds every durable key that was present
// (lib/store-core.mjs DURABLE), JSON keys parsed and text keys as text, so the file reads plainly and restores exactly.
// The episodes are one key, storyline-series (lib/series-doc.mjs). For one release the file also carries the older
// episode keys (legacy in the registry) as a copy of the document's first episode (legacyView), for readers that only
// know them (the connector's restore_series); a restore never writes them. summary is for people (title, words, each
// episode) and is ignored on restore.
// A schema 1 file (made before the document) still restores: its episode keys are migrated into the document by the
// same function the studio uses on its first load (migrateToSeriesDoc).

import { KEYS, SPEC, DURABLE, RESTORABLE, LEGACY, isKnown, isLegacy, labelOf, deserialize, validate, byteLength } from "./store-core.mjs";
import { isObject } from "./shapes.mjs";
import { migrateToSeriesDoc, validateDoc, legacyView, summarize as summarizeDoc } from "./series-doc.mjs";

export const SCHEMA = 2;
export const APP = "storyline";
export const CONFIRM_WORD = "RESTORE";
const MAX_FILE_BYTES = 20 * 1024 * 1024; // far above anything a browser's storage holds; a bigger file is not a backup

const pad = (n) => String(n).padStart(2, "0");
// storyline-backup-YYYY-MM-DD-HHMM.json, in the local time of the date given.
export function backupFileName(date = new Date()) {
  return `storyline-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.json`;
}

export const countWords = (t) => (typeof t === "string" ? (t.match(/\S+/g) || []).length : 0);

// The episodes document of a set of parsed keys: the sound storyline-series it holds, else the one its older episode
// keys migrate to (with fixed ids and time: it is only counted, never stored).
function docOf(keys) {
  const d = keys && keys[KEYS.series];
  if (d !== undefined && validateDoc(d).length === 0) return d;
  let n = 0;
  return migrateToSeriesDoc(keys || {}, { now: 0, newId: () => `counted-${++n}` });
}

// Title, words and episodes of a set of parsed keys. meta.title wins (the page knows the studio's own title rule).
// words is every episode's words together; perEpisode lists each episode (n, title, words, status) in order.
export function summarize(keys, meta = {}) {
  const doc = docOf(keys);
  const s = summarizeDoc(doc);
  const withPlan = doc.episodes.find((e) => isObject(e.plan));
  const plan = withPlan ? withPlan.plan : null;
  const board = isObject(keys[KEYS.storyboard]) ? keys[KEYS.storyboard] : null;
  const idea = board && isObject(board.answers) && typeof board.answers.idea === "string" ? board.answers.idea.trim() : "";
  const title = (typeof meta.title === "string" && meta.title.trim()) || (plan && isObject(plan.idea) && typeof plan.idea.title === "string" && plan.idea.title)
    || (idea ? idea.split(/\s+/).slice(0, 6).join(" ") : "") || "Untitled series";
  return {
    title,
    episodeTitle: doc.episodes[0].title,
    words: s.totalWords,
    episodes: s.count,
    planned: s.count - s.written,
    finished: s.finished,
    publishedWords: s.publishedWords,
    bible: Array.isArray(keys[KEYS.bible]) ? keys[KEYS.bible].length : 0,
    perEpisode: s.episodes.map(({ n, title: t, words, status }) => ({ n, title: t, words, status })),
  };
}

// snapshot: { key: raw string } (anything not durable is left out). meta: { exportedAt?: Date | ISO text, title? }.
// Returns { schema, app, exportedAt, keys, summary, text, bytes, fileName, warnings }: text is the file's content and
// bytes its size in UTF-8. A JSON key whose stored text doesn't parse is left out, with a warning.
// The episodes go in as the stored document; when the browser never stored one, as the document its older keys
// migrate to, but only when it holds one of them (an episode key, the plan, planned episodes, review state): an empty
// browser backs up nothing (keys is {}), so the panel can say nothing is saved yet. The older episode keys go in as the
// copy legacyView makes of that document. A stored document that can't be read is left out with a warning, and the
// older keys then go in as they are stored.
export function buildBackup(snapshot, meta = {}) {
  const when = meta.exportedAt instanceof Date ? meta.exportedAt : meta.exportedAt ? new Date(meta.exportedAt) : new Date();
  const exportedAt = Number.isNaN(when.getTime()) ? new Date().toISOString() : when.toISOString();
  const read = {};
  const warnings = [];
  for (const key of DURABLE) {
    const raw = snapshot && Object.prototype.hasOwnProperty.call(snapshot, key) ? snapshot[key] : undefined;
    if (raw == null) continue;
    const r = deserialize(key, raw);
    if (r.ok) read[key] = r.value;
    else warnings.push(`${labelOf(key)} could not be read, so it is not in the backup (${r.error}).`);
  }
  const storedRaw = snapshot && snapshot[KEYS.series] != null;
  let doc = null;
  if (read[KEYS.series] !== undefined) {
    const problems = validateDoc(read[KEYS.series]);
    if (problems.length) { warnings.push(`${labelOf(KEYS.series)} could not be read, so it is not in the backup (${problems[0]}).`); delete read[KEYS.series]; }
    else doc = read[KEYS.series];
  } else if (!storedRaw && LEGACY.some((k) => own(read, k))) doc = migrateToSeriesDoc(read, { now: when });
  const merged = doc
    ? { ...Object.fromEntries(Object.entries(read).filter(([k]) => !isLegacy(k))), [KEYS.series]: doc, ...legacyView(doc) }
    : read;
  const keys = {};
  for (const key of DURABLE) if (Object.prototype.hasOwnProperty.call(merged, key)) keys[key] = merged[key];
  const summary = summarize(keys, meta);
  const file = { schema: SCHEMA, app: APP, exportedAt, summary, keys };
  const text = JSON.stringify(file, null, 2) + "\n";
  return { ...file, text, bytes: byteLength(text), fileName: backupFileName(Number.isNaN(when.getTime()) ? new Date() : when), warnings };
}

// Read a backup file's text. { ok, data, errors, warnings }: data is { schema, exportedAt, keys, skipped, summary } when
// ok. errors stop a restore (not a backup, a newer or unknown schema, nothing in it). A key whose value has the wrong
// shape is not restored (it goes in skipped, and the writer's current value for it stays), with a warning naming it;
// a key this studio doesn't keep is ignored, with a warning.
// Schemas 1 and 2 are read. When the file holds no episodes document (a schema 1 file, or one edited by hand), data.keys
// gets the one its older episode keys migrate to, as the studio made its own on the first load; with none of those
// either, the restored series is one empty episode, as a schema 1 restore without them always emptied Episode 1. A
// document skipped as damaged is not replaced, so the writer's current episodes stay. The older keys stay in data.keys
// (for the summary and the connector) but are never written.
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
  if (file.schema > SCHEMA) return fail(`This backup was made by a newer Storyline (schema ${file.schema}); this studio reads schemas 1 and ${SCHEMA}. Nothing was changed.`);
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
  if (!errors.length && !(KEYS.series in keys) && !skipped.includes(KEYS.series)) keys[KEYS.series] = migrateToSeriesDoc(keys);
  const at = typeof file.exportedAt === "string" && !Number.isNaN(Date.parse(file.exportedAt)) ? file.exportedAt : null;
  if (!at) warnings.push("The backup does not say when it was made.");
  if (errors.length) return { ok: false, data: null, errors, warnings };
  return { ok: true, data: { schema: file.schema, exportedAt: at, keys, skipped, summary: summarize(keys) }, errors, warnings };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const fmt = (n) => n.toLocaleString("en-US");
const wordsN = (n) => `${fmt(n)} ${n === 1 ? "word" : "words"}`;

// Keys a restore never removes when the backup lacks them: the kept previous storyboard (a safety copy an older backup
// knows nothing about), the writer's name and the narrator voice (this browser's, not the story's), and the contest
// brief (a backup made before the brief existed must not delete one the writer has since saved). A backup that holds
// one still replaces it.
export const KEEP_IF_ABSENT = Object.freeze(new Set([KEYS.storyboardPrev, KEYS.demoUser, KEYS.voice, KEYS.contest]));

// What a restore would change, from the current keys (parsed, as buildBackup(...).keys holds them) to the backup's
// (parseBackup(...).data). A restorable key the backup lacks is removed on restore, unless it was skipped as damaged or
// is in KEEP_IF_ABSENT (then it is listed as kept). The older episode keys are never written, so they are not listed.
// The first lines go episode by episode, matched by number: the words now and in the backup.
// Returns { changed, added, removed, kept, unchanged, words: { current, incoming, delta }, current, incoming, lines }:
// the first four are lists of labels, words are every episode's words together, lines are plain sentences for the
// confirm panel.
export function diffBackup(current, incoming) {
  const cur = current || {};
  const inc = (incoming && incoming.keys) || {};
  const skipped = new Set((incoming && incoming.skipped) || []);
  const changed = [], added = [], removed = [], kept = [];
  let unchanged = 0;
  for (const key of RESTORABLE) {
    if (skipped.has(key)) continue;
    const has = own(cur, key);
    const will = own(inc, key);
    if (has && will) { if (same(cur[key], inc[key])) unchanged++; else changed.push(labelOf(key)); }
    else if (will) added.push(labelOf(key));
    else if (has && KEEP_IF_ABSENT.has(key)) kept.push(labelOf(key));
    else if (has) removed.push(labelOf(key));
  }
  const now = summarize(cur);
  // A document skipped as damaged is not restored: the episodes stay as they are now.
  const then = skipped.has(KEYS.series) ? { ...summarize(inc), words: now.words, episodes: now.episodes, perEpisode: now.perEpisode } : summarize(inc);
  const delta = then.words - now.words;
  const sign = (n) => (n > 0 ? `${fmt(n)} more` : n < 0 ? `${fmt(-n)} fewer` : "no change");
  const lines = [];
  const count = Math.max(now.perEpisode.length, then.perEpisode.length);
  for (let i = 0; i < count; i++) {
    const a = now.perEpisode[i];
    const b = then.perEpisode[i];
    if (a && b) lines.push(`Episode ${i + 1}: ${wordsN(a.words)} now, ${fmt(b.words)} in the backup (${sign(b.words - a.words)}).`);
    else if (b) lines.push(`Episode ${i + 1}: not here now, ${wordsN(b.words)} in the backup.`);
    else lines.push(`Episode ${i + 1}: ${wordsN(a.words)} now, not in the backup.`);
  }
  lines.push(`Episodes: ${now.episodes} now, ${then.episodes} in the backup.`);
  lines.push(`Story bible entries: ${now.bible} now, ${then.bible} in the backup.`);
  if (changed.length) lines.push(`Replaced: ${changed.join(", ")}.`);
  if (added.length) lines.push(`Added: ${added.join(", ")}.`);
  if (removed.length) lines.push(`Removed (not in the backup): ${removed.join(", ")}.`);
  if (kept.length) lines.push(`Kept as they are (not in the backup): ${kept.join(", ")}.`);
  if (!changed.length && !added.length && !removed.length) lines.push("The backup matches what is saved now.");
  return { changed, added, removed, kept, unchanged, words: { current: now.words, incoming: then.words, delta }, current: now, incoming: then, lines };
}

// The writes a restore makes, in order: [key, value] to write, or [key, null] to remove. Skipped keys are left alone,
// and so are KEEP_IF_ABSENT keys the backup lacks. The older episode keys are never written (the episodes go back as
// the one document).
export function restorePlan(incoming) {
  const inc = (incoming && incoming.keys) || {};
  const skipped = new Set((incoming && incoming.skipped) || []);
  return RESTORABLE.filter((k) => !skipped.has(k) && (own(inc, k) || !KEEP_IF_ABSENT.has(k))).map((k) => [k, own(inc, k) ? inc[k] : null]);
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
