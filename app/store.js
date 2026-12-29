// The browser's side of the studio's saved data: the one place that reads and writes localStorage keys.
// The key list, how each is stored and its checks live in lib/store-core.mjs (pure, tested in Node);
// this file only adds window.localStorage. Nothing here throws: a browser that refuses to store
// (quota full, storage blocked, private mode) makes write() return false, so the page can say NOT SAVED.
// The episodes live in one document (storyline-series, lib/series-doc.mjs); ensureSeriesDoc makes it from the older
// keys the first time a page loads, and updateSeriesDoc changes it. The older keys (legacy in the registry) are only
// read: write, writeRaw and remove refuse them.

import { KEYS, DURABLE, LEGACY, isKnown, isLegacy, serialize, deserialize } from "./lib/store-core.mjs";
import { migrateToSeriesDoc, validateDoc } from "./lib/series-doc.mjs";
import { mergeNotes, appendNote } from "./lib/doc-merge.mjs";

export { KEYS };

function storage() {
  try { return typeof window !== "undefined" && window.localStorage ? window.localStorage : null; } catch { return null; }
}

// The raw stored string, or null when missing or unreadable.
export function readRaw(key) {
  const ls = storage();
  if (!ls || !isKnown(key)) return null;
  try { return ls.getItem(key); } catch { return null; }
}

// The raw stored string, telling a missing key ({ ok: true, raw: null }) from one the browser would not read
// ({ ok: false }). A restore reads every key it touches this way first, so it can put each back exactly.
export function readRawStrict(key) {
  const ls = storage();
  if (!ls || !isKnown(key)) return { ok: false, raw: null };
  try { return { ok: true, raw: ls.getItem(key) }; } catch { return { ok: false, raw: null }; }
}

// Put a raw stored string back as it was (a restore's undo). true when the browser kept it.
export function writeRaw(key, raw) {
  const ls = storage();
  if (!ls || !isKnown(key) || typeof raw !== "string") return false;
  if (isLegacy(key)) { warn(`${key} is read only`); return false; }
  try { ls.setItem(key, raw); return true; } catch (e) { warn(`${key} not put back (${e && e.name ? e.name : e})`); return false; }
}

// The stored value (text keys as text, JSON keys parsed), or `fallback` when it is missing or unreadable.
export function read(key, fallback = null) {
  const raw = readRaw(key);
  if (raw == null) return fallback;
  const r = deserialize(key, raw);
  return r.ok ? r.value : fallback;
}

// Store a value (null or undefined removes the key). true when the browser kept it, false otherwise.
export function write(key, value) {
  if (isLegacy(key)) { warn(`${key} is read only`); return false; }
  const s = serialize(key, value);
  if (!s.ok) { warn(s.error); return false; }
  if (s.raw === null) return remove(key);
  const ls = storage();
  if (!ls) return false;
  try { ls.setItem(key, s.raw); return true; } catch (e) { warn(`${key} not saved (${e && e.name ? e.name : e})`); return false; }
}

export function remove(key) {
  const ls = storage();
  if (!ls || !isKnown(key) || isLegacy(key)) return false;
  try { ls.removeItem(key); return true; } catch { return false; }
}

// Every durable key that is present, as its raw stored string: what a backup is built from.
export function snapshot() {
  const out = {};
  for (const key of DURABLE) {
    const raw = readRaw(key);
    if (raw != null) out[key] = raw;
  }
  return out;
}

// ---------- the episodes document ----------

// The older keys as stored, for the migration (raw text, missing keys left out).
function legacySnapshot() {
  const out = {};
  for (const key of LEGACY) { const raw = readRaw(key); if (raw != null) out[key] = raw; }
  return out;
}

// The stored document: { ok: true, doc } (doc null when there is none yet) or { ok: false, error } when it is there but
// can't be read or has the wrong shape (then nothing may write over it; a backup restore puts a sound one back).
export function readSeriesDoc() {
  const raw = readRaw(KEYS.series);
  if (raw == null) return { ok: true, doc: null };
  const r = deserialize(KEYS.series, raw);
  if (!r.ok) return { ok: false, doc: null, error: r.error };
  const problems = validateDoc(r.value);
  return problems.length ? { ok: false, doc: null, error: problems[0] } : { ok: true, doc: r.value };
}

