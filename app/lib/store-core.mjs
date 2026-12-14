// The studio's saved keys, in one registry, with how each is stored and checked. Pure: no browser API, so the
// Node tests import it. app/store.js wraps it with window.localStorage; app/lib/backup.mjs builds and reads
// backups from it. Every key the studio writes is listed here; a key that is not listed cannot be written.
//
// kind: "text" keys hold the raw string as typed (the episode, its title, notes); "json" keys hold JSON.
// durable: the writer's work and choices, which a snapshot and a backup carry. Not durable: the assistant link's
// switch and bookkeeping (they belong to this computer and the connector, not to the story), the open draft
// request (a live ask to the co-writer; an old one restored could start a draft nobody asked for), and the
// "seen it" flags of two hints.
// legacy: the keys the episodes document (storyline-series, app/lib/series-doc.mjs) replaced. They are read once, to
// migrate them into the document, and stay in place for one release: readable, never written again (app/store.js
// refuses), never restored, and carried in backups only as a copy of the document's episode 1 (for older readers).

import { isObject, planProblems, cleanPlanned, seriesDocProblems } from "./shapes.mjs";

export const KEYS = Object.freeze({
  series: "storyline-series",
  episode: "storyline-episode-1",
  episodeTitle: "storyline-episode-1-title",
  episodeStatus: "storyline-episode-1-status",
  notes: "storyline-notes",
  settings: "storyline-settings",
  ownership: "storyline-ownership",
  storyboard: "storyline-storyboard",
  storyboardPrev: "storyline-storyboard-prev",
  bible: "storyline-bible",
  ledger: "storyline-ledger",
  contest: "storyline-contest",
  plan: "storyline-plan",
  draftRequest: "storyline-draft-request",
  episodes: "storyline-episodes",
  aiReviewStatus: "storyline-ai-review-status",
  aiSanction: "storyline-ai-sanctioned-hash",
  voice: "storyline-voice",
  recentChats: "storyline-recent-chats",
  demoUser: "storyline-demo-user",
  assistantLink: "storyline-assistant-link",
  linkSync: "storyline-link-sync",
  linkUrl: "storyline-link-url",
  laserSeen: "storyline-laser-seen",
  tipSeen: "storyline-tip-seen",
});

// key -> { kind, durable, legacy?, label }. The label is what the restore summary calls it.
export const SPEC = Object.freeze({
  [KEYS.series]: { kind: "json", durable: true, label: "Episodes" },
  [KEYS.episode]: { kind: "text", durable: true, legacy: true, label: "Episode 1 text (before multi-episode)" },
  [KEYS.episodeTitle]: { kind: "text", durable: true, legacy: true, label: "Episode 1 title (before multi-episode)" },
  [KEYS.episodeStatus]: { kind: "json", durable: true, legacy: true, label: "Episode 1 status (before multi-episode)" },
  [KEYS.notes]: { kind: "text", durable: true, label: "Notes" },
  [KEYS.settings]: { kind: "json", durable: true, label: "Story settings" },
  [KEYS.ownership]: { kind: "json", durable: true, label: "Ownership declaration" },
  [KEYS.storyboard]: { kind: "json", durable: true, label: "Storyboard" },
  [KEYS.storyboardPrev]: { kind: "json", durable: true, label: "Previous storyboard (kept copy)" },
  [KEYS.bible]: { kind: "json", durable: true, label: "Story bible" },
  [KEYS.ledger]: { kind: "json", durable: true, label: "Episode ledger" },
  // One Contest Brief (app/lib/contest.mjs createBrief), saved from /create/contest/ and read by the dashboard card.
  [KEYS.contest]: { kind: "json", durable: true, label: "Contest brief" },
  [KEYS.plan]: { kind: "json", durable: true, legacy: true, label: "Episode plan (before multi-episode)" },
  [KEYS.draftRequest]: { kind: "json", durable: false, label: "Draft request" },
  [KEYS.episodes]: { kind: "json", durable: true, legacy: true, label: "Planned episodes (before multi-episode)" },
  [KEYS.aiReviewStatus]: { kind: "json", durable: true, legacy: true, label: "Your decisions on the co-writer's review (before multi-episode)" },
  [KEYS.aiSanction]: { kind: "json", durable: true, legacy: true, label: "Co-writer review stamp (before multi-episode)" },
  [KEYS.voice]: { kind: "text", durable: true, label: "Narrator voice" },
  [KEYS.recentChats]: { kind: "json", durable: true, label: "Recent chats" },
  [KEYS.demoUser]: { kind: "json", durable: true, label: "Your name" },
  [KEYS.assistantLink]: { kind: "text", durable: false, label: "Assistant link switch" },
  [KEYS.linkSync]: { kind: "json", durable: false, label: "Assistant link bookkeeping" },
  // For test runs only: another loopback address for the link (app/lib/link-merge.mjs linkUrlFrom). Never set by the studio.
  [KEYS.linkUrl]: { kind: "text", durable: false, label: "Assistant link address (tests only)" },
  [KEYS.laserSeen]: { kind: "text", durable: false, label: "Selection hint seen" },
  [KEYS.tipSeen]: { kind: "text", durable: false, label: "Chat tip seen" },
});

