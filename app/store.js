// The browser's side of the studio's saved data: the one place that reads and writes localStorage keys.
// The key list, how each is stored and its checks live in lib/store-core.mjs (pure, tested in Node);
// this file only adds window.localStorage. Nothing here throws: a browser that refuses to store
// (quota full, storage blocked, private mode) makes write() return false, so the page can say NOT SAVED.

import { KEYS, DURABLE, isKnown, serialize, deserialize } from "./lib/store-core.mjs";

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
  const s = serialize(key, value);
  if (!s.ok) { warn(s.error); return false; }
  if (s.raw === null) return remove(key);
  const ls = storage();
  if (!ls) return false;
  try { ls.setItem(key, s.raw); return true; } catch (e) { warn(`${key} not saved (${e && e.name ? e.name : e})`); return false; }
}

export function remove(key) {
  const ls = storage();
  if (!ls || !isKnown(key)) return false;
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
