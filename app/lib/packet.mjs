// The drafting packet for one episode. Pure. It reads the series the connector already
// holds and returns only what is true as of this episode: its plan, the previous
// episode's ending, the latest character or power state from this episode or earlier,
// and threads still open. A later episode's state is left out. Nothing here decides
// whether a draft is good.

import { isObject, isText } from "./shapes.mjs";
import { isIsoDate } from "./contest.mjs";

export const ENDING_WORDS = 150;
export const STATE_MAX = 400;
export const THREAD_MAX = 240;
// Row caps (docs/decisions/0003-ledger-row-cap.md): per episode first, then a stop for the whole ledger.
export const STATE_PER_EPISODE = 6;
export const THREADS_PER_EPISODE = 3;
export const STATES_MAX = 400;
export const THREADS_MAX = 200;

const wordsOf = (t) => {
  const s = String(t || "").trim();
  return s ? s.split(/\s+/) : [];
};

export function endingOf(text) {
  const words = wordsOf(text);
  return words.slice(-ENDING_WORDS).join(" ");
}

function at(episodes, id) {
  return episodes.findIndex((e) => e.id === id);
}

// Problems with a ledger the studio is about to store. episodeIds is the series' ids.
// Empty means the ledger is sound. A bad ledger is refused whole.
export function ledgerProblems(ledger, episodeIds) {
  if (!isObject(ledger)) return ["ledger must be an object with states and threads"];
  const ids = new Set(episodeIds || []);
  const problems = [];
  const known = (id, where) => {
    if (!isText(id) || !ids.has(id)) problems.push(`${where} must name one of the episodes`);
  };
  if (!Array.isArray(ledger.states)) problems.push("ledger.states must be a list");
  else {
    const seen = new Set();
    ledger.states.forEach((row, i) => {
      const where = `ledger.states[${i}]`;
      if (!isObject(row)) { problems.push(`${where} must be an object`); return; }
      if (!isText(row.name)) problems.push(`${where}.name must be non-empty text`);
      known(row.asOf, `${where}.asOf`);
      if (!isText(row.text)) problems.push(`${where}.text must be non-empty text`);
      else if (row.text.length > STATE_MAX) problems.push(`${where}.text must be at most ${STATE_MAX} characters`);
      if (isText(row.name) && isText(row.asOf)) {
        const key = `${row.name}\n${row.asOf}`;
        if (seen.has(key)) problems.push(`${where} repeats a state for ${row.name} at that episode`);
        seen.add(key);
      }
    });
  }
  if (!Array.isArray(ledger.threads)) problems.push("ledger.threads must be a list");
  else {
    const seen = new Set();
    ledger.threads.forEach((row, i) => {
      const where = `ledger.threads[${i}]`;
      if (!isObject(row)) { problems.push(`${where} must be an object`); return; }
      if (!isText(row.id)) problems.push(`${where}.id must be non-empty text`);
      else if (seen.has(row.id)) problems.push(`${where}.id repeats an earlier thread`);
      else seen.add(row.id);
      if (!isText(row.what)) problems.push(`${where}.what must be non-empty text`);
      else if (row.what.length > THREAD_MAX) problems.push(`${where}.what must be at most ${THREAD_MAX} characters`);
      known(row.opened, `${where}.opened`);
      if (!(row.due == null || isText(row.due))) problems.push(`${where}.due must name an episode or be null`);
      else if (isText(row.due)) known(row.due, `${where}.due`);
      if (!(row.closed == null || isText(row.closed))) problems.push(`${where}.closed must name an episode or be null`);
      else if (isText(row.closed)) known(row.closed, `${where}.closed`);
    });
  }
  // The row caps: one problem per episode over its cap, then the series stops.
  const overCap = (rows, key, per) => {
    const count = new Map();
    for (const row of rows) if (isObject(row) && isText(row[key])) count.set(row[key], (count.get(row[key]) || 0) + 1);
    return [...count].filter(([, n]) => n > per).map(([id]) => id);
  };
  if (Array.isArray(ledger.states)) {
    for (const id of overCap(ledger.states, "asOf", STATE_PER_EPISODE)) problems.push(`Episode ${id} has more than ${STATE_PER_EPISODE} state rows`);
    if (ledger.states.length > STATES_MAX) problems.push(`More than ${STATES_MAX} state rows`);
  }
  if (Array.isArray(ledger.threads)) {
    for (const id of overCap(ledger.threads, "opened", THREADS_PER_EPISODE)) problems.push(`Episode ${id} opens more than ${THREADS_PER_EPISODE} threads`);
    if (ledger.threads.length > THREADS_MAX) problems.push(`More than ${THREADS_MAX} threads`);
  }
  return problems;
}

