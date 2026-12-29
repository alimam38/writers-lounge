// The connector's series file with many episodes: the rules, with no file access. Pure, so mcp/test.mjs tests every
// function directly; mcp/storyline-mcp.mjs reads and writes the file.
//
// The file: { version, updated, by, board, bible, episodes: [episode...], currentEpisodeId, draftRequest, ledger?,
// contest?, history, migratedAt? }. An episode is { id, title, text, plan, aiReview, createdAt, updatedAt, provisional? }. board,
// bible, version, history, draftRequest, ledger and contest (the writer's Contest Brief) are the series'; the draft request names its episode (episodeId).
// Status stays in the browser: the co-writer never publishes.
//
// A file saved before episodes (title, text, plan and aiReview at the top) is "flat". migrateFlat turns it into one
// episode whose id is a fingerprint of the file. That episode, and the one a blank series starts with, is
// provisional: the connector made its id, so the studio may give it the id it already uses for that episode (the
// link's rekey), once.

import { isObject, isText } from "../app/lib/shapes.mjs";
import { wc } from "../app/lib/plan.mjs";

export const DEFAULT_TITLE = "Untitled Episode";
export const BLANK_EPISODE_ID = "ep-1";
export const MAX_TITLE = 120;
export const MAX_ID = 100;
const FLAT_FIELDS = ["title", "text", "plan", "aiReview"];

// An id the link and the tools accept: non-empty text of at most MAX_ID characters with no control characters.
export const isEpisodeId = (v) => isText(v) && v.length <= MAX_ID && !/[\u0000-\u001f\u007f]/.test(v);
const titleOf = (t) => (isText(t) ? t.trim().slice(0, MAX_TITLE) : DEFAULT_TITLE);
const timeOr = (v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

// The episode a blank series starts with. Its id and times are fixed, so a blank series reads the same on every load
// (its content hash does not move while nothing is saved).
export const blankEpisode = () => ({ id: BLANK_EPISODE_ID, title: DEFAULT_TITLE, text: "", plan: null, aiReview: null, createdAt: null, updatedAt: null, provisional: true });

// True when a series object keeps its episode at the top level (saved before episodes).
export const isFlat = (obj) => isObject(obj) && !Array.isArray(obj.episodes);

// FNV-1a over a text, as 8 hex digits: the fingerprint the migrated and recovered episodes take their ids from.
const fnv = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
};

// A flat series as one episode. The text, title, plan and co-writer review move into episodes[0] (marked
// provisional); an open draft request gets that episode's id. history is kept as it is: entries saved before episodes
// are read through partsFromSeries (mcp/restore.mjs), which knows both shapes. A series that already has episodes is
// returned unchanged, so migrating twice changes nothing.
// The episode's id is a fingerprint of the file as it was read (opts.raw, its text; the series' JSON when no text is
// given), and its times are the file's updated (null when it has none), as recoverStray makes its episode. So a read
// that can't save the migration (the pre-migration copy refused) shows the same episode, with the same id and content
// hash, on every read, and the migration that lands later keeps that id. migratedAt is the time of the migration.
// opts: { raw, newId, now } (newId, when given, makes the id instead).
export const MIGRATED_ID_PREFIX = "ep-migrated-";
export function migrateFlat(obj, opts = {}) {
  if (!isFlat(obj)) return { series: obj, migrated: false };
  const now = timeOr(opts.now) || new Date().toISOString();
  const id = opts.newId ? opts.newId() : `${MIGRATED_ID_PREFIX}${fnv(typeof opts.raw === "string" ? opts.raw : JSON.stringify(obj))}`;
  const at = timeOr(obj.updated);
  const ep = {
    id,
    title: titleOf(obj.title),
    text: typeof obj.text === "string" ? obj.text : "",
    plan: isObject(obj.plan) ? obj.plan : null,
    aiReview: isObject(obj.aiReview) ? obj.aiReview : null,
    createdAt: at,
    updatedAt: at,
    provisional: true,
  };
  const rest = Object.fromEntries(Object.entries(obj).filter(([k]) => !FLAT_FIELDS.includes(k)));
  const dr = isObject(obj.draftRequest) ? { ...obj.draftRequest, episodeId: isEpisodeId(obj.draftRequest.episodeId) ? obj.draftRequest.episodeId : id } : null;
  return { series: { ...rest, episodes: [ep], currentEpisodeId: id, draftRequest: dr, migratedAt: now }, migrated: true };
}

