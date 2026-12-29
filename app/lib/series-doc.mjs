// The series as one document: every episode, in order, under one durable key (storyline-series, schema 2). Pure: no
// browser API and no storage, so the Node tests import it (npm run test:series). app/store.js reads and writes the
// document; the editor, the series map, the dashboard, the Sherpa pack and the backups read it through here.
//
// The document: { schema: 2, episodes: [episode...], currentEpisodeId, migratedAt }. An episode is
// { id, title, text, status: { status, publishedAt, publishedWords? }, plan, beat, arc, aiReview?, createdAt, updatedAt }
// (the shape rule is episodeProblems in lib/shapes.mjs). publishedWords is optional (schema 2 unchanged): the words the
// episode had when the writer published it (publishedWordsOf). Episode order is the array's order, and an episode's number is its
// position (index + 1): it is worked out, never stored. Ids are stable: a planned episode keeps the id the series map
// gave it, and the first episode gets a new one when the document is made from the older keys.
//
// Every function that changes the document returns a new one and leaves the one it was given alone. Those that can
// refuse return { ok, doc, error }: ok false and doc unchanged when they refuse.

import { KEYS, SPEC, deserialize, shouldAdopt } from "./store-core.mjs";
import { isObject, isText, planProblems, cleanPlanned, seriesDocProblems, EPISODE_STATUSES, SERIES_SCHEMA, PLANNED_STATUSES } from "./shapes.mjs";

export { SERIES_SCHEMA, EPISODE_STATUSES };
export const MIN_COMPLETE_WORDS = 1000; // the series map calls an episode complete from this many words
const EDITOR_STATUSES = ["draft", "review", "published"];
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export const countWords = (t) => (typeof t === "string" ? (t.match(/\S+/g) || []).length : 0);

// A time as ISO text: a Date, a number of milliseconds or ISO text; the clock when none is given or it is not a time.
function isoOf(now) {
  const d = now instanceof Date ? now : now != null ? new Date(now) : new Date();
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}
const msOf = (now) => Date.parse(isoOf(now));

