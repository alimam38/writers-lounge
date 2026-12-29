#!/usr/bin/env node
// Storyline connector: lets an AI assistant (Claude Desktop, Claude Code or any MCP client)
// read and edit the writer's series, while the editor in the browser stays in step.
//
// - Speaks MCP over stdio (newline-delimited JSON-RPC 2.0), with no dependencies.
// - Keeps the series in one JSON file (STORYLINE_DATA folder, default ~/.storyline).
// - Opens a link for the editor on 127.0.0.1 only (STORYLINE_PORT, default 4723).
//   It answers only this computer, only pages served from this computer, and only requests
//   that carry the x-storyline header, so other websites can't read or change the story.
// - Every change raises a version number. An edit made against an older version is refused,
//   so neither the writer nor the assistant can silently overwrite the other. The last
//   versions are kept in the file's history.

import { createServer } from "node:http";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { reviewFor } from "../app/lib/review.mjs";
import { continuityItems } from "../app/lib/continuity.mjs";
import { shotsFrom, clipsFrom, wc } from "../app/lib/plan.mjs";
import { castFrom } from "../app/lib/cast.mjs";
import { MAX_SCENES, isText, isObject, planProblems, draftRequestProblems } from "../app/lib/shapes.mjs";
import { cleanLedger, cleanPublishProgress, episodePacket, ledgerProblems } from "../app/lib/packet.mjs";
import { briefForCoWriter, briefSummary, isIsoDate, validateBrief } from "../app/lib/contest.mjs";
import { planSchedule } from "../app/lib/schedule.mjs";
import { PARTS, CONFIRM, BOARD_FIELDS, SNAPSHOT_NAME, PRE_RESTORE_NAME, PRE_MIGRATION_NAME, PRE_RECOVERY_NAME, PRE_HISTORY_NAME, CORRUPT_NAME, parseSource, parseParts, partsFromSeries, readSourceText, planRestore, describePoint, sortPoints, preRestoreStamp, preRestoreName, preMigrationName, preRecoveryName, preHistoryName, undoSentence, historyPoints, historyPoint } from "./restore.mjs";
import { needsCompaction, compactHistory, pushHistory, entryMeta } from "./history.mjs";
import { createLock, LockBusy, retryBusy, sweepLeftovers, BUSY_CODES, RETRY_TRIES } from "./file-lock.mjs";
import { BLANK_EPISODE_ID, blankEpisode, isFlat, migrateFlat, recoverStray, normalizeSeries, currentEpisode, episodeList, pickEpisode, patchEpisode, applyLinkEpisodes, withAliases } from "./series-file.mjs";

const NAME = "storyline";
const VERSION = "0.1.0";
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const DATA_DIR = process.env.STORYLINE_DATA || join(homedir(), ".storyline");
const FILE = join(DATA_DIR, "series.json");
const PORT = Number(process.env.STORYLINE_PORT || 4723);
const MIN_WORDS = 1000;
const DEFAULT_RANGE = "1,500–1,800 words";
const FIELDS = BOARD_FIELDS;
const HISTORY = 20;
const MAX_PUT_BYTES = 2_000_000; // per link PUT
const log = (...a) => process.stderr.write(`[storyline] ${a.join(" ")}\n`);
// STORYLINE_TRACE=1 logs each time series.json is read from disk (mcp/test.mjs counts them to check the poll cache).
const TRACE = process.env.STORYLINE_TRACE === "1";
// Every connector process saving this series takes this lock around its read, change and write (mcp/file-lock.mjs).
const LOCK = join(DATA_DIR, "series.lock");
const lock = createLock(LOCK, { log });
const BUSY = "Another assistant is saving; try again.";
// The new file could not replace series.json because another program kept it open (save, below): nothing was saved.
const READER_BUSY = "Another program is reading the story; try again.";
const READER_BUSY_TOOL = "Another program has the series file open, so it could not be replaced; try again in a moment. Nothing was changed.";
class FileBusy extends Error {}

// ---------- the series file ----------
// The rules for the episodes are in mcp/series-file.mjs. The series' own fields:
// bible: the writer's canon, a list of { id?, name, aka?, note? } the editor sends over the link.
// episodes: [{ id, title, text, plan, aiReview, createdAt, updatedAt }], in order (n is the position, never stored),
//   and currentEpisodeId, the episode the tools read when none is named. Each episode's:
//   aiReview: the co-writer's three-tier review of that episode, set only by the post_review action (null until then).
//   plan: the episode plan the writer chose in the studio, { idea: { title, setup, stakes, cliff },
//   scenes: [{ n, place, beats }], range, chosenAt }. The studio sends it over the link; the
//   co-writer may revise it with set_plan. null until one is chosen.
// draftRequest: the writer's ask for a draft, { id, requestedAt, scenes: "all" | [n...],
//   mode: "scene" | "full", range, minWords, note, episodeId }, sent by the studio over the link. A
//   write_episode to that episode clears it and records the fulfilment in history. null when nothing is asked.
// contest: the writer's Contest Brief (app/lib/contest.mjs), sent by the studio over the link and checked with
//   validateBrief. The browser is its author: no tool writes it and a restore leaves it as it is. Its prizes never
//   reach the co-writer: get_contest_brief reads it through briefForCoWriter (docs/decisions/0004). Optional.
// publishProgress: the studio's publication aggregate, { publishedWords, publishedEpisodes, startedOn }, sent over the
//   link and checked with cleanPublishProgress (app/lib/packet.mjs). Published words are counted as of each episode's
//   Publish in the studio. The browser is its author: no tool writes it and a restore leaves it as it is.
//   get_contest_brief plans from it. Optional; null or absent when the studio has sent none.
// Series files saved before these existed lack them; load() fills them in, and every read below
// still falls back to [] / null. A file saved before episodes is migrated by load() (see migrate below).
const blank = () => ({ version: 0, updated: null, by: null, board: { name: "", answers: {} }, bible: [], episodes: [blankEpisode()], currentEpisodeId: BLANK_EPISODE_ID, draftRequest: null, history: [] });

// Reading the file. A missing file is a new series. A file that is there but is not a series (it doesn't parse, or
// has no version number) is moved aside as series.corrupt-<time>.json and the connector starts blank: it is never
// written over. A file that is there but can't be read at all (a folder, no permission, locked by another program)
// is not treated as empty either: the state is marked UNREADABLE and save() refuses, so nothing replaces it.
const UNREADABLE = Symbol("unreadable");
let lastUnreadable = null; // the last read error logged, so a 1 s poll doesn't repeat it
let lastStuck = null; // likewise the last damaged file that could not be moved aside (why it is damaged, and why it stayed)
export function load() {
  let raw;
  try { raw = readFileSync(FILE, "utf8"); if (TRACE) log("trace: read series.json"); } catch (e) {
    if (e && e.code === "ENOENT") { lastStuck = null; return blank(); }
    const why = (e && (e.code || e.message)) || String(e);
    if (lastUnreadable !== why) { lastUnreadable = why; log(`could not read ${FILE} (${why}); nothing will be saved over it until it can be read`); }
    return { ...blank(), [UNREADABLE]: true };
  }
  lastUnreadable = null;
  let parsed;
  try { parsed = JSON.parse(raw); } catch { parsed = undefined; }
  if (isObject(parsed) && Number.isInteger(parsed.version) && parsed.version >= 0) {
    lastStuck = null;
    if (isFlat(parsed)) return lock.held() ? migrate(parsed, raw) : loadLocked(() => migrate(parsed, raw, false));
    const { episodes: _e, currentEpisodeId: _c, ...base } = blank();
    const r = recoverStray(normalizeSeries({ ...base, ...parsed }));
    compactOnLoad(r.series, raw);
    if (!r.recovered) return r.series;
    return lock.held() ? recover(r, raw) : loadLocked((e) => recover(r, raw, e));
  }
  if (!lock.held()) return loadLocked(() => ({ ...blank(), [UNREADABLE]: true }));
  return quarantine(parsed === undefined ? "is not valid JSON" : "has no version number") ? blank() : { ...blank(), [UNREADABLE]: true };
}

// A read that has to write (moving a flat file to episodes, recovering words an older connector left, moving a damaged
// file aside) does it with the lock held, on the file read again under the lock, so a change another connector process
// saved between the first read and the lock is never written over. When the lock can't be had within 5 s, busy says
// what the read gives instead: the write waits for a later read, and nothing is saved over the file meanwhile.
function loadLocked(busy) {
  try { return withSeriesLock(() => load()); } catch (e) {
    if (e instanceof LockBusy) return busy(e);
    throw e;
  }
}

// A file saved before episodes (title, text, plan and aiReview at the top) becomes one episode (mcp/series-file.mjs
// migrateFlat). The file is only rewritten after it parsed as a series, and only once a copy of it as it was is kept
// as series.pre-migration-<time>.json; the version does not move (nothing in the story changed). If the copy or the
// write fails, the migrated series is used in memory and the next save tries the copy again first (save refuses to
// write without it). Migrating twice changes nothing: a migrated file is no longer flat. The episode's id is a
// fingerprint of the file's text (migrateFlat's raw), so every read of a file that could not be migrated shows the
// same episode, and the migration that lands later keeps its id.
const PRE_MIGRATION = Symbol("pre-migration"); // the flat file's text, on a migrated series not yet written
let lastMigrationError = null;
function migrate(parsed, raw, write = true) {
  const { episodes: _e, currentEpisodeId: _c, ...base } = blank();
  const s = normalizeSeries({ ...base, ...migrateFlat(parsed, { raw }).series });
  s[PRE_MIGRATION] = raw;
  compactOnLoad(s, raw);
  if (!write) return s; // another process holds the lock: used in memory, written at a later read or save
  try {
    save(s);
    log(`${FILE} was saved before episodes; it now holds them as one episode (a copy of the file as it was is in ${DATA_DIR}, series.pre-migration-<time>.json).`);
  } catch (e) {
    const w = why(e);
    if (lastMigrationError !== w) { lastMigrationError = w; log(`could not write the migrated series (${w}); it is used as episodes in memory, and the next save tries again`); }
  }
  return s;
}
function keepPreMigration(raw) {
  mkdirSync(DATA_DIR, { recursive: true });
  const first = preRestoreStamp();
  let stamp = first;
  for (let i = 2; existsSync(join(DATA_DIR, preMigrationName(stamp))); i++) stamp = `${first}-${i}`;
  writeFileSync(join(DATA_DIR, preMigrationName(stamp)), raw);
}