// Words an older connector left beside the episodes. A connector process still running the code from before episodes
// (an assistant window open since before the update) reads a file that holds episodes as one flat episode and, on any
// write, saves title, text, plan and aiReview at the top, beside episodes[]. This connector would never show them.
// recoverStray finds them and moves them into a new episode at the end:
// - stray: text with anything besides spaces, a title other than the default and the current episode's, a plan or a
//   review. The default title, empty text and a null plan and review are what that older connector saves on every
//   write (a storyboard change too), so on their own they are not stray: they are dropped in memory and the file is
//   not rewritten for them (the next real save leaves them out).
// - the new episode: titled with the stray title (when there is one besides the default) or RECOVERED_TITLE, holding
//   the text, plan and review. Its id comes from a fingerprint of those words and its times from the file's updated,
//   so every read of the same file makes the same episode (a read that can't save it shows it the same way each time).
// Returns { series, recovered: false } (series without the four keys; the same object when it had none) or
// { series (without the four keys, episodes unchanged), recovered: true, episode }. A flat file is migrateFlat's.
// opts: { newId }.
export const RECOVERED_TITLE = "Recovered from older connector";
export function recoverStray(s, opts = {}) {
  if (!isObject(s) || isFlat(s) || !FLAT_FIELDS.some((k) => k in s)) return { series: s, recovered: false };
  const rest = Object.fromEntries(Object.entries(s).filter(([k]) => !FLAT_FIELDS.includes(k)));
  const cur = s.episodes.find((e) => isObject(e) && e.id === s.currentEpisodeId) || s.episodes.find(isObject);
  const text = typeof s.text === "string" ? s.text : "";
  const title = isText(s.title) ? s.title.trim() : "";
  const named = title !== "" && title !== DEFAULT_TITLE;
  const stray = text.trim() !== "" || (named && title !== (cur && isText(cur.title) ? cur.title.trim() : "")) || isObject(s.plan) || isObject(s.aiReview);
  if (!stray) return { series: rest, recovered: false };
  const plan = isObject(s.plan) ? s.plan : null;
  const aiReview = isObject(s.aiReview) ? s.aiReview : null;
  const first = opts.newId ? opts.newId() : `ep-recovered-${fnv(JSON.stringify([title, text, plan, aiReview]))}`;
  let id = first;
  for (let k = 2; s.episodes.some((e) => isObject(e) && e.id === id); k++) id = `${first}-${k}`;
  const at = timeOr(s.updated);
  const episode = { id, title: titleOf(named ? title : RECOVERED_TITLE), text, plan, aiReview, createdAt: at, updatedAt: at };
  return { series: rest, recovered: true, episode };
}

// One episode as the connector keeps it. Text and title are kept exactly as written; a missing title reads as the
// default, a missing plan or review as null. No time is invented (a missing one stays null), so normalizing is
// deterministic. i names an episode with no usable id (ep-n<i+1>).
export function cleanEpisode(e, i) {
  const src = isObject(e) ? e : {};
  const out = {
    id: isEpisodeId(src.id) ? src.id : `ep-n${i + 1}`,
    title: isText(src.title) ? src.title : DEFAULT_TITLE,
    text: typeof src.text === "string" ? src.text : "",
    plan: isObject(src.plan) ? src.plan : null,
    aiReview: isObject(src.aiReview) ? src.aiReview : null,
    createdAt: timeOr(src.createdAt),
    updatedAt: timeOr(src.updatedAt),
  };
  if (src.provisional === true) out.provisional = true;
  return out;
}

// A series with episodes made sound in memory: every entry an episode, ids unique, at least one episode, the current
// episode one of them (else the first), and a draft request without an episode given the current one. Nothing here
// is written back by itself.
export function normalizeSeries(s) {
  const list = Array.isArray(s.episodes) ? s.episodes.filter(isObject) : [];
  const seen = new Set();
  const episodes = list.map((e, i) => {
    const ep = cleanEpisode(e, i);
    let id = ep.id;
    for (let k = 2; seen.has(id); k++) id = `${ep.id}-${k}`;
    seen.add(id);
    return id === ep.id ? ep : { ...ep, id };
  });
  if (!episodes.length) episodes.push(blankEpisode());
  const currentEpisodeId = episodes.some((e) => e.id === s.currentEpisodeId) ? s.currentEpisodeId : episodes[0].id;
  const draftRequest = isObject(s.draftRequest) ? { ...s.draftRequest, episodeId: isEpisodeId(s.draftRequest.episodeId) ? s.draftRequest.episodeId : currentEpisodeId } : null;
  return { ...s, episodes, currentEpisodeId, draftRequest };
}

export const currentEpisode = (s) => s.episodes.find((e) => e.id === s.currentEpisodeId) || s.episodes[0];
export const numberOf = (s, id) => s.episodes.findIndex((e) => e.id === id) + 1;