// The ledger split in two: send, the rows complete enough to store; held, the writer's rows the link leaves out (a
// half-typed card, one over the length limit, a repeat, one naming an episode not in episodeIds, or one past a row
// cap). Held rows stay in the browser as typed. The caps count sendable rows in array order: the 7th and later state
// rows of an episode, the 4th and later threads opened in an episode, and anything past the series stops are held;
// capped lists their indexes so the STATE tab can mark them, and capped.stop the ones the series stop holds (that
// reason is named first: a row past the stop would be held even with room in its episode).
function partitionLedger(ledger, episodeIds) {
  const ids = new Set(episodeIds || []);
  const src = isObject(ledger) ? ledger : { states: [], threads: [] };
  const capped = { states: [], threads: [], stop: { states: [], threads: [] } };
  const full = (count, id, per, total, max) => (total >= max ? "stop" : (count.get(id) || 0) >= per ? "episode" : "");
  const hold = (kind, i, why) => { capped[kind].push(i); if (why === "stop") capped.stop[kind].push(i); };
  const sentAt = { states: [], threads: [] }; // the indexes of the rows that are sent
  const states = [];
  const heldStates = [];
  const seenS = new Set();
  const perS = new Map();
  for (const [i, row] of (Array.isArray(src.states) ? src.states : []).entries()) {
    const key = isObject(row) && isText(row.name) ? `${row.name.trim()}\n${row.asOf}` : null;
    if (!key || !isText(row.text) || !isText(row.asOf) || !ids.has(row.asOf) || row.text.trim().length > STATE_MAX || seenS.has(key)) { heldStates.push(row); continue; }
    const whyS = full(perS, row.asOf, STATE_PER_EPISODE, states.length, STATES_MAX);
    if (whyS) { heldStates.push(row); hold("states", i, whyS); continue; }
    seenS.add(key);
    perS.set(row.asOf, (perS.get(row.asOf) || 0) + 1);
    sentAt.states.push(i);
    states.push({ name: row.name.trim(), asOf: row.asOf, text: row.text.trim() });
  }
  const threads = [];
  const heldThreads = [];
  const seenT = new Set();
  const perT = new Map();
  for (const [i, row] of (Array.isArray(src.threads) ? src.threads : []).entries()) {
    const id = isObject(row) && isText(row.id) ? row.id.trim() : null;
    if (!id || !isText(row.what) || !isText(row.opened) || !ids.has(row.opened) || row.what.trim().length > THREAD_MAX || seenT.has(id)) { heldThreads.push(row); continue; }
    const whyT = full(perT, row.opened, THREADS_PER_EPISODE, threads.length, THREADS_MAX);
    if (whyT) { heldThreads.push(row); hold("threads", i, whyT); continue; }
    seenT.add(id);
    perT.set(row.opened, (perT.get(row.opened) || 0) + 1);
    sentAt.threads.push(i);
    threads.push({
      id,
      what: row.what.trim(),
      opened: row.opened,
      due: isText(row.due) && ids.has(row.due) ? row.due : null,
      closed: isText(row.closed) && ids.has(row.closed) ? row.closed : null,
    });
  }
  return { send: { states, threads }, held: { states: heldStates, threads: heldThreads }, capped, sentAt, ids };
}

// The indexes of the writer's rows a row cap holds in the browser: { states: [i], threads: [i], stop: { states: [i],
// threads: [i] } }, stop being the ones held by the series stop rather than their episode's cap.
export function cappedRows(ledger, episodeIds) {
  return partitionLedger(ledger, episodeIds).capped;
}

// The episodes a row must not be moved onto because they are at their per-episode cap: { states: [id], threads: [id] }.
// Counted as the connector counts, over the rows the link would send (complete rows, in array order), with the row
// being edited left out (excludeRow: { kind: "states" | "threads", index }). The series stops are not counted here:
// moving a row from one episode to another does not change the series total.
export function fullEpisodes(ledger, episodeIds, { excludeRow } = {}) {
  const src = isObject(ledger) ? ledger : {};
  const without = (kind) => {
    const rows = Array.isArray(src[kind]) ? src[kind] : [];
    return excludeRow && excludeRow.kind === kind ? rows.filter((_, i) => i !== excludeRow.index) : rows;
  };
  const { send } = partitionLedger({ states: without("states"), threads: without("threads") }, episodeIds);
  const atCap = (rows, key, per) => {
    const count = new Map();
    for (const row of rows) count.set(row[key], (count.get(row[key]) || 0) + 1);
    return [...count].filter(([, n]) => n >= per).map(([id]) => id);
  };
  return { states: atCap(send.states, "asOf", STATE_PER_EPISODE), threads: atCap(send.threads, "opened", THREADS_PER_EPISODE) };
}

