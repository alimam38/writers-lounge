// The assistant link with many episodes: the rules that decide what the editor takes from the connector and what it
// sends, with no browser API, so app/lib/series-doc.test.mjs tests every function directly. app/assistant-link.js runs
// them; the page applies what they decide to the episodes document (app/lib/series-doc.mjs).
//
// The editor syncs the OPEN episode the way the phase-1 link synced episode 1 (its text, title and plan after the
// writer pauses, the connect rule, the writer's words into Notes on a conflict). Every other episode is matched by its
// id against `base`: the fingerprint of each episode as the connector last had it, as far as this browser knows
// (kept in storyline-link-sync, so a reload remembers it). From that:
// - the connector changed an episode this browser did not: it is adopted (text and title);
// - this browser changed one the connector did not (another tab): it is sent;
// - both changed it: the connector's is adopted and this browser's text goes to Notes, so nothing is lost;
// - an episode the connector has and this browser never had is added here (placed after the one it follows there);
// - an episode the connector has that this browser had and removed (the series map) is removed there, but only when
//   the connector still holds what this browser last had of it; one changed there since comes back here instead;
// - an episode this browser has that the connector had and no longer has (restored away there) is kept here, with a
//   notice, and not sent again until the writer opens it;
// - an episode this browser has that the connector never had is sent (on the first link every episode is), except a
//   browser that starts empty: its one blank episode is dropped and the connector's episodes are taken (blankStart).
// The plan of an episode that is not open travels only when the episode is added here; otherwise it goes one way,
// from the open episode, as in phase 1.

import { fingerprint } from "./gate.mjs";
import { validateBrief } from "./contest.mjs";
import { PROGRESS_REFUSED } from "./packet.mjs";

export const DEFAULT_TITLE = "Untitled Episode";
const titleOf = (t) => (typeof t === "string" && t.trim() ? t : DEFAULT_TITLE);
const textOf = (t) => (typeof t === "string" ? t : "");
const hasText = (t) => typeof t === "string" && t.trim() !== "";

// One episode's fingerprint as the link compares it: its title (a blank one reads as the default, which is what the
// connector stores) and its text. FNV-1a, the same function the review stamp uses (lib/gate.mjs).
export const episodeFp = (e) => fingerprint(titleOf(e && e.title) + "\u0000" + textOf(e && e.text));

// The connector's series as the open episode's link sees it: title, text, plan and aiReview of the episode with the
// open id (not the connector's current episode), and openMissing when the connector has no such episode.
export function projectOpen(s, openId) {
  const eps = s && Array.isArray(s.episodes) ? s.episodes : null;
  if (!eps) return { ...s, openMissing: false }; // an older connector: its top-level fields are the one episode
  const e = eps.find((x) => x && x.id === openId);
  if (!e) return { ...s, title: DEFAULT_TITLE, text: "", plan: null, aiReview: null, openMissing: true };
  return { ...s, title: titleOf(e.title), text: textOf(e.text), plan: e.plan ?? null, aiReview: e.aiReview ?? null, openMissing: false };
}

// The connector made its own id for the one episode a blank or migrated series starts with (provisional). This browser
// claims it for its first episode, so the two copies of the phase-1 episode 1 (or a blank start) are one episode.
// Returns { [connectorId]: localId } or null.
export function rekeyFor(local, remote) {
  if (!Array.isArray(remote) || remote.length !== 1 || !remote[0] || remote[0].provisional !== true) return null;
  const first = Array.isArray(local) && local[0] ? local[0].id : null;
  if (!first || first === remote[0].id) return null;
  return { [remote[0].id]: first };
}
// The connector's episodes with a rekey applied (as the connector will hold them once the PUT lands).
export const applyRekey = (remote, rekey) => (rekey ? remote.map((e) => (rekey[e.id] ? { ...e, id: rekey[e.id], provisional: undefined } : e)) : remote);

// Where an episode new to this browser goes: after the nearest episode before it in the connector's order that this
// browser has (first when there is none), so adding it does not read as a reorder.
function placeNew(order, remoteIds, id) {
  const at = remoteIds.indexOf(id);
  for (let k = at - 1; k >= 0; k--) {
    const i = order.indexOf(remoteIds[k]);
    if (i >= 0) return i + 1;
  }
  return 0;
}

