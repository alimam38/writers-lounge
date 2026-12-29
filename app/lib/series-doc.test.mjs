// Checks the series document (app/lib/series-doc.mjs): migration from the older keys (a realistic browser, with planned
// episodes and review decisions), idempotency, order and numbers, the remove guard, the shape check on damaged input,
// and the summary; the assistant link's rules for many episodes (app/lib/link-merge.mjs); and two tabs saving the same
// document and Notes (app/lib/doc-merge.mjs). Run: npm run test:series
import { isDeepStrictEqual } from "node:util";
import {
  SERIES_SCHEMA, emptyDoc, migrateToSeriesDoc, getEpisode, episodeByNumber, numberOf, resolveEpisode, upsertEpisode, patchEpisode,
  addEpisode, removeEpisode, reorder, setStatus, setCurrent, summarize, validateDoc, effectiveStatus, legacyView, countWords,
  openFromAddress, beforeLeave, crossTabChange, publishedWordsOf,
} from "./series-doc.mjs";
import { KEYS, serialize, validate } from "./store-core.mjs";
import { episodeFp, projectOpen, rekeyFor, applyRekey, mergeEpisodesFromConnector, openOnConnect, openOnRefusal, baseAfterSend, blankStart, linkUrlFrom, LINK_URL, sendableContest, connectorContest, contestAction, contestRefusal, contestHadOnConnect, connectorProgress, progressToSend, progressHad, progressHadOnConnect, progressRefusal } from "./link-merge.mjs";
import { createBrief } from "./contest.mjs";
import { mergeEpisodePatch, conflictNote, appendNote, mergeNotes, copyBeforeWrite, pendingSave, takeTitle } from "./doc-merge.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);
const same = isDeepStrictEqual;
const raw = (key, value) => serialize(key, value).raw;
const words = (n) => Array.from({ length: n }, (_, i) => "w" + i).join(" ");
const NOW = "2026-12-02T10:00:00.000Z";
const LATER = "2026-12-02T11:00:00.000Z";
const ids = (prefix = "id-") => { let n = 0; return () => `${prefix}${++n}`; };
const opts = () => ({ now: NOW, newId: ids() });

// A browser as the studio left it before the document: raw stored strings, as app/store.js snapshot() returns them.
const plan = { idea: { title: "A Door Left Open", setup: "s", stakes: "t", cliff: "c" }, scenes: [{ n: 1, place: "The lighthouse", beats: ["Mara climbs"] }], range: "1,800–2,000 words", chosenAt: "2026-11-30T10:00:00.000Z" };
const decisions = { "tier2:c1": { status: "fixed", sig: "Mara|Maura|name" }, "tier3:h1": { status: "reviewed", sig: "line|why" }, "tier2:bad": { status: 3 } };
const sanction = { forHash: 123, forAt: "2026-11-30T09:00:00.000Z", hash: 456, len: 789 };
const legacy = {
  [KEYS.episode]: "Mara climbed the lighthouse stairs.\n\n\"Who's there?\" she called.",
  [KEYS.episodeTitle]: "The Letter",
  [KEYS.episodeStatus]: raw(KEYS.episodeStatus, { status: "published", publishedAt: 1764500000000 }),
  [KEYS.plan]: raw(KEYS.plan, plan),
  [KEYS.episodes]: raw(KEYS.episodes, [
    { id: "p-storm", n: 3, title: "The Storm", beat: "the lamp fails", arc: 1, status: "drafting" },
    { id: "p-tide", n: 2, title: "Low Tide", beat: "a body on the rocks", arc: 0, status: "planned" },
    { id: "p-tide", n: 4, title: "Repeat id", beat: "", arc: 9, status: "nonsense" },
    { title: "no id at all" },
  ]),
  [KEYS.aiReviewStatus]: raw(KEYS.aiReviewStatus, decisions),
  [KEYS.aiSanction]: raw(KEYS.aiSanction, sanction),
  [KEYS.notes]: "Remember the gull.",
};