// The document to show, without writing anything: the stored one when it is sound; with none stored yet, the one the
// older keys migrate to, made in memory only (the editor stores it, through ensureSeriesDoc, when it first opens).
// Returns { ok, doc, stored, damaged, error }: stored says the doc is the stored one; a stored document that can't be
// read gives ok false, damaged true and the migrated copy to show. The dashboard, the series map and the Sherpa pack
// read through here, so opening them in an empty browser writes nothing.
export function viewSeriesDoc() {
  const stored = readSeriesDoc();
  if (!stored.ok) return { ok: false, damaged: true, stored: false, doc: migrateToSeriesDoc(legacySnapshot()), error: stored.error };
  if (stored.doc) return { ok: true, damaged: false, stored: true, doc: stored.doc };
  return { ok: true, damaged: false, stored: false, doc: migrateToSeriesDoc(legacySnapshot()) };
}

// True when the document as stored now reads back exactly as `doc` was written.
const readsBack = (doc) => readRaw(KEYS.series) === serialize(KEYS.series, doc).raw;

// The document every page works from, made on the first load after the update. Returns { ok, doc, migrated, error }:
// - a sound stored document is used as it is (stamped with migratedAt if a first stamp did not land);
// - with none stored, it is made from the older keys (migrateToSeriesDoc), written, read back and compared, and only
//   then stamped with migratedAt (written and read back again). The migrated document is checked (validateDoc) before
//   the first write, and one with problems is not written. The older keys are never touched, so a failed step loses
//   nothing: the next load tries again, and until then the page has the document in memory (ok false says so);
// - a stored document that can't be read is not written over: ok false, damaged true, and the page gets a copy made
//   from the older keys to show (every update is refused until a restore puts a sound document back).
export function ensureSeriesDoc({ now = new Date() } = {}) {
  const at = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const stored = readSeriesDoc();
  if (!stored.ok) return { ok: false, damaged: true, migrated: false, doc: migrateToSeriesDoc(legacySnapshot(), { now }), error: stored.error };
  if (stored.doc) {
    if (stored.doc.migratedAt) return { ok: true, migrated: false, doc: stored.doc };
    const stamped = { ...stored.doc, migratedAt: at };
    return write(KEYS.series, stamped) && readsBack(stamped) ? { ok: true, migrated: false, doc: stamped } : { ok: true, migrated: false, doc: stored.doc };
  }
  const doc = migrateToSeriesDoc(legacySnapshot(), { now });
  const problems = validateDoc(doc);
  if (problems.length) { warn(`episodes not saved: the migrated document is not sound (${problems[0]})`); return { ok: false, migrated: false, doc, error: "Your episodes could not be made from what this browser holds, so nothing here is saved." }; }
  if (!write(KEYS.series, doc) || !readsBack(doc)) return { ok: false, migrated: false, doc, error: "This browser refused to save your episodes." };
  const stamped = { ...doc, migratedAt: at };
  if (write(KEYS.series, stamped) && readsBack(stamped)) return { ok: true, migrated: true, doc: stamped };
  return { ok: true, migrated: true, doc };
}