// local: this browser's episodes [{ id, title, text, plan? }] in order; remote: the connector's, in order; openId: the
// open episode (left to the open-episode rules, except for the order); base: { id: fingerprint } as the connector last
// had each episode (null on a first link: nothing is known); kept: ids kept here after the connector dropped them.
// Returns {
//   adopt: [{ id, title, text }]        episodes to overwrite here with the connector's text and title,
//   add: [{ id, title, text, plan, at }] episodes to add here, at index `at` of the order after the additions before it,
//   notes: [{ id, n, title, text }]      this browser's text of an episode both sides changed (to Notes),
//   keptLocal: [id]                       episodes the connector dropped, kept here (say so once),
//   push: [id]                            episodes (not the open one) to send,
//   remove: [id]                          episodes to remove on the connector,
//   order: [id] | null                    this browser's order, to send when the shared episodes are ordered differently,
//   base, kept                            the bookkeeping once these are applied and sent,
//   changed: boolean                      anything to apply here or send.
// }
export function mergeEpisodesFromConnector({ local, remote, openId, base, kept = [] }) {
  const L = Array.isArray(local) ? local.filter((e) => e && typeof e.id === "string") : [];
  const R = Array.isArray(remote) ? remote.filter((e) => e && typeof e.id === "string") : [];
  const first = base == null;
  const B = { ...(base || {}) };
  const K = new Set(Array.isArray(kept) ? kept : []);
  const lById = new Map(L.map((e) => [e.id, e]));
  const rById = new Map(R.map((e) => [e.id, e]));
  const adopt = [], add = [], notes = [], keptLocal = [], push = [], remove = [];

  // Episodes both have (the open one is the open-episode rules' own).
  L.forEach((le, i) => {
    const re = rById.get(le.id);
    if (!re || le.id === openId) return;
    const l = episodeFp(le), r = episodeFp(re), b = B[le.id];
    K.delete(le.id);
    if (l === r) { B[le.id] = r; return; }
    if (b === undefined) {
      // Never compared (a first link, or a rekeyed episode): the connector's words win unless it has none, and the
      // writer's differing text is kept in Notes.
      if (!hasText(re.text) && hasText(le.text)) { push.push(le.id); return; }
      adopt.push({ id: le.id, title: titleOf(re.title), text: textOf(re.text) });
      if (hasText(le.text) && le.text !== re.text) notes.push({ id: le.id, n: i + 1, title: titleOf(le.title), text: le.text });
      B[le.id] = r;
      return;
    }
    if (r === b) { push.push(le.id); return; } // only this browser changed it
    adopt.push({ id: le.id, title: titleOf(re.title), text: textOf(re.text) }); // the connector changed it
    if (l !== b && hasText(le.text) && le.text !== re.text) notes.push({ id: le.id, n: i + 1, title: titleOf(le.title), text: le.text });
    B[le.id] = r;
  });

  // Episodes only the connector has.
  const order = L.map((e) => e.id);
  const remoteIds = R.map((e) => e.id);
  for (const re of R) {
    if (lById.has(re.id)) continue;
    // Removed here. The baseline stays until the PUT carrying the remove lands (the caller forgets it then): a read or
    // a 409 that sees the removal first does not send it, and without the baseline the next turn would re-add it.
    if (B[re.id] !== undefined && episodeFp(re) === B[re.id]) { remove.push(re.id); continue; }
    const at = placeNew(order, remoteIds, re.id);
    order.splice(at, 0, re.id);
    add.push({ id: re.id, title: titleOf(re.title), text: textOf(re.text), plan: re.plan ?? null, at });
    B[re.id] = episodeFp(re);
  }

  // Episodes only this browser has.
  for (const le of L) {
    if (rById.has(le.id) || le.id === openId) continue;
    if (B[le.id] !== undefined) { keptLocal.push(le.id); delete B[le.id]; K.add(le.id); continue; } // dropped there
    if (K.has(le.id)) continue; // kept here earlier: sent again only when opened
    push.push(le.id); // never there (on a first link, every episode)
  }
  // A baseline for an episode neither side has any more (removed on both) says nothing; forget it.
  for (const id of Object.keys(B)) if (!lById.has(id) && !rById.has(id)) delete B[id];

  // The order: sent when the episodes both will have are ordered differently here (a reorder on the series map).
  const sentIds = new Set([...R.map((e) => e.id).filter((id) => !remove.includes(id)), ...push, ...(lById.has(openId) ? [openId] : [])]);
  const mine = order.filter((id) => sentIds.has(id));
  const theirs = [...remoteIds.filter((id) => sentIds.has(id) && !remove.includes(id)), ...mine.filter((id) => !rById.has(id))];
  const sendOrder = mine.length > 1 && mine.some((id, i) => id !== theirs[i]) ? order : null;

  return {
    adopt, add, notes, keptLocal, push, remove, order: sendOrder, base: B, kept: [...K], first,
    changed: !!(adopt.length || add.length || notes.length || keptLocal.length || push.length || remove.length || sendOrder),
  };
}