export const ALL_KEYS = Object.freeze(Object.keys(SPEC));
export const DURABLE = Object.freeze(ALL_KEYS.filter((k) => SPEC[k].durable));
export const LEGACY = Object.freeze(ALL_KEYS.filter((k) => SPEC[k].legacy === true));
// What a restore writes: the durable keys that are not legacy.
export const RESTORABLE = Object.freeze(DURABLE.filter((k) => !SPEC[k].legacy));
export const isLegacy = (key) => isKnown(key) && SPEC[key].legacy === true;
export const isKnown = (key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(SPEC, key);
export const labelOf = (key) => (isKnown(key) ? SPEC[key].label : key);

// The value as stored: text keys as the string itself, JSON keys as JSON. null or undefined means "remove".
// Never throws: { ok: true, raw } (raw is null for a removal) or { ok: false, error }.
export function serialize(key, value) {
  if (!isKnown(key)) return { ok: false, error: `unknown key ${key}` };
  if (value === undefined || value === null) return { ok: true, raw: null };
  if (SPEC[key].kind === "text") return typeof value === "string" ? { ok: true, raw: value } : { ok: false, error: `${key} holds text` };
  try {
    const raw = JSON.stringify(value);
    return typeof raw === "string" ? { ok: true, raw } : { ok: false, error: `${key} could not be written as JSON` };
  } catch (e) {
    return { ok: false, error: `${key} could not be written as JSON (${e && e.message ? e.message : e})` };
  }
}

// The stored string back as a value: { ok: true, value } or { ok: false, error }. The episode status was once kept as
// a bare word ("published"); that reads as { status: "published", publishedAt: null }, as the migration reads it.
export function deserialize(key, raw) {
  if (!isKnown(key)) return { ok: false, error: `unknown key ${key}` };
  if (typeof raw !== "string") return { ok: false, error: `${key} is not stored as text` };
  if (SPEC[key].kind === "text") return { ok: true, value: raw };
  try {
    const value = JSON.parse(raw);
    if (key === KEYS.episodeStatus && typeof value === "string") return { ok: true, value: { status: value, publishedAt: null } };
    return { ok: true, value };
  } catch {
    if (key === KEYS.episodeStatus && raw.trim()) return { ok: true, value: { status: raw.trim(), publishedAt: null } };
    return { ok: false, error: `${labelOf(key)} is not valid JSON` };
  }
}

const isStr = (v) => typeof v === "string";
const optStr = (v) => v === undefined || v === null || typeof v === "string";
const STATUSES = ["draft", "review", "published"];
const BOARD_FIELDS = ["idea", "characters", "cast", "world", "tone", "themes"];

function boardProblems(b, name) {
  if (!isObject(b)) return [`${name} must be an object with answers`];
  const problems = [];
  if (!isObject(b.answers)) problems.push(`${name}.answers must be an object`);
  else for (const [k, v] of Object.entries(b.answers)) if (!isStr(v)) problems.push(`${name}.answers.${k} must be text`);
  if (!optStr(b.name)) problems.push(`${name}.name must be text`);
  return problems;
}

// What is wrong with a value for a key, as a list (empty when it is fine). Used on restore, so a backup that was
// edited by hand or damaged never writes a shape the studio would choke on.
export function validate(key, value) {
  if (!isKnown(key)) return [`${key} is not a key this studio keeps`];
  if (SPEC[key].kind === "text") return isStr(value) ? [] : [`${labelOf(key)} must be text`];
  switch (key) {
    case KEYS.series:
      return seriesDocProblems(value);
    case KEYS.episodeStatus: {
      if (!isObject(value)) return ["the episode status must be an object"];
      const p = [];
      if (!STATUSES.includes(value.status)) p.push(`the episode status must be one of ${STATUSES.join(", ")}`);
      if (!(value.publishedAt == null || (typeof value.publishedAt === "number" && Number.isFinite(value.publishedAt)))) p.push("publishedAt must be a time or null");
      return p;
    }
    case KEYS.settings: {
      if (!isObject(value)) return ["the story settings must be an object"];
      const p = [];
      if (!optStr(value.range)) p.push("settings.range must be text");
      if (value.scenes != null && !(Number.isInteger(value.scenes) && value.scenes >= 1 && value.scenes <= 5)) p.push("settings.scenes must be 1 to 5");
      for (const k of ["autoFeedback", "hardGate"]) if (value[k] != null && typeof value[k] !== "boolean") p.push(`settings.${k} must be true or false`);
      return p;
    }
    case KEYS.ownership:
      return isObject(value) && optStr(value.license) && optStr(value.note) ? [] : ["the ownership declaration must be an object with text license and note"];
    case KEYS.storyboard:
      return boardProblems(value, "storyboard");
    case KEYS.storyboardPrev:
      return boardProblems(value, "previous storyboard");
    case KEYS.ledger: {
      if (!isObject(value) || !Array.isArray(value.states) || !Array.isArray(value.threads)) return ["the ledger must be an object with states and threads"];
      const p = [];
      value.states.forEach((e, i) => {
        if (!isObject(e)) { p.push(`ledger.states[${i}] must be an object`); return; }
        if (!isStr(e.name) || !isStr(e.text) || !isStr(e.asOf)) p.push(`ledger.states[${i}] needs text for the name, the state and the episode`);
      });
      value.threads.forEach((e, i) => {
        if (!isObject(e)) { p.push(`ledger.threads[${i}] must be an object`); return; }
        if (!isStr(e.id) || !isStr(e.what) || !isStr(e.opened)) p.push(`ledger.threads[${i}] needs an id, text and the episode it opened`);
        if (!(e.due == null || isStr(e.due)) || !(e.closed == null || isStr(e.closed))) p.push(`ledger.threads[${i}] due and closed must be text or empty`);
      });
      return p;
    }
    // A light shape check: app/lib/contest.mjs validateBrief is the real one, and the card and the page run it.
    case KEYS.contest:
      if (!isObject(value)) return ["the contest brief must be an object"];
      return optStr(value.name) && optStr(value.genre) && (value.dates == null || isObject(value.dates)) ? [] : ["the contest brief needs text for its name and genre, and its dates as an object"];
    case KEYS.bible: {
      if (!Array.isArray(value)) return ["the story bible must be a list"];
      const p = [];
      value.forEach((e, i) => {
        if (!isObject(e)) { p.push(`bible[${i}] must be an object`); return; }
        if (!isStr(e.name)) p.push(`bible[${i}].name must be text`);
        if (!optStr(e.aka) || !optStr(e.note)) p.push(`bible[${i}].aka and note must be text`);
      });
      return p;
    }
    case KEYS.plan:
      return value === null ? [] : planProblems(value);
    case KEYS.draftRequest:
      return value === null || isObject(value) ? [] : ["the draft request must be an object"];
    case KEYS.episodes: {
      if (!Array.isArray(value)) return ["the planned episodes must be a list"];
      const kept = cleanPlanned(value).length;
      return kept === value.length ? [] : [`${value.length - kept} planned episode${value.length - kept === 1 ? " has" : "s have"} no id`];
    }
    case KEYS.aiReviewStatus: {
      if (!isObject(value)) return ["the review decisions must be an object"];
      return Object.values(value).every((m) => isObject(m) && isStr(m.status) && isStr(m.sig)) ? [] : ["each review decision needs a status and a sig"];
    }
    case KEYS.aiSanction:
      return value === null || isObject(value) ? [] : ["the review stamp must be an object"];
    case KEYS.recentChats:
      return Array.isArray(value) && value.every((c) => isObject(c) && isStr(c.idea)) ? [] : ["recent chats must be a list of { idea, title }"];
    case KEYS.demoUser:
      return value === null || (isObject(value) && isStr(value.name)) ? [] : ["your name must be an object with a name"];
    case KEYS.linkSync:
      return isObject(value) ? [] : ["the link bookkeeping must be an object"];
    default:
      return [];
  }
}

// A storyboard reduced to what the connector keeps of it (name and the six answers, text only), as JSON text,
// so two boards compare by content and not by key order or extra fields. null or a board with no answers is "".
export function boardKey(b) {
  if (!isObject(b) || !isObject(b.answers)) return "";
  const answers = {};
  for (const f of BOARD_FIELDS) if (isStr(b.answers[f]) && b.answers[f] !== "") answers[f] = b.answers[f];
  if (!Object.keys(answers).length) return "";
  return JSON.stringify({ name: isStr(b.name) ? b.name : "", answers });
}
// True when a storyboard has at least one answer the writer typed.
export const hasAnswers = (b) => isObject(b) && isObject(b.answers) && Object.values(b.answers).some((v) => isStr(v) && v.trim() !== "");

// How many of a storyboard's answers hold something the writer typed.
export const answerCount = (b) => (isObject(b) && isObject(b.answers) ? Object.values(b.answers).filter((v) => isStr(v) && v.trim() !== "").length : 0);

// Whether a board that is about to be replaced goes into the kept previous storyboard, given the copy kept there now.
// { write: true, reason: "kept" } stores it. { write: false, reason: "better-kept" } leaves a kept copy that has more
// answers in place (the fuller board is the one worth keeping); that counts as kept. { write: false, reason: "empty" }
// is a board with no answers, which there is nothing to keep of.
export function planArchive(existing, incoming) {
  if (!hasAnswers(incoming)) return { write: false, reason: "empty" };
  if (answerCount(existing) > answerCount(incoming)) return { write: false, reason: "better-kept" };
  return { write: true, reason: "kept" };
}

// What a tab does when another tab of this browser stored a new episode text. "same": it already shows that text (so
// what is stored now matches it). "adopt": show it, because nothing here is unsaved and no draft is being written into
// the editor. "keep": this tab has text the browser has not stored yet, or a draft is streaming; it stays and the
// writer is told.
export function shouldAdopt({ incoming, current, saved, streaming }) {
  if (typeof incoming !== "string" || incoming === current) return "same";
  if (!streaming && current === saved) return "adopt";
  return "keep";
}

// UTF-8 size of a string, in bytes (what a file of it weighs).
export const byteLength = (s) => new TextEncoder().encode(String(s)).length;