// fullEpisodes for every row at once, for the STATE tab: { states: [[id] per row], threads: [[id] per row] }, each
// list the same as fullEpisodes(ledger, episodeIds, { excludeRow }) for that row less the row's own episode (asOf or
// opened), which is always a choice for it. Leaving out a row that is not sent changes nothing, and leaving out a
// sent row changes only its own episode's count, unless a series stop is reached or, for a thread, a later thread
// repeats its id: only those rows are counted again, so the tab does not count the ledger once per row.
export function fullEpisodesByRow(ledger, episodeIds) {
  const src = isObject(ledger) ? ledger : {};
  const all = fullEpisodes(src, episodeIds);
  const { send, sentAt } = partitionLedger(src, episodeIds);
  const out = { states: [], threads: [] };
  for (const [kind, max, key] of [["states", STATES_MAX, "asOf"], ["threads", THREADS_MAX, "opened"]]) {
    const rows = Array.isArray(src[kind]) ? src[kind] : [];
    const sent = new Set(sentAt[kind]);
    const stopped = send[kind].length >= max;
    const idOf = (row) => (isObject(row) && isText(row.id) ? row.id.trim() : null);
    rows.forEach((row, i) => {
      const again = sent.has(i) && (stopped || (kind === "threads" && rows.some((r, j) => j > i && idOf(r) === idOf(row))));
      const list = again ? fullEpisodes(src, episodeIds, { excludeRow: { kind, index: i } })[kind] : all[kind];
      const own = isObject(row) ? row[key] : undefined;
      out[kind].push(list.filter((id) => id !== own));
    });
  }
  return out;
}

// Rows complete enough to store. A half-typed card, or a row past a cap, stays in the browser and is left out.
export function sendableLedger(ledger, episodeIds) {
  const { send: shaped, ids } = partitionLedger(ledger, episodeIds);
  return ledgerProblems(shaped, [...ids]).length ? { states: [], threads: [] } : cleanLedger(shaped);
}

export const EMPTY_LEDGER_JSON = JSON.stringify({ states: [], threads: [] });

// The ledger a connector's GET or refused PUT carries. undefined when the body has no ledger field at all (a connector
// started before the ledger existed): the browser's ledger is then left as it is, never read as empty. Otherwise the
// stored ledger, or an empty one when none is stored (null).
export function connectorLedger(body) {
  if (!isObject(body) || body.ledger === undefined) return undefined;
  return isObject(body.ledger) ? body.ledger : { states: [], threads: [] };
}

// Whether the writer's ledger holds changes the connector has not had, so the connector's must not replace it. mine
// and theirs are sendable ledgers as JSON text (theirs undefined when not known); had is what this browser recorded
// the connector last had (JSON text or the link's unsent marker), undefined with no record (a first link, or a record
// from before the ledger). With no record, a writer's non-empty ledger that differs from theirs is unsent: the writer
// wins on a first link, as the bible does.
export function ledgerUnsent({ mine, had, theirs }) {
  if (theirs !== undefined && mine === theirs) return false;
  if (typeof had !== "string") return mine !== EMPTY_LEDGER_JSON;
  return mine !== had;
}

// What a reconnect does to the ledger's record (had in ledgerUnsent). The record drops only when the connector's
// file went back or starts blank, so a browser with no unsent rows takes that other ledger. A reconnect because the
// open episode is missing (a 409, or the read that finds it gone) keeps it: the ledger is still the connector's
// own, and rows this browser removed or has not sent yet must not come back as differences.
export function ledgerHadOnConnect({ version, wentBack = false } = {}) {
  return version === 0 || wentBack === true ? undefined : "keep"; // "keep" is a marker, not JSON: the record is left as it is
}

// The episodes a ledger row may name in a PUT: the browser's episodes the connector has (remoteIds, null when not
// read yet), plus add (episodes this PUT sends), minus drop (episodes this PUT removes). A row naming any other episode
// is held back, so a PUT is never refused whole (400) for a ledger row, which would also hold back the writer's words.
export function ledgerIds(docIds, remoteIds, { add = [], drop = [] } = {}) {
  const doc = Array.isArray(docIds) ? docIds : [];
  const gone = new Set(drop);
  if (!Array.isArray(remoteIds)) return doc.filter((id) => !gone.has(id));
  const there = new Set([...remoteIds, ...add]);
  return doc.filter((id) => there.has(id) && !gone.has(id));
}