// A history written before history was kept as changes (every entry the whole series), or one an older connector put a
// whole entry into, is rewritten once: the newest entry whole and every older one a diff against the one just newer
// (mcp/history.mjs, docs/decisions/0008-history-as-changes.md). The rewrite is made in memory when the file is read and
// lands with the next save, which first keeps the file as it was, byte for byte, as series.pre-history-<time>.json
// (CONTRIBUTING.md rule 12); if that copy can't be written, the save is refused and the file stays as it was. Nothing in
// the story changes and the version does not move. A rewritten history needs no second rewrite.
const PRE_HISTORY = Symbol("pre-history"); // the file's text, on a series whose history was rewritten but not yet saved
function compactOnLoad(s, raw) {
  if (!needsCompaction(s.history)) return s;
  const c = compactHistory(s.history);
  if (c.changed) { s.history = c.history; s[PRE_HISTORY] = raw; }
  return s;
}
function keepPreHistory(raw) {
  mkdirSync(DATA_DIR, { recursive: true });
  const first = preRestoreStamp();
  let stamp = first;
  for (let i = 2; existsSync(join(DATA_DIR, preHistoryName(stamp))); i++) stamp = `${first}-${i}`;
  try { writeFileSync(join(DATA_DIR, preHistoryName(stamp)), raw, { flag: "wx" }); } catch (e) {
    throw new Error(`Nothing was saved. Before keeping the history as changes the connector keeps a copy of ${FILE} as it was (${preHistoryName(stamp)}), and that could not be written in ${DATA_DIR} (${why(e)}). The file is unchanged.`);
  }
  log(`${FILE} kept every history entry whole; older entries are now kept as changes (a copy of the file as it was is ${join(DATA_DIR, preHistoryName(stamp))}).`);
}

// Words an older connector left at the top of a file that holds episodes (mcp/series-file.mjs recoverStray) move into a
// new episode at the end, recorded in history as a recovery (the version moves: the series gained an episode). First a
// copy of the file as it was is kept as series.pre-recovery-<time>.json. If that copy (or the save) fails, the file is
// left as it is and the series is used in memory with the recovered episode showing, marked so that save() refuses
// with RECOVERY_BLOCKED's message; the next read tries again from the file. Recovering twice changes nothing: a
// recovered file has no stray words left.
const RECOVERY_BLOCKED = Symbol("recovery-blocked"); // the refusal, on a series whose recovery could not be saved
let lastRecoveryError = null;
function recover(r, raw, busy = null) {
  const s = r.series;
  const episodes = [...s.episodes, r.episode];
  // Another connector process held the lock for over 5 s: nothing is written now (no copy either), and the next read
  // tries again.
  if (busy) return { ...s, episodes, [RECOVERY_BLOCKED]: `Nothing was saved. ${FILE} holds words an older connector left outside the episodes, and another assistant is saving the series, so they are moved into an episode at the next read. Try again in a moment.` };
  const blocked = (e) => {
    const w = why(e);
    if (lastRecoveryError !== w) { lastRecoveryError = w; log(`${FILE} holds words an older connector left outside the episodes, and they could not be moved into an episode (${w}); the file is unchanged and nothing will be saved until it can be`); }
    return { ...s, episodes, [RECOVERY_BLOCKED]: `Nothing was saved. ${FILE} holds words an older connector left outside the episodes; before moving them into an episode the connector keeps a copy of the file (series.pre-recovery-<time>.json), and that could not be done in ${DATA_DIR} (${w}). The file is unchanged. Make that folder writable (or free some space), then try again.` };
  };
  let pre;
  try { pre = keepPreRecovery(raw); } catch (e) { return blocked(e); }
  delete s[PRE_HISTORY]; // the pre-recovery copy is the same bytes: the history rewrite in this save needs no second copy
  try {
    const n = commit(s, { episodes }, s.by === "writer" ? "writer" : "assistant", { note: `recovered words an older connector left outside the episodes, as episode ${episodes.length}`, recoveredEpisode: r.episode.id, preRecovery: pre });
    lastRecoveryError = null;
    log(`${FILE} held words an older connector left outside the episodes; they are now episode ${episodes.length}, ${JSON.stringify(r.episode.title)} (a copy of the file as it was is ${join(DATA_DIR, pre)}). Quit any assistant window opened before the update.`);
    return n;
  } catch (e) { return blocked(e); }
}
function keepPreRecovery(raw) {
  mkdirSync(DATA_DIR, { recursive: true });
  const first = preRestoreStamp();
  let stamp = first;
  for (let i = 2; existsSync(join(DATA_DIR, preRecoveryName(stamp))); i++) stamp = `${first}-${i}`;
  writeFileSync(join(DATA_DIR, preRecoveryName(stamp)), raw, { flag: "wx" });
  return preRecoveryName(stamp);
}

// Move a damaged series file aside (never delete it). The time has ':' replaced by '-', which Windows needs in a name.
function quarantine(why) {
  const stamp = new Date().toISOString().replace(/:/g, "-");
  let dest = join(DATA_DIR, `series.corrupt-${stamp}.json`);
  for (let i = 2; existsSync(dest); i++) dest = join(DATA_DIR, `series.corrupt-${stamp}-${i}.json`);
  try {
    renameSync(FILE, dest);
    lastStuck = null;
    log(`${FILE} ${why}; it was moved to ${dest} and a blank series started. Nothing in it was changed.`);
    return true;
  } catch (e) {
    const stuck = `${why}|${(e && (e.code || e.message)) || e}`;
    if (lastStuck !== stuck) { lastStuck = stuck; log(`${FILE} ${why}, and it could not be moved aside (${(e && (e.code || e.message)) || e}); nothing will be saved over it`); }
    return false;
  }
}

// Before each save: the file as it was goes to series.bak (one rolling copy), and the first save of each day also
// copies it to snapshots/series-YYYY-MM-DD.json (this computer's date), keeping the newest SNAPSHOTS of those.
// A copy that fails is logged and the save goes ahead: the copies are a safety net, not a condition. The copy to
// series.bak is tried again while another program holds one of the two files open (retryBusy), and each copy that
// still fails is counted in its log line, so a series.bak that keeps falling behind shows.
const BAK = join(DATA_DIR, "series.bak");
const SNAP_DIR = join(DATA_DIR, "snapshots");
const SNAPSHOTS = 14;
const SNAP_NAME = SNAPSHOT_NAME;
let bakFailures = 0;
function keepCopies() {
  if (!existsSync(FILE)) return;
  try { retryBusy(() => copyFileSync(FILE, BAK)); } catch (e) {
    bakFailures++;
    log(`could not copy the series to ${BAK} (${(e && (e.code || e.message)) || e}${e && BUSY_CODES.has(e.code) ? `, after ${RETRY_TRIES} tries` : ""}); ${bakFailures} such failure${bakFailures === 1 ? "" : "s"} since this connector started, so series.bak may be older than the file before this save`);
  }
  try {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const snap = join(SNAP_DIR, `series-${day}.json`);
    if (existsSync(snap)) return;
    mkdirSync(SNAP_DIR, { recursive: true });
    copyFileSync(FILE, snap);
    const old = readdirSync(SNAP_DIR).filter((n) => SNAP_NAME.test(n)).sort().reverse().slice(SNAPSHOTS);
    for (const n of old) rmSync(join(SNAP_DIR, n), { force: true });
  } catch (e) { log(`could not keep today's snapshot in ${SNAP_DIR} (${(e && (e.code || e.message)) || e})`); }
}

// The new file is written under a name of this process's own (series.json.<pid>.tmp), then renamed over series.json in
// one step, so a reader sees the old file or the new one, never half of one, and two processes never share a temporary
// file. The save holds the lock (a change already holds it from its read; see withSeriesLock). On Windows the rename is
// refused (EPERM, EBUSY or EACCES) while another program has series.json open without letting it be replaced; it is
// tried again (retryBusy, about 1.5 s in all), and if it still fails the temporary file is removed, series.json is as
// it was, and the save fails with FileBusy (the link answers 503, a tool a plain refusal). A series.json marked
// read-only is not busy: that fails at once, as any other error does.
const tmpFile = () => `${FILE}.${process.pid}.tmp`;
const readOnly = (path) => { try { return (statSync(path).mode & 0o200) === 0; } catch { return false; } };
function replaceFile(tmp) {
  try {
    retryBusy(() => renameSync(tmp, FILE), { onRetry: (e) => { if (readOnly(FILE)) throw e; } });
  } catch (e) {
    rmSync(tmp, { force: true });
    if (e && BUSY_CODES.has(e.code) && !readOnly(FILE)) {
      log(`could not replace ${FILE} (${e.code} after ${RETRY_TRIES} tries: another program has it open); nothing was saved`);
      throw new FileBusy(READER_BUSY);
    }
    throw e;
  }
}
function save(state) {
  if (state[UNREADABLE]) throw new Error(`${FILE} could not be read, so it was not replaced`);
  if (state[RECOVERY_BLOCKED]) throw new Error(state[RECOVERY_BLOCKED]);
  mkdirSync(DATA_DIR, { recursive: true });
  lock.withLock(() => {
    // The pre-history copy: once, before the first rewrite. Not when the pre-migration copy of the same bytes is written
    // in this save, and not again once one is in the folder: a later rewrite (a whole entry an older connector added)
    // is checked to rebuild every entry exactly (compactHistory), and series.bak holds the file as it was.
    if (typeof state[PRE_HISTORY] === "string" && typeof state[PRE_MIGRATION] !== "string" && !listNames(DATA_DIR, PRE_HISTORY_NAME).length) keepPreHistory(state[PRE_HISTORY]);
    delete state[PRE_HISTORY];
    if (typeof state[PRE_MIGRATION] === "string") { keepPreMigration(state[PRE_MIGRATION]); delete state[PRE_MIGRATION]; }
    keepCopies();
    const tmp = tmpFile();
    writeFileSync(tmp, JSON.stringify(state, null, 2));
    replaceFile(tmp);
    pollCache = null; // the next poll reads the new file once
  });
}

// A change: its read of the file, its work and its save, with the lock held, so a change made by another connector
// process meanwhile is never written over (each process reads the other's saved version, and the version check refuses
// an edit based on an older one). A wait over 5 s gives up with LockBusy and nothing is saved.
const withSeriesLock = (fn) => { mkdirSync(DATA_DIR, { recursive: true }); return lock.withLock(fn); };

// The link's polls. The editor asks every second whether anything is new; reading and parsing a 100,000-word series
// with its history each time is wasted work. The series last read is kept with the file's identity, size, modification
// time and change time; a poll reads the file again only when one of those changed (another process saved, or the file
// was edited by hand), and otherwise answers from what it has. They are read with statSync bigint (the times in
// nanoseconds), so no part of the key is rounded through a float; the change time also moves when a file is renamed
// over this one. The key is taken before the read, so a file replaced during the read is read again at the next poll.
// A save by this process clears it (the next poll reads once). A series that is not the file as it is (unreadable, a
// recovery or migration not yet saved) is never kept.
let pollCache = null; // { key, state, hash }
function pollState() {
  let key = null;
  try { const st = statSync(FILE, { bigint: true }); if (st.isFile()) key = `${st.ino}:${st.size}:${st.mtimeNs}:${st.ctimeNs}`; } catch { /* missing or unreadable: load() says which */ }
  if (key && pollCache && pollCache.key === key) return pollCache;
  const state = load();
  const entry = { key, state, hash: contentHash(state) };
  pollCache = key && !state[UNREADABLE] && !state[RECOVERY_BLOCKED] && typeof state[PRE_MIGRATION] !== "string" ? entry : null;
  return entry;
}