// The episode list the tools and the link show: id, n (its position, from 1), title, words. Status is the browser's
// alone, so it is "unknown" here.
export const episodeList = (s) => s.episodes.map((e, i) => ({ id: e.id, n: i + 1, title: e.title, words: wc(e.text), status: "unknown" }));
const listLine = (s) => episodeList(s).map((e) => `${e.n}. ${JSON.stringify(e.title)} (id ${e.id}, ${e.words.toLocaleString("en-US")} words${e.id === s.currentEpisodeId ? ", current" : ""})`).join("; ");

// The episode a tool names. arg: an id, or n as a whole number from 1 (text of digits counts as n when no episode has
// that id), or undefined. With no arg, a read takes the current episode; a write takes the only episode, and is refused
// with the episode list when the series has more than one (never a silent default).
// Returns { ok: true, ep, n } or { ok: false, error, episodes }.
export function pickEpisode(s, arg, { write = false } = {}) {
  const episodes = episodeList(s);
  const fail = (why) => ({ ok: false, error: `${why} The series has ${episodes.length} episode${episodes.length === 1 ? "" : "s"}: ${listLine(s)}.`, episodes });
  if (arg === undefined || arg === null) {
    if (write && s.episodes.length > 1) return fail("Name the episode to change with episode (its id, or its number from 1). Nothing was changed.");
    const ep = write ? s.episodes[0] : currentEpisode(s);
    return { ok: true, ep, n: numberOf(s, ep.id) };
  }
  if (typeof arg === "number") {
    if (!Number.isInteger(arg) || arg < 1 || arg > s.episodes.length) return fail(`There is no episode number ${arg}.${write ? " Nothing was changed." : ""}`);
    return { ok: true, ep: s.episodes[arg - 1], n: arg };
  }
  if (typeof arg === "string") {
    const byId = s.episodes.find((e) => e.id === arg);
    if (byId) return { ok: true, ep: byId, n: numberOf(s, byId.id) };
    if (/^\s*\d+\s*$/.test(arg)) return pickEpisode(s, Number(arg), { write });
    return fail(`There is no episode with id ${JSON.stringify(arg)}.${write ? " Nothing was changed." : ""}`);
  }
  return fail("episode must be an episode id, or its number from 1.");
}

// The episodes with one changed: fields among title, text, plan, aiReview. updatedAt is set only when a field really
// changes, so a save of the same words leaves the content (and its hash) as it was.
export function patchEpisode(s, id, fields, now = new Date().toISOString()) {
  return s.episodes.map((e) => {
    if (e.id !== id) return e;
    const changed = Object.keys(fields).some((k) => JSON.stringify(e[k] ?? null) !== JSON.stringify(fields[k] ?? null));
    return changed ? { ...e, ...fields, updatedAt: now } : e;
  });
}

// A new episode as the link adds it (an id the series lacks), at the end.
export const newEpisode = (id, fields, now = new Date().toISOString()) => ({
  id, title: titleOf(fields.title), text: typeof fields.text === "string" ? fields.text : "", plan: fields.plan ?? null, aiReview: null, createdAt: now, updatedAt: now,
});