let seq = 0;
// A new episode id. Random where the platform can make one, else time and a counter.
export function makeId() {
  try { if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return "ep-" + crypto.randomUUID(); } catch {}
  seq += 1;
  return `ep-${Date.now().toString(36)}-${seq.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function newEpisode({ id, title = "", text = "", beat = "", arc = 0, status, now }) {
  const at = isoOf(now);
  return {
    id,
    title: typeof title === "string" ? title : "",
    text: typeof text === "string" ? text : "",
    status: status || { status: "draft", publishedAt: null },
    plan: null,
    beat: typeof beat === "string" ? beat : "",
    arc: Number.isInteger(arc) && arc >= 0 && arc <= 3 ? arc : 0,
    createdAt: at,
    updatedAt: at,
  };
}

// A document with one empty episode, the current one. opts: { now, newId }.
export function emptyDoc(opts = {}) {
  const first = newEpisode({ id: (opts.newId || makeId)(), now: opts.now });
  return { schema: SERIES_SCHEMA, episodes: [first], currentEpisodeId: first.id, migratedAt: null };
}

export const validateDoc = (doc) => seriesDocProblems(doc);

// ---------- migration from the older keys ----------

// A snapshot's value for a key: raw stored text (as app/store.js snapshot() returns it) is read as the studio reads it;
// a value already read (a backup's keys) is taken as it is. undefined when the key is missing or unreadable.
function valueOf(snapshot, key) {
  if (!own(snapshot, key) || snapshot[key] == null) return undefined;
  const v = snapshot[key];
  if (typeof v === "string") { const r = deserialize(key, v); return r.ok ? r.value : undefined; }
  return SPEC[key].kind === "json" ? v : undefined;
}

// The editor's status as the document keeps it: draft, review or published, and when it was published.
function editorStatus(v) {
  const s = isObject(v) ? v : {};
  return {
    status: EDITOR_STATUSES.includes(s.status) ? s.status : "draft",
    publishedAt: typeof s.publishedAt === "number" && Number.isFinite(s.publishedAt) ? s.publishedAt : null,
  };
}

// Only decisions with a text status and sig are kept, as the editor has always read them.
function cleanDecisions(v) {
  const out = {};
  if (!isObject(v)) return out;
  for (const [k, m] of Object.entries(v)) if (isObject(m) && typeof m.status === "string" && typeof m.sig === "string") out[k] = { status: m.status, sig: m.sig };
  return out;
}

// The document from a snapshot of the studio's keys ({ key: raw text } or { key: value }). When the snapshot already
// holds a sound document (storyline-series), that document is returned as it is (a copy), so migrating twice changes
// nothing. Otherwise it is made from the older keys:
// - episode 1: storyline-episode-1 (text), -title, -status (a bare word reads as { status }), storyline-plan (when it
//   has the plan's shape, else no plan), and the writer's review decisions and the review stamp
//   (storyline-ai-review-status, storyline-ai-sanctioned-hash) as its aiReview; a new id;
// - episodes 2 and up: the series map's planned episodes (storyline-episodes), in their order (by n, ties as listed),
//   with their ids, titles, beats, arcs and statuses, and no text. A repeated id gets a new one, and so does an id that
//   is there but is not non-empty text ("", "  ", a number): the entry keeps its title, beat and arc. An entry with no
//   id at all (or one that is not an object) is dropped, as the series map always dropped it.
// Nothing is dropped from the snapshot itself; migratedAt is null (app/store.js sets it once the document reads back).
// opts: { now, newId } for the times and the new ids.
export function migrateToSeriesDoc(snapshot, opts = {}) {
  const existing = valueOf(snapshot, KEYS.series);
  if (existing !== undefined && seriesDocProblems(existing).length === 0) return clone(existing);
  const now = isoOf(opts.now);
  const newId = opts.newId || makeId;
  const text = valueOf(snapshot, KEYS.episode);
  const title = valueOf(snapshot, KEYS.episodeTitle);
  const plan = valueOf(snapshot, KEYS.plan);
  const first = newEpisode({ id: newId(), title: typeof title === "string" ? title : "", text: typeof text === "string" ? text : "", status: editorStatus(valueOf(snapshot, KEYS.episodeStatus)), now });
  if (isObject(plan) && planProblems(plan).length === 0) first.plan = clone(plan);
  const decisions = cleanDecisions(valueOf(snapshot, KEYS.aiReviewStatus));
  const sanction = valueOf(snapshot, KEYS.aiSanction);
  if (Object.keys(decisions).length || isObject(sanction)) first.aiReview = { decisions, sanction: isObject(sanction) ? clone(sanction) : null };
  const ids = new Set([first.id]);
  const planned = valueOf(snapshot, KEYS.episodes);
  const reId = Array.isArray(planned) ? planned.map((p) => (isObject(p) && p.id != null && !isText(p.id) ? { ...p, id: newId() } : p)) : planned;
  const rest = cleanPlanned(reId)
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.n - b.p.n || a.i - b.i)
    .map(({ p }) => {
      let id = p.id;
      while (ids.has(id)) id = newId();
      ids.add(id);
      return newEpisode({ id, title: p.title, beat: p.beat, arc: p.arc, status: { status: p.status, publishedAt: null }, now });
    });
  return { schema: SERIES_SCHEMA, episodes: [first, ...rest], currentEpisodeId: first.id, migratedAt: null };
}

// ---------- reading ----------

export const getEpisode = (doc, id) => (doc && Array.isArray(doc.episodes) ? doc.episodes.find((e) => e.id === id) || null : null);
// The episode's number (its position from 1), or 0 when the document does not hold it.
export const numberOf = (doc, id) => (doc && Array.isArray(doc.episodes) ? doc.episodes.findIndex((e) => e.id === id) + 1 : 0);
// The episode at number n (1 is the first), or null. n may be text, as an address gives it ("2").
export function episodeByNumber(doc, n) {
  const k = typeof n === "string" ? (/^\s*\d+\s*$/.test(n) ? Number(n) : NaN) : n;
  if (!Number.isInteger(k) || k < 1 || !doc || !Array.isArray(doc.episodes)) return null;
  return doc.episodes[k - 1] || null;
}
// The episode an address opens: number n when it names one, else the current episode, else the first.
export const resolveEpisode = (doc, n) => episodeByNumber(doc, n) || getEpisode(doc, doc && doc.currentEpisodeId) || (doc && Array.isArray(doc.episodes) ? doc.episodes[0] || null : null);

// What the editor opens for an address's ?n=: { ep, n, missing }. n is the opened episode's number (for the address
// the page puts back); missing is true when the address asked for a number that names no episode (then the current
// episode, else the first, is opened and the writer is told). An address with no n, or an empty one, is not missing.
export function openFromAddress(doc, requested) {
  const ep = resolveEpisode(doc, requested);
  const asked = requested != null && String(requested).trim() !== "";
  return { ep, n: ep ? numberOf(doc, ep.id) : 0, missing: asked && !episodeByNumber(doc, requested) };
}

// Before the editor leaves the open episode on its own (New episode): text this tab has not stored yet must be stored
// first, or the move does not happen. { current, saved, streaming }: the editor's text, the text as last stored (null
// before loading), and whether a draft is streaming in. save(text) stores it and returns true when the browser kept it.
// Returns { ok, saved, reason }: ok true when nothing is pending or the save landed (saved says a save was made); ok
// false with reason "streaming" (a half-written draft is not saved; the stream's end saves it) or "refused" (the
// browser refused it, or the episode is no longer in the series).
export function beforeLeave({ current, saved, streaming }, save) {
  if (saved === null || saved === undefined || current === saved) return { ok: true, saved: false, reason: null };
  if (streaming) return { ok: false, saved: false, reason: "streaming" };
  return save(current) ? { ok: true, saved: true, reason: null } : { ok: false, saved: false, reason: "refused" };
}

// What an open editor does when another tab of this browser stored the episodes document. oldValue and newValue are
// the stored text before and after (as a storage event gives them); openId is the open episode's id; current, saved
// and streaming are as for beforeLeave. Returns one of:
// - { action: "ignore" }: the new value is not a document with episodes;
// - { action: "update", doc, ep, n, text }: the open episode is still there (n is its number now). text is "none" when
//   its stored text is what this tab last stored (another episode, or another field, changed), else what shouldAdopt
//   (lib/store-core.mjs) says: "same", "adopt" or "keep";
// - { action: "removed", doc }: the open episode was removed while other episodes of the series stayed;
// - { action: "replaced", doc, ep, n, adopt }: the series was replaced (a restore): none of the episodes stored before
//   are there now, or the open episode's place holds an episode that was not stored before (a schema 1 backup restores
//   through the migration, which gives episode 1 a new id and keeps the planned ids). ep is the episode at the open
//   one's number (else the current, else the first). adopt is true when nothing here is unsaved and no draft is
//   streaming: the editor may open ep; otherwise it keeps its text, saves nothing and tells the writer.
export function crossTabChange({ oldValue, newValue, openId, current, saved, streaming }) {
  const parse = (v) => { if (typeof v !== "string") return null; try { const d = JSON.parse(v); return isObject(d) && Array.isArray(d.episodes) ? d : null; } catch { return null; } };
  const doc = parse(newValue);
  if (!doc) return { action: "ignore" };
  const ep = doc.episodes.find((e) => isObject(e) && e.id === openId) || null;
  if (ep) {
    const text = typeof ep.text === "string" && ep.text !== saved ? shouldAdopt({ incoming: ep.text, current, saved, streaming }) : "none";
    return { action: "update", doc, ep, n: doc.episodes.indexOf(ep) + 1, text };
  }
  const before = parse(oldValue);
  const oldIds = before ? before.episodes.map((e) => (isObject(e) ? e.id : null)) : [];
  const at = oldIds.indexOf(openId) + 1;
  const slot = at > 0 ? doc.episodes[at - 1] : null;
  const kept = oldIds.some((id) => id != null && doc.episodes.some((e) => isObject(e) && e.id === id));
  const newInSlot = isObject(slot) && !oldIds.includes(slot.id);
  if (kept && !newInSlot) return { action: "removed", doc };
  const next = resolveEpisode(doc, at > 0 ? at : null);
  return { action: "replaced", doc, ep: next, n: next ? numberOf(doc, next.id) : 0, adopt: !streaming && (saved === null || current === saved) };
}

// The status the series map shows: published when published; otherwise worked out from the words (complete from 1,000,
// drafting below), and for an episode with no text, the status the map set on it (planned, drafting or complete).
export function effectiveStatus(ep) {
  const s = ep && isObject(ep.status) ? ep.status.status : "draft";
  if (s === "published") return "published";
  const w = countWords(ep && ep.text);
  if (w >= MIN_COMPLETE_WORDS) return "complete";
  if (w > 0) return "drafting";
  return PLANNED_STATUSES.includes(s) ? s : "planned";
}

// An episode's published words (owner decision E2, docs/decisions/0004): the words it had when the writer clicked
// Publish, status.publishedWords, so editing a published episode does not change the count until it is published
// again. An episode published before that field existed counts its words now. 0 for an episode that is not published.
export function publishedWordsOf(ep) {
  const s = ep && isObject(ep.status) ? ep.status : null;
  if (!s || s.status !== "published") return 0;
  return Number.isSafeInteger(s.publishedWords) && s.publishedWords >= 0 ? s.publishedWords : countWords(ep.text);
}

// Episode count, words per episode, published words (publishedWordsOf), and how many are published or finished
// (complete or published).
export function summarize(doc) {
  const eps = doc && Array.isArray(doc.episodes) ? doc.episodes : [];
  const episodes = eps.map((e, i) => ({ id: e.id, n: i + 1, title: typeof e.title === "string" ? e.title : "", words: countWords(e.text), status: effectiveStatus(e), publishedWords: publishedWordsOf(e) }));
  const sum = (list) => list.reduce((t, e) => t + e.words, 0);
  const published = episodes.filter((e) => e.status === "published");
  return {
    count: episodes.length,
    episodes,
    totalWords: sum(episodes),
    publishedWords: published.reduce((t, e) => t + e.publishedWords, 0),
    published: published.length,
    finished: episodes.filter((e) => e.status === "published" || e.status === "complete").length,
    written: episodes.filter((e) => e.words > 0).length,
  };
}

// ---------- changing ----------

const withEpisodes = (doc, episodes, extra = {}) => ({ ...doc, episodes, ...extra });
const refuse = (doc, error) => ({ ok: false, doc, error });

// Put an episode in by its id: replaced where it is, or added at the end when the document lacks it.
export function upsertEpisode(doc, ep) {
  if (!isObject(ep) || !isText(ep.id)) return refuse(doc, "an episode needs an id");
  const i = doc.episodes.findIndex((e) => e.id === ep.id);
  const episodes = i < 0 ? [...doc.episodes, clone(ep)] : doc.episodes.map((e, k) => (k === i ? clone(ep) : e));
  return { ok: true, doc: withEpisodes(doc, episodes) };
}

// fn(copy of the episode) returns the episode as it should be; its updatedAt is set. Refused when the id is not there.
export function updateEpisode(doc, id, fn, opts = {}) {
  const ep = getEpisode(doc, id);
  if (!ep) return refuse(doc, "that episode is not in the series any more");
  const next = fn(clone(ep));
  if (!isObject(next)) return refuse(doc, "the episode could not be changed");
  return upsertEpisode(doc, { ...next, id, updatedAt: isoOf(opts.now) });
}

const PATCHABLE = ["title", "text", "status", "plan", "beat", "arc", "aiReview"];
// Change some fields of one episode (title, text, status, plan, beat, arc, aiReview) and nothing else in the document.
export function patchEpisode(doc, id, patch, opts = {}) {
  const keys = Object.keys(isObject(patch) ? patch : {});
  const bad = keys.filter((k) => !PATCHABLE.includes(k));
  if (bad.length) return refuse(doc, `${bad.join(", ")} can't be changed this way`);
  return updateEpisode(doc, id, (ep) => {
    for (const k of keys) { if (patch[k] === undefined) delete ep[k]; else ep[k] = clone(patch[k]); }
    return ep;
  }, opts);
}

