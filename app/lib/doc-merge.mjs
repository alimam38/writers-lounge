// What two tabs of one browser do when both save: the pure rules, with no browser API and no storage, so the Node
// tests import them (npm run test:series). app/store.js applies them on every save and the episode editor on every
// storage event. Decision record: docs/decisions/0006-two-tab-document-merge.md.
//
// - The episodes document (storyline-series) is changed one episode and one field at a time, on a copy read from
//   storage just before the write (app/store.js updateSeriesDoc). mergeEpisodePatch applies this tab's fields to that
//   fresh copy and reports a conflict for each field another tab changed since this tab last stored or took it in
//   (its base): this tab's value is written, and for text and title the other tab's value is copied into Notes first
//   (conflictNote), as the rule of truth copies a differing text and title into Notes (decision record 0001).
// - Notes (storyline-notes) are one text for the whole browser. They are never written over: mergeNotes puts what this
//   tab typed together with what another tab stored, by appending, and appendNote adds an entry at the end.

import { getEpisode, numberOf, patchEpisode } from "./series-doc.mjs";

const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
const str = (v) => (typeof v === "string" ? v : "");

// The fields whose other-tab value is kept in Notes when this tab's save replaces it: the writer's words. A status,
// plan or review decision changed in two tabs goes to the last save, with nothing copied.
export const NOTED_FIELDS = ["text", "title"];
const DEFAULT_TITLE = "Untitled Episode";

// This tab's change to one episode, applied to the document as stored now. patch: { field: value } (the fields
// patchEpisode takes). base: { field: value } as this tab last stored or took in each field; a field with no base
// (or a base of null or undefined, before the page loaded) is written without a check.
// Returns patchEpisode's { ok, doc, error } plus n (the episode's number, 0 when it is not there) and conflicts:
// [{ field, theirs }] for each field whose stored value is neither the base nor this tab's value. ok false (the
// episode is not there, a field can't be changed) has no conflicts and leaves the document as it was.
export function mergeEpisodePatch(stored, id, patch, base = {}, opts = {}) {
  const ep = getEpisode(stored, id);
  const conflicts = [];
  if (ep) {
    for (const k of Object.keys(patch || {})) {
      if (!own(base, k) || base[k] === null || base[k] === undefined) continue;
      const theirs = ep[k];
      if (!same(theirs, base[k]) && !same(theirs, patch[k])) conflicts.push({ field: k, theirs: theirs === undefined ? null : JSON.parse(JSON.stringify(theirs)) });
    }
  }
  const out = patchEpisode(stored, id, patch, opts);
  return out.ok ? { ...out, n: numberOf(stored, id), conflicts } : { ...out, n: 0, conflicts: [] };
}

// The entry Notes gets for the conflicts on one save: the other tab's text and title, with the episode's number and
// the time. "" when there is nothing to keep (no conflict, or the other value was blank text or the default title).
export function conflictNote(conflicts, { n = 0, time = "" } = {}) {
  const parts = [];
  const ep = n > 0 ? `Episode ${n}` : "This episode";
  const at = time ? ` (${time})` : "";
  for (const c of Array.isArray(conflicts) ? conflicts : []) {
    if (c.field === "text" && str(c.theirs).trim()) parts.push(`${ep} text saved in another tab, replaced by this tab's${at}:\n${c.theirs}`);
    if (c.field === "title" && str(c.theirs).trim() && c.theirs.trim() !== DEFAULT_TITLE) parts.push(`${ep} title saved in another tab, replaced by this tab's: ${c.theirs}`);
  }
  return parts.join("\n\n");
}

// Notes with an entry added at the end, a blank line between (the way the editor has always kept text in Notes).
export function appendNote(notes, entry) {
  const n = str(notes);
  const e = str(entry);
  if (!e) return n;
  return `${n ? n.replace(/\s+$/, "") + "\n\n" : ""}${e}`;
}

// The Notes to store when this tab saves its Notes. base: the Notes as this tab last stored or took them in; mine:
// what this tab shows now; stored: what is stored now (another tab may have changed it since). Nothing stored is ever
// dropped by this tab's save:
// - this tab changed nothing (mine is base), or holds what is stored: stored;
// - only this tab changed them (stored is base): mine;
// - this tab added at the end (mine starts with base): stored, then what this tab added;
// - the other tab added at the end and this tab changed earlier text (stored starts with base): mine, then what the
//   other tab added;
// - both changed earlier text: stored, then this tab's whole Notes as an entry of their own.
export function mergeNotes({ base, mine, stored, time = "" }) {
  const b = str(base), m = str(mine), s = str(stored);
  if (m === b || m === s) return s;
  if (s === b) return m;
  if (m.startsWith(b)) return s + m.slice(b.length);
  if (s.startsWith(b)) return m + s.slice(b.length);
  return appendNote(s, `Notes as this tab had them${time ? ` (${time})` : ""}, kept beside another tab's:\n${m}`);
}