// Change the document: it is read again from storage now (so another tab's change to another episode is kept), fn
// gets it and returns { ok, doc, error } (the lib/series-doc.mjs functions do; lib/doc-merge.mjs mergeEpisodePatch also
// reports conflicts), and the result is checked and stored.
// With no document stored yet, fn gets opts.fallback when it is a sound document (the one the page showed from
// viewSeriesDoc, so its ids are the ones the page knows), else the one made from the older keys.
// opts.beforeWrite(out), when given, runs after the check and before the write (the editor copies another tab's text
// into Notes there); when it returns false nothing is written, so a copy that did not land never loses that text.
// Returns { ok, doc, error, reason, episode, conflicts }; never throws. reason (when not ok) says why: "damaged" (the
// stored document can't be read), "rejected" (fn refused, or the result is not a sound document: for a save, the
// episode is gone) or "refused" (the browser would not store it, or would not store the copy into Notes first).
export function updateSeriesDoc(fn, opts = {}) {
  const stored = readSeriesDoc();
  if (!stored.ok) { warn(`episodes not saved: the stored document can't be read (${stored.error})`); return { ok: false, doc: null, error: stored.error, reason: "damaged" }; }
  const fallback = opts && opts.fallback;
  const base = stored.doc || (fallback && validateDoc(fallback).length === 0 ? fallback : migrateToSeriesDoc(legacySnapshot()));
  let out;
  try { out = fn(base); } catch (e) { return { ok: false, doc: base, error: e && e.message ? e.message : String(e), reason: "rejected" }; }
  if (!out || !out.ok) return { ok: false, doc: base, error: (out && out.error) || "not changed", reason: "rejected" };
  const problems = validateDoc(out.doc);
  if (problems.length) { warn(`episodes not saved: ${problems[0]}`); return { ok: false, doc: base, error: problems[0], reason: "rejected" }; }
  const before = opts && typeof opts.beforeWrite === "function" ? opts.beforeWrite : null;
  let copied = true;
  if (before) { try { copied = before(out) !== false; } catch { copied = false; } }
  if (!copied) { warn("episodes not saved: another tab's text could not be kept in Notes first"); return { ok: false, doc: base, error: "Another tab's text could not be kept in Notes, so this save was not made.", reason: "refused" }; }
  return write(KEYS.series, out.doc) ? { ok: true, doc: out.doc, episode: out.episode, conflicts: out.conflicts || [] } : { ok: false, doc: base, error: "This browser refused to save your episodes.", reason: "refused" };
}

// ---------- Notes, shared by every tab ----------

// Save this tab's Notes without writing over another tab's: what is stored is read again now and put together with
// this tab's by lib/doc-merge.mjs mergeNotes (base: the Notes as this tab last stored or took them in). Notes that
// can't be read are not written over. Returns { ok, notes }: notes is what is stored now (what this tab should show
// and keep as its base), or, when ok is false, what was stored before (null when it could not be read).
export function saveNotes({ base, mine, time = "" }) {
  const cur = readRawStrict(KEYS.notes);
  if (!cur.ok) return { ok: false, notes: null };
  const stored = cur.raw == null ? "" : cur.raw;
  const next = mergeNotes({ base, mine, stored, time });
  if (next === stored) return { ok: true, notes: stored };
  return write(KEYS.notes, next) ? { ok: true, notes: next } : { ok: false, notes: stored };
}

// Add an entry at the end of the stored Notes (read again now), as one write. Returns { ok, notes } as saveNotes does.
export function appendToNotes(entry) {
  const cur = readRawStrict(KEYS.notes);
  if (!cur.ok) return { ok: false, notes: null };
  const stored = cur.raw == null ? "" : cur.raw;
  const next = appendNote(stored, entry);
  if (next === stored) return { ok: true, notes: stored };
  return write(KEYS.notes, next) ? { ok: true, notes: next } : { ok: false, notes: stored };
}

// Changes made in another tab of this browser: fn({ key, oldValue, newValue }) for the studio's own keys.
// Returns the function that stops listening.
export function subscribe(fn) {
  if (typeof window === "undefined") return () => {};
  const h = (e) => { if (e.key === null || isKnown(e.key)) fn({ key: e.key, oldValue: e.oldValue, newValue: e.newValue }); };
  window.addEventListener("storage", h);
  return () => window.removeEventListener("storage", h);
}

// Ask the browser to keep this site's storage when it runs low on space (it may decline). Asked once per page.
let persisting = null;
export function persist() {
  if (persisting) return persisting;
  persisting = (async () => {
    try {
      const sm = typeof navigator !== "undefined" ? navigator.storage : null;
      if (!sm || typeof sm.persist !== "function") return null;
      if (typeof sm.persisted === "function" && (await sm.persisted())) return true;
      return await sm.persist();
    } catch { return null; }
  })();
  return persisting;
}

function warn(msg) {
  try { if (typeof console !== "undefined") console.warn("[storyline] " + msg); } catch {}
}