// What a link PUT asks for with episodes, applied to the series (s is not changed). body: the PUT's parsed body.
// cleanPlan(p) returns the plan as the connector keeps it, or throws with the problems. Returns { ok: true, patch,
// touched } (patch holds episodes, currentEpisodeId and draftRequest as they should be when any of them is asked for;
// touched says the body carried episode content, which saves even when nothing differs) or { ok: false, error }:
// a refusal names the problem and nothing in the PUT is saved.
// - rekey { connectorId: studioId }: gives a provisional episode the id the studio uses for it (the draft request and
//   the current episode follow), refused for an episode that is not provisional or an id already in use;
// - episodes [{ id, title?, text?, plan? }]: an id the series has changes that episode (a blank title is ignored, as
//   it always was); an unknown id is a new episode, added at the end;
// - an older studio's top-level text, title and plan (with no episodes list) change the current episode;
// - remove [id]: those episodes go (refused for an id the series lacks and for the last episode);
// - order [id]: the episodes it names go first, in that order; any it leaves out keep their order after them;
// - currentEpisodeId: must name an episode once the above is applied.
export function applyLinkEpisodes(s, body, cleanPlan, now = new Date().toISOString()) {
  let episodes = s.episodes.map((e) => ({ ...e }));
  let current = s.currentEpisodeId;
  let drId = isObject(s.draftRequest) ? s.draftRequest.episodeId : null;
  let changed = false;
  let touched = false;
  const refuse = (error) => ({ ok: false, error });
  const has = (id) => episodes.some((e) => e.id === id);

  if (body.rekey !== undefined) {
    if (!isObject(body.rekey)) return refuse("rekey must map an episode id the connector made to the id the studio uses.");
    for (const [from, to] of Object.entries(body.rekey)) {
      const ep = episodes.find((e) => e.id === from);
      if (!ep) return refuse(`rekey names episode ${JSON.stringify(from)}, which the series does not have.`);
      if (ep.provisional !== true) return refuse(`rekey can only rename an episode the connector made itself; ${JSON.stringify(from)} is not one.`);
      if (!isEpisodeId(to)) return refuse("rekey's new id must be non-empty text of at most 100 characters.");
      if (to !== from && has(to)) return refuse(`rekey's new id ${JSON.stringify(to)} is already an episode.`);
      const { provisional: _p, ...rest } = ep;
      episodes = episodes.map((e) => (e.id === from ? { ...rest, id: to } : e));
      if (current === from) current = to;
      if (drId === from) drId = to;
      changed = true;
    }
  }

  const apply = (id, item, isNew) => {
    const fields = {};
    if (typeof item.text === "string") fields.text = item.text;
    if (isText(item.title)) fields.title = item.title.trim().slice(0, MAX_TITLE);
    if ("plan" in item) fields.plan = item.plan === null ? null : cleanPlan(item.plan);
    if (isNew) { episodes.push(newEpisode(id, fields, now)); changed = true; touched = true; return; }
    if ("text" in fields || "title" in fields) touched = true;
    const before = JSON.stringify(episodes);
    episodes = patchEpisode({ episodes }, id, fields, now);
    if (JSON.stringify(episodes) !== before) changed = true;
  };
  try {
    if (body.episodes !== undefined) {
      if (!Array.isArray(body.episodes)) return refuse("episodes must be a list of { id, title, text, plan }.");
      const ids = new Set();
      for (const [i, item] of body.episodes.entries()) {
        if (!isObject(item)) return refuse(`episodes[${i}] must be an object with an id.`);
        if (!isEpisodeId(item.id)) return refuse(`episodes[${i}].id must be non-empty text of at most 100 characters.`);
        if (ids.has(item.id)) return refuse(`episodes[${i}].id repeats an earlier entry.`);
        ids.add(item.id);
        if (item.text !== undefined && typeof item.text !== "string") return refuse(`episodes[${i}].text must be text.`);
        if (item.title !== undefined && typeof item.title !== "string") return refuse(`episodes[${i}].title must be text.`);
        apply(item.id, item, !has(item.id));
      }
    } else if (typeof body.text === "string" || typeof body.title === "string" || "plan" in body) {
      const legacy = {};
      if (typeof body.text === "string") legacy.text = body.text;
      if (typeof body.title === "string") legacy.title = body.title;
      if ("plan" in body) legacy.plan = body.plan;
      apply(current, legacy, false);
      if (typeof body.text === "string" || isText(body.title)) touched = true;
    }
  } catch (e) {
    return refuse(e && e.message ? e.message : String(e));
  }

  if (body.remove !== undefined) {
    if (!Array.isArray(body.remove) || !body.remove.every(isEpisodeId)) return refuse("remove must be a list of episode ids.");
    for (const id of body.remove) {
      if (!has(id)) return refuse(`remove names episode ${JSON.stringify(id)}, which the series does not have.`);
      if (episodes.length === 1) return refuse("A series keeps at least one episode, so the last one can't be removed.");
      const at = episodes.findIndex((e) => e.id === id);
      episodes = episodes.filter((e) => e.id !== id);
      if (current === id) current = (episodes[at - 1] || episodes[at] || episodes[0]).id;
      changed = true;
    }
  }

  if (body.order !== undefined) {
    if (!Array.isArray(body.order) || !body.order.every(isEpisodeId) || new Set(body.order).size !== body.order.length) return refuse("order must be a list of distinct episode ids.");
    const named = body.order.filter(has).map((id) => episodes.find((e) => e.id === id));
    const next = [...named, ...episodes.filter((e) => !body.order.includes(e.id))];
    if (next.some((e, i) => e.id !== episodes[i].id)) { episodes = next; changed = true; }
  }

  if (body.currentEpisodeId !== undefined) {
    if (!isEpisodeId(body.currentEpisodeId) || !has(body.currentEpisodeId)) return refuse("currentEpisodeId must name one of the episodes.");
    if (body.currentEpisodeId !== current) { current = body.currentEpisodeId; changed = true; }
  }

  if (!changed && !touched && current === s.currentEpisodeId) return { ok: true, patch: {}, touched: false };
  const patch = { episodes, currentEpisodeId: current };
  if (isObject(s.draftRequest) && drId !== s.draftRequest.episodeId) patch.draftRequest = { ...s.draftRequest, episodeId: drId };
  return { ok: true, patch, touched };
}

// The series in the shape an older studio and an older assistant read: title, text, plan and aiReview of the current
// episode at the top, beside the episodes.
export function withAliases(s) {
  const cur = currentEpisode(s);
  return { title: cur.title, text: cur.text, plan: cur.plan ?? null, aiReview: cur.aiReview ?? null };
}