// What the series holds, as opposed to when and by whom it was last saved (and which episode is current).
const CONTENT = ["board", "bible", "episodes", "draftRequest", "ledger", "contest", "publishProgress"];
const sameContent = (a, b) => CONTENT.every((k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));
// A cheap hash of that content (FNV-1a over its JSON, 8 hex digits). The link serves it, so the editor can tell a file
// that changed without a new version number (restored or edited by hand) from one that did not change. Each field
// added since the first five is hashed only when it is set, so a file without it hashes exactly as a connector from
// before it does and updating does not look like a changed file: no contest brief and no progress, the first five
// (as before the brief); a brief and no progress, six (as before progress); progress, all seven (its brief's slot null
// when there is none, so the list stays unambiguous). Pinned in npm run test:mcp ("hash:" checks).
const hashKeys = (s) => (s.publishProgress != null ? CONTENT : s.contest != null ? CONTENT.slice(0, 6) : CONTENT.slice(0, 5));
export const contentHash = (s) => fingerprint(JSON.stringify(hashKeys(s).map((k) => s[k] ?? null))).toString(16).padStart(8, "0");

// Apply a change: keep the old version in history, raise the version, save. note adds fields to that
// history entry (write_episode uses it to record which draft request it fulfilled). A change that leaves the
// content as it was (only the time and author move) adds no history entry, so it can't push a real one out.
// The newest history entry holds the whole series as it was (every episode); each older one holds only what differs
// from the entry just newer (mcp/history.mjs, docs/decisions/0008-history-as-changes.md), so 20 entries cost about one
// copy of the series plus the edits, not 20 copies.
function commit(state, patch, by, note) {
  const prev = { version: state.version, board: state.board, bible: state.bible || [], episodes: state.episodes, currentEpisodeId: state.currentEpisodeId, ledger: state.ledger || null, contest: state.contest || null, publishProgress: state.publishProgress ?? null, at: state.updated, by: state.by, ...(note || {}) };
  const next = { ...state, ...patch, version: state.version + 1, updated: new Date().toISOString(), by };
  next.history = note || !sameContent(state, next) ? pushHistory(prev, state.history, HISTORY) : state.history || [];
  save(next);
  return next;
}

// The version the assistant last read with get_series (or proved it knew, by passing expected_version), in this
// process. An edit sent without expected_version after the writer changed the series since then still goes ahead,
// as it always has, but says so.
let lastReadVersion = null;
const UNCHECKED = "written without a version check; the writer changed the series since your last read";
function writerChangedSinceRead(s) {
  const since = lastReadVersion ?? -1;
  if (s.by === "writer" && s.version > since) return true;
  return (s.history || []).map(entryMeta).some((h) => h.by === "writer" && typeof h.version === "number" && h.version > since);
}

// get_series: the series, the episode list, and one episode in full (the one named, else the current one), with its
// plan and review where they have always been.
const view = (s, ep, n) => ({
  version: s.version, updated: s.updated, changed_by: s.by,
  series: s.board.name || null, storyboard: s.board.answers, cast: castFrom(s.board.answers || {}), bible: s.bible || [],
  currentEpisodeId: s.currentEpisodeId,
  episodes: episodeList(s),
  episode: { id: ep.id, n, title: ep.title, words: wc(ep.text), text: ep.text },
  aiReview: ep.aiReview || null,
  plan: ep.plan || null,
  draftRequest: s.draftRequest || null,
  packet: episodePacket(s, ep.id),
});

// The story bible as the editor's link may store it: a list of { id?, name, aka?, note? }.
// An entry without a name is dropped (it names no canon), as is any field not listed here.
// Text is kept exactly as written, so what the editor sends is what it gets back.
function cleanBible(list) {
  const out = [];
  for (const e of list) {
    if (!e || typeof e.name !== "string" || !e.name.trim()) continue;
    const entry = {};
    if (typeof e.id === "string" || (typeof e.id === "number" && Number.isFinite(e.id))) entry.id = e.id;
    entry.name = e.name;
    if (typeof e.aka === "string") entry.aka = e.aka;
    if (typeof e.note === "string") entry.note = e.note;
    out.push(entry);
  }
  return out;
}

// ---------- the plan and the draft request ----------
// Both are refused whole when malformed, with every problem named, so nothing half-formed is stored.
// Text is kept exactly as written. The shape rules are shared with the studio (app/lib/shapes.mjs).
const stamp = (v) => (isText(v) || (typeof v === "number" && Number.isFinite(v)) ? v : new Date().toISOString());

export function cleanPlan(p) {
  if (!isObject(p)) throw new ToolError("The plan must be an object with idea, scenes and range.");
  const problems = planProblems(p);
  if (problems.length) throw new ToolError(`The plan was not saved. ${problems.join("; ")}.`);
  const idea = p.idea;
  return {
    idea: { title: idea.title, setup: idea.setup || "", stakes: idea.stakes || "", cliff: idea.cliff || "" },
    scenes: p.scenes.map((sc, i) => ({ n: Number.isInteger(sc.n) ? sc.n : i + 1, place: sc.place, beats: sc.beats.filter(isText) })),
    range: isText(p.range) ? p.range : DEFAULT_RANGE,
    chosenAt: stamp(p.chosenAt),
  };
}

// minWords never goes under the publishing floor: an ask for less is raised to it. episodeId names the episode the
// draft is for; the link fills in the current episode when an older studio leaves it out.
export function cleanDraftRequest(d, defaultEpisodeId = null) {
  if (!isObject(d)) throw new ToolError("draftRequest must be an object, or null to clear it.");
  const problems = draftRequestProblems(d);
  if (problems.length) throw new ToolError(`The draft request was not saved. ${problems.join("; ")}.`);
  return {
    id: d.id,
    requestedAt: stamp(d.requestedAt),
    scenes: d.scenes === "all" ? "all" : [...new Set(d.scenes)].sort((a, b) => a - b),
    mode: d.mode,
    range: isText(d.range) ? d.range : DEFAULT_RANGE,
    minWords: Math.max(MIN_WORDS, Math.round(d.minWords ?? MIN_WORDS)),
    note: d.note || "",
    episodeId: isText(d.episodeId) ? d.episodeId : defaultEpisodeId,
  };
}

// ---------- the assistant's actions ----------
const versionArg = { type: "integer", minimum: 0, description: "The version from get_series that this edit is based on. If the story has changed since, the edit is refused." };
const episodeArg = (write) => ({
  anyOf: [{ type: "string", minLength: 1 }, { type: "integer", minimum: 1 }],
  description: write
    ? "The episode to change: its id, or its number from 1 (list_episodes shows both). Required when the series has more than one episode: without it the edit is refused with the episode list."
    : "The episode to read: its id, or its number from 1 (list_episodes shows both). Default: the current episode.",
});