// ---------- the open episode ----------
// The title a new episode starts with is not the writer's words, so it is never copied to Notes.
export const isDefaultTitle = (t) => typeof t !== "string" || !t.trim() || t.trim() === DEFAULT_TITLE;
const story = (x) => !!(x && hasText(x.text));

// On connecting (or reconnecting after the connector's file went back or changed outside the studio). remote: the
// connector's series projected on the open episode (projectOpen); local: { text, title } in the editor; synced: the
// open episode's { text, title } as the connector last had it in this page (null when unknown); heldFp: its
// fingerprint as this browser last recorded it (storyline-link-sync, so it survives a reload; undefined when unknown);
// heldSeen: the fingerprint of the open episode as the episodes document stored it when that record was written.
// Returns { mode: "send", why } when the writer's words go across (the connector is new, has no words for this
// episode, or still holds what this browser last sent), else { mode: "adopt", notesText, notesTitle }: the
// connector's copy is shown and the writer's differing text and title (when they are their own words) go to Notes.
// The record is not trusted when the stored text lagged the send then and the text now is still exactly that stored
// text: the page went away after the send landed and before the text was stored, so the connector's copy is newer.
export function openOnConnect({ remote, local, synced, heldFp, heldSeen }) {
  const fresh = remote.version === 0 || remote.openMissing === true || (!story(remote) && story(local));
  if (fresh) return { mode: "send", why: "fresh" };
  if (synced && remote.text === synced.text && remote.title === synced.title) return { mode: "send", why: "resumed" };
  const lagged = heldSeen !== undefined && heldSeen !== heldFp && heldSeen === episodeFp(local);
  if (heldFp !== undefined && heldFp === episodeFp(remote) && !lagged) return { mode: "send", why: "resumed" };
  const lostText = remote.text !== local.text && story(local);
  const lostTitle = remote.title !== local.title && !isDefaultTitle(local.title);
  return { mode: "adopt", notesText: lostText ? local.text : "", notesTitle: lostTitle ? local.title : null };
}

// A send refused because the connector moved on (409). data: its series projected on the open episode; synced: the
// open episode as the connector last had it; sent: { text, title } just sent.
// Returns { mode: "reconnect" } when the open episode is gone there (a restore, another browser's remove): the connect
// rule sends it back, as a read that finds it gone does, instead of showing an empty episode and losing its title;
// { mode: "ingest" } when the open episode's text and title did not move there (the bump was another episode,
// the bible, the review), so the writer's words stay and go again on the new version; else { mode: "adopt", notesText,
// notesTitle }: the connector's open episode is shown and the writer's words it never saw go to Notes.
export function openOnRefusal({ data, synced, sent }) {
  if (data.openMissing === true) return { mode: "reconnect" };
  const unmoved = data.text === synced.text && data.title === synced.title;
  const alreadyHasIt = data.text === sent.text && data.title === sent.title;
  if (unmoved || alreadyHasIt) return { mode: "ingest" };
  const kept = sent.text !== synced.text && data.text !== sent.text;
  const keptTitle = sent.title !== synced.title && data.title !== sent.title && !isDefaultTitle(sent.title);
  return { mode: "adopt", notesText: kept ? sent.text : "", notesTitle: keptTitle ? sent.title : null };
}

