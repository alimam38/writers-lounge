// Checks the series document (app/lib/series-doc.mjs): migration from the older keys (a realistic browser, with planned
// episodes and review decisions), idempotency, order and numbers, the remove guard, the shape check on damaged input,
// and the summary. Run: npm run test:series
import { isDeepStrictEqual } from "node:util";
import {
  SERIES_SCHEMA, emptyDoc, migrateToSeriesDoc, getEpisode, episodeByNumber, numberOf, resolveEpisode, upsertEpisode, patchEpisode,
  addEpisode, removeEpisode, reorder, setStatus, setCurrent, summarize, validateDoc, effectiveStatus, legacyView, countWords,
  openFromAddress, beforeLeave, crossTabChange,
} from "./series-doc.mjs";
import { KEYS, serialize, validate } from "./store-core.mjs";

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
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