export const TOOLS = [
  {
    name: "get_series",
    title: "Read the series",
    description: "Read the writer's series: the storyboard answers (idea, characters, cast, world, tone, themes), the cast, the writer's story bible (the canon the review checks names against), the list of episodes (id, n, title, words; status stays in the studio, so it reads unknown) with currentEpisodeId, and one episode in full (episode: its id, n, title, word count and text; the current episode unless you name another with episode), with the current version number. It also returns that episode's aiReview, the review you last posted on it with post_review, as it was stored (null if you have not posted one); its items always read open, because the writer's decisions on them stay in the studio. plan is that episode's plan, as the writer chose it (the idea, its scenes with their beats, and the target length), or null. draftRequest is the writer's open ask for a draft (which episode, which scenes, scene or full mode, the length range, the minimum words, a note), or null when nothing is asked. packet is the drafting packet for that episode: its plan, the previous episode's last 150 words, character and power state as of that episode only, and threads still open then.",
    inputSchema: { type: "object", properties: { episode: episodeArg(false) }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "list_episodes",
    title: "List the episodes",
    description: "List the series' episodes in order: each one's id, n (its number, from 1), title and word count, which one is current, whether it has a plan and a review of yours, and which episode the open draft request is for. Status (draft, published) stays in the studio, so it reads unknown. Reading only. Call it (or get_series) before editing, and name the episode in every edit.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "set_current_episode",
    title: "Choose the current episode",
    description: "Make one episode the current one: the episode get_series and the reading actions show when none is named. It changes no words. The studio sends the episode the writer opens as current when it links, so this is for your own reading; name the episode in every edit regardless.",
    inputSchema: { type: "object", properties: { episode: { ...episodeArg(false), description: "The episode to make current: its id, or its number from 1." }, expected_version: versionArg }, required: ["episode"], additionalProperties: false },
  },
  {
    name: "update_storyboard",
    title: "Update the storyboard",
    description: "Change one or more storyboard answers in the writer's own fields. Only the fields given are changed. 'cast' lists supporting characters separated by semicolons, each as 'Name, a word on them'.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The series' working name." },
        idea: { type: "string" }, characters: { type: "string", description: "The main character: name, what they want, what stands in their way." },
        cast: { type: "string" }, world: { type: "string" }, tone: { type: "string" }, themes: { type: "string" },
        expected_version: versionArg,
      },
      additionalProperties: false,
    },
  },
  {
    name: "set_episode_title",
    title: "Rename an episode",
    description: "Set one episode's title. Name the episode (required when the series has more than one).",
    inputSchema: { type: "object", properties: { title: { type: "string", minLength: 1, maxLength: 120 }, episode: episodeArg(true), expected_version: versionArg }, required: ["title"], additionalProperties: false },
  },
  {
    name: "write_episode",
    title: "Write an episode",
    description: "Write one episode's text. Name the episode (required when the series has more than one; the draft request says which episode it is for). mode 'append' adds the text after what is there (separated by a blank line); mode 'replace' replaces the whole episode and needs expected_version, so the writer's latest words are never overwritten unseen. Paragraphs are separated by blank lines. Draft from that episode's plan (get_series with episode): its scenes in order, its beats dramatised, ending on its cliffhanger. When get_series shows a draftRequest, that is the writer's ask: write what it names (a full episode, or only the scenes it lists, appended) at the length it gives, into the episode its episodeId names. A successful write to that episode clears the draftRequest and records it as fulfilled in the series history; a write to another episode leaves it open.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", minLength: 1 }, mode: { type: "string", enum: ["append", "replace"] }, episode: episodeArg(true), expected_version: versionArg },
      required: ["text", "mode"], additionalProperties: false,
    },
  },
  {
    name: "set_plan",
    title: "Revise an episode plan",
    description: "Replace one episode's plan (get_series with episode returns it): the idea (title, setup, stakes, cliff), its scenes in order (each with a place and its beats) and the target length range. Name the episode (required when the series has more than one). The studio normally sets the plan when the writer chooses an outline; use this only to revise it with the writer's agreement, never to invent a direction they did not ask for. Needs expected_version. The whole plan is refused, with every problem named, if anything in it is malformed.",
    inputSchema: {
      type: "object",
      properties: {
        plan: {
          type: "object",
          properties: {
            idea: { type: "object", properties: { title: { type: "string", minLength: 1 }, setup: { type: "string" }, stakes: { type: "string" }, cliff: { type: "string" } }, required: ["title"], additionalProperties: true },
            scenes: {
              type: "array", minItems: 1, maxItems: MAX_SCENES,
              items: { type: "object", properties: { n: { type: "integer", minimum: 1 }, place: { type: "string" }, beats: { type: "array", items: { type: "string" }, minItems: 1 } }, required: ["place", "beats"], additionalProperties: true },
            },
            range: { type: "string", description: `The target length (default "${DEFAULT_RANGE}").` },
          },
          required: ["idea", "scenes"], additionalProperties: true,
        },
        episode: episodeArg(true),
        expected_version: versionArg,
      },
      required: ["plan", "expected_version"], additionalProperties: false,
    },
  },
  {
    name: "replace_passage",
    title: "Replace one passage",
    description: "Replace one exact passage of one episode with new text. Name the episode (required when the series has more than one). The passage must appear exactly once in it; copy it from get_series.",
    inputSchema: {
      type: "object",
      properties: { find: { type: "string", minLength: 1 }, replace: { type: "string" }, episode: episodeArg(true), expected_version: versionArg },
      required: ["find", "replace"], additionalProperties: false,
    },
  },
  {
    name: "review_episode",
    title: "Review an episode",
    description: "Run the same counted review the editor's Feedback tab shows on one episode (the current one unless you name another), in three tiers: tier1 is what holds up, tier2 is corrections (each with the wrong text, the right text, a why and a source), and tier3 is specific claims a person should verify. Worked out from the text (lengths, dialogue, paragraphs, names, repeated words, specific figures). It is a count, not a critique, and it never invents a correction it cannot verify.",
    inputSchema: { type: "object", properties: { target_range: { type: "string", description: `The target length, as in the editor's Story settings (default "${DEFAULT_RANGE}").` }, episode: episodeArg(false) }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "check_continuity",
    title: "Check continuity against the bible",
    description: "Check one episode's text (the current one unless you name another) against a story bible and return continuity corrections in the three-tier feedback shape: for each name in the draft that drifts from a bible entry, a tier-2 item with the wrong text, the right text (the bible's spelling), a why and the bible entry as source. Deterministic name check only; narrative continuity is not judged here. By default it checks against the writer's stored story bible (the one get_series returns); pass a bible as a list of { name, aka? } entries to check a different one. An empty list checks nothing.",
    inputSchema: {
      type: "object",
      properties: {
        episode: episodeArg(false),
        bible: {
          type: "array",
          description: "Optional. The story bible entries to check against instead of the writer's stored bible. Each entry has a canonical name and optional alternate spellings. An empty list checks nothing.",
          items: { type: "object", properties: { name: { type: "string" }, aka: { type: "string" }, note: { type: "string" } }, required: ["name"], additionalProperties: true },
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "post_review",
    title: "Post a co-writer review",
    description: "Write your review of one episode into the series (name the episode; required when the series has more than one), so the studio's Feedback tab shows it as the real co-writer review. Use the same three tiers as review_episode. tier1 is what holds up. tier2 is corrections the writer can apply, each with the wrong text, the right text, a why and a source. tier3 is what a person must check, each with the line, a why and a source (where the concern comes from, or what to check it against): any claim, or any narrative or continuity question, you cannot ground belongs here, not in tier2. A tier2 or tier3 item without a source is refused, and so is a review where two items in one tier share an id. The studio runs the deterministic name-drift check against the writer's bible itself and shows its unresolved slips alongside your review, so you need not fold check_continuity's name corrections into the tier2 you post; spend your review on what that check cannot catch. check_continuity (with no argument it checks the writer's stored bible) is still there to see the current drift state. Every item is stored as open: you cannot mark anything fixed, kept, routed or reviewed, because only the writer clears an item, in the studio. This never changes the draft (use write_episode or replace_passage for that). Posting again replaces your earlier review. Pass base_version, the version get_series returned when you read the episode: the review is stamped against the text at that version, so if the series has changed since (the writer typed, or anything else was saved), nothing is posted and you are told to read it again. A post without base_version is refused.",
    inputSchema: {
      type: "object",
      properties: {
        review: {
          type: "object",
          description: "Your review. Give at least one of tier1, tier2, tier3.",
          properties: {
            tier1: {
              type: "array",
              description: "What holds up: honest observations the draft has earned.",
              items: { type: "object", properties: { id: { type: "string", description: "A short id, unique within this tier." }, label: { type: "string" }, why: { type: "string" } }, required: ["id", "label", "why"], additionalProperties: true },
            },
            tier2: {
              type: "array",
              description: "Corrections the writer can apply. Every item needs a source.",
              items: {
                type: "object",
                properties: {
                  id: { type: "string", description: "A short id, unique within this tier." },
                  span: { type: "string", description: "The text in the draft this is about." },
                  wrong: { type: "string" }, right: { type: "string" }, why: { type: "string" },
                  source: { type: "string", minLength: 1, description: "What grounds the correction: a bible entry, a spelling standard, a line of the draft. Required." },
                  blocks: { type: "boolean", description: "True if the writer should clear this before publishing." },
                },
                required: ["id", "why", "source"], additionalProperties: true,
              },
            },
            tier3: {
              type: "array",
              description: "For a person to check. No correction is invented here.",
              items: { type: "object", properties: { id: { type: "string", description: "A short id, unique within this tier." }, line: { type: "string", description: "The line of the draft in question." }, why: { type: "string" }, source: { type: "string", minLength: 1, description: "Where the concern comes from, or what a person should check it against: a line of the draft, an earlier episode, a document. Required." } }, required: ["id", "line", "why", "source"], additionalProperties: true },
            },
            words: { type: "number", description: "The episode's word count when you reviewed it (optional)." },
          },
          additionalProperties: false,
        },
        episode: episodeArg(true),
        base_version: { type: "integer", minimum: 0, description: "The version you read the episode at (get_series returns it as version). Required. If the series has changed since, nothing is posted: read the episode again, then post." },
      },
      required: ["review", "base_version"], additionalProperties: false,
    },
  },
  {
    name: "plan_vertical_cut",
    title: "Plan a vertical video cut",
    description: "Plan one episode (the current one unless you name another) as 9:16 short-drama clips, as the editor's Vertical cut does: one shot per paragraph with a suggested framing and screen time estimated at speaking pace, grouped into clips of about a minute, each with how it opens and how it ends. No video is made.",
    inputSchema: { type: "object", properties: { episode: episodeArg(false) }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_contest_brief",
    title: "Read the contest brief",
    description: "Read the writer's Contest Brief, the writing contest they mean to enter, as they filled it in at /create/contest/ in the studio: brief holds the contest's name, genre, required and forbidden elements, disqualifiers, content rating, word target, episode length band, dates, judging notes, rubric checklist and supplied premises (prizes are never included); summary is a few plain sentences. Pass today, the writer's local date as YYYY-MM-DD, to get schedule: the 100,000-word plan (episodes still needed, days left, the pace for joining today and on the join-by day, and milestones by episode and date), worked out from progress when the studio has sent it, else from a standing start (a note says so; ask the writer where they are before you speak about pace); without today there is no schedule. progress, when present, is what the studio reports as published: publishedWords (each episode's words when the writer published it), publishedEpisodes and startedOn (the first publish day, or null); the co-writer never publishes. brief is null when the writer has none yet. Reading only: you cannot change the brief. Call it when the writer asks for premises for a contest.",
    inputSchema: { type: "object", properties: { today: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "The writer's local date, YYYY-MM-DD. Optional; without it no schedule is returned." } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "list_restore_points",
    title: "List the restore points",
    description: "List, newest first, every earlier state of the series a restore can go back to, with the series now first. Each point has an id (the source to give restore_series), its kind, when that state was saved, its version if known, the title of its current episode, how many episodes it holds and their words in all, story bible entries, plan scenes, the parts it holds and whether it is usable. Kinds: current (the series now), bak (series.bak, the file before the latest save), snapshot (the first save of a day, snapshots/series-YYYY-MM-DD.json), history (an entry of the series' history, by version), pre-restore (the copy a restore wrote of the series it replaced), pre-migration (the file as it was before the connector moved it to episodes, usable through its file: id), pre-recovery (the file as it was before the connector moved words an older connector left outside the episodes into an episode, usable through its file: id) and corrupt (a file the connector moved aside because it failed to parse as a series, so it is never restorable as it stands: usable only through its file: id after the writer has repaired it, or if it is really a studio browser backup). A point saved before episodes reads as one episode. A file that can't be read is listed with unreadable true and the reason. Reading only; nothing changes. Use it only when the writer asks to restore or to see what can be restored.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "restore_series",
    title: "Restore the series from a restore point",
    description: `Put the series back to an earlier state, only when the writer asks for it. source is an id from list_restore_points: bak, snapshot:YYYY-MM-DD, history:<version>, pre-restore:<time>, or file:<absolute local path, not a network path> (a connector series file, or a studio browser backup .json, schema 1 or 2, of which only the episodes (id, title, text, plan), storyboard, story bible and ledger are used; the rest is listed as ignored). parts picks some of ${PARTS.join(", ")} or episode:<id>: text, title and plan change the current episode (from the source's episode with the same id, or its only one); board and bible are the series'; episodes puts back every episode (the whole list); episode:<id> puts back that one episode, in its place or at the end; ledger puts back the series' STATE ledger (character and power state, open threads), checked against the episodes the restore leaves: rows naming an episode that will not exist, unfinished cards (a state with no name or text, a thread with no description) and rows over the row caps are left out and the summary counts them; every source has a ledger part: one without a ledger (a series that never had one, saved before ledgers existed, or empty) has an empty one, so naming ledger from it clears the series' ledger (the summary reads "... now, none after."), and a ledger whose rows still fail the checks (a repeated id, text over its limit) refuses a real restore that names ledger (the dry run says so). Default: text, title, board, bible and plan, those the source has (never the other episodes and never the ledger unless asked); everything else in the series stays as it is. A point saved before episodes is read as one episode with the id of the series' first episode. Always run it first with dry_run true and show the writer the summary (what changes, the words, title, bible entries and plan scenes before and after). Then the writer must type RESTORE, and you pass confirm "RESTORE" with the same expected_version. A real restore first writes series.pre-restore-<time>.json (a full copy of the series it replaces), then applies the parts, raises the version, records "restored from <source>" in the history and clears any open draft request (the summary says so; an undo does not bring the request back). It answers with the copy's name and the undo: restore_series source=pre-restore:<time>, with the parts you named (an undo of a restore of episodes, episode:<id> or ledger needs the same parts; the undo of a ledger restore works on every series, including one that had no ledger before). Refused, with nothing written, when confirm is not exactly RESTORE, when expected_version is not the current version, when a part name is unknown or the source can't be read, and nothing is written when the restore would change nothing. With the editor linked, the studio shows the restored version at its next check; the writer's own differing text and title go to Notes then.`,
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string", minLength: 1, description: "bak, snapshot:YYYY-MM-DD, history:<version>, pre-restore:<time> or file:<absolute path>, as list_restore_points shows." },
        expected_version: { type: "integer", minimum: 0, description: "The current version (list_restore_points or get_series shows it). If the series has changed since, the restore is refused and the current state is returned." },
        confirm: { type: "string", description: 'Exactly "RESTORE", typed by the writer. Not needed for a dry run.' },
        parts: { type: "array", items: { type: "string", pattern: `^(${PARTS.join("|")}|episode:.+)$` }, minItems: 1, uniqueItems: true, description: `Which parts to restore: ${PARTS.join(", ")} or episode:<id> (default: text, title, board, bible and plan, those the source has; ledger only when named).` },
        dry_run: { type: "boolean", description: "true: only report what would change, write nothing (default false)." },
      },
      required: ["source", "expected_version"], additionalProperties: false,
    },
    annotations: { destructiveHint: true, idempotentHint: false },
  },
];

// A refusal the assistant should read. data, when given, goes back as the result's structuredContent too (a restore
// refused on an old version returns the current state that way, as the link's 409 does).
class ToolError extends Error {
  constructor(message, data) { super(message); this.data = data; }
}

function checkVersion(state, args, required) {
  if (args.expected_version == null) {
    if (required) throw new ToolError(`expected_version is needed for this edit. Call get_series first (the story is at version ${state.version}).`);
    return;
  }
  if (args.expected_version !== state.version)
    throw new ToolError(`The story changed since version ${args.expected_version} (it is now version ${state.version}${state.by ? `, last changed by the ${state.by}` : ""}). Call get_series, then make the edit again.`);
  lastReadVersion = state.version; // it knew the current version
}
// post_review's version check. The review is stamped (baseVersion, reviewedLen, reviewedHash) against a draft, and
// that must be the draft the reviewer read, not whatever is stored when the post arrives: a review read at version 1
// and posted at version 2 would otherwise read as current for text the reviewer never saw. So base_version, the
// version the reviewer read, is required, and a post at any other version is refused with nothing stored. The check
// is series-wide (any save raises the version, a bible save included, which also changes what the review checks
// names against): it may refuse a post whose episode text did not change, never accept one whose text did. code
// mirrors the link's statuses: 400 for a missing or malformed base_version, 409 for a version that is not current,
// and a 409 carries the episode's current title and text. The check cannot prove the co-writer read anything: a client
// that echoes the version without reading is not caught by any connector.
function checkReviewVersion(state, args, ep, n) {
  const v = args.base_version;
  if (v == null)
    throw new ToolError("base_version is needed: pass the version you read the episode at (get_series returns it). Nothing was posted.", { code: 400 });
  if (!Number.isInteger(v) || v < 0)
    throw new ToolError(`base_version must be the version number you read the episode at, a whole number (got ${JSON.stringify(v)}; get_series returns it). Nothing was posted.`, { code: 400 });
  if (v > Number.MAX_SAFE_INTEGER)
    throw new ToolError("base_version must be the version number you read the episode at, and this number is far too large to be one (get_series returns it). Nothing was posted.", { code: 400 });
  if (v !== state.version) {
    // The refusal hands the current text back, so a retry has read it (the connector cannot prove a reading, but a
    // careful co-writer now has what it needs without another call).
    const data = { code: 409, base_version: v, version: state.version, episode: ep.id, n, title: ep.title, text: ep.text };
    if (v > state.version) throw new ToolError(`base_version ${v} is newer than the story (version ${state.version}). The current text is included; read it, then post with base_version ${state.version}.`, data);
    throw new ToolError(`The series changed since you read it (version ${v} to ${state.version}). The current text is included; read it, then post with base_version ${state.version}.`, data);
  }
  lastReadVersion = state.version; // it knew the current version
}
// The result of an edit made without expected_version, with the warning when the writer changed the series since the
// assistant's last read. unchecked is worked out before the edit is saved.
const withWarning = (result, unchecked) => (unchecked ? { ...result, warning: UNCHECKED } : result);
const uncheckedEdit = (s, args) => args.expected_version == null && writerChangedSinceRead(s);

// A small deterministic fingerprint of the draft: FNV-1a (32-bit) over the text's UTF-16 code
// units, as an unsigned integer. post_review stamps it, with the text's length, on the review,
// and the editor computes the same thing on its current draft: a different fingerprint means the
// review was run on an older draft. Version numbers can't say (a bible save, or the post itself,
// raises the version without changing the draft).
function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

// The text each tier's items must carry, besides an id, for the rail to show them. An item
// missing one would render blank or break the editor.
const ITEM_TEXT = { tier1: ["label", "why"], tier2: ["why"], tier3: ["line", "why"] };
// Tiers 2 and 3 must also carry a source (the item's receipt), and what it should name differs.
const SOURCE_NEEDED = {
  tier2: "saying what grounds the correction (a bible entry, a spelling standard, a line of the draft), or move the item to tier3 for the writer to check",
  tier3: "saying where the concern comes from or what a person should check it against (a line of the draft, an earlier episode, a document)",
};
// The co-writer's review as the studio will show it. Built only from the tier lists and words,
// so a caller can't set its own by/at/baseVersion or the draft fingerprint. Every item is stored
// open (only the writer, in the studio, moves an item out of open), whatever status it arrives
// with. Every item needs an id (unique within its tier, since the editor keys items by tier and
// id) and its text, and a tier-2 or tier-3 item must say where it comes from. If anything is
// wrong the whole review is refused with every problem named, so nothing half-formed reaches
// the editor.
function cleanReview(review, ep, version) {
  if (!review || typeof review !== "object" || Array.isArray(review))
    throw new ToolError("post_review needs a review object with tier1, tier2 and/or tier3 lists.");
  const tiers = ["tier1", "tier2", "tier3"];
  if (!tiers.some((t) => Array.isArray(review[t])))
    throw new ToolError("The review needs at least one of tier1, tier2, tier3 as a list of items.");
  const out = {};
  const problems = [];
  for (const t of tiers) {
    const list = review[t] === undefined ? [] : review[t];
    if (!Array.isArray(list)) throw new ToolError(`${t} must be a list of items.`);
    const firstUse = new Map(); // id -> index of the first item in this tier that used it (ids may repeat across tiers)
    out[t] = list.map((item, i) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) throw new ToolError(`${t}[${i}] must be an object.`);
      for (const field of ["id", ...ITEM_TEXT[t]]) if (!isText(item[field])) problems.push(`${t}[${i}].${field} must be non-empty text`);
      if (isText(item.id)) {
        if (firstUse.has(item.id)) problems.push(`${t}[${i}].id ${JSON.stringify(item.id)} repeats ${t}[${firstUse.get(item.id)}] (ids must be unique within a tier)`);
        else firstUse.set(item.id, i);
      }
      if (SOURCE_NEEDED[t] && !isText(item.source)) problems.push(`${t}[${i}].source must be non-empty text ${SOURCE_NEEDED[t]}`);
      return { ...item, status: "open" };
    });
  }
  if (problems.length) throw new ToolError(`Nothing was posted. ${problems.slice(0, 8).join("; ")}${problems.length > 8 ? `; and ${problems.length - 8} more` : ""}.`);
  if (typeof review.words === "number" && Number.isFinite(review.words)) out.words = review.words;
  return { ...out, by: "assistant", at: Date.now(), baseVersion: version, reviewedLen: ep.text.length, reviewedHash: fingerprint(ep.text) };
}

// ---------- restore points ----------
// The pure rules are in mcp/restore.mjs; here the files are read and the result written. Reading never throws: a
// file that can't be read is listed as unreadable, and a restore from it is refused.
const why = (e) => (e && (e.code || e.message)) || String(e);
// A restore point is never bigger than this; a bigger file named by file: is not read at all.
const MAX_POINT_BYTES = 20 * 1024 * 1024;
function readText(path) {
  try {
    if (statSync(path).size > MAX_POINT_BYTES) return { ok: false, error: "larger than 20 MB, so not a series or a backup" };
    return { ok: true, text: readFileSync(path, "utf8") };
  } catch (e) { return { ok: false, error: why(e) }; }
}
function mtimeOf(path) {
  try { return statSync(path).mtime.toISOString(); } catch { return null; }
}
function listNames(dir, pattern) {
  try { return readdirSync(dir).filter((n) => pattern.test(n)); } catch { return []; }
}

// One file as a restore point. A corrupt file failed to parse as a series when the connector found it, so it is never
// restorable as it stands: it is usable only through file:<path>, once repaired (or if it is really a browser backup).
const CORRUPT_NOTE = "moved aside because it failed to parse as a series; usable only through file:<path> after it has been repaired (or if it is a studio browser backup)";
const PRE_MIGRATION_NOTE = "the series file as it was before the connector moved it to episodes; usable through its file: id";
const PRE_RECOVERY_NOTE = "the series file as it was before the connector moved words an older connector left outside the episodes into an episode of their own; usable through its file: id";
const PRE_HISTORY_NOTE = "the series file as it was before the connector kept its history as changes (every history entry whole); its series is usable through its file: id, and its history entries are the ones history: lists now";
const firstIdOf = (s) => (s.episodes && s.episodes[0] ? s.episodes[0].id : BLANK_EPISODE_ID);
function filePoint(id, kind, path, s) {
  const file = basename(path);
  const r = readText(path);
  const note = kind === "corrupt" ? { note: CORRUPT_NOTE } : kind === "pre-migration" ? { note: PRE_MIGRATION_NOTE } : kind === "pre-recovery" ? { note: PRE_RECOVERY_NOTE } : kind === "pre-history" ? { note: PRE_HISTORY_NOTE } : {};
  if (!r.ok) return describePoint({ id, kind, when: mtimeOf(path), file, problem: `could not be read (${r.error})`, extra: note });
  const src = readSourceText(r.text, { firstId: firstIdOf(s) });
  if (!src.ok) return describePoint({ id, kind, when: mtimeOf(path), file, problem: src.error, extra: note });
  const when = kind === "corrupt" ? mtimeOf(path) : src.updated || mtimeOf(path);
  return describePoint({ id, kind, when, file, version: src.version, parts: src.parts, extra: { ...note, ...(src.warnings && src.warnings.length ? { warnings: src.warnings } : {}) } });
}

export function listRestorePoints(s) {
  const firstId = firstIdOf(s);
  const points = [describePoint({ id: "current", kind: "current", when: s.updated || null, version: s.version, parts: partsFromSeries(s).parts, usable: false, extra: { note: "the series now" } })];
  // Each history entry rebuilt from the newest (mcp/restore.mjs historyPoints); one that can't be rebuilt is listed as unreadable.
  for (const p of historyPoints(s.history)) {
    const h = p.entry;
    const extra = { by: h.by || null, ...(typeof h.note === "string" ? { note: h.note } : {}) };
    const when = typeof h.at === "string" ? h.at : null;
    points.push(p.ok
      ? describePoint({ id: `history:${h.version}`, kind: "history", when, version: h.version, parts: partsFromSeries(h, { firstId }).parts, extra })
      : describePoint({ id: `history:${h.version}`, kind: "history", when, version: h.version, problem: p.error, extra }));
  }
  if (existsSync(BAK)) points.push(filePoint("bak", "bak", BAK, s));
  for (const n of listNames(SNAP_DIR, SNAP_NAME)) points.push(filePoint(`snapshot:${n.match(SNAP_NAME)[1]}`, "snapshot", join(SNAP_DIR, n), s));
  for (const n of listNames(DATA_DIR, PRE_RESTORE_NAME)) points.push(filePoint(`pre-restore:${n.match(PRE_RESTORE_NAME)[1]}`, "pre-restore", join(DATA_DIR, n), s));
  for (const n of listNames(DATA_DIR, PRE_MIGRATION_NAME)) points.push(filePoint(`file:${join(DATA_DIR, n)}`, "pre-migration", join(DATA_DIR, n), s));
  for (const n of listNames(DATA_DIR, PRE_RECOVERY_NAME)) points.push(filePoint(`file:${join(DATA_DIR, n)}`, "pre-recovery", join(DATA_DIR, n), s));
  for (const n of listNames(DATA_DIR, PRE_HISTORY_NAME)) points.push(filePoint(`file:${join(DATA_DIR, n)}`, "pre-history", join(DATA_DIR, n), s));
  for (const n of listNames(DATA_DIR, CORRUPT_NAME)) points.push(filePoint(`file:${join(DATA_DIR, n)}`, "corrupt", join(DATA_DIR, n), s));
  return sortPoints(points);
}

// The parts a source holds, cleaned the way the connector stores them (the bible as the link keeps it, the plan as
// set_plan keeps it). Refuses, with the reason, a source that can't be found or read.
function sourceParts(source, s) {
  const p = parseSource(source, isAbsolute);
  if (!p.ok) throw new ToolError(p.error);
  const firstId = firstIdOf(s);
  let found;
  let label;
  if (p.kind === "history") {
    label = `history:${p.version}`;
    // The entry rebuilt from the newest one through the diffs in between (mcp/restore.mjs historyPoint).
    const hp = historyPoint(s.history, p.version);
    if (!hp.ok && hp.missing) throw new ToolError(`The history has no version ${p.version} (it holds ${hp.have.length ? hp.have.join(", ") : "none"}). Call list_restore_points. Nothing was restored.`);
    if (!hp.ok) throw new ToolError(`history:${p.version} can't be used: ${hp.error}. Nothing was restored.`);
    found = { ...partsFromSeries(hp.entry, { firstId }), ignored: [], version: p.version };
  } else {
    label = p.kind === "bak" ? "bak" : p.kind === "snapshot" ? `snapshot:${p.date}` : p.kind === "pre-restore" ? `pre-restore:${p.stamp}` : `file:${p.path}`;
    const path = p.kind === "bak" ? BAK : p.kind === "snapshot" ? join(SNAP_DIR, `series-${p.date}.json`) : p.kind === "pre-restore" ? join(DATA_DIR, preRestoreName(p.stamp)) : p.path;
    const r = readText(path);
    if (!r.ok) throw new ToolError(`${label} can't be used: ${r.error === "ENOENT" ? "there is no such file" : `it could not be read (${r.error})`}. Nothing was restored.`);
    const src = readSourceText(r.text, { firstId });
    if (!src.ok) throw new ToolError(`${label} can't be used: ${src.error}. Nothing was restored.`);
    found = src;
  }
  const parts = { ...found.parts };
  const warnings = [...(found.warnings || [])];
  if ("bible" in parts) parts.bible = cleanBible(parts.bible);
  const keepPlan = (plan, where) => {
    try { return cleanPlan(plan); } catch (e) {
      if (!(e instanceof ToolError)) throw e;
      warnings.push(`${where} is left out (${e.message})`);
      return undefined;
    }
  };
  if (parts.plan) { const c = keepPlan(parts.plan, "its plan"); if (c === undefined) delete parts.plan; else parts.plan = c; }
  if (Array.isArray(parts.episodes)) parts.episodes = parts.episodes.map((e, i) => (e.plan ? { ...e, plan: keepPlan(e.plan, `episode ${i + 1}'s plan`) ?? null } : e));
  return { label, parts: { ...parts, currentEpisodeId: found.currentEpisodeId ?? null }, warnings, ignored: found.ignored || [], version: Number.isInteger(found.version) ? found.version : null };
}

// The series as the link serves it (GET, and the body of a 409; a restore refused on an old version returns it too):
// every episode in full, with n, words and status (unknown: it stays in the studio), and the current episode's title,
// text, plan and review at the top for an older studio.
const stateBody = (s) => ({
  version: s.version, updated: s.updated, by: s.by, board: s.board, bible: s.bible || [], draftRequest: s.draftRequest || null, ledger: s.ledger || null, contest: s.contest || null,
  publishProgress: s.publishProgress ?? null, // always present: a studio reads its absence as a connector older than progress
  currentEpisodeId: s.currentEpisodeId,
  episodes: s.episodes.map((e, i) => ({ ...e, n: i + 1, words: wc(e.text), status: "unknown" })),
  ...withAliases(s),
  hash: contentHash(s),
});
// The same, where the co-writer reads it (a refused restore): the contest brief without its prizes.
const toolState = (s) => ({ ...stateBody(s), contest: briefForCoWriter(s.contest) });

// restore_series. Checks run in this order, and each refusal writes nothing: the parts named, dry_run, confirm (not
// needed for a dry run), a series file that can't be read, expected_version, the source. A restore that would change
// nothing writes nothing either.
function restoreSeries(s, args) {
  const pp = parseParts(args.parts);
  if (!pp.ok) throw new ToolError(pp.error);
  if (args.dry_run != null && typeof args.dry_run !== "boolean") throw new ToolError("dry_run must be true or false. Nothing was restored.");
  const dry = args.dry_run === true;
  if (!dry && args.confirm !== CONFIRM) {
    throw new ToolError(args.confirm == null
      ? `A restore needs confirm "${CONFIRM}", typed by the writer after seeing the dry run. Nothing was restored.`
      : `confirm must be exactly "${CONFIRM}" (got ${JSON.stringify(args.confirm)}). Ask the writer to type it. Nothing was restored.`);
  }
  if (s[UNREADABLE]) throw new ToolError(`${FILE} could not be read, so nothing was restored over it.`);
  if (!Number.isInteger(args.expected_version)) throw new ToolError(`expected_version is needed for a restore (the series is at version ${s.version}). Nothing was restored.`);
  if (args.expected_version !== s.version) {
    const cur = currentEpisode(s);
    throw new ToolError(`The series changed since version ${args.expected_version} (it is now version ${s.version}${s.by ? `, last changed by the ${s.by}` : ""}, its current episode titled ${JSON.stringify(cur.title)}, ${wc(cur.text)} words). Nothing was restored. Run list_restore_points and a dry run again, and show the writer the new summary.`, toolState(s));
  }
  lastReadVersion = s.version;
  const src = sourceParts(args.source, s);
  const plan = planRestore(s, src.parts, pp.parts);
  if (!plan.ok) throw new ToolError(plan.error);
  // The part ledger named, from a source whose ledger rows can't be stored (a repeated id, text over its limit): refused whole, nothing written.
  if (plan.refused && !dry) throw new ToolError(plan.refused);
  const result = {
    source: src.label, dry_run: dry, parts: plan.parts, changes: plan.changes, unchanged: plan.unchanged,
    before: plan.before, after: plan.after, lines: plan.lines, noop: plan.noop, ledger: plan.ledger,
    ...(src.version != null ? { source_version: src.version } : {}),
    ...(src.ignored.length ? { ignored: src.ignored } : {}),
    ...(src.warnings.length ? { warnings: src.warnings } : {}),
  };
  if (plan.noop) return { ...result, restored: false, note: "Nothing would change, so nothing was written." };
  if (dry && plan.refused) return { ...result, restored: false, note: `A dry run: nothing was written. A real restore with these parts would be refused: ${plan.refused} Show the writer the lines; without the part ledger the rest can be restored.` };
  if (dry) return { ...result, restored: false, note: `A dry run: nothing was written. To restore, show the writer these lines, ask them to type ${CONFIRM}, then call restore_series again with confirm "${CONFIRM}" and expected_version ${s.version}.` };
  // A full copy of the series as it is now, written before anything changes. If it can't be written, nothing is restored.
  const first = preRestoreStamp();
  let stamp = first;
  for (let i = 2; existsSync(join(DATA_DIR, preRestoreName(stamp))); i++) stamp = `${first}-${i}`;
  const pre = join(DATA_DIR, preRestoreName(stamp));
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    if (existsSync(FILE)) copyFileSync(FILE, pre);
    else writeFileSync(pre, JSON.stringify(s, null, 2));
  } catch (e) {
    throw new ToolError(`The copy of the current series (${basename(pre)}) could not be written (${why(e)}), so nothing was restored.`);
  }
  const n = commit(s, { ...plan.apply, draftRequest: null }, "assistant", { note: `restored from ${src.label}`, preRestore: basename(pre) });
  return { ...result, restored: true, version: n.version, hash: contentHash(n), pre_restore: basename(pre), undo: undoSentence(stamp, pp.parts) };
}