// A browser that starts empty (storage cleared, a new computer) links for the first time to a connector that already
// has episodes. Its one episode is blank: no text at all (a space counts as text), no plan, the default title, and
// nothing typed in the editor (live: the open episode's { text, title, plan } there). Then the connector's episodes are
// taken and the blank one is dropped, so it is neither sent nor left last on both sides. Never on a later link (base
// is known), never when the connector holds that episode (the rekey claimed it) or holds none. currentId: the
// connector's current episode, opened afterwards (else its first).
// Returns null, or { drop, add: [{ id, title, text, plan, at }], open, base }: base records every added episode but
// the one opened, so the reload's connect rule shows that one (with the connector's storyboard and bible) and does not
// resend it.
export function blankStart({ local, remote, base, live, currentId }) {
  if (base != null || !Array.isArray(local) || local.length !== 1 || !Array.isArray(remote)) return null;
  const R = remote.filter((e) => e && typeof e.id === "string");
  const e = local[0];
  const isBlank = (x) => !!x && (x.text ?? "") === "" && x.plan == null && isDefaultTitle(x.title);
  if (!R.length || !isBlank(e) || !isBlank(live) || R.some((r) => r.id === e.id)) return null;
  const open = R.some((r) => r.id === currentId) ? currentId : R[0].id;
  const B = {};
  for (const r of R) if (r.id !== open) B[r.id] = episodeFp(r);
  return { drop: e.id, add: R.map((r, at) => ({ id: r.id, title: titleOf(r.title), text: textOf(r.text), plan: r.plan ?? null, at })), open, base: B };
}

// The bookkeeping after a PUT landed: each episode sent is what the connector has now.
export function baseAfterSend(base, sent) {
  const B = { ...(base || {}) };
  for (const e of sent) if (e && typeof e.id === "string") B[e.id] = episodeFp(e);
  return B;
}

// ---------- the contest brief (docs/decisions/0004-contest-brief-through-the-connector.md) ----------
// One record (storyline-contest), no merge: the browser is its author and the connector only keeps it. The link
// compares briefs as JSON text; "null" is no brief.

// The browser's brief as the link may send it, from the raw stored text: "null" for none, its JSON when validateBrief
// passes, undefined when it is damaged or fails the check. An undefined brief is neither sent (the connector would
// refuse the whole PUT, the writer's words with it) nor replaced by the connector's: it stays for the writer to fix.
// refused: a brief (JSON text) the connector already refused with 400 (a connector whose check is stricter than this
// browser's). That exact brief is treated the same way, so it is not sent again until the writer changes it.
export function sendableContest(raw, { refused } = {}) {
  if (raw == null) return "null";
  let v;
  try { v = JSON.parse(raw); } catch { return undefined; }
  if (v === null) return "null";
  if (!validateBrief(v).ok) return undefined;
  const text = JSON.stringify(v);
  return typeof refused === "string" && text === refused ? undefined : text;
}

// The connector's message when it refused the brief in a PUT (400 "The contest brief was not saved. ..."), else null.
export const contestRefusal = (status, body) =>
  status === 400 && body && typeof body.error === "string" && body.error.startsWith("The contest brief was not saved") ? body.error : null;

// The link's record of the connector's brief on connecting: dropped (undefined) only when the connector's file is not
// the one the record describes: it starts blank (version 0) or went back (an older version, or other content under the
// same version). A reconnect for any other reason (the open episode missing there, the link back after an error) keeps
// it, so a brief cleared here still sends null instead of being taken back.
export const contestHadOnConnect = (had, { version, wentBack }) => (version === 0 || wentBack ? undefined : had);

// The connector's brief as JSON text, or undefined when its body has no contest field (a connector older than the
// brief): the brief is then left alone both ways.
export const connectorContest = (body) => (body && typeof body === "object" && body.contest !== undefined ? JSON.stringify(body.contest ?? null) : undefined);