// A new episode at the end, which becomes the current one. Returns { ok, doc, episode }.
export function addEpisode(doc, fields = {}, opts = {}) {
  const ids = new Set(doc.episodes.map((e) => e.id));
  const newId = opts.newId || makeId;
  let id = newId();
  while (ids.has(id)) id = newId();
  const episode = newEpisode({ id, title: fields.title, beat: fields.beat, arc: fields.arc, now: opts.now });
  return { ok: true, doc: withEpisodes(doc, [...doc.episodes, episode], { currentEpisodeId: id }), episode };
}

// Remove an episode. Refused for the last episode, for an id the document lacks, and for an episode with text unless
// opts.force (the page asks the writer first). When the current episode goes, the one before it (else after) is current.
export function removeEpisode(doc, id, opts = {}) {
  const i = doc.episodes.findIndex((e) => e.id === id);
  if (i < 0) return refuse(doc, "that episode is not in the series");
  if (doc.episodes.length === 1) return refuse(doc, "a series keeps at least one episode");
  if (countWords(doc.episodes[i].text) > 0 && !opts.force) return refuse(doc, "that episode has text; removing it needs force");
  const episodes = doc.episodes.filter((e) => e.id !== id);
  const current = doc.currentEpisodeId === id ? (episodes[i - 1] || episodes[i] || episodes[0]).id : doc.currentEpisodeId;
  return { ok: true, doc: withEpisodes(doc, episodes, { currentEpisodeId: current }), removed: doc.episodes[i] };
}