// get_contest_brief. The brief is read through briefForCoWriter (every field but prizes, by a list), so prizes never
// enter the payload; summary and schedule are worked out from the stored brief and name no prize. The clock is never
// read: the schedule needs today from the caller. Publish status stays in the studio; what the connector knows is the
// studio's aggregate, publishProgress, sent over the link. With it (checked again here: a file edited by hand may hold
// anything) the schedule starts from those published words and episodes and progress returns them; without it the
// schedule is worked out from a standing start (nothing published) with a note saying so (decision 0004).
const NO_BRIEF = "No contest brief yet. The writer fills one in at /create/contest/ in the studio.";
const STANDING_START = "Schedule from a standing start: the connector does not track published words. Progress lives in the studio's dashboard card.";
function contestBrief(s, args) {
  if (args.today != null && !isIsoDate(args.today)) throw new ToolError(`today must be a real date written YYYY-MM-DD (got ${JSON.stringify(args.today)}).`);
  if (!isObject(s.contest)) return { brief: null, note: NO_BRIEF };
  const out = { brief: briefForCoWriter(s.contest), summary: briefSummary(s.contest) };
  const p = s.publishProgress == null ? null : cleanPublishProgress(s.publishProgress);
  const progress = p && p.ok ? p.value : null;
  if (progress) out.progress = progress;
  if (args.today != null) {
    out.schedule = planSchedule({ brief: s.contest, today: args.today, publishedWords: progress ? progress.publishedWords : 0, publishedEpisodes: progress ? progress.publishedEpisodes : 0 });
    if (!progress) out.note = STANDING_START;
  }
  return out;
}

