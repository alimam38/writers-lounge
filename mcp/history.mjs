// The series' history as changes: the rules, with no file access. Pure, so mcp/history.test.mjs tests every function
// directly; mcp/storyline-mcp.mjs keeps the history this way and mcp/restore.mjs reads it (docs/decisions/0008).
//
// history is newest first, at most 20 entries. The newest entry is whole: the series as it was before the latest change
// (every episode, the board, the bible, the ledger, the contest brief, who and when, and its version). Every older entry
// is a diff entry:
//   { kind: "diff", of: <its version>, at, by, note, base: <fingerprint of the entry just newer>, patch: <diff> }
// patch is what to change in the entry just newer than it to get it back. So an entry is rebuilt by starting from the
// newest and applying each patch in turn, down to it, and a patch is applied only to the entry whose fingerprint base
// names. A diff entry has no top-level version on purpose: a connector from before this change reads only the history
// entries that have an integer version, so it passes over every diff entry instead of reading it as an entry with no
// episodes and no ledger (which it could restore from). A history written before this (every entry whole), or one an
// older connector added a whole entry to, is read the same way: a whole entry is taken as it is, and compactHistory
// rewrites such a history, newest whole and the rest as diff entries, only when the rewrite rebuilds every entry
// exactly. A diff entry in the shape this branch first wrote ({ version, ..., base, diff }, never released) is read too,
// and rewritten the same way.
//
// A diff is JSON:
//   { op: "set", v }                         the value v, whole
//   { op: "obj", set: { key: diff }, del: [keys] }  an object: these keys changed (or are new), these went
//   { op: "arr", n, p, s, put: [values] }     a list of n items: keep the first p and the last s, put these between
//   { op: "arr", n, p, s, each: [diff|null] } the same, with the middle as long as before: each item changed (null: not)
//   { op: "str", n, p, s, v }                 a text of n characters: keep the first p and the last s, v between
// apply checks n and the kinds, and decodeHistory checks base, so a diff applied to the wrong entry is refused instead of
// building a wrong series. Keys are read as the object's own (a key such as "constructor" or "__proto__" is data).

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const has = (o, k) => own(o, k) && o[k] !== undefined;
// Set a key as plain data, even "__proto__".
const put = (o, k, v) => { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); return o; };

// The fields of a whole entry that are not the series (a diff entry keeps them beside its patch, the version as of), so
// the history can be listed and searched without rebuilding it.
export const ENTRY_META = Object.freeze(["version", "at", "by", "note"]);
const DIFF_META = Object.freeze(["at", "by", "note"]);
const MIN_TEXT_DIFF = 64; // a text shorter than this is stored whole when it changes

// Equal as JSON would say: undefined object fields count as absent; key order does not matter.
export function same(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!same(a[i] ?? null, b[i] ?? null)) return false;
    return true;
  }
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    if (ka.length !== kb.length) return false;
    for (const k of ka) if (!has(b, k) || !same(a[k], b[k])) return false;
    return true;
  }
  return false; // two different primitives (NaN is not JSON)
}

