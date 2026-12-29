"use client";

import { useEffect, useRef, useState } from "react";
import { KEYS, readRaw, write } from "./store.js";
import { boardKey } from "./lib/store-core.mjs";
import { projectOpen, rekeyFor, applyRekey, mergeEpisodesFromConnector, openOnConnect, openOnRefusal, baseAfterSend, blankStart, episodeFp, linkUrlFrom, sendableContest, connectorContest, contestAction, contestRefusal, contestHadOnConnect, connectorProgress, progressToSend, progressHad, progressHadOnConnect, progressRefusal, LINK_URL as CONNECTOR_URL } from "./lib/link-merge.mjs";
import { sendableLedger, connectorLedger, ledgerUnsent, ledgerIds, ledgerHadOnConnect } from "./lib/packet.mjs";
import { publishProgress } from "./lib/brief-card.mjs";

// The editor's side of the Storyline connector. When the writer switches it on, the editor and the connector (started
// by their AI assistant) keep one copy of the series in step. One loop does both directions, so they never cross.
//
// The OPEN episode (by its id) is synced as phase 1 synced episode 1:
// - the writer's changes (its text, title and plan, the story bible, the draft request) are sent once they pause
//   typing (700 ms), with the version they were made on;
// - otherwise the editor asks for the assistant's changes about once a second. Besides the episode these carry the
//   assistant's review of it, which the editor shows as it came;
// - if the assistant changed the open episode in between, the connector refuses the send; the editor then shows the
//   assistant's version and copies the writer's text and title into Notes (lib/link-merge.mjs openOnRefusal). A
//   refusal caused by anything else (another episode, the bible, a review) replaces nothing: the writer's words go
//   again on the new version; a refusal whose series no longer has the open episode reconnects, and the connect rule
//   sends the episode back;
// - on connecting, the connect rule decides (openOnConnect): the writer's words win when the connector has none for
//   this episode or still holds what this browser last sent; otherwise the connector's copy is shown and the
//   writer's differing words go to Notes.
// Every other episode is matched by id (lib/link-merge.mjs mergeEpisodesFromConnector): a change the assistant made
// to one the writer is not editing is adopted into the episodes document; one changed on both sides takes the
// assistant's and keeps this browser's text in Notes; an episode new on the connector is added here; one this browser
// changed (another tab) is sent; one removed here is removed there; one the connector dropped is kept here with a
// notice. On the first link the connector's one provisional episode (a blank series, or the phase-1 file migrated)
// takes this browser's first episode's id (rekey), and every episode it lacks is sent; a browser that starts empty
// (one blank episode) instead takes the connector's episodes, drops the blank one and opens the connector's current.
// A storyboard the connector replaces is kept as the previous storyboard (storyline-storyboard-prev). If the
// connector's file went back to an older version, or changed without a new version (restored or edited by hand), the
// editor reconnects and the connect rule decides. The connector only answers this computer (mcp/storyline-mcp.mjs).
// The plan goes one way: the editor sends the open episode's plan when the writer chooses a new one, and a plan the
// co-writer revised with set_plan stands until then. The draft request (one for the series, naming its episode) goes
// both ways: the editor sends it, or null to cancel it, and takes the connector's null when the co-writer's
// write_episode fulfils it. The contest brief (storyline-contest, saved on /create/contest/ in any tab) is read from
// storage each turn and goes as one record, no merge (lib/link-merge.mjs contestAction): the browser's copy wins when
// it changed here, a browser with none takes the connector's, and the connector never writes it itself. A brief the
// connector refuses (400) is reported once and not sent again until the writer changes it; the rest still goes.
// Publish progress (lib/brief-card.mjs publishProgress: published words as of each Publish, episodes, first day) is
// worked out from the stored episodes each turn and sent when it changed (lib/link-merge.mjs progressToSend). It only
// goes one way: the connector stores it for get_contest_brief and an older connector (no publishProgress field) is
// left alone. Its record (progJ in storyline-link-sync) survives reloads and reconnects, so an unchanged count is not
// sent again, and a browser that has published nothing never sends over the connector's count.

export const LINK_KEY = KEYS.assistantLink;
export const LINK_URL = CONNECTOR_URL;
// For test runs only, storyline-link-url can point the link at another loopback port (linkUrlFrom refuses anything else).
const linkUrl = () => { try { return linkUrlFrom(localStorage.getItem(KEYS.linkUrl)); } catch { return LINK_URL; } };
const LOOP_MS = 1000;
const RETRY_MS = 3000;
const QUIET_MS = 700; // send after the writer has paused this long
const HEADERS = { "x-storyline": "1" };
// A title as the connector stores it (trimmed, at most 120 characters, a blank one the default), so a title the
// writer is still typing (a trailing space) never reads as the assistant changing it.
const T = (t) => { const x = typeof t === "string" ? t.trim().slice(0, 120) : ""; return x || "Untitled Episode"; };

// The link's heartbeat: when the connector last answered (any 2xx), the version it reported, and when that
// version last changed. Read with getLinkBeat(); a component that shows it ticks on its own timer, so the
// 1 s poll below stays as it is and nothing re-renders for it.
const beat = { lastOkAt: null, lastVersion: null, versionAt: null };
export const getLinkBeat = () => beat;
function noteOk(version) {
  const now = Date.now();
  beat.lastOkAt = now;
  if (typeof version === "number" && version !== beat.lastVersion) { beat.lastVersion = version; beat.versionAt = now; }
}
function clearBeat() { beat.lastOkAt = null; beat.lastVersion = null; beat.versionAt = null; }