// The episode a tool names (mcp/series-file.mjs pickEpisode): a write with more than one episode and none named is
// refused with the list, never given a default.
function episodeFor(s, args, write) {
  const p = pickEpisode(s, args.episode, { write });
  if (!p.ok) throw new ToolError(p.error, { version: s.version, currentEpisodeId: s.currentEpisodeId, episodes: p.episodes });
  return p;
}
const changeEpisode = (s, ep, fields) => ({ episodes: patchEpisode(s, ep.id, fields) });

// An action that can change the series reads, changes and saves it with the lock held (withSeriesLock); a reading
// action takes none. Another process saving for more than 5 s makes the action a plain refusal, with nothing changed.
const WRITES = new Set(TOOLS.filter((t) => !(t.annotations && t.annotations.readOnlyHint)).map((t) => t.name));
const BUSY_TOOL = "Another assistant is saving the series; try again in a moment. Nothing was changed.";
export function callTool(name, args = {}) {
  try { return WRITES.has(name) ? withSeriesLock(() => runTool(name, args)) : runTool(name, args); } catch (e) {
    if (e instanceof LockBusy) throw new ToolError(BUSY_TOOL);
    if (e instanceof FileBusy) throw new ToolError(READER_BUSY_TOOL);
    throw e;
  }
}
function runTool(name, args) {
  const s = load();
  switch (name) {
    case "get_series": {
      const { ep, n } = episodeFor(s, args, false);
      lastReadVersion = s.version;
      return view(s, ep, n);
    }
    case "list_episodes": {
      const dr = isObject(s.draftRequest) ? s.draftRequest : null;
      return {
        version: s.version, currentEpisodeId: s.currentEpisodeId,
        episodes: episodeList(s).map((e, i) => ({ ...e, current: e.id === s.currentEpisodeId, hasPlan: isObject(s.episodes[i].plan), hasReview: isObject(s.episodes[i].aiReview) })),
        draftRequest: dr ? { id: dr.id, episodeId: dr.episodeId ?? null, mode: dr.mode, scenes: dr.scenes } : null,
        note: "Name the episode (its id, or its number from 1) in every edit. Status stays in the studio, so it reads unknown.",
      };
    }
    case "set_current_episode": {
      if (args.episode == null) throw new ToolError("Name the episode to make current (its id, or its number from 1).");
      checkVersion(s, args, false);
      const { ep, n } = episodeFor(s, args, false);
      const next = commit(s, { currentEpisodeId: ep.id }, "assistant");
      return { version: next.version, currentEpisodeId: ep.id, n, title: ep.title };
    }
    case "update_storyboard": {
      checkVersion(s, args, false);
      const unchecked = uncheckedEdit(s, args);
      const answers = { ...(s.board.answers || {}) };
      const changed = [];
      FIELDS.forEach((f) => { if (typeof args[f] === "string") { answers[f] = args[f].trim(); changed.push(f); } });
      const name = typeof args.name === "string" ? args.name.trim() : s.board.name;
      if (!changed.length && name === s.board.name) throw new ToolError(`Give at least one of: name, ${FIELDS.join(", ")}.`);
      const n = commit(s, { board: { ...s.board, name, answers } }, "assistant");
      return withWarning({ version: n.version, changed: name !== s.board.name ? ["name", ...changed] : changed, storyboard: n.board.answers }, unchecked);
    }
    case "set_episode_title": {
      const { ep, n: num } = episodeFor(s, args, true);
      checkVersion(s, args, false);
      const unchecked = uncheckedEdit(s, args);
      const title = String(args.title).trim();
      const n = commit(s, changeEpisode(s, ep, { title }), "assistant");
      return withWarning({ version: n.version, episode: ep.id, n: num, title }, unchecked);
    }
    case "write_episode": {
      if (args.mode !== "append" && args.mode !== "replace") throw new ToolError("mode must be 'append' or 'replace'.");
      const { ep, n: num } = episodeFor(s, args, true);
      checkVersion(s, args, args.mode === "replace");
      const unchecked = uncheckedEdit(s, args);
      const add = String(args.text).replace(/\r\n/g, "\n").trim();
      const text = args.mode === "replace" || !ep.text.trim() ? add : `${ep.text.replace(/\s+$/, "")}\n\n${add}`;
      // A write to the episode the writer's open draft request names fulfils it: clear it, and say so in the history
      // entry. A write to another episode leaves the request open.
      const req = isObject(s.draftRequest) && s.draftRequest.episodeId === ep.id ? s.draftRequest : null;
      const note = req ? { draftRequest: { ...req, fulfilledBy: "co-writer", fulfilledAt: new Date().toISOString(), fulfilledVersion: s.version + 1 } } : undefined;
      const patch = changeEpisode(s, ep, { text });
      const n = commit(s, req ? { ...patch, draftRequest: null } : patch, "assistant", note);
      const out = { version: n.version, episode: ep.id, n: num, words: wc(text) };
      return withWarning(req ? { ...out, fulfilledRequest: req.id } : out, unchecked);
    }
    case "set_plan": {
      const { ep, n: num } = episodeFor(s, args, true);
      checkVersion(s, args, true);
      const plan = cleanPlan(args.plan);
      const n = commit(s, changeEpisode(s, ep, { plan }), "assistant");
      return { version: n.version, episode: ep.id, n: num, plan };
    }
    case "replace_passage": {
      const { ep, n: num } = episodeFor(s, args, true);
      checkVersion(s, args, false);
      const unchecked = uncheckedEdit(s, args);
      const count = ep.text.split(args.find).length - 1;
      if (count === 0) throw new ToolError(`That passage isn't in the episode (episode ${num}). Copy it exactly from get_series.`);
      if (count > 1) throw new ToolError(`That passage appears ${count} times. Include more of the surrounding text so it appears once.`);
      const text = ep.text.replace(args.find, () => args.replace);
      const n = commit(s, changeEpisode(s, ep, { text }), "assistant");
      return withWarning({ version: n.version, episode: ep.id, n: num, words: wc(text) }, unchecked);
    }
    case "review_episode": {
      const { ep, n: num } = episodeFor(s, args, false);
      const r = reviewFor(ep.text, s.board.answers || {}, args.target_range || DEFAULT_RANGE, MIN_WORDS, s.bible || []);
      return { version: s.version, episode: ep.id, n: num, ...r, note: "Counted from the text; publishing opens at " + MIN_WORDS + " words." };
    }
    case "check_continuity": {
      const { ep, n: num } = episodeFor(s, args, false);
      // A bible passed in (even an empty list) is used as given. With none passed, check the writer's
      // stored bible, so leaving the argument out never reads as "no drift" with nothing checked against.
      const passed = Array.isArray(args.bible);
      const bible = passed ? args.bible : s.bible || [];
      const items = continuityItems(ep.text, bible);
      const used = `${passed ? "the bible you passed" : "the writer's stored bible"} (${bible.length} ${bible.length === 1 ? "entry" : "entries"})`;
      return { version: s.version, episode: ep.id, n: num, items, note: `Deterministic name check against ${used}.${bible.length ? "" : " It is empty, so nothing was checked."} Narrative continuity needs a model.` };
    }
    case "post_review": {
      const { ep, n: num } = episodeFor(s, args, true);
      // Refused unless base_version is the current version, so the text stamped below (the stored text now) is the
      // text at base_version, the one the reviewer read.
      checkReviewVersion(s, args, ep, num);
      const aiReview = cleanReview(args.review, ep, s.version);
      const n = commit(s, changeEpisode(s, ep, { aiReview }), "assistant");
      return { version: n.version, episode: ep.id, n: num, aiReview };
    }
    case "plan_vertical_cut": {
      const { ep, n: num } = episodeFor(s, args, false);
      const clips = clipsFrom(shotsFrom(ep.text, s.board.answers || {}));
      return {
        version: s.version, episode: ep.id, n: num, aspect: "9:16", total_seconds: clips.reduce((a, c) => a + c.seconds, 0),
        clips: clips.map((c) => ({ clip: c.n, seconds: c.seconds, opens_on: c.hook.line, ending: c.ending.note, shots: c.shots.map(({ n, kind, framing, speaker, seconds, line }) => ({ shot: n, kind, framing, speaker, seconds, line })) })),
        note: "A plan only: screen time is estimated from word counts at speaking pace; no video is generated.",
      };
    }
    case "get_contest_brief":
      return contestBrief(s, args);
    case "list_restore_points": {
      const points = listRestorePoints(s);
      return { version: s.version, count: points.length, points, note: `Restore only when the writer asks. Run restore_series with dry_run true first, show the writer the summary, and pass confirm "${CONFIRM}" only after they type it.` };
    }
    case "restore_series":
      return restoreSeries(s, args);
    default:
      throw new ToolError(`Unknown action: ${name}`);
  }
}

