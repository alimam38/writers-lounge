"use client";

import { useEffect, useRef, useState } from "react";

// The editor's side of the Storyline connector. When the writer switches it on, the editor and
// the connector (started by their AI assistant) keep one copy of the series in step. One loop
// does both directions, so they never cross:
// - the writer's changes (the episode, its title and the story bible) are sent once they pause
//   typing, with the version they were made on;
// - otherwise the editor asks for the assistant's changes about once a second. Besides the
//   episode these carry the assistant's review of the draft, which the editor shows as it came.
// If the assistant changed the story in between, the connector refuses the writer's send; the
// editor then shows the assistant's version and keeps the writer's text in Notes, so nothing is
// lost. If only the bible or the review moved (the text and title did not), nothing is replaced:
// the editor takes the news and sends the writer's words again on the new version. The connector
// only answers this computer (see mcp/storyline-mcp.mjs).
// The same loop carries the writer's episode plan and their draft request. The plan goes one way:
// the editor sends it when the writer chooses a new one, and a plan the co-writer revised with
// set_plan stands until then (the editor's outline is built from the writer's own idea, so it
// cannot take the co-writer's in). The draft request goes both ways: the editor sends it, or null
// to cancel it, and takes the connector's null when the co-writer's write_episode fulfils it.

export const LINK_KEY = "storyline-assistant-link";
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

async function getSeries(since) {
  const r = await fetch(LINK_URL + (since == null ? "" : `?since=${since}`), { headers: HEADERS, cache: "no-store" });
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
const SYNC_KEY = "storyline-link-sync";
function loadSync() {
  try {
    const v = JSON.parse(localStorage.getItem(SYNC_KEY) || "null");
    return v && typeof v === "object" && typeof v.planJ === "string" && typeof v.drJ === "string" ? v : null;
  } catch { return null; }
}
function saveSync(v) {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify({ planJ: v.planJ, drJ: v.drJ })); } catch {}
}

// Returns the link's status: off | connecting | linked | waiting (the connector isn't running).
// apply(s) takes the connector's whole story (episode, title, storyboard, bible, review).
// ingest(s) takes only what is not the episode: it is used where the writer's own words are the
// newest, so their text and title must not be touched.
// apply and ingest also carry draftRequest (the connector's, or null) when the editor should take it;
// it is left out (undefined) while the writer has a request or a cancel the connector hasn't had yet.
export function useAssistantLink({ enabled, paused, text, title, board, bible, aiReview, plan, draftRequest, apply, ingest, keepInNotes, notice }) {
  const [status, setStatus] = useState("off");
  const version = useRef(null);
  // { text, title, bible, planJ, drJ } as the connector last had it (bible as cleanBible keeps it; the plan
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
    const taken = (s, keepBible, keepRequest) => ({ ...s, plan: undefined, bible: keepBible ? undefined : s.bible, draftRequest: keepRequest ? undefined : s.draftRequest ?? null });

    const adopt = (s, keepRequest = unsentRequest()) => {
      const keepBible = unsentBible();
      const prev = synced.current || {};
      synced.current = { text: s.text, title: s.title, bible: cleanBible(s.bible), planJ: prev.planJ, drJ: keepRequest ? prev.drJ : asJson(s.draftRequest) };
      saveSync(synced.current);
      version.current = s.version;
      cb.current.apply(taken(s, keepBible, keepRequest));
    };

    async function connect() {
      const s = await getSeries();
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
        synced.current = { ...sent, bible: sendBible ? mine : theirs };
        settle();
        // The writer's words win here, but whatever else the connector holds is pulled in: the
        // co-writer's review (it may have posted while the link was off), the canon when the writer has none,
        // and the draft request when the writer has nothing newer of their own.
        const request = sendRequest ? {} : { draftRequest: s.draftRequest ?? null };
        cb.current.ingest(sendBible ? { aiReview: s.aiReview, ...request } : { bible: s.bible, aiReview: s.aiReview, ...request });
        cb.current.notice(fresh ? "Assistant linked. It now sees this episode." : "Assistant link is back.");
      } else {
        const differs = s.text !== local.text;
        if (differs && hasStory(local)) cb.current.keepInNotes(local.text, "before linking");
        adopt(s, sendRequest);
        settle();
        cb.current.notice(differs ? "Assistant linked. Its copy of the episode is shown; your earlier text is in Notes." : "Assistant linked.");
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
        if (code === 200) { version.current = data.version; synced.current = { ...sent, bible: mine, planJ: asJson(local.plan), drJ: asJson(local.draftRequest) }; saveSync(synced.current); return; }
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
          const prev = synced.current;
          synced.current = { text: data.text, title: data.title, bible: cleanBible(data.bible), planJ: prev.planJ, drJ: keepRequest ? prev.drJ : asJson(data.draftRequest) };
          saveSync(synced.current);
          version.current = data.version;
          cb.current.ingest(taken(data, keepBible, keepRequest));
          return;
        }
        // Their text goes to Notes only if there is some the connector never saw. (A bible edit sends
        // too, and its unchanged text is nothing to lose.)
        const kept = sent.text !== synced.current.text && data.text !== sent.text;
        if (kept) cb.current.keepInNotes(sent.text, "before the assistant's change");
        adopt(data);
        cb.current.notice(kept ? "Your assistant changed the story while you typed. Its version is shown; yours is in Notes." : "Your assistant changed the story.");
        return;
      }
      const s = await getSeries(version.current);
      if (!s) return;
      if (local.paused) return; // the editor is writing a draft itself; pick this up afterwards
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