// The connector's ledger as the browser keeps it: the connector's rows, then the writer's rows it does not have that
// must stay. The writer's rows are the tab's own (local) and, when given, the ledger saved in this browser right now
// (stored), which another tab may have changed: a row another tab holds lives only there and in that tab's memory.
// A row the connector does not have stays when:
// - the link would not send it under episodeIds (held: half-typed, too long, a repeat, naming an episode the connector
//   does not have, or past a row cap); or
// - it could be sent but was not on base, the connector's ledger as this tab last sent or took it: another tab added
//   it and has not sent it yet.
// It goes when it could be sent and was on base (or there is no base): the connector had it and it was removed there.
// A row the connector has (the same state, or a thread with the same id) is not doubled. Order: the connector's rows,
// then the tab's kept rows in their order, then the saved ledger's kept rows in theirs; a saved row that is the same as
// one of the tab's (or a thread with the same id) is not added twice. Taking the connector's ledger therefore never
// deletes a row the connector never had.
export function mergeLedgerIn(local, remote, episodeIds, { stored, base } = {}) {
  const R = isObject(remote) ? remote : {};
  const rs = Array.isArray(R.states) ? R.states : [];
  const rt = Array.isArray(R.threads) ? R.threads : [];
  const B = isObject(base) ? base : null;
  const bs = B && Array.isArray(B.states) ? B.states : [];
  const bt = B && Array.isArray(B.threads) ? B.threads : [];
  const t = (v) => String(v ?? "").trim();
  const sameState = (a, b) => isObject(a) && isObject(b) && t(a.name) === t(b.name) && a.asOf === b.asOf && t(a.text) === t(b.text);
  const idOf = (row) => (isObject(row) ? t(row.id) : "");
  const theirIds = new Set(rt.map(idOf));
  const baseIds = new Set(bt.map(idOf));
  const inRemote = { states: (row) => rs.some((r) => sameState(r, row)), threads: (row) => !!idOf(row) && theirIds.has(idOf(row)) };
  const onBase = { states: (row) => bs.some((b) => sameState(b, row)), threads: (row) => !!idOf(row) && baseIds.has(idOf(row)) };
  // The rows of one ledger that stay, in its order.
  const keep = (ledger) => {
    const { held } = partitionLedger(ledger, episodeIds);
    const out = { states: [], threads: [] };
    for (const kind of ["states", "threads"]) {
      const heldSet = new Set(held[kind]);
      const rows = isObject(ledger) && Array.isArray(ledger[kind]) ? ledger[kind] : [];
      for (const row of rows) {
        if (inRemote[kind](row)) continue;
        if (heldSet.has(row) || (B && !onBase[kind](row))) out[kind].push(row);
      }
    }
    return out;
  };
  const mine = keep(local);
  const out = { states: [...rs, ...mine.states], threads: [...rt, ...mine.threads] };
  if (stored !== undefined && stored !== null) {
    const saved = keep(stored);
    // Rows the tab kept too are not added twice: states matched by their exact JSON, one for one (so two half-typed
    // cards stay two), threads by id (the tab's copy of a thread wins, as the connector's does).
    const count = new Map();
    for (const row of mine.states) { const k = JSON.stringify(row); count.set(k, (count.get(k) || 0) + 1); }
    const localIds = new Set(mine.threads.map(idOf).filter(Boolean));
    const localThreadJson = new Set(mine.threads.map((row) => JSON.stringify(row)));
    for (const row of saved.states) {
      const k = JSON.stringify(row);
      if (count.get(k)) { count.set(k, count.get(k) - 1); continue; }
      out.states.push(row);
    }
    for (const row of saved.threads) {
      if (idOf(row) ? localIds.has(idOf(row)) : localThreadJson.has(JSON.stringify(row))) continue;
      out.threads.push(row);
    }
  }
  return out;
}

export function cleanLedger(ledger) {
  return {
    states: ledger.states.map((row) => ({ name: row.name.trim(), asOf: row.asOf, text: row.text.trim() })),
    threads: ledger.threads.map((row) => ({
      id: row.id.trim(),
      what: row.what.trim(),
      opened: row.opened,
      due: row.due || null,
      closed: row.closed || null,
    })),
  };
}