// Put the episodes in a new order. ids must name every episode once; numbers follow the new positions.
export function reorder(doc, ids) {
  const have = doc.episodes.map((e) => e.id);
  if (!Array.isArray(ids) || ids.length !== have.length || new Set(ids).size !== ids.length || !ids.every((id) => have.includes(id))) return refuse(doc, "the new order must name every episode once");
  return { ok: true, doc: withEpisodes(doc, ids.map((id) => getEpisode(doc, id))) };
}

// Set one episode's status: a status word (published stamps the time now) or { status, publishedAt, publishedWords }.
// Published also stamps publishedWords, the episode's words now unless given; any other status drops it.
export function setStatus(doc, id, status, opts = {}) {
  const s = typeof status === "string" ? { status, publishedAt: status === "published" ? msOf(opts.now) : null } : status;
  if (!isObject(s) || !EPISODE_STATUSES.includes(s.status)) return refuse(doc, `the status must be one of ${EPISODE_STATUSES.join(", ")}`);
  const publishedAt = typeof s.publishedAt === "number" && Number.isFinite(s.publishedAt) ? s.publishedAt : s.status === "published" ? msOf(opts.now) : null;
  if (s.status !== "published") return patchEpisode(doc, id, { status: { status: s.status, publishedAt } }, opts);
  const ep = getEpisode(doc, id);
  const publishedWords = Number.isSafeInteger(s.publishedWords) && s.publishedWords >= 0 ? s.publishedWords : countWords(ep && ep.text);
  return patchEpisode(doc, id, { status: { status: s.status, publishedAt, publishedWords } }, opts);
}