// What the link does with the brief: "send" (the browser's goes across; "null" clears the connector's), "take" (the
// connector's is written into this browser) or "none". mine and theirs as above; had is the connector's brief as this
// browser last sent or took it (JSON text, or the link's unsent marker), undefined with no record (a first link, a new
// browser profile, or a connector file that went back: contestHadOnConnect). The browser's copy wins whenever it changed since the record;
// with no record a brief here goes across and none here takes the connector's; a brief changed only on the connector
// (another browser) is taken: last writer wins.
export function contestAction({ mine, theirs, had }) {
  if (mine === undefined || theirs === undefined || mine === theirs) return "none";
  if (had === undefined) return mine === "null" ? "take" : "send";
  return mine !== had ? "send" : "take";
}

// ---------- publish progress (app/lib/brief-card.mjs publishProgress; decision record 0004) ----------
// The browser is the only author: publish status never crosses and the connector only stores the aggregate. There is
// no take. mine is this browser's aggregate as JSON text (undefined when the episodes document can't be read); theirs
// is the connector's (connectorProgress); had is this browser's record (progJ in storyline-link-sync, kept across
// reloads and reconnects): its own aggregate as it last sent it or found the connector already holding it, undefined
// with none (a new browser profile, or a connector file that went back: progressHadOnConnect); refused is one the
// connector refused with 400 (progNo).
// Publish status does not cross the link, so only the browser that publishes knows the count: a browser that has
// published nothing must not overwrite that browser's total.

// The connector's progress as JSON text ("null" for none), or undefined when its body has no publishProgress field (a
// connector older than progress over the link): the link then leaves progress alone and never sends it.
export const connectorProgress = (body) => (body && typeof body === "object" && body.publishProgress !== undefined ? JSON.stringify(body.publishProgress ?? null) : undefined);

// An aggregate (JSON text) with at least one published episode.
const publishedSome = (j) => {
  if (typeof j !== "string") return false;
  try { const v = JSON.parse(j); return !!v && typeof v === "object" && Number.isSafeInteger(v.publishedEpisodes) && v.publishedEpisodes > 0; } catch { return false; }
};

// Whether the next PUT carries this browser's progress. Never to an older connector, never an unreadable or refused
// one, never when the connector already holds it, never when it has not changed since the record (so a reload or a
// reconnect sends nothing, and another browser's different aggregate stands). Otherwise it goes only when this browser
// has published something, or its record shows it sent (or found) a count of its own above zero, so the author may
// lower or clear its own count. A browser with no record and nothing published never sends, whatever the connector
// holds: a fresh profile linking beside the browser that publishes leaves that browser's total alone.
export function progressToSend({ mine, theirs, had, refused }) {
  if (mine === undefined || theirs === undefined || mine === theirs || mine === had) return false;
  if (typeof refused === "string" && mine === refused) return false;
  return publishedSome(mine) || publishedSome(had);
}

// had after a read: this browser's aggregate when the connector holds exactly it, else as it was (an older connector
// with no progress field leaves the record alone too).
export const progressHad = ({ mine, theirs, had }) => (theirs !== undefined && mine !== undefined && mine === theirs ? mine : had);

// The record on connecting: dropped only when the connector's file is not the one it describes, by the same rule as
// the brief's (contestHadOnConnect): it starts blank (version 0) or went back. Then a browser that has published sends
// its count again; any other reconnect keeps the record, so an unchanged aggregate is not sent again.
export const progressHadOnConnect = (had, { version, wentBack }) => contestHadOnConnect(had, { version, wentBack });

// The connector's message when it refused the progress in a PUT (400 "The publish progress was not saved. ..."), else null.
export const progressRefusal = (status, body) =>
  status === 400 && body && typeof body.error === "string" && body.error.startsWith(PROGRESS_REFUSED) ? body.error : null;

// The link's address: the connector's, or for tests only, one given in storyline-link-url when it is a loopback
// http address ending in /series (anything else is ignored, so the key can't point the link off this computer).
export const LINK_URL = "http://127.0.0.1:4723/series";
export function linkUrlFrom(value) {
  return typeof value === "string" && /^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}\/series$/.test(value.trim()) ? value.trim() : LINK_URL;
}