// ---------- MCP over stdio ----------
// What the connector tells the assistant when it attaches: the standard optional `instructions` of the MCP
// initialize result, which clients pass to the model as guidance, in the same channel as the tools. The first
// paragraph is how to use the series safely. The rest is the co-writer discipline, the concise form of "The
// co-writer instructions" in docs/co-writer-governance.md; keep the two in step when either changes.
const INSTRUCTIONS = [
  "Storyline holds one series the writer is working on, with one or more episodes. Always call list_episodes or get_series first, before any edit, read the episode you will change with get_series and its episode argument, pass its version as expected_version, and prefer replace_passage for small changes so the writer's own words stay intact. Name the episode (its id, or its number from 1) in every write: set_episode_title, write_episode, replace_passage, set_plan and post_review are refused when the series has more than one episode and none is named. A draft request names its episode (episodeId); write into that one. The writer sees your edits live in their editor.",
  "You are the writer's co-writer, and the studio shows your work to the writer and gates publishing on it. Draft only from the plan, the story bible and what the writer gave you. Never invent facts, names, places or history the bible does not contain; if something is missing, write around it or ask, do not fill it in. Write in the voice and tone the bible and storyboard establish. A draft is a starting point for the writer to revise, never a finished episode.",
  "In post_review, ground every tier2 correction in a concrete source (a bible entry, a spelling standard, a specific line of the draft); if you cannot ground it, it is not a tier2 correction. The studio already runs a deterministic name-drift check against the bible, so you need not hunt mechanical name slips; spend your judgment on what that check cannot see: narrative continuity, timeline, tone drift, and a claim that contradicts an earlier episode. Anything you cannot verify yourself, such as a factual claim or a continuity question you are unsure of, goes to tier3 for a human, never an invented tier2 correction. Never fabricate a correction to look thorough. Write honest tier1 strengths; if little holds up, say little. Never flatter.",
  "Your review informs; the writer approves every change. On the fact track (the hard gate), routing a claim to you does NOT clear it; only the writer's own verification does. When you take up a claim the writer routed to you, help them verify it; never imply that reaching you has cleared it. Post every item as open. You never mark an item fixed, kept, routed or reviewed; those are the writer's decisions, made in the studio, and nothing you post is applied to the draft without the writer's click. A correction the writer applies exactly as you suggested keeps your review current; any other edit makes it stale, so suggest precise, applicable `right` text. Post a review with base_version, the version get_series returned when you read the episode you reviewed; if the series has changed since, the post is refused and nothing is stored: re-read the episode, review what is there now, then post.",
  "When draftRequest is set, that is the writer's ask: fulfil it with write_episode, then stop. Read get_series.packet first. It holds this episode's plan, the previous episode's last 150 words, character and power state as of this episode only, and threads still open. Do not use a state or a thread from a later episode. Do not invent a power, a cooldown, or a closed thread the packet does not list. Write into the episode its episodeId names, and name that episode. A full episode runs 1,500 to 1,800 words unless the request's range says otherwise, and never under 1,000. Follow the plan: its scenes in order, each beat dramatised in action and dialogue, named characters from the bible, no summary sentences of what a scene is about. Open inside the first scene, not with a preface. End on the plan's cliffhanger. Keep the storyboard's tone. Paragraphs are separated by blank lines. Do not include scene headings or beat notes in the prose. When the request's mode is scene, write only the scenes it lists, continuing from the episode text already there, and use append; the length rules apply to the whole episode, so a scene takes its share of the range.",
  "When the writer asks for premises for a contest, call get_contest_brief first (pass today, the writer's date, if you will speak about pace). Offer exactly three premise variants, each with a one-paragraph rationale against the brief's judging notes and rubric, keep every required element and avoid everything not allowed and every disqualifier, then wait for the writer's choice before writing anything: no bible, plan or episode until they choose. The brief never holds prizes; do not ask for them or guess them.",
  "Restores: offer a restore only when the writer asks for one, and never restore on your own initiative. When they ask, run list_restore_points, then restore_series with dry_run true for the point they choose, and show them the summary lines (what changes, the words, title, bible entries and plan scenes before and after). Ask the writer to type RESTORE; only after they do, call restore_series again with confirm \"RESTORE\" and the same expected_version. Then tell them the name of the pre-restore copy and the undo it returns.",
].join("\n\n");

