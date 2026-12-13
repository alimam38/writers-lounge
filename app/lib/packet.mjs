// The drafting packet for one episode. Pure. It reads the series the connector already
// holds and returns only what is true as of this episode: its plan, the previous
// episode's ending, the latest character or power state from this episode or earlier,
// and threads still open. A later episode's state is left out. Nothing here decides
// whether a draft is good.

import { isObject, isText } from "./shapes.mjs";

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
// capped lists their indexes so the STATE tab can mark them.
function partitionLedger(ledger, episodeIds) {
  const ids = new Set(episodeIds || []);
  const src = isObject(ledger) ? ledger : { states: [], threads: [] };
  const capped = { states: [], threads: [] };
  const full = (count, id, per, total, max) => (count.get(id) || 0) >= per || total >= max;
  const states = [];
  const heldStates = [];
  const seenS = new Set();
  const perS = new Map();
  for (const [i, row] of (Array.isArray(src.states) ? src.states : []).entries()) {
    const key = isObject(row) && isText(row.name) ? `${row.name.trim()}\n${row.asOf}` : null;
    if (!key || !isText(row.text) || !isText(row.asOf) || !ids.has(row.asOf) || row.text.trim().length > STATE_MAX || seenS.has(key)) { heldStates.push(row); continue; }
    if (full(perS, row.asOf, STATE_PER_EPISODE, states.length, STATES_MAX)) { heldStates.push(row); capped.states.push(i); continue; }
    seenS.add(key);
    perS.set(row.asOf, (perS.get(row.asOf) || 0) + 1);
    states.push({ name: row.name.trim(), asOf: row.asOf, text: row.text.trim() });
  }
  const threads = [];
  const heldThreads = [];
  const seenT = new Set();
  const perT = new Map();
  for (const [i, row] of (Array.isArray(src.threads) ? src.threads : []).entries()) {
    const id = isObject(row) && isText(row.id) ? row.id.trim() : null;
    if (!id || !isText(row.what) || !isText(row.opened) || !ids.has(row.opened) || row.what.trim().length > THREAD_MAX || seenT.has(id)) { heldThreads.push(row); continue; }
    if (full(perT, row.opened, THREADS_PER_EPISODE, threads.length, THREADS_MAX)) { heldThreads.push(row); capped.threads.push(i); continue; }
    seenT.add(id);
    perT.set(row.opened, (perT.get(row.opened) || 0) + 1);
    threads.push({
      id,
      what: row.what.trim(),
      opened: row.opened,
      due: isText(row.due) && ids.has(row.due) ? row.due : null,
      closed: isText(row.closed) && ids.has(row.closed) ? row.closed : null,
    });
  }
  return { send: { states, threads }, held: { states: heldStates, threads: heldThreads }, capped, ids };
}

// The indexes of the writer's rows a row cap holds in the browser: { states: [i], threads: [i] }.
export function cappedRows(ledger, episodeIds) {
  return partitionLedger(ledger, episodeIds).capped;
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

// The connector's ledger as the browser keeps it: the connector's rows, then the writer's rows the link would not send
// under episodeIds (held: half-typed, too long, a repeat, naming an episode the connector does not have, or past a
// row cap). Taking the
// connector's ledger therefore never deletes a row the connector never had. A held row the connector already has (the
// same state, or a thread with the same id) is not doubled.
export function mergeLedgerIn(local, remote, episodeIds) {
  const R = isObject(remote) ? remote : {};
  const rs = Array.isArray(R.states) ? R.states : [];
  const rt = Array.isArray(R.threads) ? R.threads : [];
  const { held } = partitionLedger(local, episodeIds);
  const t = (v) => String(v ?? "").trim();
  const sameState = (a, b) => isObject(a) && isObject(b) && t(a.name) === t(b.name) && a.asOf === b.asOf && t(a.text) === t(b.text);
  const theirIds = new Set(rt.filter(isObject).map((r) => t(r.id)));
  return {
    states: [...rs, ...held.states.filter((h) => !rs.some((r) => sameState(r, h)))],
    threads: [...rt, ...held.threads.filter((h) => !(isObject(h) && t(h.id) && theirIds.has(t(h.id))))],
  };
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