// A fingerprint of a value whatever the order of its keys: FNV-1a (32-bit) over its JSON with keys sorted, 8 hex digits.
const sorted = (v) => {
  if (Array.isArray(v)) return v.map((x) => sorted(x === undefined ? null : x));
  if (!isObj(v)) return v;
  const out = {};
  for (const k of Object.keys(v).sort()) if (v[k] !== undefined) put(out, k, sorted(v[k]));
  return out;
};
export function fingerprint(v) {
  const t = JSON.stringify(sorted(v)) ?? "null";
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

const size = (v) => JSON.stringify(v ?? null).length;
const whole = (v) => ({ op: "set", v: v === undefined ? null : v });

// The cut points of two texts: the length of their common start, then of their common end (not overlapping it). A cut
// never falls between the two halves of a surrogate pair, so the middle is always whole characters.
function textCut(a, b) {
  const max = Math.min(a.length, b.length);
  let p = 0;
  while (p < max && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  if (p > 0 && p < max && isHigh(a.charCodeAt(p - 1))) p--;
  let s = 0;
  while (s < max - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
  if (s > 0 && s < max - p && isLow(a.charCodeAt(a.length - s))) s--;
  return { p, s };
}
const isHigh = (c) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c) => c >= 0xdc00 && c <= 0xdfff;

// What to change in a to get b, or undefined when they are equal. b is any JSON value.
export function diff(a, b) {
  if (same(a, b)) return undefined;
  let d;
  if (typeof a === "string" && typeof b === "string" && b.length >= MIN_TEXT_DIFF) {
    const { p, s } = textCut(a, b);
    d = { op: "str", n: a.length, p, s, v: b.slice(p, b.length - s) };
  } else if (Array.isArray(a) && Array.isArray(b)) {
    const max = Math.min(a.length, b.length);
    let p = 0;
    while (p < max && same(a[p] ?? null, b[p] ?? null)) p++;
    let s = 0;
    while (s < max - p && same(a[a.length - 1 - s] ?? null, b[b.length - 1 - s] ?? null)) s++;
    const midA = a.slice(p, a.length - s);
    const midB = b.slice(p, b.length - s).map((v) => (v === undefined ? null : v));
    d = { op: "arr", n: a.length, p, s, put: midB };
    if (midA.length === midB.length) {
      const each = midA.map((v, i) => diff(v ?? null, midB[i]) ?? null);
      const alt = { op: "arr", n: a.length, p, s, each };
      if (size(alt) < size(d)) d = alt;
    }
  } else if (isObj(a) && isObj(b)) {
    const set = {};
    const del = [];
    for (const k of Object.keys(a)) if (a[k] !== undefined && !has(b, k)) del.push(k);
    for (const k of Object.keys(b)) {
      if (b[k] === undefined) continue;
      const c = has(a, k) ? diff(a[k], b[k]) : whole(b[k]);
      if (c !== undefined) put(set, k, c);
    }
    d = { op: "obj", ...(Object.keys(set).length ? { set } : {}), ...(del.length ? { del } : {}) };
  } else return whole(b);
  return size(d) < size(b) + 16 ? d : whole(b);
}

class DiffMismatch extends Error {}
const mismatch = (what) => { throw new DiffMismatch(`the stored change does not fit (${what})`); };

// a with the diff d applied (a is not changed; unchanged parts are shared). undefined d: a as it is.
export function apply(d, a) {
  if (d === undefined || d === null) return a;
  if (!isObj(d)) mismatch("not a change");
  switch (d.op) {
    case "set": return d.v;
    case "str": {
      if (typeof a !== "string" || a.length !== d.n || typeof d.v !== "string") mismatch("text");
      if (!fits(d.p, d.s, a.length)) mismatch("text cut");
      return a.slice(0, d.p) + d.v + a.slice(a.length - d.s);
    }
    case "arr": {
      if (!Array.isArray(a) || a.length !== d.n || !fits(d.p, d.s, a.length)) mismatch("list");
      const mid = a.slice(d.p, a.length - d.s);
      let next;
      if (Array.isArray(d.put)) next = d.put;
      else if (Array.isArray(d.each) && d.each.length === mid.length) next = mid.map((v, i) => apply(d.each[i], v));
      else mismatch("list middle");
      return [...a.slice(0, d.p), ...next, ...a.slice(a.length - d.s)];
    }
    case "obj": {
      if (!isObj(a)) mismatch("object");
      const del = new Set(Array.isArray(d.del) ? d.del : []);
      const set = isObj(d.set) ? d.set : {};
      const out = {};
      for (const k of Object.keys(a)) if (!del.has(k)) put(out, k, own(set, k) ? apply(set[k], a[k]) : a[k]);
      for (const k of Object.keys(set)) if (!own(a, k)) {
        if (!isObj(set[k]) || set[k].op !== "set") mismatch(`new field ${k}`);
        put(out, k, set[k].v);
      }
      return out;
    }
    default: return mismatch(`unknown op ${JSON.stringify(d.op)}`);
  }
}
const fits = (p, s, n) => Number.isInteger(p) && Number.isInteger(s) && p >= 0 && s >= 0 && p + s <= n;

// ---------- the history ----------
// A diff entry as stored now, and in the shape this branch first wrote (version at the top, diff for patch): both read.
const isOwnDiff = (h) => isObj(h) && h.kind === "diff" && isObj(h.patch) && typeof h.patch.op === "string";
const isDraftDiff = (h) => isObj(h) && !own(h, "kind") && isObj(h.diff) && typeof h.diff.op === "string";
export const isDiffEntry = (h) => isOwnDiff(h) || isDraftDiff(h);
// A diff entry's parts, whichever shape: { meta: { version, at, by, note }, base, patch }.
const partsOf = (h) => {
  const meta = {};
  const version = isOwnDiff(h) ? h.of : h.version;
  if (version !== undefined) meta.version = version;
  for (const k of DIFF_META) if (has(h, k)) meta[k] = h[k];
  return { meta, base: h.base, patch: isOwnDiff(h) ? h.patch : h.diff };
};
const bodyOf = (h) => {
  const out = {};
  for (const k of Object.keys(h)) if (!ENTRY_META.includes(k) && h[k] !== undefined) put(out, k, h[k]);
  return out;
};
const metaOf = (h) => Object.fromEntries(ENTRY_META.filter((k) => has(h, k)).map((k) => [k, h[k]]));
// The version, at, by and note of any stored entry, whole or diff, without rebuilding it (the list of restore points
// and the unchecked-edit warning read these). {} for anything that is not an entry.
export const entryMeta = (h) => (!isObj(h) ? {} : isDiffEntry(h) ? partsOf(h).meta : metaOf(h));

// The older entry stored against the newer one: kind "diff", its version as of, its at, by and note, base (the newer
// one's body's fingerprint) and, as patch, the diff from the newer one's body to its own.
export function encodeEntry(newer, older) {
  const from = bodyOf(newer);
  const { version, ...meta } = metaOf(older);
  return { kind: "diff", ...(version !== undefined ? { of: version } : {}), ...meta, base: fingerprint(from), patch: diff(from, bodyOf(older)) ?? { op: "obj" } };
}

// Every entry rebuilt whole, in order: [{ ok: true, entry, stored: "whole" | "diff" } or { ok: false, error, raw }].
// An entry that is not an object is passed through as not ok. A diff entry whose newer neighbour could not be rebuilt,
// whose base names another entry, or whose diff does not fit it, is not ok either (and so is every diff entry after it,
// down to the next whole one).
export function decodeHistory(history) {
  const out = [];
  let newer = null;
  for (const h of Array.isArray(history) ? history : []) {
    if (!isObj(h)) { out.push({ ok: false, error: "it is not a history entry", raw: h }); newer = null; continue; }
    if (!isDiffEntry(h)) { out.push({ ok: true, entry: h, stored: "whole" }); newer = h; continue; }
    if (!newer) { out.push({ ok: false, error: "the entry it is stored against could not be read", raw: h }); continue; }
    try {
      const from = bodyOf(newer);
      const d = partsOf(h);
      if (d.base !== fingerprint(from)) mismatch("it was stored against another entry than the one before it now");
      const body = apply(d.patch, from);
      if (!isObj(body)) mismatch("not a series");
      const entry = { ...body, ...d.meta };
      out.push({ ok: true, entry, stored: "diff" });
      newer = entry;
    } catch (e) {
      if (!(e instanceof DiffMismatch)) throw e;
      out.push({ ok: false, error: e.message, raw: h });
      newer = null;
    }
  }
  return out;
}

// The entries rebuilt whole, those that could be (the ones that can't are left out). For listing and restoring.
export const historyEntries = (history) => decodeHistory(history).filter((d) => d.ok).map((d) => d.entry);

// True when the history has a whole entry below the newest (written before history was kept as changes, or added to by
// an older connector) or a diff entry in the first shape. compactHistory then rewrites it.
export const needsCompaction = (history) => Array.isArray(history) && history.some((h, i) => i > 0 && isObj(h) && !isOwnDiff(h));

// The same history with the newest entry whole and every other one a diff against the one just newer. An entry that
// can't be rebuilt is kept exactly as it was, and so is the one after it (its base is unknown). The rewrite is checked
// before it is used: every entry rebuilt from it must equal the same entry rebuilt from the history as it was, else the
// history is returned unchanged. changed: whether any entry was rewritten. encode is encodeEntry (a test passes another,
// to check that a rewrite which would not rebuild exactly is never used).
export function compactHistory(history, encode = encodeEntry) {
  const list = Array.isArray(history) ? history : [];
  const dec = decodeHistory(list);
  let changed = false;
  const out = list.map((h, i) => {
    if (i === 0 || !dec[i].ok || !dec[i - 1].ok) return h;
    if (isOwnDiff(h)) return h; // already stored against its newer neighbour
    changed = true;
    return encode(dec[i - 1].entry, dec[i].entry);
  });
  if (!changed) return { history: list, changed: false };
  const check = decodeHistory(out);
  const exact = check.length === dec.length && check.every((c, i) => c.ok === dec[i].ok && (!c.ok || same(c.entry, dec[i].entry)));
  return exact ? { history: out, changed: true } : { history: list, changed: false };
}

// The history after a change: prev (the series as it was, whole) in front, the old newest entry stored as a diff
// against it, the rest as they were, at most max entries (the oldest go). A diff entry in front (its newer neighbour is
// gone, so it can't be read) stays as it is: its base names that lost entry, not prev, so it still reads as unreadable.
export function pushHistory(prev, history, max) {
  const list = Array.isArray(history) ? history : [];
  const head = list[0];
  const rest = isObj(head) && !isDiffEntry(head) ? [encodeEntry(prev, head), ...list.slice(1)] : list;
  return [prev, ...rest].slice(0, max);
}