// since and hash: the version and content hash the editor last had. The connector answers 204 (nothing new) only
// when both match, so a file that changed without a new version still comes across.
async function getSeries(since, hash) {
  const q = since == null ? "" : `?since=${since}` + (hash ? `&hash=${encodeURIComponent(hash)}` : "");
  const r = await fetch(linkUrl() + q, { headers: HEADERS, cache: "no-store" });
  if (r.status === 204) { noteOk(); return null; }
  if (!r.ok) throw new Error(`link ${r.status}`);
  const data = await r.json();
  noteOk(data && data.version);
  return data;
}
async function putSeries(body) {
  const r = await fetch(linkUrl(), { method: "PUT", headers: { ...HEADERS, "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (r.ok) noteOk(data && data.version);
  return { status: r.status, data };
}

// A request this browser kept for more than a day, while the connector holds none, is stale: the connector is
// the source of truth, so on connecting it is dropped here instead of being sent across again.
const STALE_REQUEST_MS = 24 * 60 * 60 * 1000;
export function staleRequest(r, now = Date.now()) {
  const t = r && typeof r === "object" ? Date.parse(r.requestedAt) : NaN;
  return Number.isFinite(t) && now - t > STALE_REQUEST_MS;
}

// The story bible as the connector keeps it: only entries with a real name, and only id, name,
// aka and note (it applies the same rule, see cleanBible in mcp/storyline-mcp.mjs). A half-typed
// "Add character" card has no name yet, so it is never sent and never counts as a change.
export function cleanBible(list) {
  const out = [];
  for (const e of Array.isArray(list) ? list : []) {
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
export const sameBible = (a, b) => JSON.stringify(cleanBible(a)) === JSON.stringify(cleanBible(b));
// The plan and the draft request are compared as JSON text (missing reads as null).
const asJson = (v) => JSON.stringify(v ?? null);
const UNSENT = "\u0000unsent"; // never equals JSON text, so the next turn sends the writer's value
// What the connector last had is kept in this browser too (storyline-link-sync), so after a reload the editor still
// knows: drJ, the draft request; boardJ, the storyboard (boardKey); plans, each episode's plan by id; eps, each
// episode's fingerprint by id (lib/link-merge.mjs episodeFp; null before the first link); kept, the episodes the
// connector dropped that are kept here; seen, { id, fp }: the open episode as the episodes document stored it when the
// record was written (lib/link-merge.mjs openOnConnect heldSeen); ledgerJ, the episode ledger as last sent or taken
// (sendable rows as JSON text, or UNSENT), so a reload can tell the writer's unsent ledger rows from the connector's;
// contestJ, the contest brief as last sent or taken (JSON text, "null" for none, or UNSENT); contestNo, a brief (JSON
// text) the connector refused with 400, not sent again until the writer changes it (lib/link-merge.mjs sendableContest);
// progJ, this browser's publish progress as it last sent it or found the connector holding it, and progNo, one the
// connector refused (lib/link-merge.mjs progressToSend). A record from the phase-1 link (planJ for episode 1, no eps) still reads.
const SYNC_KEY = KEYS.linkSync;
function loadSync() {
  try {
    const v = JSON.parse(localStorage.getItem(SYNC_KEY) || "null");
    if (!v || typeof v !== "object" || typeof v.drJ !== "string") return null;
    return {
      drJ: v.drJ, boardJ: typeof v.boardJ === "string" ? v.boardJ : undefined,
      plans: v.plans && typeof v.plans === "object" ? v.plans : {}, planJ1: typeof v.planJ === "string" ? v.planJ : undefined,
      eps: v.eps && typeof v.eps === "object" ? v.eps : null, kept: Array.isArray(v.kept) ? v.kept : [],
      seen: v.seen && typeof v.seen === "object" && typeof v.seen.id === "string" && typeof v.seen.fp === "number" ? v.seen : null,
      ledgerJ: typeof v.ledgerJ === "string" ? v.ledgerJ : undefined,
      contestJ: typeof v.contestJ === "string" ? v.contestJ : undefined,
      contestNo: typeof v.contestNo === "string" ? v.contestNo : undefined,
      progJ: typeof v.progJ === "string" ? v.progJ : undefined,
      progNo: typeof v.progNo === "string" ? v.progNo : undefined,
    };
  } catch { return null; }
}
function saveSync(v) {
  write(SYNC_KEY, { drJ: v.drJ, ...(typeof v.boardJ === "string" ? { boardJ: v.boardJ } : {}), plans: v.plans || {}, eps: v.eps || null, kept: v.kept || [], ...(v.seen ? { seen: v.seen } : {}), ...(typeof v.ledgerJ === "string" ? { ledgerJ: v.ledgerJ } : {}), ...(typeof v.contestJ === "string" ? { contestJ: v.contestJ } : {}), ...(typeof v.contestNo === "string" ? { contestNo: v.contestNo } : {}), ...(typeof v.progJ === "string" ? { progJ: v.progJ } : {}), ...(typeof v.progNo === "string" ? { progNo: v.progNo } : {}) });
}
// A bookkeeping record with some episodes forgotten (a remove that landed).
const forget = (base, ids) => { const B = { ...(base || {}) }; for (const id of ids || []) delete B[id]; return B; };

// Returns the link's status: off | connecting | linked | waiting (the connector isn't running, or is too old).
// openId: the open episode's id. readEpisodes(): the episodes document's episodes as stored now (null when it can't be
// read: then only the open episode is synced). apply(s) takes the connector's story projected on the open episode
// (its text, title, review, plus the storyboard, bible and draft request). ingest(s) takes only what is not the open
// episode's text and title. applyEpisodes({ adopt, add }) writes other episodes into the document and returns true
// when it was stored. apply and ingest carry draftRequest (the connector's, or null) when the editor should take it;
// it is left out (undefined) while the writer has a request or a cancel the connector hasn't had yet. They carry
// boardUnsent: true when the connector's board differs from a board the writer changed since the connector last had
// one, so the page keeps the writer's board as the previous storyboard before replacing it.
// keepInNotes(text, why, title) copies text (when there is some) and a title (when given) into Notes.
// takeConnector({ drop, add, open }) replaces a blank start with the connector's episodes in the document (true when
// stored; it refuses if the blank episode has gained text, a plan or a title meanwhile); openEpisode(id) then opens one.
export function useAssistantLink({ enabled, paused, openId, readEpisodes, text, title, board, bible, ledger, aiReview, plan, draftRequest, apply, ingest, applyEpisodes, takeConnector, openEpisode, keepInNotes, notice }) {
  const [status, setStatus] = useState("off");
  const version = useRef(null);
  const hash = useRef(null); // the connector's content hash for that version (null with an older connector)
  // { text, title } of the open episode, bible, planJ (the open episode's plan), drJ, boardJ as the connector last had
  // them (the plan and the request as JSON text, or UNSENT when the writer's value still has to go across), plans,
  // eps and kept as in storyline-link-sync.
  const synced = useRef(null);
  const remoteEps = useRef(null); // the connector's episodes as last read
  // Publish progress: the connector's as last read (JSON text, undefined with an older connector). The record of this
  // browser's (progJ, progNo) is in synced and storyline-link-sync.
  const remoteProgress = useRef(undefined);
  const needFull = useRef(false); // after a send, read the whole series once (the other episodes as the connector has them)
  const lastEdit = useRef(0);
  const latest = useRef({});
  latest.current = { text, title, board, bible, ledger, aiReview, plan, draftRequest, paused };
  const cb = useRef({});
  cb.current = { apply, ingest, applyEpisodes, takeConnector, openEpisode, keepInNotes, notice, readEpisodes };

  useEffect(() => { lastEdit.current = Date.now(); }, [text, title, bible, ledger, plan, draftRequest]);

  useEffect(() => {
    if (!enabled || !openId) { setStatus("off"); version.current = null; clearBeat(); return; }
    let stop = false;
    let timer;
    let oldWarned = false;

    const docEps = () => {
      const list = cb.current.readEpisodes ? cb.current.readEpisodes() : null;
      return Array.isArray(list) ? list.map((e) => ({ id: e.id, title: e.title, text: e.text, plan: e.plan ?? null })) : null;
    };
    // The open episode as the document stores it now, so a reload can tell a stored text that lagged the last send.
    const seenNow = () => {
      const e = (docEps() || []).find((x) => x.id === openId);
      return e ? { id: openId, fp: episodeFp({ title: T(e.title), text: e.text }) } : null;
    };
    const record = () => ({ drJ: synced.current.drJ, boardJ: synced.current.boardJ, plans: { ...(synced.current.plans || {}), [openId]: synced.current.planJ }, eps: synced.current.eps, kept: synced.current.kept, seen: seenNow(), ledgerJ: synced.current.ledgerJ, contestJ: synced.current.contestJ, contestNo: synced.current.contestNo, progJ: synced.current.progJ, progNo: synced.current.progNo });
    const persist = () => saveSync(record());
    const openItem = (local, withPlan) => ({ id: openId, title: T(local.title), text: local.text, ...(withPlan ? { plan: local.plan ?? null } : {}) });
    const itemsFor = (ids, list) => ids.map((id) => list.find((e) => e.id === id)).filter(Boolean).map((e) => ({ id: e.id, title: e.title, text: e.text }));

    // The connector's bible reaches the page only if the writer has no bible edits it hasn't seen
    // yet. Otherwise it would overwrite them; they stay, and the next send carries them across.
    const unsentBible = () => !!synced.current && !sameBible(latest.current.bible, synced.current.bible);
    // Likewise the writer's draft request (or their cancel) that hasn't gone across wins over the connector's.
    const unsentRequest = () => !!synced.current && asJson(latest.current.draftRequest) !== synced.current.drJ;
    // The episodes a ledger row may name when sent: the browser's that the connector has (as last read) or is being
    // sent, minus any this PUT removes (lib/packet.mjs ledgerIds). A row naming another episode stays in the browser,
    // so the connector never refuses a whole PUT, the writer's words with it, for one ledger row.
    const episodeIds = (add = [], drop = []) => {
      const list = docEps();
      const doc = list && list.length ? list.map((e) => e.id) : openId ? [openId] : [];
      return ledgerIds(doc, remoteEps.current ? remoteEps.current.map((e) => e.id) : null, { add: [openId, ...add], drop });
    };
    const ledgerJson = (value, ids) => JSON.stringify(sendableLedger(value, ids || episodeIds()));
    // The connector's ledger as JSON text, or undefined when its body has no ledger (a connector older than the ledger).
    // Read under the same episodes as the writer's, so a row the browser cannot send is never counted as a difference.
    const theirsJson = (s) => { const L = connectorLedger(s); return L === undefined ? undefined : ledgerJson(L); };
    // The writer's ledger holds rows the connector has not had (lib/packet.mjs ledgerUnsent): then the connector's
    // does not replace it, and the next turn sends it. Its record is kept on a reconnect for a missing open episode,
    // so a row this browser removed cannot come back; it drops only when the file went back or is blank.
    const unsentLedger = (theirs) => !!synced.current && ledgerUnsent({ mine: ledgerJson(latest.current.ledger), had: synced.current.ledgerJ, theirs });
    // The writer's board is unsent when it has answers, differs from the incoming one, and is not the board the
    // connector last had. With no record of that (a first link), any differing board of the writer's counts.
    const unsentBoard = (incoming) => {
      const mine = boardKey(latest.current.board);
      if (!mine || !boardKey(incoming) || mine === boardKey(incoming)) return false;
      const had = synced.current || loadSync();
      return !(had && typeof had.boardJ === "string") || had.boardJ !== mine;
    };
    // The contest brief: this browser's as stored now (lib/link-merge.mjs sendableContest; a brief the connector refused,
    // contestNo, counts as not sendable), and the connector's taken in or marked to send (contestAction). A take writes
    // storyline-contest through app/store.js; if the browser refuses, the record does not move and the take is tried
    // again at the next pull: a read that brings a new version, a 409, or a reconnect. A send goes on the next turn
    // (step sends when the brief differs from contestJ).
    const myContest = () => { try { return sendableContest(readRaw(KEYS.contest), { refused: synced.current ? synced.current.contestNo : undefined }); } catch { return undefined; } };
    const pullContest = (s) => {
      const theirs = connectorContest(s);
      if (theirs === undefined) { synced.current.contestJ = undefined; return; }
      const act = contestAction({ mine: myContest(), theirs, had: synced.current.contestJ });
      if (act === "take") { if (write(KEYS.contest, JSON.parse(theirs))) synced.current.contestJ = theirs; }
      else if (act === "send") { if (synced.current.contestJ === undefined) synced.current.contestJ = UNSENT; }
      else synced.current.contestJ = theirs;
      persist();
    };
    // Publish progress: this browser's aggregate from the stored episodes (undefined when they can't be read), and what
    // a read of the connector says (theirs, and the record when the connector already holds this browser's).
    const myProgress = () => {
      const list = cb.current.readEpisodes ? cb.current.readEpisodes() : null;
      return Array.isArray(list) ? JSON.stringify(publishProgress(list)) : undefined;
    };
    const pullProgress = (s) => {
      const theirs = connectorProgress(s);
      remoteProgress.current = theirs;
      const had = progressHad({ mine: myProgress(), theirs, had: synced.current.progJ });
      if (had !== synced.current.progJ) { synced.current.progJ = had; persist(); }
    };
    // ledger: the connector's (left out while the writer has unsent rows, or when the connector has no ledger field);
    // ledgerIds: the episodes the link sends rows for, so the page keeps every other row; ledgerBase: the connector's
    // ledger as this tab last sent or took it (ledgerJ before this take), so the page can tell a row removed on the
    // connector from one another tab added and has not sent (lib/packet.mjs mergeLedgerIn).
    const baseOf = (j) => { if (typeof j !== "string" || j === UNSENT) return undefined; try { return JSON.parse(j); } catch { return undefined; } };
    const taken = (s, keepBible, keepRequest, boardUnsent = false, keepLedger = false, hadJ = undefined) => ({
      ...s, plan: undefined, bible: keepBible ? undefined : s.bible,
      draftRequest: keepRequest ? undefined : s.draftRequest ?? null,
      ledger: keepLedger ? undefined : connectorLedger(s), ledgerIds: episodeIds(), ledgerBase: baseOf(hadJ),
      boardUnsent,
    });

    // The other episodes: merge the connector's list into the document (adopt, add, Notes, notices) and keep what is
    // left to send. Returns the merge (its push, remove and order are sent by the caller), or null when the document
    // can't be read. When the document refuses the write, the bookkeeping for those episodes is not moved, so they are
    // neither sent back over the assistant's change nor marked as had.
    const mergeOthers = (remote, { say = true, by = "assistant" } = {}) => {
      const list = docEps();
      if (!list) return null;
      const before = synced.current.eps;
      const m = mergeEpisodesFromConnector({ local: list, remote, openId, base: before, kept: synced.current.kept || [] });
      const numberIn = (id, arr) => arr.findIndex((e) => e.id === id) + 1;
      if (m.adopt.length || m.add.length) {
        const ok = cb.current.applyEpisodes({ adopt: m.adopt, add: m.add });
        if (!ok) {
          for (const e of [...m.adopt, ...m.add]) { if (before && before[e.id] !== undefined) m.base[e.id] = before[e.id]; else delete m.base[e.id]; }
          m.push = []; m.remove = []; m.order = null;
          if (say) cb.current.notice("This browser refused to save your assistant's changes to other episodes. Nothing was sent.");
          synced.current.eps = m.base; synced.current.kept = m.kept; persist();
          return m;
        }
      }
      for (const x of m.notes) cb.current.keepInNotes(x.text, `in episode ${x.n} ("${x.title}") before your assistant's change`, null);
      synced.current.eps = m.base;
      synced.current.kept = m.kept;
      persist();
      if (say) {
        const after = docEps() || list;
        const parts = [];
        const nums = m.adopt.map((e) => numberIn(e.id, after)).join(", ");
        if (m.adopt.length) parts.push(`${by === "assistant" ? `Your assistant changed episode${m.adopt.length > 1 ? "s" : ""} ${nums}` : `Episode${m.adopt.length > 1 ? "s" : ""} ${nums} ${m.adopt.length > 1 ? "were" : "was"} updated`}${m.notes.length ? "; your earlier text is in Notes" : ""}.`);
        if (m.add.length) parts.push(`Your assistant's series has ${m.add.length === 1 ? "a new episode" : `${m.add.length} new episodes`}: episode${m.add.length > 1 ? "s" : ""} ${m.add.map((e) => numberIn(e.id, after)).join(", ")} here.`);
        if (m.keptLocal.length) parts.push(`Episode${m.keptLocal.length > 1 ? "s" : ""} ${m.keptLocal.map((id) => numberIn(id, after)).join(", ")} ${m.keptLocal.length > 1 ? "are" : "is"} no longer in your assistant's series. Kept here; opening one sends it back.`);
        if (parts.length) cb.current.notice(parts.join(" "));
      }
      return m;
    };

    const adopt = (s, keepRequest = unsentRequest()) => {
      const keepBible = unsentBible();
      const theirs = theirsJson(s);
      const keepLedger = unsentLedger(theirs);
      const boardUnsent = unsentBoard(s.board);
      const prev = synced.current || {};
      synced.current = { ...prev, text: s.text, title: s.title, bible: cleanBible(s.bible), planJ: prev.planJ, drJ: keepRequest ? prev.drJ : asJson(s.draftRequest), boardJ: boardKey(s.board), ledgerJ: keepLedger || theirs === undefined ? prev.ledgerJ : theirs };
      synced.current.eps = { ...(synced.current.eps || {}), [openId]: episodeFp(s) };
      persist();
      version.current = s.version;
      hash.current = s.hash || null;
      cb.current.apply(taken(s, keepBible, keepRequest, boardUnsent, keepLedger, prev.ledgerJ));
    };

    // pre: the connector's series already fetched (the poll found it went back or changed without a new version, or a
    // read or a refused send found the open episode missing there). wentBack: the first of those, the connector's file is
    // not the one the link's records describe (an older version, or other content under the same version).
    async function connect(pre, { wentBack = false } = {}) {
      const raw = pre || await getSeries();
      if (!raw || !Array.isArray(raw.episodes)) {
        if (!oldWarned) { oldWarned = true; cb.current.notice("Your assistant's connector is older than this studio. Restart it (npm run mcp) to link your episodes."); }
        throw new Error("connector too old");
      }
      const list = docEps() || [];
      const rekey = rekeyFor(list, raw.episodes);
      const s = { ...raw, episodes: applyRekey(raw.episodes, rekey) };
      remoteEps.current = s.episodes;
      const P = projectOpen(s, openId);
      const local = latest.current;
      const inMemory = synced.current;
      const had = inMemory || loadSync(); // after a reload, what this browser recorded the connector had
      const planHad = inMemory && inMemory.planJ !== undefined ? inMemory.planJ
        : had ? (had.plans && had.plans[openId] !== undefined ? had.plans[openId] : list[0] && list[0].id === openId ? had.planJ1 : undefined) : undefined;
      if (!inMemory) synced.current = { text: undefined, title: undefined, bible: [], planJ: undefined, drJ: had ? had.drJ : asJson(null), boardJ: had ? had.boardJ : undefined, plans: had ? had.plans : {}, eps: had ? had.eps : null, kept: had ? had.kept : [], ledgerJ: had ? had.ledgerJ : undefined, contestJ: had ? had.contestJ : undefined, contestNo: had ? had.contestNo : undefined, progJ: had ? had.progJ : undefined, progNo: had ? had.progNo : undefined };
      // The plan and the draft request. The writer's goes across (on the next turn, by step) if it moved since the
      // editor last had the connector's, or, with no record, if they have one at all; otherwise the connector's
      // stands: a plan the co-writer revised, or a request it fulfilled (null) while the link was off.
      const sendPlan = asJson(local.plan) !== asJson(P.plan) && (planHad !== undefined ? planHad !== asJson(local.plan) : local.plan != null);
      const sendRequest = asJson(local.draftRequest) !== asJson(s.draftRequest) && (had ? had.drJ !== asJson(local.draftRequest) : local.draftRequest != null)
        && !(s.draftRequest == null && staleRequest(local.draftRequest)); // stale and the connector has none: dropped, not sent
      // The ledger: the writer's goes across when it has rows the connector has not had (with no record, when it has
      // any and they differ from the connector's); otherwise the connector's stands. A connector that starts blank or
      // went back (its file rebuilt, restored or edited by hand) is not the file this browser's record describes, so
      // the record is dropped and the writer's rows go across, as their words do. Otherwise it survives the reconnect
      // (lib/packet.mjs ledgerHadOnConnect): a row removed here is sent again instead of being adopted back.
      if (ledgerHadOnConnect({ version: s.version, wentBack }) === undefined) synced.current.ledgerJ = undefined;
      synced.current.contestJ = contestHadOnConnect(synced.current.contestJ, { version: s.version, wentBack });
      pullContest(s); // before a blank start returns: a new browser profile takes the connector's brief too
      // The progress record survives this connect unless the connector's file is not the one it describes.
      synced.current.progJ = progressHadOnConnect(synced.current.progJ, { version: s.version, wentBack });
      persist();
      pullProgress(s);
      const ledgerHad = synced.current.ledgerJ; // before settle moves it: the base for a take below
      const mineLedger = ledgerJson(local.ledger);
      const theirLedger = theirsJson(s);
      // Only with the episodes document readable: otherwise every row of another episode would look removed.
      const sendLedger = !!(docEps() || []).length && ledgerUnsent({ mine: mineLedger, had: synced.current.ledgerJ, theirs: theirLedger });
      // A browser that starts empty, linking for the first time to a connector with episodes: take the connector's
      // episodes and drop the blank one (lib/link-merge.mjs blankStart), then open the connector's current episode.
      // Nothing is sent. If the document refuses, the usual first link below goes ahead (the blank one is sent).
      const fromBlank = blankStart({ local: list, remote: s.episodes, base: synced.current.eps, live: { text: local.text, title: local.title, plan: local.plan }, currentId: s.currentEpisodeId });
      if (fromBlank && cb.current.takeConnector && cb.current.takeConnector(fromBlank)) {
        synced.current.eps = fromBlank.base;
        synced.current.kept = [];
        persist();
        stop = true; // the page opens the connector's episode; this loop ends with it
        cb.current.openEpisode(fromBlank.open);
        return;
      }
      const heldFp = had && had.eps ? had.eps[openId] : undefined;
      const heldSeen = !inMemory && had && had.seen && had.seen.id === openId ? had.seen.fp : undefined;
      const syncedOpen = inMemory && typeof inMemory.text === "string" ? { text: inMemory.text, title: inMemory.title } : null;
      const decision = openOnConnect({ remote: P, local: { text: local.text, title: T(local.title) }, synced: syncedOpen, heldFp, heldSeen });
      const m = mergeOthers(s.episodes, { by: s.by }) || { push: [], remove: [], order: null, base: synced.current.eps || {} };
      const others = itemsFor(m.push, docEps() || []);
      const settle = (sentLedger) => {
        synced.current.planJ = sendPlan ? UNSENT : asJson(local.plan);
        synced.current.drJ = sendRequest ? UNSENT : asJson(s.draftRequest);
        synced.current.ledgerJ = sentLedger ? sentLedger : sendLedger ? UNSENT : theirLedger ?? synced.current.ledgerJ;
        persist();
      };
      if (decision.mode === "send") {
        const sent = { text: local.text, title: T(local.title) };
        const fresh = s.version === 0 || decision.why === "fresh";
        // The writer's canon goes across too, unless they have none and the connector has some:
        // an empty list must not wipe it, so it comes the other way instead.
        const mine = cleanBible(local.bible);
        const theirs = cleanBible(s.bible);
        const sendBible = mine.length > 0 || theirs.length === 0;
        const sentItems = [openItem(local, false), ...others];
        const ledgerOut = sendLedger ? sendableLedger(local.ledger, episodeIds(sentItems.map((e) => e.id), m.remove)) : null;
        const { status: code, data } = await putSeries({
          base_version: s.version, ...(rekey ? { rekey } : {}), episodes: sentItems, ...(m.order ? { order: m.order } : {}), ...(m.remove.length ? { remove: m.remove } : {}),
          currentEpisodeId: openId, board: s.version === 0 ? local.board || undefined : undefined, bible: sendBible ? mine : undefined,
          ...(ledgerOut ? { ledger: ledgerOut } : {}),
        });
        if (code !== 200) throw new Error(`link ${code}`);
        version.current = data.version;
        hash.current = data.hash || null;
        needFull.current = true;
        synced.current = { ...synced.current, ...sent, bible: sendBible ? mine : theirs, boardJ: boardKey(s.version === 0 && local.board ? local.board : s.board), eps: forget(baseAfterSend(m.base, sentItems), m.remove), kept: (synced.current.kept || []).filter((id) => id !== openId) };
        settle(ledgerOut && JSON.stringify(ledgerOut));
        // The writer's words win here, but whatever else the connector holds is pulled in: the co-writer's review of
        // this episode, the canon when the writer has none, and the draft request when the writer has nothing newer.
        const request = sendRequest ? {} : { draftRequest: s.draftRequest ?? null };
        const ledgerIn = sendLedger || theirLedger === undefined ? {} : { ledger: connectorLedger(s), ledgerIds: episodeIds(), ledgerBase: baseOf(ledgerHad) };
        cb.current.ingest(sendBible ? { aiReview: P.aiReview, ...request, ...ledgerIn } : { bible: s.bible, aiReview: P.aiReview, ...request, ...ledgerIn });
        const count = (docEps() || []).length;
        cb.current.notice(P.openMissing && !m.first ? "This episode was not in your assistant's series, so it was sent to it."
          : pre ? "Your assistant's series file went back or was changed outside the studio. Your words were sent to it again."
          : fresh && m.first ? `Assistant linked. It now sees ${count > 1 ? `your ${count} episodes` : "this episode"}.` : "Assistant link is back.");
      } else {
        if (decision.notesText || decision.notesTitle) cb.current.keepInNotes(decision.notesText, "before linking", decision.notesTitle);
        if (rekey || others.length || m.remove.length || m.order) {
          const { status: code, data } = await putSeries({ base_version: s.version, ...(rekey ? { rekey } : {}), ...(others.length ? { episodes: others } : {}), ...(m.order ? { order: m.order } : {}), ...(m.remove.length ? { remove: m.remove } : {}), currentEpisodeId: openId });
          if (code !== 200) throw new Error(`link ${code}`);
          synced.current.eps = forget(baseAfterSend(m.base, others), m.remove);
          adopt({ ...P, version: data.version, hash: data.hash }, sendRequest);
          needFull.current = true;
        } else adopt(P, sendRequest);
        settle(false);
        const what = decision.notesText ? "your earlier text is in Notes" : decision.notesTitle ? "your earlier title is in Notes" : "";
        cb.current.notice((pre ? "Your assistant's series file was changed outside the studio. Its copy is shown" : what ? "Assistant linked. Its copy of the episode is shown" : "Assistant linked")
          + (what ? `; ${what}.` : "."));
      }
    }

    async function step() {
      if (version.current == null) return connect();
      const local = latest.current;
      const mine = cleanBible(local.bible);
      const bibleChanged = !sameBible(mine, synced.current.bible);
      const planChanged = asJson(local.plan) !== synced.current.planJ;
      const requestChanged = asJson(local.draftRequest) !== synced.current.drJ;
      const openDirty = local.text !== synced.current.text || T(local.title) !== synced.current.title;
      // Other episodes to send (changed in another tab, removed or reordered on the series map), against the
      // connector's list as last read.
      const list = docEps();
      // The ledger goes only with the episodes document readable: otherwise every row of another episode would look removed.
      const ledgerChanged = !!(list && list.length) && ledgerUnsent({ mine: ledgerJson(local.ledger), had: synced.current.ledgerJ });
      const contestNow = myContest();
      const contestChanged = contestNow !== undefined && typeof synced.current.contestJ === "string" && contestNow !== synced.current.contestJ;
      const progressNow = myProgress();
      const progressChanged = progressToSend({ mine: progressNow, theirs: remoteProgress.current, had: synced.current.progJ, refused: synced.current.progNo });
      const m = list && remoteEps.current ? mergeEpisodesFromConnector({ local: list, remote: remoteEps.current, openId, base: synced.current.eps, kept: synced.current.kept || [] }) : null;
      const othersDirty = !!m && (m.push.length > 0 || m.remove.length > 0 || !!m.order);
      const dirty = !local.paused && (openDirty || bibleChanged || planChanged || requestChanged || ledgerChanged || contestChanged || progressChanged || othersDirty);
      if (dirty) {
        if (Date.now() - lastEdit.current < QUIET_MS) return; // still typing: send on a later turn
        const sent = { text: local.text, title: T(local.title) };
        const others = m ? itemsFor(m.push, list) : [];
        const sentItems = [openItem(local, planChanged), ...others];
        const ledgerOut = ledgerChanged ? sendableLedger(local.ledger, episodeIds(sentItems.map((e) => e.id), m ? m.remove : [])) : null;
        const { status: code, data } = await putSeries({
          base_version: version.current, episodes: sentItems, ...(m && m.order ? { order: m.order } : {}), ...(m && m.remove.length ? { remove: m.remove } : {}),
          currentEpisodeId: openId, bible: bibleChanged ? mine : undefined,
          ...(ledgerOut ? { ledger: ledgerOut } : {}),
          ...(contestChanged ? { contest: JSON.parse(contestNow) } : {}), // null clears the connector's brief
          ...(progressChanged ? { publishProgress: JSON.parse(progressNow) } : {}),
          draftRequest: requestChanged ? local.draftRequest ?? null : undefined, // null cancels the request
        });
        // The connector refused the brief (its check is stricter than this browser's): that brief is recorded as refused
        // and not sent again until the writer changes it, the connector's message is shown once, and the rest of this
        // send (the words, the plan, the request) goes again on the next turn without it.
        const refusal = contestChanged ? contestRefusal(code, data) : null;
        if (refusal) { synced.current.contestNo = contestNow; persist(); cb.current.notice(refusal); return; }
        // Likewise the progress: that aggregate is not sent again until it changes, and the rest goes on the next turn.
        const progressNo = progressChanged ? progressRefusal(code, data) : null;
        if (progressNo) { synced.current.progNo = progressNow; persist(); cb.current.notice(progressNo); return; }
        if (code === 200) {
          version.current = data.version; hash.current = data.hash || null; needFull.current = true;
          // Only what was sent (and removed) moves in the bookkeeping: the merge here is for sending, and anything it
          // would adopt is mergeOthers' to apply on a read.
          const eps = forget(baseAfterSend(synced.current.eps, sentItems), m ? m.remove : []);
          synced.current = { ...synced.current, ...sent, bible: mine, planJ: asJson(local.plan), drJ: asJson(local.draftRequest), ledgerJ: ledgerOut ? JSON.stringify(ledgerOut) : synced.current.ledgerJ, contestJ: contestChanged ? contestNow : synced.current.contestJ, contestNo: contestChanged ? undefined : synced.current.contestNo, progJ: progressChanged ? progressNow : synced.current.progJ, progNo: progressChanged ? undefined : synced.current.progNo, eps, kept: (synced.current.kept || []).filter((id) => id !== openId) };
          persist();
          if (progressChanged) remoteProgress.current = progressNow;
          return;
        }
        if (code !== 409) throw new Error(`link ${code}`);
        if (!Array.isArray(data.episodes)) throw new Error("connector too old");
        remoteEps.current = data.episodes;
        const D = projectOpen(data, openId);
        const decision = openOnRefusal({ data: D, synced: { text: synced.current.text, title: synced.current.title }, sent });
        // The open episode is gone there: the connect rule sends it back (and merges the others itself).
        if (decision.mode === "reconnect") return connect(data);
        mergeOthers(data.episodes, { by: data.by });
        pullContest(data);
        pullProgress(data);
        if (decision.mode === "ingest") {
          // The open episode did not move on the connector, so the bump was another episode, the canon or the
          // co-writer's review. The writer's words are still the newest: take the news, keep their text, and send
          // again on this version next turn. Nothing into Notes.
          const keepBible = unsentBible();
          const keepRequest = unsentRequest();
          const theirs = theirsJson(D);
          const keepLedger = unsentLedger(theirs);
          const boardUnsent = unsentBoard(D.board);
          const prev = synced.current;
          synced.current = { ...prev, text: D.text, title: D.title, bible: cleanBible(D.bible), drJ: keepRequest ? prev.drJ : asJson(D.draftRequest), boardJ: boardKey(D.board), ledgerJ: keepLedger || theirs === undefined ? prev.ledgerJ : theirs };
          persist();
          version.current = D.version;
          hash.current = D.hash || null;
          cb.current.ingest(taken(D, keepBible, keepRequest, boardUnsent, keepLedger, prev.ledgerJ));
          return;
        }
        if (decision.notesText || decision.notesTitle) cb.current.keepInNotes(decision.notesText, "before the assistant's change", decision.notesTitle);
        adopt(D);
        cb.current.notice(decision.notesText || decision.notesTitle ? `Your assistant changed this episode while you typed. Its version is shown; your ${decision.notesText ? "text" : "title"} is in Notes.` : "Your assistant changed this episode.");
        return;
      }
      const full = needFull.current;
      const s = await getSeries(full ? null : version.current, full ? null : hash.current);
      if (!s) return;
      if (local.paused) return; // the editor is writing a draft itself; pick this up afterwards
      if (!Array.isArray(s.episodes)) throw new Error("connector too old");
      needFull.current = false;
      // The connector went back to an older version (its file was restored, or it started blank), or holds other
      // content under the same version (edited by hand). Neither is a change the editor can simply take: the connect
      // rule decides, so the writer's words win when the connector still holds what the editor last sent.
      if (s.version < version.current || (s.version === version.current && hash.current && s.hash !== hash.current)) return connect(s, { wentBack: true });
      remoteEps.current = s.episodes;
      if (s.version === version.current) { mergeOthers(s.episodes, { by: s.by }); pullProgress(s); return; } // the read after a send: the list only
      pullContest(s);
      pullProgress(s);
      const had = synced.current; // the open episode as the editor last had it
      const P = projectOpen(s, openId);
      if (P.openMissing) return connect(s); // the open episode is gone there (a restore): the connect rule sends it back
      const reviewNew = !!P.aiReview && P.aiReview.at !== (latest.current.aiReview && latest.current.aiReview.at);
      const openMoved = P.text !== had.text || P.title !== had.title;
      mergeOthers(s.episodes, { by: s.by });
      adopt(P);
      // Say what actually changed: a review, or the storyboard alone, is not "changed the story"; a change to another
      // episode was said by mergeOthers.
      if (s.by !== "assistant") { if (openMoved) cb.current.notice("Story updated."); return; }
      if (openMoved) cb.current.notice("Your assistant changed this episode.");
      else if (reviewNew) cb.current.notice("Your co-writer posted a review.");
    }

    async function loop() {
      let wait = LOOP_MS;
      try {
        await step();
        if (!stop) setStatus("linked");
      } catch {
        if (!stop) setStatus("waiting");
        version.current = null; // reconnect when it's back (synced is kept to tell who changed what)
        wait = RETRY_MS;
      }
      if (!stop) timer = setTimeout(loop, wait);
    }

    setStatus("connecting");
    loop();
    return () => { stop = true; clearTimeout(timer); };
  }, [enabled, openId]);

  return status;
}
