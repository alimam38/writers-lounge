"use client";

import { useEffect, useRef, useState } from "react";
import { KEYS, write } from "./store.js";
import { boardKey } from "./lib/store-core.mjs";

// The editor's side of the Storyline connector. When the writer switches it on, the editor and
// the connector (started by their AI assistant) keep one copy of the series in step. One loop
// does both directions, so they never cross:
// - the writer's changes (the episode, its title and the story bible) are sent once they pause
//   typing, with the version they were made on;
// - otherwise the editor asks for the assistant's changes about once a second. Besides the
//   episode these carry the assistant's review of the draft, which the editor shows as it came.
// If the assistant changed the story in between, the connector refuses the writer's send; the
// editor then shows the assistant's version and copies the writer's text and title into Notes.
// Only those two are copied: a storyboard the connector replaces is kept as the previous storyboard
// (storyline-storyboard-prev), and nothing else of the writer's is copied anywhere.
// If the connector's file went back to an older version, or changed without a new version (restored
// or edited by hand), the editor does not simply take it: it reconnects, and the connect rule below
// decides (the writer's words win when the connector still holds what the editor last sent).
// If only the bible or the review moved (the text and title did not), nothing is replaced:
// the editor takes the news and sends the writer's words again on the new version. The connector
// only answers this computer (see mcp/storyline-mcp.mjs).
// The same loop carries the writer's episode plan and their draft request. The plan goes one way:
// the editor sends it when the writer chooses a new one, and a plan the co-writer revised with
// set_plan stands until then (the editor's outline is built from the writer's own idea, so it
// cannot take the co-writer's in). The draft request goes both ways: the editor sends it, or null
// to cancel it, and takes the connector's null when the co-writer's write_episode fulfils it.