// Which episode the studio opens when the address names none.
export function setCurrent(doc, id) {
  if (!getEpisode(doc, id)) return refuse(doc, "that episode is not in the series");
  return { ok: true, doc: { ...doc, currentEpisodeId: id } };
}

// ---------- the older keys, as a copy of the document ----------

// The document's first episode (and its later ones as planned episodes) in the shape of the older keys. Backups carry
// this copy for one release, so a reader that only knows those keys (the connector's restore_series, for one) reads
// episode 1 as it is now and not as it was before the document existed. Never written to the browser.
// Empty parts are left out (no text, no title, a plain draft status), as the older studio left them out before anything
// was written: a backup of an empty episode 1 never empties the connector's copy.
export function legacyView(doc) {
  const out = {};
  const eps = doc && Array.isArray(doc.episodes) ? doc.episodes : [];
  const first = eps[0];
  if (!first) return out;
  if (typeof first.text === "string" && first.text.trim()) out[KEYS.episode] = first.text;
  if (first.title) out[KEYS.episodeTitle] = first.title;
  const st = editorStatus(first.status);
  if (st.status !== "draft" || st.publishedAt != null) out[KEYS.episodeStatus] = st;
  if (first.plan) out[KEYS.plan] = clone(first.plan);
  if (eps.length > 1) out[KEYS.episodes] = eps.slice(1).map((e, i) => {
    const st = effectiveStatus(e);
    return { id: e.id, n: i + 2, title: e.title, beat: e.beat || "", arc: Number.isInteger(e.arc) ? e.arc : 0, status: st === "published" ? "complete" : st };
  });
  if (first.aiReview && isObject(first.aiReview.decisions) && Object.keys(first.aiReview.decisions).length) out[KEYS.aiReviewStatus] = clone(first.aiReview.decisions);
  if (first.aiReview && isObject(first.aiReview.sanction)) out[KEYS.aiSanction] = clone(first.aiReview.sanction);
  return out;
}