// series: { episodes: [{ id, title, text, plan }], ledger? }. episodeId must be one of them.
// Returns null when the episode is not in the series.
export function episodePacket(series, episodeId) {
  const episodes = Array.isArray(series && series.episodes) ? series.episodes : [];
  const n = at(episodes, episodeId);
  if (n < 0) return null;
  const ep = episodes[n];
  const prev = n > 0 ? episodes[n - 1] : null;
  const ledger = isObject(series.ledger) ? series.ledger : {};
  const states = Array.isArray(ledger.states) ? ledger.states : [];
  const threads = Array.isArray(ledger.threads) ? ledger.threads : [];
  const ending = prev ? endingOf(prev.text) : "";

  const latest = new Map();
  for (const row of states) {
    if (!isObject(row) || !isText(row.name)) continue;
    const i = at(episodes, row.asOf);
    if (i < 0 || i > n) continue;
    const held = latest.get(row.name);
    if (!held || at(episodes, held.asOf) <= i) latest.set(row.name, row);
  }

  const open = [];
  for (const row of threads) {
    if (!isObject(row) || !isText(row.id)) continue;
    const opened = at(episodes, row.opened);
    if (opened < 0 || opened > n) continue;
    if (isText(row.closed)) {
      const closed = at(episodes, row.closed);
      if (closed >= 0 && closed < n) continue;
    }
    const due = isText(row.due) ? at(episodes, row.due) : -1;
    open.push({
      id: row.id,
      what: row.what || "",
      opened: row.opened,
      due: row.due || null,
      dueNow: due === n,
    });
  }

  return {
    episodeId: ep.id,
    n: n + 1,
    plan: ep.plan || null,
    previous: prev ? { episodeId: prev.id, n, title: prev.title || "", ending, words: wordsOf(ending).length } : null,
    state: [...latest.values()].map((row) => ({ name: row.name, asOf: row.asOf, n: at(episodes, row.asOf) + 1, text: row.text || "" })),
    threads: open,
  };
}

// ---------- publish progress over the link ----------
// The studio's publication aggregate, publishProgress in a link PUT (app/lib/brief-card.mjs publishProgress makes it):
// { publishedWords, publishedEpisodes, startedOn }. The connector stores it only through this check, so
// get_contest_brief can plan from it (docs/decisions/0004). Exactly those three keys: both counts whole numbers, 0 or
// more; startedOn a real calendar day YYYY-MM-DD or null. Published words need a published episode, and so does a
// start day. Anything else is refused whole with PROGRESS_REFUSED and every problem named; nothing is repaired.
export const PROGRESS_REFUSED = "The publish progress was not saved.";
const PROGRESS_KEYS = ["publishedWords", "publishedEpisodes", "startedOn"];
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;
export function progressProblems(p) {
  if (!isObject(p)) return ["publishProgress must be an object with publishedWords, publishedEpisodes and startedOn, or null"];
  const problems = [];
  const extra = Object.keys(p).filter((k) => !PROGRESS_KEYS.includes(k));
  if (extra.length) problems.push(`publishProgress has fields it does not use: ${extra.join(", ")}`);
  for (const k of ["publishedWords", "publishedEpisodes"]) if (!isCount(p[k])) problems.push(`publishProgress.${k} must be a whole number, 0 or more (it is ${JSON.stringify(p[k])})`);
  if (!(p.startedOn === null || isIsoDate(p.startedOn))) problems.push(`publishProgress.startedOn must be a date written YYYY-MM-DD, or null (it is ${JSON.stringify(p.startedOn)})`);
  if (isCount(p.publishedWords) && p.publishedWords > 0 && p.publishedEpisodes === 0) problems.push("publishProgress has published words but no published episode");
  if (isIsoDate(p.startedOn) && p.publishedEpisodes === 0) problems.push("publishProgress has a start day but no published episode");
  return problems;
}
// { ok: true, value } with value the stored copy ({ publishedWords, publishedEpisodes, startedOn }, in that order), or
// { ok: false, error } with error PROGRESS_REFUSED and every problem progressProblems names. null is not progress here:
// the link handles null (clear) itself.
export function cleanPublishProgress(p) {
  const problems = progressProblems(p);
  if (problems.length) return { ok: false, error: `${PROGRESS_REFUSED} ${problems.join(". ")}.` };
  return { ok: true, value: { publishedWords: p.publishedWords, publishedEpisodes: p.publishedEpisodes, startedOn: p.startedOn } };
}