try {
  // ---------- migration ----------
  const doc = migrateToSeriesDoc(legacy, opts());
  check(validateDoc(doc).length === 0 && doc.schema === SERIES_SCHEMA && doc.schema === 2, "the migrated document is sound and says schema 2", show(validateDoc(doc)));
  check(doc.episodes.length === 4, "episode 1 plus the three planned episodes with an id (the one with no id is dropped)", show(doc.episodes.map((e) => e.id)));
  const e1 = doc.episodes[0];
  check(e1.id === "id-1" && e1.text === legacy[KEYS.episode] && e1.title === "The Letter", "episode 1 takes the text and title, with a new id");
  check(same(e1.status, { status: "published", publishedAt: 1764500000000 }), "episode 1 keeps its published status and time", show(e1.status));
  check(same(e1.plan, plan), "the plan moves into episode 1", show(e1.plan));
  check(same(e1.aiReview.decisions, { "tier2:c1": decisions["tier2:c1"], "tier3:h1": decisions["tier3:h1"] }) && same(e1.aiReview.sanction, sanction), "review decisions (sound ones only) and the stamp move into episode 1", show(e1.aiReview));
  check(same(doc.episodes.slice(1).map((e) => e.id), ["p-tide", "p-storm", "id-2"]), "planned episodes keep their ids, sorted by n; a repeated id gets a new one", show(doc.episodes.map((e) => e.id)));
  check(doc.episodes[1].beat === "a body on the rocks" && doc.episodes[2].arc === 1 && doc.episodes[1].title === "Low Tide" && doc.episodes[1].text === "", "planned episodes keep beat, arc and title, with no text");
  check(doc.episodes[2].status.status === "drafting" && doc.episodes[3].status.status === "planned" && doc.episodes[3].arc === 0, "planned statuses carry over; an unknown one reads planned and a bad arc reads 0");
  check(doc.currentEpisodeId === "id-1" && doc.migratedAt === null && e1.createdAt === NOW && e1.updatedAt === NOW, "the first episode is current, migratedAt is left for the store, times are now");
  check(validate(KEYS.series, doc).length === 0, "the registry's check for storyline-series accepts the migrated document");

  const bare = migrateToSeriesDoc({ [KEYS.episodeStatus]: "review" }, opts());
  check(bare.episodes.length === 1 && bare.episodes[0].text === "" && bare.episodes[0].status.status === "review" && !("aiReview" in bare.episodes[0]), "a bare-word status reads as { status }, and no review state means no aiReview", show(bare.episodes[0]));
  const fresh = migrateToSeriesDoc({}, opts());
  check(validateDoc(fresh).length === 0 && fresh.episodes.length === 1 && fresh.episodes[0].plan === null, "a browser with nothing saved gets one empty episode");
  const badPlan = migrateToSeriesDoc({ [KEYS.episode]: "x", [KEYS.plan]: '{"idea":{},"scenes":[]}' }, opts());
  check(badPlan.episodes[0].plan === null && validateDoc(badPlan).length === 0, "a plan with the wrong shape is left out, so the document stays sound");
  const parsed = migrateToSeriesDoc({ [KEYS.episode]: "Typed", [KEYS.episodeStatus]: { status: "draft", publishedAt: null }, [KEYS.episodes]: [{ id: "q", n: 2, title: "Two" }] }, opts());
  check(parsed.episodes.length === 2 && parsed.episodes[1].id === "q" && parsed.episodes[0].text === "Typed", "values already read (a backup's keys) migrate the same way as raw stored text");

  // ---------- idempotency ----------
  const again = migrateToSeriesDoc({ ...legacy, [KEYS.series]: raw(KEYS.series, doc) }, { now: LATER, newId: ids("other-") });
  check(same(again, doc), "migrating a snapshot that already holds the document returns that document unchanged", show(again.episodes.map((e) => e.id)));
  const stamped = { ...doc, migratedAt: LATER };
  check(same(migrateToSeriesDoc({ [KEYS.series]: stamped }, opts()), stamped), "a stamped document (read as a value) comes back as it is, migratedAt kept");
  check(same(migrateToSeriesDoc({ ...legacy, [KEYS.series]: '{"schema":2,"episodes":[]}' }, opts()), doc), "a damaged document in the snapshot is not trusted: the older keys are migrated instead");
  const given = JSON.parse(JSON.stringify(doc));
  const out = migrateToSeriesDoc({ [KEYS.series]: given }, opts());
  out.episodes[0].text = "changed";
  out.episodes.push({ id: "extra" });
  out.currentEpisodeId = "extra";
  check(out !== given && given.episodes[0].text === legacy[KEYS.episode] && given.episodes.length === doc.episodes.length && given.currentEpisodeId === doc.currentEpisodeId,
    "the returned document is a copy: changing it leaves the document given (as a value) unchanged", show(given.episodes.map((e) => e.text.slice(0, 12))));

  // ---------- planned records with blank ids (review round 1) ----------
  const blankIds = migrateToSeriesDoc({ [KEYS.episode]: "Opening.", [KEYS.episodes]: raw(KEYS.episodes, [{ id: "", n: 2, title: "Empty id", beat: "b2", arc: 2 }, { id: "  ", n: 3, title: "Space id", beat: "b3", arc: 3 }, { id: 7, n: 4, title: "Number id" }, { n: 5, title: "No id" }]) }, opts());
  check(validateDoc(blankIds).length === 0 && blankIds.episodes.length === 4, "planned records with an empty, blank or number id migrate to a sound document (validateDoc finds no problems); one with no id is dropped", show(validateDoc(blankIds)));
  check(same(blankIds.episodes.slice(1).map((e) => [e.title, e.beat, e.arc]), [["Empty id", "b2", 2], ["Space id", "b3", 3], ["Number id", "", 0]]) && blankIds.episodes.slice(1).every((e) => /^id-\d+$/.test(e.id)),
    "each gets a new id and keeps its title, beat and arc", show(blankIds.episodes.map((e) => e.id)));
  const edited = patchEpisode(blankIds, blankIds.episodes[1].id, { text: "Typed." });
  check(edited.ok && validateDoc(edited.doc).length === 0, "the editor's change to one episode works on the migrated document");

  // ---------- order and numbers ----------
  check(numberOf(doc, "p-tide") === 2 && numberOf(doc, "p-storm") === 3 && numberOf(doc, "nope") === 0, "an episode's number is its position from 1");
  check(episodeByNumber(doc, 3).id === "p-storm" && episodeByNumber(doc, "2").id === "p-tide" && episodeByNumber(doc, 9) === null && episodeByNumber(doc, "2x") === null && episodeByNumber(doc, 0) === null, "episodeByNumber takes a number or digits, and nothing past the ends");
  const two = setCurrent(doc, "p-storm").doc;
  check(resolveEpisode(two, "2").id === "p-tide" && resolveEpisode(two, "abc").id === "p-storm" && resolveEpisode(two, null).id === "p-storm" && resolveEpisode({ ...doc, currentEpisodeId: null }, "99").id === "id-1",
    "the address picks by ?n=, a missing or invalid n falls back to the current episode, else the first");
  const moved = reorder(doc, ["id-1", "p-storm", "p-tide", "id-2"]);
  check(moved.ok && numberOf(moved.doc, "p-storm") === 2 && numberOf(moved.doc, "p-tide") === 3 && !("n" in moved.doc.episodes[1]), "reordering renumbers by position; no number is stored");
  check(!reorder(doc, ["id-1", "p-storm"]).ok && !reorder(doc, ["id-1", "id-1", "p-tide", "id-2"]).ok && !reorder(doc, ["id-1", "p-storm", "p-tide", "zzz"]).ok, "a new order must name every episode exactly once");
  const added = addEpisode(doc, { title: "Five", beat: "end", arc: 2 }, { now: LATER, newId: ids("new-") });
  check(added.ok && added.doc.episodes.length === 5 && numberOf(added.doc, added.episode.id) === 5 && added.doc.currentEpisodeId === added.episode.id && added.episode.beat === "end" && added.episode.arc === 2 && doc.episodes.length === 4,
    "addEpisode adds at the end, makes it current, and leaves the given document alone");
  const clash = addEpisode(doc, {}, { newId: (() => { const q = ["p-tide", "fresh"]; return () => q.shift(); })() });
  check(clash.episode.id === "fresh", "a new id that clashes with an existing one is drawn again");

  // ---------- the address (review round 1) ----------
  const addr2 = openFromAddress(doc, "2");
  const addr9 = openFromAddress(two, "9");
  const addrNone = openFromAddress(two, null);
  check(addr2.ep.id === "p-tide" && addr2.n === 2 && !addr2.missing, "?n=2 opens episode 2 and is not missing");
  check(addr9.ep.id === "p-storm" && addr9.n === 3 && addr9.missing && openFromAddress(two, "x").missing, "a number that names no episode opens the current one, says which, and is reported missing", show(addr9));
  check(addrNone.n === 3 && !addrNone.missing && !openFromAddress(two, "").missing, "no n (or an empty one) opens the current episode and is not missing");

  // ---------- leaving an episode with text not yet stored (review round 1) ----------
  let stored = null;
  const saveOk = (t) => { stored = t; return true; };
  const saveNo = () => false;
  check(same(beforeLeave({ current: "a", saved: "a", streaming: false }, saveNo), { ok: true, saved: false, reason: null }), "nothing pending: leaving is fine and nothing is saved");
  check(beforeLeave({ current: "ab", saved: "a", streaming: false }, saveOk).ok && stored === "ab", "pending text is saved first, then leaving is fine");
  check(same(beforeLeave({ current: "ab", saved: "a", streaming: false }, saveNo), { ok: false, saved: false, reason: "refused" }), "a refused save (or an episode no longer there) stops the move");
  stored = null;
  check(same(beforeLeave({ current: "ab", saved: "a", streaming: true }, saveOk), { ok: false, saved: false, reason: "streaming" }) && stored === null, "while a draft streams nothing is saved and the move stops");

  // ---------- another tab changed the document (review round 1) ----------
  const docRaw = raw(KEYS.series, doc);
  const tideText = patchEpisode(doc, "p-tide", { text: "Tide text from another tab." }).doc;
  const t1 = crossTabChange({ oldValue: docRaw, newValue: raw(KEYS.series, tideText), openId: "id-1", current: e1.text, saved: e1.text, streaming: false });
  check(t1.action === "update" && t1.text === "none" && t1.n === 1, "a change to another episode never touches the open one's text", show(t1.action + "/" + t1.text));
  const oneText = patchEpisode(doc, "id-1", { text: "Episode 1 from another tab." }).doc;
  const t2 = crossTabChange({ oldValue: docRaw, newValue: raw(KEYS.series, oneText), openId: "id-1", current: e1.text, saved: e1.text, streaming: false });
  const t2keep = crossTabChange({ oldValue: docRaw, newValue: raw(KEYS.series, oneText), openId: "id-1", current: "typing here", saved: e1.text, streaming: false });
  check(t2.action === "update" && t2.text === "adopt" && t2keep.text === "keep", "a change to the open episode is adopted only when nothing here is unsaved", show([t2.text, t2keep.text]));
  check(crossTabChange({ oldValue: docRaw, newValue: raw(KEYS.series, oneText), openId: "id-1", current: e1.text, saved: "Episode 1 from another tab.", streaming: false }).text === "none", "text equal to what this tab stored is not adopted again");
  const movedRaw = raw(KEYS.series, reorder(doc, ["id-1", "p-storm", "p-tide", "id-2"]).doc);
  check(crossTabChange({ oldValue: docRaw, newValue: movedRaw, openId: "p-tide", current: "", saved: "", streaming: false }).n === 3, "a reorder elsewhere gives the open episode's new number");
  const gone = crossTabChange({ oldValue: docRaw, newValue: raw(KEYS.series, removeEpisode(doc, "p-tide").doc), openId: "p-tide", current: "", saved: "", streaming: false });
  check(gone.action === "removed", "the open episode removed in another tab is reported as removed", show(gone.action));
  // A schema 1 backup restored in another tab: the migration gives episode 1 a new id and keeps the planned ids.
  const restored = migrateToSeriesDoc(legacy, { now: LATER, newId: ids("r-") });
  const rep = crossTabChange({ oldValue: docRaw, newValue: raw(KEYS.series, restored), openId: "id-1", current: e1.text, saved: e1.text, streaming: false });
  check(rep.action === "replaced" && rep.ep.id === "r-1" && rep.n === 1 && rep.adopt, "ids replaced by a schema 1 restore: the episode at the same number is offered, and taken when nothing here is unsaved", show(rep));
  const repKeep = crossTabChange({ oldValue: docRaw, newValue: raw(KEYS.series, restored), openId: "id-1", current: "unsaved words", saved: e1.text, streaming: false });
  check(repKeep.action === "replaced" && !repKeep.adopt, "with unsaved text here the replaced series is not adopted");
  const other = emptyDoc({ now: NOW, newId: ids("z-") });
  check(crossTabChange({ oldValue: docRaw, newValue: raw(KEYS.series, other), openId: "p-storm", current: "", saved: "", streaming: false }).action === "replaced"
    && crossTabChange({ oldValue: null, newValue: raw(KEYS.series, other), openId: "p-storm", current: "", saved: "", streaming: false }).action === "replaced", "a wholly different series (or one with no earlier copy) counts as replaced");
  check(crossTabChange({ oldValue: docRaw, newValue: "{broken", openId: "id-1" }).action === "ignore" && crossTabChange({ oldValue: docRaw, newValue: null, openId: "id-1" }).action === "ignore", "a value that is not a document is ignored");

  // ---------- changing one episode ----------
  const patched = patchEpisode(doc, "p-tide", { text: "Low tide came early.", title: "Low Tide (rewrite)" }, { now: LATER });
  check(patched.ok && getEpisode(patched.doc, "p-tide").text === "Low tide came early." && getEpisode(patched.doc, "p-tide").updatedAt === LATER && same(getEpisode(patched.doc, "id-1"), e1),
    "patchEpisode changes only that episode (and stamps updatedAt); every other episode is untouched");
  check(!patchEpisode(doc, "gone", { text: "x" }).ok && !patchEpisode(doc, "p-tide", { id: "hijack" }).ok, "patching an episode that is gone, or a field that can't be patched, is refused");
  const up = upsertEpisode(doc, { ...getEpisode(doc, "p-storm"), title: "Storm" });
  check(up.ok && up.doc.episodes[2].title === "Storm" && up.doc.episodes.length === 4 && upsertEpisode(doc, { ...e1, id: "brand-new" }).doc.episodes.length === 5, "upsertEpisode replaces in place by id, or appends an id the document lacks");
  const pub = setStatus(doc, "p-tide", "published", { now: LATER });
  check(pub.ok && getEpisode(pub.doc, "p-tide").status.status === "published" && getEpisode(pub.doc, "p-tide").status.publishedAt === Date.parse(LATER) && getEpisode(pub.doc, "id-1").status.publishedAt === 1764500000000,
    "setStatus publishes one episode, stamped now, and no other");
  check(setStatus(doc, "p-tide", { status: "draft", publishedAt: null }).ok && !setStatus(doc, "p-tide", "gone").ok, "setStatus takes { status, publishedAt } and refuses an unknown status");

  // ---------- the remove guard ----------
  check(!removeEpisode(doc, "id-1").ok && removeEpisode(doc, "id-1").error.includes("force"), "an episode with text is not removed without force", removeEpisode(doc, "id-1").error);
  const forced = removeEpisode(doc, "id-1", { force: true });
  check(forced.ok && forced.doc.episodes.length === 3 && forced.doc.currentEpisodeId === "p-tide" && forced.removed.id === "id-1", "with force it goes, and the next episode becomes current");
  const empty = removeEpisode(doc, "p-storm");
  check(empty.ok && numberOf(empty.doc, "id-2") === 3 && empty.doc.currentEpisodeId === "id-1", "an episode with no text is removed without force; the ones after it move up a number");
  check(!removeEpisode(fresh, fresh.episodes[0].id, { force: true }).ok && !removeEpisode(doc, "zzz").ok, "the last episode, and an id the series lacks, are never removed");

  // ---------- validate on damaged input ----------
  check(validateDoc(null).length === 1 && validateDoc([]).length === 1 && validateDoc("x").length === 1, "a document that is not an object is reported");
  check(validateDoc({ schema: 1, episodes: [] }).length === 2, "the wrong schema and an empty list are both reported", show(validateDoc({ schema: 1, episodes: [] })));
  const dup = { ...doc, episodes: [doc.episodes[0], doc.episodes[0]] };
  check(validateDoc(dup).some((p) => p.includes("repeats")), "a repeated id is reported");
  const broken = { ...doc, currentEpisodeId: "nobody", migratedAt: "not a time", episodes: [{ ...e1, id: "", text: 5, status: { status: "gone", publishedAt: "x" }, arc: 7, beat: 1, plan: { idea: {} }, createdAt: "no" }] };
  const bp = validateDoc(broken);
  check(["id", "text", "status.status", "publishedAt", "arc", "beat", "plan", "createdAt", "currentEpisodeId", "migratedAt"].every((w) => bp.some((p) => p.includes(w))), "every bad field of an episode and of the document is named", show(bp));
  check(validateDoc({ ...doc, episodes: [{ ...e1, aiReview: { decisions: { x: { status: 1 } } } }] }).some((p) => p.includes("aiReview")), "a review decision without a text status and sig is reported");

  // ---------- summarize ----------
  const s = summarize(patchEpisode(doc, "p-storm", { text: words(1200) }).doc);
  check(s.count === 4 && same(s.episodes.map((e) => e.words), [countWords(legacy[KEYS.episode]), 0, 1200, 0]), "summarize counts the episodes and the words of each", show(s.episodes));
  check(s.publishedWords === countWords(legacy[KEYS.episode]) && s.published === 1 && s.finished === 2 && s.totalWords === s.episodes.reduce((t, e) => t + e.words, 0) && s.written === 2,
    "published words count published episodes only; finished counts complete and published", show(s));
  check(effectiveStatus({ text: words(999), status: { status: "draft" } }) === "drafting" && effectiveStatus({ text: words(1000), status: { status: "draft" } }) === "complete" && effectiveStatus({ text: "", status: { status: "complete" } }) === "complete" && effectiveStatus({ text: "", status: { status: "draft" } }) === "planned" && effectiveStatus({ text: "", status: { status: "published" } }) === "published",
    "the map's status: published wins, then the words, then the status set on an episode with no text");

  // ---------- the older keys as a copy ----------
  const lv = legacyView(doc);
  check(lv[KEYS.episode] === legacy[KEYS.episode] && lv[KEYS.episodeTitle] === "The Letter" && same(lv[KEYS.plan], plan) && same(lv[KEYS.aiSanction], sanction), "legacyView gives episode 1 in the older keys' shape");
  check(same(lv[KEYS.episodes].map((p) => [p.id, p.n]), [["p-tide", 2], ["p-storm", 3], ["id-2", 4]]) && ["storyline-episode-1", "storyline-episodes"].every((k) => validate(k, lv[k]).length === 0), "later episodes appear as planned episodes numbered from 2, in shapes the older checks accept");
  check(same(migrateToSeriesDoc(lv, opts()).episodes.map((e) => e.id).slice(1), ["p-tide", "p-storm", "id-2"]), "the copy migrates back to the same order and ids");
  check(same(Object.keys(legacyView(emptyDoc(opts()))), []), "an empty first episode leaves the copy empty (no blank text, title or plain draft status)", show(legacyView(emptyDoc(opts()))));
  check(validateDoc(emptyDoc(opts())).length === 0 && emptyDoc(opts()).episodes.length === 1, "emptyDoc is a sound document with one episode");
  // ---------- the assistant link with many episodes (lib/link-merge.mjs) ----------
  {
    const E = (id, text, title = "T " + id, extra = {}) => ({ id, title, text, ...extra });
    const fp = episodeFp;
    const local = [E("a", "Alpha."), E("b", "Beta."), E("c", "Gamma.")];
    const synced = { a: fp(local[0]), b: fp(local[1]), c: fp(local[2]) };

    // A co-writer change to another episode is adopted; the open one is left to its own rules; nothing goes to Notes.
    const m1 = mergeEpisodesFromConnector({ local, remote: [E("a", "Alpha."), E("b", "Beta, rewritten by the co-writer."), E("c", "Gamma.")], openId: "c", base: synced });
    check(same(m1.adopt, [{ id: "b", title: "T b", text: "Beta, rewritten by the co-writer." }]) && m1.notes.length === 0 && m1.push.length === 0 && m1.add.length === 0 && m1.order === null && m1.base.b === fp(E("b", "Beta, rewritten by the co-writer.")) && m1.changed,
      "a remote change to an episode that is not open is adopted (text and title), with nothing to Notes and nothing to send", show(m1));
    const m1open = mergeEpisodesFromConnector({ local, remote: [E("a", "Alpha."), E("b", "Beta."), E("c", "Gamma, changed there.")], openId: "c", base: synced });
    check(m1open.adopt.length === 0 && !m1open.changed, "a remote change to the open episode is not the merge's: the open-episode rules decide it");

    // Both sides changed a closed episode: the connector's is adopted, this browser's text goes to Notes.
    const both = mergeEpisodesFromConnector({ local: [E("a", "Alpha."), E("b", "Beta, edited in another tab."), E("c", "Gamma.")], remote: [E("a", "Alpha."), E("b", "Beta, by the co-writer."), E("c", "Gamma.")], openId: "a", base: synced });
    check(same(both.adopt.map((x) => x.text), ["Beta, by the co-writer."]) && same(both.notes, [{ id: "b", n: 2, title: "T b", text: "Beta, edited in another tab." }]),
      "when both sides changed an episode that is not open, the connector's is adopted and this browser's text goes to Notes (with its number)", show(both));
    // Only this browser changed it (another tab): it is sent.
    const mine = mergeEpisodesFromConnector({ local: [E("a", "Alpha."), E("b", "Beta, edited here."), E("c", "Gamma.")], remote: local, openId: "a", base: synced });
    check(same(mine.push, ["b"]) && mine.adopt.length === 0 && mine.notes.length === 0, "an episode only this browser changed is sent", show(mine));

    // An unknown remote id is added, after the episode it follows there.
    const added = mergeEpisodesFromConnector({ local, remote: [E("a", "Alpha."), E("n", "New from the co-writer.", "Fresh", { plan: { idea: { title: "P" } } }), E("b", "Beta."), E("c", "Gamma.")], openId: "a", base: synced });
    check(same(added.add, [{ id: "n", title: "Fresh", text: "New from the co-writer.", plan: { idea: { title: "P" } }, at: 1 }]) && added.order === null && added.base.n === fp(E("n", "New from the co-writer.", "Fresh")),
      "an episode only the connector has is added here, in its place (after the one it follows), with its plan, and that is not a reorder", show(added));

    // An episode the connector dropped (a restore there) is kept here, said once, and not sent again until opened.
    const dropped = mergeEpisodesFromConnector({ local, remote: [E("a", "Alpha."), E("c", "Gamma.")], openId: "a", base: synced });
    const after = mergeEpisodesFromConnector({ local, remote: [E("a", "Alpha."), E("c", "Gamma.")], openId: "a", base: dropped.base, kept: dropped.kept });
    const opened = mergeEpisodesFromConnector({ local, remote: [E("a", "Alpha."), E("c", "Gamma.")], openId: "b", base: dropped.base, kept: dropped.kept });
    check(same(dropped.keptLocal, ["b"]) && dropped.push.length === 0 && !("b" in dropped.base) && same(dropped.kept, ["b"]) && after.keptLocal.length === 0 && !after.changed && opened.push.length === 0,
      "an episode removed on the connector is kept locally with a notice once; it is not sent again (the open-episode rules send it when the writer opens it)", show({ dropped, after: after.changed }));

    // Removed here (series map): removed there, unless the connector changed it since, in which case it comes back.
    const gone = mergeEpisodesFromConnector({ local: [local[0], local[2]], remote: local, openId: "a", base: synced });
    const back = mergeEpisodesFromConnector({ local: [local[0], local[2]], remote: [E("a", "Alpha."), E("b", "Beta, written after you removed it."), E("c", "Gamma.")], openId: "a", base: synced });
    check(same(gone.remove, ["b"]) && gone.add.length === 0 && back.remove.length === 0 && same(back.add.map((x) => [x.id, x.at]), [["b", 1]]),
      "an episode removed here is removed on the connector when it still holds what this browser last had; one changed there since comes back here", show({ gone, back: back.add }));
    // Review fix: a removal first seen by a read (or a 409), whose remove is not sent there, keeps its baseline, so the
    // next turn still sends it instead of reading the episode as new and bringing it back. The caller forgets the
    // baseline once the PUT carrying the remove lands. An id neither side has any more is forgotten.
    const again = mergeEpisodesFromConnector({ local: [local[0], local[2]], remote: local, openId: "a", base: gone.base });
    const bothGone = mergeEpisodesFromConnector({ local: [local[0], local[2]], remote: [local[0], local[2]], openId: "a", base: gone.base });
    check(gone.base.b === synced.b && same(again.remove, ["b"]) && again.add.length === 0 && !("b" in bothGone.base) && !bothGone.changed,
      "a removal not yet sent keeps its baseline, so the next turn sends it again rather than re-adding the episode; once neither side has it, it is forgotten", show({ base: gone.base, again: again.remove, bothGone: bothGone.base }));

    // First link (no record): every episode this browser has and the connector lacks is sent; a shared id where the
    // connector has no words is sent; one with differing words takes the connector's and keeps this browser's in Notes.
    const firstLink = mergeEpisodesFromConnector({ local: [E("a", "Mine."), E("b", "Beta."), E("c", "Mine too.")], remote: [E("a", ""), E("c", "Theirs.")], openId: "x", base: null });
    check(firstLink.first && same(firstLink.push, ["a", "b"]) && same(firstLink.adopt.map((x) => x.id), ["c"]) && same(firstLink.notes.map((x) => x.text), ["Mine too."]) && same(firstLink.order, ["a", "b", "c"]),
      "on a first link: an episode the connector lacks is sent, one where it has no words is sent, one with other words takes the connector's and keeps this browser's text in Notes; the order puts the new one in its place", show(firstLink));

    // A reorder here is sent as the order; titles that are blank here and the default there are the same.
    const re = mergeEpisodesFromConnector({ local: [local[1], local[0], local[2]], remote: local, openId: "a", base: synced });
    const blank = mergeEpisodesFromConnector({ local: [E("a", "x", "")], remote: [E("a", "x", "Untitled Episode")], openId: "z", base: { a: fp(E("a", "x", "")) } });
    check(same(re.order, ["b", "a", "c"]) && re.push.length === 0 && !blank.changed && fp(E("a", "x", "")) === fp(E("a", "x", "Untitled Episode")),
      "a reorder here is sent as this browser's order; a blank title here and the default title there compare equal", show(re.order));

    // The open episode: projectOpen reads it by id, not the connector's current episode.
    const series = { version: 5, currentEpisodeId: "a", title: "T a", text: "Alpha.", episodes: [E("a", "Alpha."), E("b", "Beta.", "", { plan: { p: 1 }, aiReview: { at: 1 } })] };
    const pb = projectOpen(series, "b");
    const pm = projectOpen(series, "zz");
    check(pb.text === "Beta." && pb.title === "Untitled Episode" && same(pb.plan, { p: 1 }) && same(pb.aiReview, { at: 1 }) && !pb.openMissing && pm.openMissing && pm.text === "" && projectOpen({ version: 1, text: "old" }, "a").text === "old",
      "projectOpen gives the open episode's title, text, plan and review by id (missing: empty and openMissing); an older connector's top-level fields stand", show({ pb, pm }));

    // The open episode's conflict goes to Notes; a bump that did not move it keeps the writer's words.
    const sentNow = { text: "Writer typed this.", title: "Mine" };
    const syncedOpen = { text: "Before.", title: "Old" };
    const conflict = openOnRefusal({ data: { text: "Co-writer replaced it.", title: "Old" }, synced: syncedOpen, sent: sentNow });
    const quiet = openOnRefusal({ data: { text: "Before.", title: "Old" }, synced: syncedOpen, sent: sentNow });
    check(conflict.mode === "adopt" && conflict.notesText === "Writer typed this." && conflict.notesTitle === "Mine" && quiet.mode === "ingest",
      "a refused send whose open episode moved on the connector adopts it and puts the writer's text and title in Notes; one whose open episode did not move keeps the writer's words", show({ conflict, quiet }));
    const cFresh = openOnConnect({ remote: { version: 4, text: "", title: "Untitled Episode", openMissing: true }, local: { text: "", title: "Untitled Episode" }, synced: null });
    const cResumed = openOnConnect({ remote: { version: 4, text: "Before.", title: "Old" }, local: sentNow, synced: syncedOpen });
    const cAdopt = openOnConnect({ remote: { version: 4, text: "Theirs.", title: "Untitled Episode" }, local: sentNow, synced: null });
    const cHeld = openOnConnect({ remote: { version: 4, text: "Theirs.", title: "Untitled Episode" }, local: sentNow, synced: null, heldFp: episodeFp({ title: "Untitled Episode", text: "Theirs." }) });
    check(cHeld.mode === "send" && cFresh.mode === "send" && cResumed.mode === "send" && cAdopt.mode === "adopt" && cAdopt.notesText === "Writer typed this." && cAdopt.notesTitle === "Mine",
      "on connect: an episode the connector lacks, or one it still holds as last sent (in this page, or as recorded before a reload), is sent; otherwise the connector's is shown and the writer's text and title go to Notes", show({ cFresh, cResumed, cAdopt }));

    // Review fix: the open episode removed on the connector while the writer typed (a restore there, another browser's
    // remove) must not blank the editor on the 409: the connect rule sends it back, as a read that finds it gone does.
    const goneOpen = openOnRefusal({ data: projectOpen({ version: 9, episodes: [E("z", "Other.")] }, "a"), synced: syncedOpen, sent: sentNow });
    check(goneOpen.mode === "reconnect", "a refused send whose open episode is gone on the connector reconnects (the writer's words are sent back), never adopts an empty episode", show(goneOpen));

    // Review fix: a crash after a send landed but before this browser stored the text. The record says the connector
    // holds what was sent (heldFp) and that the stored episode was behind it then (heldSeen); the reload's text is that
    // older stored text, so it must not be sent over the newer copy: the connector's is shown, the older text to Notes.
    const older = { text: "Writer typed.", title: "Mine" };
    const newer = { version: 6, text: "Writer typed. Then more.", title: "Mine" };
    const crash = openOnConnect({ remote: newer, local: older, synced: null, heldFp: episodeFp(newer), heldSeen: episodeFp(older) });
    const caughtUp = openOnConnect({ remote: newer, local: { text: "Writer typed. Then more, offline.", title: "Mine" }, synced: null, heldFp: episodeFp(newer), heldSeen: episodeFp(older) });
    const savedThen = openOnConnect({ remote: newer, local: older, synced: null, heldFp: episodeFp(newer), heldSeen: episodeFp(newer) });
    const noSeen = openOnConnect({ remote: newer, local: older, synced: null, heldFp: episodeFp(newer) });
    check(crash.mode === "adopt" && crash.notesText === "Writer typed." && caughtUp.mode === "send" && savedThen.mode === "send" && noSeen.mode === "send",
      "after a reload, a stored text still exactly what it was when it lagged a send is not sent over the connector's newer copy (shown, older text to Notes); a text changed since, or one stored in step with the send, resumes", show({ crash, caughtUp, savedThen, noSeen }));
    check(episodeFp({ title: "One", text: "x" }) !== episodeFp({ title: "Two", text: "x" }) && episodeFp({ title: "One", text: "x", plan: { a: 1 } }) === episodeFp({ title: "One", text: "x" }),
      "an episode's link fingerprint changes with its title alone; the plan is not in it (the plan travels one way, from the open episode)");

    // The known defect (fixed in review): a browser that starts empty links to a connector that already has episodes.
    // Its one blank episode (no text, no plan, the default title, nothing typed in the editor) is dropped and the
    // connector's episodes are taken, in its order, opening its current episode; nothing is sent, nothing goes last.
    const blankLocal = [E("fresh", "", "Untitled Episode", { plan: null })];
    const theirs = [E("c1", "One by the co-writer."), E("c2", "Two.", "Second", { plan: { idea: { title: "P" } } })];
    const live0 = { text: "", title: "Untitled Episode", plan: null };
    const take = blankStart({ local: blankLocal, remote: theirs, base: null, live: live0, currentId: "c2" });
    check(!!take && take.drop === "fresh" && same(take.add.map((x) => [x.id, x.at, x.text]), [["c1", 0, "One by the co-writer."], ["c2", 1, "Two."]]) && same(take.add[1].plan, { idea: { title: "P" } })
      && take.open === "c2" && same(take.base, { c1: fp(theirs[0]) }) && blankStart({ local: blankLocal, remote: theirs, base: null, live: live0, currentId: "gone" }).open === "c1",
      "a browser that starts empty takes the connector's episodes on its first link and drops its blank one: added in the connector's order, its current episode opened (else the first), its baseline recorded for every episode but the one opened", show(take));
    // Never when the local episode has any text, a plan or a title of its own, nor when anything is typed in the editor,
    // nor after a first link, nor when the connector holds that episode (the rekey claimed it) or holds none.
    const keep = [
      blankStart({ local: [E("fresh", "A line.", "Untitled Episode")], remote: theirs, base: null, live: { ...live0, text: "A line." }, currentId: "c1" }),
      blankStart({ local: [E("fresh", " ", "Untitled Episode")], remote: theirs, base: null, live: { ...live0, text: " " }, currentId: "c1" }),
      blankStart({ local: [E("fresh", "", "Untitled Episode", { plan: { idea: { title: "Mine" } } })], remote: theirs, base: null, live: live0, currentId: "c1" }),
      blankStart({ local: [E("fresh", "", "My Pilot")], remote: theirs, base: null, live: { ...live0, title: "My Pilot" }, currentId: "c1" }),
      blankStart({ local: blankLocal, remote: theirs, base: null, live: { ...live0, text: "typing" }, currentId: "c1" }),
      blankStart({ local: blankLocal, remote: theirs, base: {}, live: live0, currentId: "c1" }),
      blankStart({ local: blankLocal, remote: [E("fresh", "Claimed.")], base: null, live: live0, currentId: "fresh" }),
      blankStart({ local: blankLocal, remote: [], base: null, live: live0, currentId: null }),
      blankStart({ local: [...blankLocal, E("b", "")], remote: theirs, base: null, live: live0, currentId: "c1" }),
    ];
    const withText = mergeEpisodesFromConnector({ local: [E("mine", "My words.")], remote: theirs, openId: "mine", base: null });
    check(keep.every((x) => x === null) && withText.add.length === 2 && withText.push.length === 0,
      "a local episode with any text (even a space), a plan, its own title or words in the editor is never dropped: the first link keeps it and adds the connector's episodes (it is sent by the open-episode rules)", show({ keep, withText: withText.add.map((x) => x.id) }));

    // rekey, baseAfterSend and the test-only link address.
    check(same(rekeyFor([E("a", "x")], [E("ep-1", "", "Untitled Episode", { provisional: true })]), { "ep-1": "a" }) && rekeyFor([E("a", "x")], [E("ep-1", "", "U")]) === null
      && rekeyFor([E("a", "x")], [E("ep-1", "", "U", { provisional: true }), E("b", "")]) === null && applyRekey([E("ep-1", "y", "U", { provisional: true })], { "ep-1": "a" })[0].id === "a"
      && baseAfterSend({ a: 1 }, [E("b", "x")]).b === fp(E("b", "x")) && baseAfterSend({ a: 1 }, []).a === 1,
    "rekeyFor claims the connector's one provisional episode for this browser's first; baseAfterSend records what was sent", show(rekeyFor([E("a", "x")], [E("ep-1", "", "U", { provisional: true })])));
    check(linkUrlFrom("http://127.0.0.1:4753/series") === "http://127.0.0.1:4753/series" && linkUrlFrom("http://localhost:4753/series") === "http://localhost:4753/series"
      && [null, "", "http://evil.example:4753/series", "http://127.0.0.1:4753/other", "https://127.0.0.1:4753/series", "http://127.0.0.1:4753/series?x"].every((v) => linkUrlFrom(v) === LINK_URL) && LINK_URL === "http://127.0.0.1:4723/series",
    "the test-only link address (storyline-link-url) is used only when it is a loopback http address ending in /series; anything else gives the connector's");
  }
  // ---------- the contest brief over the link (decision 0004): one record, the browser's copy wins ----------
  {
    const brief = createBrief({ name: "The Billionaire Next Door", genre: "Drama", prizes: ["1st $2,000"], dates: { joinBy: "2026-12-29", wordsBy: "2027-01-29" } });
    const B = JSON.stringify(brief);
    const B2 = JSON.stringify({ ...brief, genre: "Romance" });
    check(sendableContest(null) === "null" && sendableContest("null") === "null" && sendableContest(B) === B,
      "sendableContest: no brief is null; a brief that passes validateBrief is sent as stored (prizes and all: the browser is the author)");
    check(sendableContest("{broken") === undefined && sendableContest(JSON.stringify({ ...brief, name: "" })) === undefined && sendableContest("[1]") === undefined && sendableContest("7") === undefined,
      "sendableContest: a damaged brief, or one that fails validateBrief, is never sent (the connector would refuse the whole PUT)");
    check(connectorContest({ version: 3 }) === undefined && connectorContest(null) === undefined && connectorContest({ contest: null }) === "null" && connectorContest({ contest: brief }) === B,
      "connectorContest: no contest field (an older connector) is undefined; null is none; a brief is its JSON");
    const act = (mine, theirs, had) => contestAction({ mine, theirs, had });
    check(act(B, "null", undefined) === "send" && act(B, B2, undefined) === "send", "first link: a brief here goes across, over the connector's none or its different brief (the browser's copy wins)");
    check(act("null", B, undefined) === "take", "first link (a new browser profile): no brief here takes the connector's");
    check(act("null", B, B) === "send", "a brief cleared here since the last sync sends null (it is not taken back)");
    check(act(B2, B, B) === "send" && act(B2, "null", B) === "send" && act(B2, B, " unsent") === "send", "a brief changed here since the last sync goes across, whatever the connector holds");
    check(act(B, B2, B) === "take" && act(B, "null", B) === "take", "a brief changed only on the connector (another browser saved or cleared it) is taken: last writer wins");
    check(act(B, B, undefined) === "none" && act("null", "null", "null") === "none" && act(B, B, B2) === "none", "the same brief on both sides: nothing to do");
    check(act(undefined, B2, B) === "none" && act(undefined, "null", undefined) === "none", "a brief here that fails the check is neither sent nor replaced");
    check(act(B, undefined, undefined) === "none" && act("null", undefined, B) === "none", "a connector with no contest field is left alone both ways");
    // Review fix M1: a reconnect because the open episode is missing on the connector keeps the record, so a clear wins.
    const keptHad = contestHadOnConnect(B, { version: 7, wentBack: false });
    check(keptHad === B && act("null", B, keptHad) === "send",
      "a reconnect for the open episode missing there keeps the brief's record: a brief cleared here sends null, it is not taken back", show(keptHad));
    check(contestHadOnConnect(B, { version: 7, wentBack: true }) === undefined && contestHadOnConnect(B, { version: 0, wentBack: false }) === undefined
      && act("null", B, contestHadOnConnect(B, { version: 0, wentBack: false })) === "take",
      "the record is dropped only when the connector's file went back or starts blank (then no brief here takes the connector's)");
    // Review fix M2: a brief the connector refused (a stricter check) is not sent again until it changes.
    check(sendableContest(B2, { refused: B2 }) === undefined && sendableContest(B, { refused: B2 }) === B && sendableContest(null, { refused: B2 }) === "null" && sendableContest("null", { refused: "null" }) === "null",
      "sendableContest: the exact brief the connector refused is not sendable; a changed brief, or no brief, is", show(sendableContest(B2, { refused: B2 })));
    check(act(sendableContest(B2, { refused: B2 }), B, B) === "none", "a refused brief is neither sent nor replaced by the connector's");
    check(contestRefusal(400, { error: "The contest brief was not saved. The contest needs a name." }) === "The contest brief was not saved. The contest needs a name."
      && contestRefusal(400, { error: "Something else." }) === null && contestRefusal(409, { error: "The contest brief was not saved." }) === null && contestRefusal(400, null) === null,
      "contestRefusal: only a 400 whose error starts with the connector's brief refusal");
  }

  // ---------- published words as of Publish (owner decision E2) ----------
  {
    const pubEp = (text, status) => ({ id: "p", title: "", text, status, plan: null, beat: "", arc: 0, createdAt: NOW, updatedAt: NOW });
    check(publishedWordsOf(pubEp(words(200), { status: "published", publishedAt: 1, publishedWords: 1650 })) === 1650
      && publishedWordsOf(pubEp(words(200), { status: "published", publishedAt: 1 })) === 200
      && publishedWordsOf(pubEp(words(200), { status: "published", publishedAt: 1, publishedWords: 0 })) === 0
      && publishedWordsOf(pubEp(words(200), { status: "published", publishedAt: 1, publishedWords: -3 })) === 200
      && publishedWordsOf(pubEp(words(200), { status: "published", publishedAt: 1, publishedWords: "1650" })) === 200
      && publishedWordsOf(pubEp(words(200), { status: "draft", publishedAt: null, publishedWords: 1650 })) === 0
      && publishedWordsOf(null) === 0 && publishedWordsOf({ text: "a b" }) === 0,
      "publishedWordsOf: the words stamped at Publish; an older episode without the stamp (or with a broken one) counts its words now; an episode that is not published counts 0");
    let d = { schema: 2, episodes: [pubEp(words(1650), { status: "draft", publishedAt: null }), { ...pubEp(words(300), { status: "published", publishedAt: 5 }), id: "old" }], currentEpisodeId: "p", migratedAt: null };
    const pub = setStatus(d, "p", "published", { now: NOW });
    const stamped = getEpisode(pub.doc, "p").status;
    check(pub.ok && same(stamped, { status: "published", publishedAt: Date.parse(NOW), publishedWords: 1650 }) && validateDoc(pub.doc).length === 0,
      "setStatus published stamps the time and the episode's words now", show(stamped));
    const shrunk = patchEpisode(pub.doc, "p", { text: words(40) }, { now: LATER }).doc;
    check(summarize(shrunk).publishedWords === 1650 + 300 && summarize(shrunk).totalWords === 40 + 300,
      "editing a published episode leaves its published words as they were at Publish; the episode list still shows its words now", show(summarize(shrunk)));
    const again = setStatus(shrunk, "p", "published", { now: LATER });
    check(summarize(again.doc).publishedWords === 40 + 300 && getEpisode(again.doc, "p").status.publishedWords === 40, "publishing again stamps the new count");
    const back = setStatus(again.doc, "p", "complete", { now: LATER });
    check(same(getEpisode(back.doc, "p").status, { status: "complete", publishedAt: null }) && summarize(back.doc).publishedWords === 300, "any other status drops the stamp");
    const given = setStatus(d, "p", { status: "published", publishedAt: 7, publishedWords: 12 });
    check(same(getEpisode(given.doc, "p").status, { status: "published", publishedAt: 7, publishedWords: 12 }), "setStatus keeps a given count");
    const shape = (pw) => validateDoc({ ...d, episodes: [pubEp("", { status: "published", publishedAt: 1, publishedWords: pw })] });
    check(shape(undefined).length === 0 && shape(null).length === 0 && shape(0).length === 0 && shape(1650).length === 0
      && [-1, 1.5, "1650", Infinity, {}].every((pw) => shape(pw).some((p) => /status\.publishedWords must be a whole number, 0 or more, or absent/.test(p))),
      "the episodes document accepts publishedWords absent, null or a whole number, and names anything else (schema stays 2)", show(shape(-1)));
    check(validate(KEYS.series, pub.doc).length === 0 && validate(KEYS.series, { ...d, episodes: [pubEp("", { status: "published", publishedAt: 1, publishedWords: -1 })] }).length === 1,
      "a backup's episodes document is checked the same way on restore (store-core validate)");
  }

  // ---------- publish progress over the link (progressToSend, progressHad, progressHadOnConnect, progressRefusal) ----------
  {
    const A = JSON.stringify({ publishedWords: 1100, publishedEpisodes: 1, startedOn: "2026-11-02" });
    const A2 = JSON.stringify({ publishedWords: 3300, publishedEpisodes: 2, startedOn: "2026-11-02" });
    const X = JSON.stringify({ publishedWords: 9000, publishedEpisodes: 5, startedOn: "2026-11-01" });
    const Z = JSON.stringify({ publishedWords: 0, publishedEpisodes: 0, startedOn: null });
    check(connectorProgress({ publishProgress: null }) === "null" && connectorProgress({ publishProgress: JSON.parse(A) }) === A && connectorProgress({ version: 3 }) === undefined && connectorProgress(null) === undefined,
      "connectorProgress: the connector's aggregate as JSON text, \"null\" for none, undefined for a connector with no publishProgress field");
    check(!progressToSend({ mine: A, theirs: undefined, had: undefined }) && progressHad({ mine: A, theirs: undefined, had: A }) === A && progressHad({ mine: A, theirs: undefined, had: undefined }) === undefined,
      "an older connector (no publishProgress field) is left alone: nothing is sent and the record stays as it was");
    check(!progressToSend({ mine: undefined, theirs: "null", had: undefined }) && !progressToSend({ mine: undefined, theirs: A, had: A }), "an unreadable episodes document sends nothing");
    check(progressToSend({ mine: A, theirs: "null", had: undefined }) && progressToSend({ mine: A, theirs: X, had: undefined }) && !progressToSend({ mine: A, theirs: A, had: undefined })
      && progressHad({ mine: A, theirs: A, had: undefined }) === A,
      "a browser that has published and has no record sends its count over none or another, and nothing when the connector already holds it (then that is its record)");
    check(!progressToSend({ mine: Z, theirs: A, had: undefined }) && !progressToSend({ mine: Z, theirs: "null", had: undefined }) && progressHad({ mine: Z, theirs: A, had: undefined }) === undefined,
      "a fresh browser with nothing published sends nothing over the publishing browser's 1100/1 (nor over none) and keeps no record");
    // A publishes more: one send, then the record is that count and nothing goes again.
    check(progressToSend({ mine: A2, theirs: A, had: A }) && !progressToSend({ mine: A2, theirs: A2, had: A2 }) && !progressToSend({ mine: A, theirs: A, had: A }),
      "a publish here (the count changed since the record) is sent once; an unchanged one is not");
    // A unpublishes everything: the record shows a count of its own above zero, so the zeros go, once.
    check(progressToSend({ mine: Z, theirs: A2, had: A2 }) && !progressToSend({ mine: Z, theirs: Z, had: Z }) && !progressToSend({ mine: Z, theirs: X, had: Z }),
      "the author may lower its own count to zero (its record is above zero) and sends it once; after that a zero record sends nothing, even over another browser's count");
    check(!progressToSend({ mine: A, theirs: X, had: A }) && progressHad({ mine: A, theirs: X, had: A }) === A && progressToSend({ mine: A2, theirs: X, had: A }),
      "another browser's different count stands while this browser's has not changed, and this browser's next publish goes over it");
    // A reconnect for any reason but a file that went back keeps the record: an unchanged count is not sent again.
    check(progressHadOnConnect(A, { version: 7, wentBack: false }) === A && !progressToSend({ mine: A, theirs: X, had: progressHadOnConnect(A, { version: 7, wentBack: false }) })
      && !progressToSend({ mine: A, theirs: A, had: progressHadOnConnect(A, { version: 7, wentBack: false }) }),
      "a reconnect with an unchanged count sends nothing (the record survives it)");
    check(progressHadOnConnect(A, { version: 3, wentBack: true }) === undefined && progressHadOnConnect(A, { version: 0, wentBack: false }) === undefined
      && progressToSend({ mine: A, theirs: "null", had: progressHadOnConnect(A, { version: 3, wentBack: true }) })
      && !progressToSend({ mine: Z, theirs: A, had: progressHadOnConnect(Z, { version: 3, wentBack: true }) }),
      "a connector file that went back (or starts blank) drops the record: a browser that has published sends again, one that has not still sends nothing");
    check(!progressToSend({ mine: A, theirs: "null", had: undefined, refused: A }) && progressToSend({ mine: A2, theirs: "null", had: A, refused: A }),
      "a count the connector refused is not sent again until it changes");
    check(progressRefusal(400, { error: "The publish progress was not saved. publishProgress.startedOn must be a date written YYYY-MM-DD, or null (it is \"soon\")." })?.startsWith("The publish progress was not saved.")
      && progressRefusal(400, { error: "The contest brief was not saved." }) === null && progressRefusal(409, { error: "The publish progress was not saved." }) === null && progressRefusal(400, null) === null,
      "progressRefusal: only a 400 whose error starts with the connector's progress refusal");
    // Two linked browsers over 10 rounds, each reloading (a reconnect) before every round: the record is the one kept in
    // storyline-link-sync, so it survives. version counts the connector's progress writes (one history entry each).
    const rounds = (mines, { connector = "null", change } = {}) => {
      const conn = { p: connector, version: 4 };
      const tabs = mines.map((mine) => ({ mine, had: undefined, sends: 0 }));
      for (let round = 0; round < 10; round++) {
        if (change) change(round, tabs);
        for (const t of tabs) {
          t.had = progressHadOnConnect(t.had, { version: conn.version, wentBack: false });
          t.had = progressHad({ mine: t.mine, theirs: conn.p, had: t.had });
          if (progressToSend({ mine: t.mine, theirs: conn.p, had: t.had })) { conn.p = t.mine; conn.version++; t.had = t.mine; t.sends++; }
        }
      }
      return { conn, sends: tabs.map((t) => t.sends) };
    };
    const ab = rounds([A, Z]);
    check(same(ab.sends, [1, 0]) && ab.conn.p === A && ab.conn.version === 5,
      "browser A (1100/1) and a fresh browser B with nothing published, both reloading every round: A sends once, B never, the connector keeps 1100/1", show(ab));
    const ba = rounds([Z, A], { connector: A });
    check(same(ba.sends, [0, 0]) && ba.conn.p === A && ba.conn.version === 4,
      "B linking first over A's 1100/1 already on the connector: no browser sends and the version does not move", show(ba));
    const two = rounds([A, X]);
    check(same(two.sends, [1, 1]) && two.conn.p === X && two.conn.version === 6,
      "two browsers that have both published, with reconnects between rounds: one send each, the later stands", show(two));
    const lowered = rounds([A, Z], { change: (round, tabs) => { if (round === 5) tabs[0].mine = Z; } });
    check(same(lowered.sends, [2, 0]) && lowered.conn.p === Z,
      "A unpublishes to zero halfway: A sends the zeros once (2 sends in all), B never sends", show(lowered));
  }

  // ---------- two tabs of one browser (app/lib/doc-merge.mjs, decision record 0006) ----------
  // Each "tab" keeps what it last stored or took in (its base) and saves onto the document as stored now, as
  // app/store.js updateSeriesDoc gives it. The stored document is passed along as the browser would hold it.
  {
    const two = { schema: SERIES_SCHEMA, currentEpisodeId: "ep-1", migratedAt: NOW, episodes: [
      { id: "ep-1", title: "Pilot", text: "", status: { status: "draft", publishedAt: null }, plan: null, beat: "", arc: 0, createdAt: NOW, updatedAt: NOW },
      { id: "ep-2", title: "Second", text: "", status: { status: "draft", publishedAt: null }, plan: null, beat: "", arc: 0, createdAt: NOW, updatedAt: NOW },
    ] };
    const frozen = JSON.stringify(two);
    // Different episodes: tab A saves episode 1, tab B (which read the document before A's save) saves episode 2.
    const a1 = mergeEpisodePatch(two, "ep-1", { text: "Alpha words." }, { text: "" }, { now: LATER });
    const b1 = mergeEpisodePatch(a1.doc, "ep-2", { text: "Beta words." }, { text: "" }, { now: LATER });
    check(a1.ok && b1.ok && a1.conflicts.length === 0 && b1.conflicts.length === 0 && getEpisode(b1.doc, "ep-1").text === "Alpha words." && getEpisode(b1.doc, "ep-2").text === "Beta words."
      && validateDoc(b1.doc).length === 0 && JSON.stringify(two) === frozen,
      "two tabs editing different episodes: both texts survive, with no conflict, and the document given is not changed", show(b1.doc.episodes.map((e) => e.text)));
    // Same episode, different fields: A saves the text, B the title.
    const a2 = mergeEpisodePatch(two, "ep-1", { text: "Alpha words." }, { text: "" });
    const b2 = mergeEpisodePatch(a2.doc, "ep-1", { title: "Renamed in B" }, { title: "Pilot" });
    check(b2.ok && b2.conflicts.length === 0 && getEpisode(b2.doc, "ep-1").text === "Alpha words." && getEpisode(b2.doc, "ep-1").title === "Renamed in B",
      "two tabs editing the same episode, different fields: the text and the title both survive", show(getEpisode(b2.doc, "ep-1")));
    // Same field: A saved "Alpha", then B (still on the empty base) saves "Beta". B's wins; A's is the conflict for Notes.
    const b3 = mergeEpisodePatch(a2.doc, "ep-1", { text: "Beta words." }, { text: "" });
    const note3 = conflictNote(b3.conflicts, { n: b3.n, time: "10:05" });
    const notes3 = appendNote("My earlier note.", note3);
    check(b3.ok && getEpisode(b3.doc, "ep-1").text === "Beta words." && same(b3.conflicts, [{ field: "text", theirs: "Alpha words." }]) && b3.n === 1
      && note3 === "Episode 1 text saved in another tab, replaced by this tab's (10:05):\nAlpha words." && notes3 === `My earlier note.\n\n${note3}`,
      "two tabs editing the same field: the last save wins and the other tab's text is the entry for Notes, after what Notes held", show({ c: b3.conflicts, note3 }));
    // Not conflicts: the stored value is the base (nobody else changed it), or already this tab's value; a field with no
    // base (status, plan) or a base of null (before the page loaded) is written without a check.
    const sameVal = mergeEpisodePatch(a2.doc, "ep-1", { text: "Alpha words." }, { text: "" });
    const onBase = mergeEpisodePatch(a2.doc, "ep-1", { text: "Alpha, longer." }, { text: "Alpha words." });
    const noBase = mergeEpisodePatch(a2.doc, "ep-1", { text: "Gamma." }, { text: null });
    const status = mergeEpisodePatch(a2.doc, "ep-1", { status: { status: "review", publishedAt: null } });
    check([sameVal, onBase, noBase, status].every((r) => r.ok && r.conflicts.length === 0) && getEpisode(noBase.doc, "ep-1").text === "Gamma." && getEpisode(status.doc, "ep-1").status.status === "review",
      "no conflict when the stored value is the base or this tab's own, or when the field carries no base");
    // Titles: another tab's title goes to Notes; a blank text or the default title has nothing to keep.
    const t1 = mergeEpisodePatch(b2.doc, "ep-1", { title: "Mine" }, { title: "Pilot" });
    const blankTheirs = conflictNote([{ field: "text", theirs: "  " }, { field: "title", theirs: "Untitled Episode" }, { field: "status", theirs: { status: "review" } }], { n: 2 });
    check(same(t1.conflicts, [{ field: "title", theirs: "Renamed in B" }]) && conflictNote(t1.conflicts, { n: 1 }) === "Episode 1 title saved in another tab, replaced by this tab's: Renamed in B" && blankTheirs === "" && conflictNote([], {}) === "",
      "a title conflict is kept in Notes; blank text, the default title and a status have no Notes entry", show(t1.conflicts));
    const gone = mergeEpisodePatch(two, "ep-9", { text: "x" }, { text: "" });
    check(!gone.ok && gone.doc === two && gone.conflicts.length === 0 && gone.n === 0, "an episode that is not in the series is refused, with no conflict");

    // The copy into Notes before such a save (the editor's beforeWrite, copyBeforeWrite). append stands in for the
    // store's appendToNotes: it records the entry and answers as the browser would.
    const appends = (answer) => { const got = []; return { got, append: (e) => { got.push(e); return answer; } }; };
    const keptBy = () => { const k = { n: 0 }; k.fn = () => { k.n++; }; return k; };
    const c1 = appends(true), k1 = keptBy();
    const ok1 = copyBeforeWrite(b3, { notes: "My earlier note.", time: "10:05", append: c1.append, kept: k1.fn });
    check(ok1 === true && same(c1.got, ["Episode 1 text saved in another tab, replaced by this tab's (10:05):\nAlpha words."]) && k1.n === 1,
      "a save over another tab's text copies that text into Notes before writing, and says it is kept", show(c1.got));
    const c2 = appends(false), k2 = keptBy();
    check(copyBeforeWrite(b3, { notes: "", time: "10:05", append: c2.append, kept: k2.fn }) === false && c2.got.length === 1 && k2.n === 0,
      "when the browser refuses the copy into Notes, the save is not made (beforeWrite answers false)");
    const c3 = appends(true), k3 = keptBy();
    check(copyBeforeWrite(sameVal, { notes: "x", append: c3.append, kept: k3.fn }) === true && c3.got.length === 0 && k3.n === 0
      && copyBeforeWrite({ conflicts: [{ field: "text", theirs: "  " }] }, { append: c3.append }) === true && c3.got.length === 0,
      "no conflict, or nothing to keep: nothing is copied and the save goes ahead");
    // Already in Notes: the link's "Your text before ..." entry, or the copy an earlier try of this same save made before
    // the browser refused the episodes. Not copied again, and still reported as kept.
    const c4 = appends(true), k4 = keptBy();
    const linkCopy = "Old.\n\nYour text before the assistant's change (10:01):\nAlpha words.\n";
    const retried = "Old.\n\nEpisode 1 text saved in another tab, replaced by this tab's (10:04):\nAlpha words.";
    check(copyBeforeWrite(b3, { notes: linkCopy, time: "10:05", append: c4.append, kept: k4.fn }) === true
      && copyBeforeWrite(b3, { notes: retried, time: "10:05", append: c4.append, kept: k4.fn }) === true && c4.got.length === 0 && k4.n === 2,
      "a text Notes already end with (the link's copy, or an earlier refused try of this save) is not copied again", show(c4.got));
    const c5 = appends(true);
    copyBeforeWrite(b3, { notes: "Alpha words. And then more typed after it.", append: c5.append });
    copyBeforeWrite(b3, { notes: "Not Alpha words.", append: c5.append });
    copyBeforeWrite(t1, { notes: "Title before linking: Renamed in B", append: c5.append });
    copyBeforeWrite(t1, { notes: "A note ending Renamed in B", append: c5.append });
    check(c5.got.length === 3 && c5.got[0].endsWith("\nAlpha words.") && c5.got[1].endsWith("\nAlpha words.") && c5.got[2] === "Episode 1 title saved in another tab, replaced by this tab's: Renamed in B",
      "only a whole entry at the very end counts: the text with more after it, or the same words ending a line, are copied", show(c5.got));

    // The title another tab stored (the editor's storage listener, takeTitle). A title still being typed here, or one
    // whose save the browser refused, stays on screen; its next save then copies the other title into Notes.
    const tk = (incoming, current, saved) => takeTitle({ incoming, current, saved });
    check(same(tk("From B", "Pilot", "Pilot"), { show: "From B", saved: "From B" }),
      "another tab's title is shown when this tab has no title change waiting", show(tk("From B", "Pilot", "Pilot")));
    check(same(tk("From B", "Pilot, typing", "Pilot"), { show: null, saved: "Pilot" }),
      "a title being typed here stays when another tab's arrives, and this tab's base stays the title it last stored", show(tk("From B", "Pilot, typing", "Pilot")));
    // A refused save: the screen holds "Typed" and savedTitle is still "Pilot". The other tab's title arrives.
    const refused = tk("From B", "Typed", "Pilot");
    const later3 = mergeEpisodePatch(mergeEpisodePatch(two, "ep-1", { title: "From B" }, { title: "Pilot" }).doc, "ep-1", { title: "Typed" }, { title: refused.saved });
    check(refused.show === null && refused.saved === "Pilot" && same(later3.conflicts, [{ field: "title", theirs: "From B" }]) && getEpisode(later3.doc, "ep-1").title === "Typed",
      "after a refused title save the typed title stays, and its next save wins with the other tab's title as the Notes entry", show({ refused, c: later3.conflicts }));
    check(same(tk("Typed", "Typed", "Pilot"), { show: null, saved: "Typed" }) && same(tk("Pilot", "Typed", "Pilot"), { show: null, saved: "Pilot" })
      && same(tk("", "Pilot", "Pilot"), { show: "Untitled Episode", saved: "Untitled Episode" }) && same(tk(undefined, "Untitled Episode", "Untitled Episode"), { show: null, saved: "Untitled Episode" }),
      "the same title as here counts as stored; one already stored changes nothing; a missing title is the default one");

    // Notes: one text for every tab, merged by appending, never written over.
    const nm = (base, mine, stored) => mergeNotes({ base, mine, stored, time: "10:06" });
    check(nm("Base.", "Base. Mine.", "Base.") === "Base. Mine." && nm("Base.", "Base.", "Base. Theirs.") === "Base. Theirs." && nm("Base.", "X", "X") === "X",
      "Notes: only this tab changed them, they are this tab's; this tab changed nothing, they stay as stored");
    check(nm("Base.", "Base. Mine.", "Base. Theirs.") === "Base. Theirs. Mine." && nm("", "alpha", "beta") === "betaalpha",
      "Notes typed at the end in two tabs: the stored Notes, then what this tab added (both survive)", nm("Base.", "Base. Mine.", "Base. Theirs."));
    check(nm("Line one.\nLine two.", "Line one.", "Line one.\nLine two.\nTheirs.") === "Line one.\nTheirs.",
      "this tab removed a line while the other tab added at the end: the removal and the other tab's addition both hold");
    const both = nm("Shared start.", "Mine instead.", "Theirs instead.");
    check(both === "Theirs instead.\n\nNotes as this tab had them (10:06), kept beside another tab's:\nMine instead.",
      "both tabs changed earlier text: the stored Notes stay whole and this tab's Notes follow as an entry of their own", show(both));
    // The property: whatever the case, the other tab's additions are never lost, and with this tab only adding, the
    // stored Notes are kept whole at the start.
    const texts = ["", "a", "ab", "abc", "Note.\n", "Note.\nMore.", "zz"];
    let lost = 0;
    for (const b of texts) for (const m of texts) for (const s of texts) {
      const r = nm(b, m, s);
      if (s.startsWith(b) && !r.includes(s.slice(b.length))) lost++;
      if (m.startsWith(b) && !r.startsWith(s)) lost++;
      if (m !== b && !r.includes(m.startsWith(b) ? m.slice(b.length) : m)) lost++;
    }
    check(lost === 0, "Notes merge over every pairing of a few texts: the other tab's additions and this tab's change are always kept", String(lost));
    check(appendNote("", "Entry.") === "Entry." && appendNote("Kept.\n\n  ", "Entry.") === "Kept.\n\nEntry." && appendNote("Kept.", "") === "Kept.", "appendNote adds an entry after a blank line, and nothing for an empty entry");

    // A queued Notes or title save (pendingSave). The race it closes, as the editor runs it: the save for what a tab
    // showed is queued after a render; another tab's Notes are taken in before it runs (base and screen move on). Run
    // as before, it treats the older Notes as this tab's own edit over the new base, and mergeNotes writes them back.
    check(mergeNotes({ base: "one", mine: "on", stored: "one" }) === "on" && pendingSave({ value: "on", screen: "one", base: "one" }) === "stale",
      "a save queued for Notes the screen no longer shows does not run (run, it would write the older Notes back)");
    check(pendingSave({ value: "one", screen: "one", base: "one" }) === "stored" && pendingSave({ value: "one!", screen: "one!", base: "one" }) === "save"
      && pendingSave({ value: "Typed", screen: "Typed", base: "Pilot" }) === "save" && pendingSave({ value: "Typed", screen: "From B", base: "From B" }) === "stale",
      "a save runs for a change the screen still shows, does nothing for what this tab last stored or took in, and not for a value the screen replaced");
    // The whole sequence for a passive tab B while tab A types "one" a key at a time: each of A's saves reaches B while
    // B's save for what it showed before is still queued. With the guard B never writes; without it B writes older Notes.
    const passive = (guarded) => {
      let stored = "", base = "", screen = "", writes = 0;
      const run = (value) => {
        if (guarded ? pendingSave({ value, screen, base }) !== "save" : value === base) return;
        const next = mergeNotes({ base, mine: value, stored });
        if (next !== stored) { stored = next; writes++; }
        base = next;
      };
      for (const typed of ["o", "on", "one"]) {
        stored = typed; // tab A's save
        const queued = screen; // B's save for what it showed, not run yet
        screen = mergeNotes({ base, mine: screen, stored }); base = stored; // B takes A's Notes in
        run(queued);
        run(screen);
      }
      return { stored, writes, screen };
    };
    check(same(passive(true), { stored: "one", writes: 0, screen: "one" }) && passive(false).writes > 0,
      "a passive tab taking in Notes typed in another tab writes nothing (unguarded, it writes older Notes back)", show({ guarded: passive(true), unguarded: passive(false) }));
  }
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