// The title a new episode starts with is not the writer's words, so it is never copied to Notes.
const isDefaultTitle = (t) => typeof t !== "string" || !t.trim() || t.trim() === "Untitled Episode";
export const LINK_KEY = KEYS.assistantLink;
export const LINK_URL = "http://127.0.0.1:4723/series";
const LOOP_MS = 1000;
const RETRY_MS = 3000;
const QUIET_MS = 700; // send after the writer has paused this long
const HEADERS = { "x-storyline": "1" };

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
  const r = await fetch(LINK_URL + q, { headers: HEADERS, cache: "no-store" });
  if (r.status === 204) { noteOk(); return null; }
  if (!r.ok) throw new Error(`link ${r.status}`);
  const data = await r.json();
  noteOk(data && data.version);
  return data;
}
async function putSeries(body) {
  const r = await fetch(LINK_URL, { method: "PUT", headers: { ...HEADERS, "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (r.ok) noteOk(data && data.version);
  return { status: r.status, data };
}

const hasStory = (x) => !!(x && x.text && x.text.trim());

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
// What the connector last had of the plan and the request is kept in this browser too, so after a reload
// the editor still knows a request it holds was already sent (and fulfilled, if the connector now says null)
// rather than sending it again.
// boardJ is the storyboard the connector last had (boardKey), so a board the writer changed since (a new chat) is
// known as unsent and kept when the connector's board comes in.
const SYNC_KEY = KEYS.linkSync;
function loadSync() {
  try {
    const v = JSON.parse(localStorage.getItem(SYNC_KEY) || "null");
    return v && typeof v === "object" && typeof v.planJ === "string" && typeof v.drJ === "string" ? v : null;
  } catch { return null; }
}
function saveSync(v) {
  write(SYNC_KEY, { planJ: v.planJ, drJ: v.drJ, ...(typeof v.boardJ === "string" ? { boardJ: v.boardJ } : {}) });
}

// Returns the link's status: off | connecting | linked | waiting (the connector isn't running).
// apply(s) takes the connector's whole story (episode, title, storyboard, bible, review).
// ingest(s) takes only what is not the episode: it is used where the writer's own words are the
// newest, so their text and title must not be touched.
// apply and ingest also carry draftRequest (the connector's, or null) when the editor should take it;
// it is left out (undefined) while the writer has a request or a cancel the connector hasn't had yet.
// They carry boardUnsent: true when the connector's board differs from a board the writer changed since the
// connector last had one, so the page keeps the writer's board as the previous storyboard before replacing it.
// keepInNotes(text, why, title) copies the writer's text (when there is some) and title (when given) into Notes.
export function useAssistantLink({ enabled, paused, text, title, board, bible, aiReview, plan, draftRequest, apply, ingest, keepInNotes, notice }) {
  const [status, setStatus] = useState("off");
  const version = useRef(null);
  const hash = useRef(null); // the connector's content hash for that version (null with an older connector)
  // { text, title, bible, planJ, drJ, boardJ } as the connector last had it (bible as cleanBible keeps it; the plan
  // and the draft request as JSON text, or UNSENT when the writer's value still has to go across)
  const synced = useRef(null);
  const lastEdit = useRef(0);
  const latest = useRef({});
  latest.current = { text, title, board, bible, aiReview, plan, draftRequest, paused };
  const cb = useRef({});
  cb.current = { apply, ingest, keepInNotes, notice };

  useEffect(() => { lastEdit.current = Date.now(); }, [text, title, bible, plan, draftRequest]);

  useEffect(() => {
    if (!enabled) { setStatus("off"); version.current = null; clearBeat(); return; }
    let stop = false;
    let timer;

    // The connector's bible reaches the page only if the writer has no bible edits it hasn't seen
    // yet. Otherwise it would overwrite them; they stay, and the next send carries them across.
    const unsentBible = () => !!synced.current && !sameBible(latest.current.bible, synced.current.bible);
    // Likewise the writer's draft request (or their cancel) that hasn't gone across wins over the connector's.
    const unsentRequest = () => !!synced.current && asJson(latest.current.draftRequest) !== synced.current.drJ;
    // The connector's story as the editor takes it: the bible and the draft request only when the writer has
    // nothing newer of their own. The plan is never taken in (see above), so it is left out.
    // The writer's board is unsent when it has answers, differs from the incoming one, and is not the board the
    // connector last had. With no record of that (a first link), any differing board of the writer's counts.
    const unsentBoard = (incoming) => {
      const mine = boardKey(latest.current.board);
      if (!mine || !boardKey(incoming) || mine === boardKey(incoming)) return false;
      const had = synced.current || loadSync();
      return !(had && typeof had.boardJ === "string") || had.boardJ !== mine;
    };
    const taken = (s, keepBible, keepRequest, boardUnsent = false) => ({ ...s, plan: undefined, bible: keepBible ? undefined : s.bible, draftRequest: keepRequest ? undefined : s.draftRequest ?? null, boardUnsent });

    const adopt = (s, keepRequest = unsentRequest()) => {
      const keepBible = unsentBible();
      const boardUnsent = unsentBoard(s.board);
      const prev = synced.current || {};
      synced.current = { text: s.text, title: s.title, bible: cleanBible(s.bible), planJ: prev.planJ, drJ: keepRequest ? prev.drJ : asJson(s.draftRequest), boardJ: boardKey(s.board) };
      saveSync(synced.current);
      version.current = s.version;
      hash.current = s.hash || null;
      cb.current.apply(taken(s, keepBible, keepRequest, boardUnsent));
    };

    // pre: the connector's story already fetched (the poll found it went back, or changed without a new version).
    async function connect(pre) {
      const s = pre || await getSeries();
      const local = latest.current;
      // The plan and the draft request. The writer's goes across (on the next turn, by step) if it moved since
      // the editor last had the connector's, or, on a first connect, if they have one at all; otherwise the
      // connector's stands: a plan the co-writer revised, or a request it fulfilled (null) while the link was off.
      const had = synced.current || loadSync(); // after a reload, what this browser recorded the connector had
      const goesAcross = (k, hadKey) => asJson(local[k]) !== asJson(s[k]) && (had ? had[hadKey] !== asJson(local[k]) : local[k] != null)
        && !(k === "draftRequest" && s.draftRequest == null && staleRequest(local.draftRequest)); // stale and the connector has none: dropped, not sent
      const sendPlan = goesAcross("plan", "planJ");
      const sendRequest = goesAcross("draftRequest", "drJ");
      const settle = () => {
        synced.current.planJ = sendPlan ? UNSENT : asJson(local.plan);
        synced.current.drJ = sendRequest ? UNSENT : asJson(s.draftRequest);
        saveSync(synced.current);
      };
      const fresh = s.version === 0 || (!hasStory(s) && hasStory(local));
      // Back after a break, and the assistant changed nothing meanwhile: the writer's words are newest.
      const resumed = synced.current && s.text === synced.current.text && s.title === synced.current.title;
      if (fresh || resumed) {
        const sent = { text: local.text, title: local.title };
        // The writer's canon goes across too, unless they have none and the connector has some:
        // an empty list must not wipe it, so it comes the other way instead.
        const mine = cleanBible(local.bible);
        const theirs = cleanBible(s.bible);
        const sendBible = mine.length > 0 || theirs.length === 0;
        const { status: code, data } = await putSeries({ base_version: s.version, ...sent, board: fresh ? local.board || undefined : undefined, bible: sendBible ? mine : undefined });
        if (code !== 200) throw new Error(`link ${code}`);
        version.current = data.version;
        hash.current = data.hash || null;
        synced.current = { ...sent, bible: sendBible ? mine : theirs, boardJ: boardKey(fresh && local.board ? local.board : s.board) };
        settle();
        // The writer's words win here, but whatever else the connector holds is pulled in: the
        // co-writer's review (it may have posted while the link was off), the canon when the writer has none,
        // and the draft request when the writer has nothing newer of their own.
        const request = sendRequest ? {} : { draftRequest: s.draftRequest ?? null };
        cb.current.ingest(sendBible ? { aiReview: s.aiReview, ...request } : { bible: s.bible, aiReview: s.aiReview, ...request });
        cb.current.notice(pre ? "The assistant's series file went back or was changed outside the studio. Your words were sent to it again."
          : fresh ? "Assistant linked. It now sees this episode." : "Assistant link is back.");
      } else {
        const lostText = s.text !== local.text && hasStory(local);
        const lostTitle = s.title !== local.title && !isDefaultTitle(local.title);
        if (lostText || lostTitle) cb.current.keepInNotes(lostText ? local.text : "", "before linking", lostTitle ? local.title : null);
        adopt(s, sendRequest);
        settle();
        const what = lostText ? "your earlier text is in Notes" : lostTitle ? "your earlier title is in Notes" : "";
        cb.current.notice((pre ? "The assistant's series file was changed outside the studio. Its copy is shown" : what ? "Assistant linked. Its copy of the episode is shown" : "Assistant linked")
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
      const dirty = !local.paused && (local.text !== synced.current.text || local.title !== synced.current.title || bibleChanged || planChanged || requestChanged);
      if (dirty) {
        if (Date.now() - lastEdit.current < QUIET_MS) return; // still typing: send on a later turn
        const sent = { text: local.text, title: local.title };
        const { status: code, data } = await putSeries({
          base_version: version.current, ...sent, bible: bibleChanged ? mine : undefined,
          plan: planChanged ? local.plan ?? null : undefined,
          draftRequest: requestChanged ? local.draftRequest ?? null : undefined, // null cancels the request
        });
        if (code === 200) { version.current = data.version; hash.current = data.hash || null; synced.current = { ...sent, bible: mine, planJ: asJson(local.plan), drJ: asJson(local.draftRequest), boardJ: synced.current.boardJ }; saveSync(synced.current); return; }
        if (code !== 409) throw new Error(`link ${code}`);
        // The text and title did not move on the connector (they are as we last synced them, or it
        // already holds exactly what is being sent), so the bump was its canon or the co-writer's
        // review. The writer's words are still the newest: take the news, keep their text, and send
        // again on this version next turn. No adopting, nothing into Notes, and no "the assistant
        // changed the story".
        const unmoved = data.text === synced.current.text && data.title === synced.current.title;
        const alreadyHasIt = data.text === sent.text && data.title === sent.title;
        if (unmoved || alreadyHasIt) {
          const keepBible = unsentBible();
          const keepRequest = unsentRequest();
          const boardUnsent = unsentBoard(data.board);
          const prev = synced.current;
          synced.current = { text: data.text, title: data.title, bible: cleanBible(data.bible), planJ: prev.planJ, drJ: keepRequest ? prev.drJ : asJson(data.draftRequest), boardJ: boardKey(data.board) };
          saveSync(synced.current);
          version.current = data.version;
          hash.current = data.hash || null;
          cb.current.ingest(taken(data, keepBible, keepRequest, boardUnsent));
          return;
        }
        // Their text and title go to Notes only if there is some the connector never saw. (A bible edit sends
        // too, and its unchanged text is nothing to lose.)
        const kept = sent.text !== synced.current.text && data.text !== sent.text;
        const keptTitle = sent.title !== synced.current.title && data.title !== sent.title && !isDefaultTitle(sent.title);
        if (kept || keptTitle) cb.current.keepInNotes(kept ? sent.text : "", "before the assistant's change", keptTitle ? sent.title : null);
        adopt(data);
        cb.current.notice(kept || keptTitle ? `Your assistant changed the story while you typed. Its version is shown; your ${kept ? "text" : "title"} is in Notes.` : "Your assistant changed the story.");
        return;
      }
      const s = await getSeries(version.current, hash.current);
      if (!s) return;
      if (local.paused) return; // the editor is writing a draft itself; pick this up afterwards
      // The connector went back to an older version (its file was restored, or it started blank), or holds other
      // content under the same version (edited by hand). Neither is a change the editor can simply take: the connect
      // rule decides, so the writer's words win when the connector still holds what the editor last sent.
      if (s.version <= version.current) return connect(s);
      const had = synced.current; // the story as the editor last had it
      const reviewNew = !!s.aiReview && s.aiReview.at !== (latest.current.aiReview && latest.current.aiReview.at);
      adopt(s);
      // Say what actually changed: a review, or the storyboard alone, is not "changed the story".
      const storyMoved = s.text !== had.text || s.title !== had.title;
      cb.current.notice(s.by !== "assistant" ? "Story updated."
        : storyMoved ? "Your assistant changed the story."
        : reviewNew ? "Your co-writer posted a review."
        : "Your co-writer updated this episode.");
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
  }, [enabled]);

  return status;
}