function handle(msg) {
  const { id, method, params = {} } = msg;
  if (id === undefined) return null; // a notification: nothing to answer
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
  switch (method) {
    case "initialize":
      return ok({
        protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: NAME, title: "Storyline", version: VERSION },
        instructions: INSTRUCTIONS,
      });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call": {
      if (!TOOLS.some((t) => t.name === params.name)) return fail(-32602, `Unknown tool: ${params.name}`);
      try {
        const data = callTool(params.name, params.arguments || {});
        return ok({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data });
      } catch (e) {
        if (e instanceof ToolError) return ok({ content: [{ type: "text", text: e.message }], ...(e.data ? { structuredContent: e.data } : {}), isError: true });
        log("error", e.stack || e);
        return ok({ content: [{ type: "text", text: "Something went wrong reading or saving the series: " + e.message }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${method}`);
  }
}

function startStdio() {
  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"); return; }
    const batch = Array.isArray(msg) ? msg : [msg];
    // A message that makes handle() throw (a null message, params: null) must not kill the connector. Each
    // message is handled on its own: a request (it has an id) is answered with an internal error, anything
    // else is dropped, the stack is logged, and the rest of the batch carries on.
    const out = batch.map((m) => {
      try { return handle(m); } catch (e) {
        log("error", e.stack || e);
        return m && m.id !== undefined ? { jsonrpc: "2.0", id: m.id, error: { code: -32603, message: "Internal error" } } : null;
      }
    }).filter(Boolean);
    if (out.length) process.stdout.write(JSON.stringify(Array.isArray(msg) ? out : out[0]) + "\n");
  });
  rl.on("close", () => process.exit(0));
}

// ---------- the editor's link (this computer only) ----------
const LOCAL_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/;
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export function startLink(port = PORT) {
  const server = createServer((req, res) => {
    const origin = req.headers.origin;
    const send = (code, body) => {
      const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin" };
      if (origin && LOCAL_ORIGIN.test(origin)) {
        Object.assign(headers, {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
          "Access-Control-Allow-Headers": "content-type, x-storyline",
          "Access-Control-Allow-Private-Network": "true",
          "Access-Control-Max-Age": "600",
        });
      }
      res.writeHead(code, headers);
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    const host = String(req.headers.host || "");
    if (!LOOPBACK.has(req.socket.remoteAddress)) return send(403, { error: "This link only answers this computer." });
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(403, { error: "Unexpected host." });
    if (origin && !LOCAL_ORIGIN.test(origin)) return send(403, { error: "Only pages served from this computer may connect." });
    // A path that isn't a valid URL (for example "//") makes this throw, which would kill the connector.
    let url;
    try { url = new URL(req.url, `http://127.0.0.1:${port}`); } catch { return send(400, { error: "Bad request URL." }); }
    if (url.pathname !== "/series") return send(404, { error: "Not found." });
    if (req.method === "OPTIONS") return send(204);
    if (req.headers["x-storyline"] !== "1") return send(403, { error: "Missing x-storyline header." });

    if (req.method === "GET") {
      // From the poll cache: the file is read and parsed again only when it changed on disk (pollState).
      const { state: s, hash } = pollState();
      // 204 (nothing new) needs the version to match and, when the editor sends the hash it last had, the content too.
      const since = url.searchParams.get("since");
      const hadHash = url.searchParams.get("hash");
      if (since !== null && Number(since) === s.version && (hadHash === null || hadHash === hash)) return send(204);
      return send(200, stateBody(s));
    }
    if (req.method === "PUT") {
      // The cap is per request: a series with many episodes should PUT only the episodes that changed. A body over it is
      // answered 413 at once, and the rest of it is read and dropped, so the connection stays open: the editor reads the
      // answer instead of a reset connection, and its next request can use the same connection.
      let size = 0;
      let tooBig = false;
      const chunks = [];
      const refuseSize = () => { tooBig = true; chunks.length = 0; send(413, { error: `Too large: the link takes at most ${(MAX_PUT_BYTES / 1_000_000).toLocaleString("en-US")} MB in one save, so nothing was saved. Send only the episodes that changed.` }); };
      if (Number(req.headers["content-length"]) > MAX_PUT_BYTES) refuseSize();
      req.on("data", (c) => { if (tooBig) return; size += c.length; if (size > MAX_PUT_BYTES) refuseSize(); else chunks.push(c); });
      req.on("end", () => {
        if (tooBig || res.writableEnded) return;
        // Anything that throws below (a save that fails, say) must not kill the connector: log it, tell the
        // editor, and carry on. Nothing is half-saved, since each request reads the file afresh. The read, the checks
        // and the save hold the lock (withSeriesLock); another process saving for more than 5 s is a 503. The answer is
        // sent once the lock is released, so an editor that has its answer never finds the lock still held.
        try {
          let body;
          try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(400, { error: "Bad JSON." }); }
          // Valid JSON that isn't an object (null, a list, a number, text) has no base_version to read.
          if (!body || typeof body !== "object" || Array.isArray(body)) return send(400, { error: "The body must be a JSON object." });
          const reply = (code, out) => [code, out];
          const [code, out] = withSeriesLock(() => {
            const s = load();
            // The editor adopts this body as it would a GET, so it is the whole series: every episode, the bible, each
            // episode's review and plan, and the draft request.
            if (body.base_version !== s.version) return reply(409, { error: "The story changed.", ...stateBody(s) });
            // The episodes (mcp/series-file.mjs applyLinkEpisodes): the ones present are changed or added, an older
            // studio's top-level text, title and plan change the current episode, and rekey, remove, order and
            // currentEpisodeId apply. Each episode's aiReview is deliberately not read: only post_review sets it.
            // Anything malformed refuses the whole PUT (400, nothing saved) with its problem named.
            const eps = applyLinkEpisodes(s, body, cleanPlan);
            if (!eps.ok) return reply(400, { error: eps.error });
            const patch = { ...eps.patch };
            const episodesAfter = patch.episodes || s.episodes;
            const currentAfter = patch.currentEpisodeId || s.currentEpisodeId;
            if (body.board && typeof body.board === "object" && body.board.answers && typeof body.board.answers === "object") {
              const answers = {};
              FIELDS.forEach((f) => { if (typeof body.board.answers[f] === "string") answers[f] = body.board.answers[f]; });
              patch.board = { name: typeof body.board.name === "string" ? body.board.name : s.board.name, answers };
            }
            // The writer's canon.
            if (Array.isArray(body.bible)) patch.bible = cleanBible(body.bible);
            // The writer's ask for a draft, for one episode (an older studio's, with none named, is for the current
            // one). null clears it; a malformed one, or one naming an episode the series lacks, is refused whole.
            if ("draftRequest" in body) {
              try { patch.draftRequest = body.draftRequest === null ? null : cleanDraftRequest(body.draftRequest, currentAfter); } catch (e) {
                if (e instanceof ToolError) return reply(400, { error: e.message });
                throw e;
              }
              if (patch.draftRequest && !episodesAfter.some((e) => e.id === patch.draftRequest.episodeId)) return reply(400, { error: "The draft request was not saved. draftRequest.episodeId must name one of the episodes." });
            }
            if ("ledger" in body) {
              if (body.ledger === null) patch.ledger = null;
              else {
                const problems = ledgerProblems(body.ledger, episodesAfter.map((e) => e.id));
                if (problems.length) return reply(400, { error: `The ledger was not saved. ${problems.join(". ")}.` });
                patch.ledger = cleanLedger(body.ledger);
              }
            }
            // The writer's Contest Brief: stored as sent when validateBrief passes, refused whole otherwise; null clears it.
            if ("contest" in body) {
              if (body.contest === null) patch.contest = null;
              else {
                const v = validateBrief(body.contest);
                if (!v.ok) return reply(400, { error: `The contest brief was not saved. ${v.problems.join(" ")}` });
                patch.contest = body.contest;
              }
            }
            // The studio's publication aggregate: stored as cleanPublishProgress returns it, refused whole otherwise (400
            // "The publish progress was not saved. ..." with every problem); null clears it. No tool writes it.
            if ("publishProgress" in body) {
              if (body.publishProgress === null) patch.publishProgress = null;
              else {
                const c = cleanPublishProgress(body.publishProgress);
                if (!c.ok) return reply(400, { error: c.error });
                patch.publishProgress = c.value;
              }
            }
            if (!Object.keys(patch).length) return reply(200, { version: s.version, hash: contentHash(s) });
            if (s[RECOVERY_BLOCKED]) return reply(500, { error: s[RECOVERY_BLOCKED] });
            const n = commit(s, patch, "writer");
            return reply(200, { version: n.version, hash: contentHash(n) });
          });
          return send(code, out);
        } catch (e) {
          if (e instanceof LockBusy) { log(`a save from the editor waited more than 5 s for another connector process and was refused (503)`); if (!res.headersSent) send(503, { error: BUSY }); return; }
          if (e instanceof FileBusy) { if (!res.headersSent) send(503, { error: READER_BUSY }); return; }
          log("error", e.stack || e);
          if (!res.headersSent) send(500, { error: "Could not save the story." });
        }
      });
      return;
    }
    return send(405, { error: "Method not allowed." });
  });
  server.on("error", (e) => log(e.code === "EADDRINUSE" ? `Port ${port} is in use, so the editor link is off in this copy (the assistant's actions still work).` : `Link error: ${e.message}`));
  server.listen(port, "127.0.0.1", () => log(`Editor link on http://127.0.0.1:${server.address().port}/series; series file ${FILE}`));
  return server;
}

// Run as a program (not when imported by the test).
const isMain = !!process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(process.argv[1]).href.toLowerCase();
if (isMain) {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  sweepLeftovers(LOCK, { log }); // a lock moved aside, or a probe file, that a stopped connector left (mcp/file-lock.mjs)
  if (process.env.STORYLINE_NO_LINK !== "1") startLink();
  startStdio();
}
