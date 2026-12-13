// The drafting packet for one episode. Pure. It reads the series the connector already
// holds and returns only what is true as of this episode: its plan, the previous
// episode's ending, the latest character or power state from this episode or earlier,
// and threads still open. A later episode's state is left out. Nothing here decides
// whether a draft is good.

import { isObject, isText } from "./shapes.mjs";

export const ENDING_WORDS = 150;
export const STATE_MAX = 400;
export const THREAD_MAX = 240;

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
  return problems;
}

// Rows complete enough to store. A half-typed card stays in the browser and is left out.
export function sendableLedger(ledger, episodeIds) {
  const ids = new Set(episodeIds || []);
  const src = isObject(ledger) ? ledger : { states: [], threads: [] };
  const states = [];
  const seenS = new Set();
  for (const row of Array.isArray(src.states) ? src.states : []) {
    if (!isObject(row) || !isText(row.name) || !isText(row.text) || !isText(row.asOf) || !ids.has(row.asOf)) continue;
    if (row.text.trim().length > STATE_MAX) continue;
    const key = `${row.name.trim()}\n${row.asOf}`;
    if (seenS.has(key)) continue;
    seenS.add(key);
    states.push({ name: row.name.trim(), asOf: row.asOf, text: row.text.trim() });
  }
  const threads = [];
  const seenT = new Set();
  for (const row of Array.isArray(src.threads) ? src.threads : []) {
    if (!isObject(row) || !isText(row.id) || !isText(row.what) || !isText(row.opened) || !ids.has(row.opened)) continue;
    if (row.what.trim().length > THREAD_MAX) continue;
    const id = row.id.trim();
    if (seenT.has(id)) continue;
    seenT.add(id);
    threads.push({
      id,
      what: row.what.trim(),
      opened: row.opened,
      due: isText(row.due) && ids.has(row.due) ? row.due : null,
      closed: isText(row.closed) && ids.has(row.closed) ? row.closed : null,
    });
  }
  const shaped = { states, threads };
  return ledgerProblems(shaped, [...ids]).length ? { states: [], threads: [] } : cleanLedger(shaped);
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
