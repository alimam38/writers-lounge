// Checks the studio's key registry (lib/store-core.mjs) and the browser wrapper (app/store.js) against a fake
// localStorage, including a full one, and the episodes document's migration and saves (ensureSeriesDoc, updateSeriesDoc). store.js is a client module, but it touches window only when called, so Node
// can import it (Node 22.7 or newer reads a .js file with import syntax as a module). Run: npm run test:store
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { KEYS, SPEC, DURABLE, RESTORABLE, LEGACY, ALL_KEYS, serialize, deserialize, validate, boardKey, hasAnswers, byteLength, isKnown, answerCount, planArchive, shouldAdopt } from "./store-core.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);

// A localStorage stand-in: a Map, with a byte quota and a switch that makes every call throw (blocked storage).
function fakeStorage(quota = Infinity) {
  const m = new Map();
  const st = {
    blocked: false,
    used: () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0),
    getItem(k) { if (st.blocked) throw new Error("SecurityError"); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) {
      if (st.blocked) throw new Error("SecurityError");
      const next = st.used() - (m.has(k) ? k.length + m.get(k).length : 0) + k.length + String(v).length;
      if (next > quota) { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; }
      m.set(k, String(v));
    },
    removeItem(k) { if (st.blocked) throw new Error("SecurityError"); m.delete(k); },
    map: m,
  };
  return st;
}

try {
  // ---------- the registry ----------
  const values = Object.values(KEYS);
  check(values.length === new Set(values).size && values.every((k) => k.startsWith("storyline-")), "every key is unique and starts with storyline-", show(values));
  check(values.every((k) => SPEC[k] && (SPEC[k].kind === "text" || SPEC[k].kind === "json")) && ALL_KEYS.length === values.length, "every key has a spec with a kind", show(ALL_KEYS.length));
  const audited = ["storyline-series", "storyline-episode-1", "storyline-episode-1-title", "storyline-episode-1-status", "storyline-notes", "storyline-settings", "storyline-ownership", "storyline-storyboard", "storyline-bible", "storyline-ledger", "storyline-plan", "storyline-draft-request", "storyline-assistant-link", "storyline-link-sync", "storyline-ai-review-status", "storyline-ai-sanctioned-hash", "storyline-episodes", "storyline-voice", "storyline-laser-seen", "storyline-tip-seen", "storyline-recent-chats", "storyline-demo-user", "storyline-contest"];
  check(audited.every(isKnown) && isKnown("storyline-storyboard-prev"), "the registry holds every key the studio writes, plus the kept previous storyboard", show(audited.filter((k) => !isKnown(k))));
  check(DURABLE.includes(KEYS.episode) && DURABLE.includes(KEYS.notes) && DURABLE.includes(KEYS.storyboardPrev) && !DURABLE.includes(KEYS.assistantLink) && !DURABLE.includes(KEYS.linkSync) && !DURABLE.includes(KEYS.draftRequest),
    "durable keys are the writer's work; the link switch, link bookkeeping and the open draft request are not", show(DURABLE));
  check(DURABLE.includes(KEYS.series) && RESTORABLE.includes(KEYS.series) && show([...LEGACY].sort()) === show([KEYS.episode, KEYS.episodeTitle, KEYS.episodeStatus, KEYS.plan, KEYS.episodes, KEYS.aiReviewStatus, KEYS.aiSanction].sort())
    && LEGACY.every((k) => DURABLE.includes(k) && !RESTORABLE.includes(k) && /before multi-episode/.test(SPEC[k].label)),
    "the episodes document is durable and restorable; the seven older episode keys are legacy: backed up, never restored", show(LEGACY));

  // Every "storyline-..." string literal in the studio's .js and .jsx files (tests aside) is a registered key, so a
  // page can't read or write a key the registry, the backups and the docs don't know about.
  const appDir = fileURLToPath(new URL("..", import.meta.url));
  const sources = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules" && !e.name.startsWith(".")) walk(p); }
      else if (/\.(js|jsx)$/.test(e.name) && !/\.test\./.test(e.name)) sources.push(p);
    }
  };
  walk(appDir);
  const LITERAL = /(["'`])(storyline-[^"'`\s$]*)\1/g;
  const found = (src) => [...src.matchAll(LITERAL)].map((m) => m[2]);
  check(show(found(`a = "storyline-x"; b = 'storyline-y-z'; c = ${"`"}storyline-w${"`"}; // storyline-comment; "path/storyline-mcp.mjs"; ${"`"}storyline-backup-${"$"}{n}${"`"}`)) === show(["storyline-x", "storyline-y-z", "storyline-w"]),
    "the key scan finds quoted storyline- literals and skips comments, paths and built names");
  const literals = [];
  for (const f of sources) for (const k of found(readFileSync(f, "utf8"))) literals.push([f.slice(appDir.length), k]);
  const strays = literals.filter(([, k]) => !ALL_KEYS.includes(k));
  check(sources.length > 20 && strays.length === 0, `every "storyline-..." string literal in app/**/*.js(x) is a key in the registry (${sources.length} files, ${literals.length} literals)`, show(strays));

  // ---------- serialize / deserialize ----------
  check(serialize(KEYS.episode, "Héllo\n").raw === "Héllo\n" && serialize(KEYS.bible, [{ name: "Mara" }]).raw === '[{"name":"Mara"}]', "text keys store the string itself, JSON keys store JSON");
  check(serialize(KEYS.plan, null).raw === null && serialize(KEYS.plan, undefined).ok, "null and undefined mean remove");
  check(!serialize("storyline-nope", "x").ok && !serialize(KEYS.episode, 42).ok, "an unknown key, or a non-text value for a text key, is refused");
  const loop = {}; loop.self = loop;
  check(!serialize(KEYS.settings, loop).ok, "a value JSON can't hold is refused, not thrown");
  check(deserialize(KEYS.episodeStatus, "published").value?.status === "published" && deserialize(KEYS.episodeStatus, '"review"').value?.status === "review", "a bare-word episode status reads as { status }");
  check(!deserialize(KEYS.settings, "{oops").ok && deserialize(KEYS.notes, "{oops").value === "{oops", "broken JSON is reported for a JSON key, kept as written for a text key");

  // ---------- validate ----------
  check(validate(KEYS.episodeStatus, { status: "published", publishedAt: 1 }).length === 0 && validate(KEYS.episodeStatus, { status: "gone" }).length === 1, "episode status must be draft, review or published");
  check(validate(KEYS.storyboard, { name: "x", answers: { idea: "A" } }).length === 0 && validate(KEYS.storyboard, { answers: { idea: 3 } }).length === 1 && validate(KEYS.storyboard, []).length === 1, "storyboard answers must be text");
  check(validate(KEYS.plan, { idea: { title: "T" }, scenes: [{ place: "P", beats: ["b"] }] }).length === 0 && validate(KEYS.plan, { idea: {}, scenes: [] }).length === 2, "the plan uses the connector's shape rule", show(validate(KEYS.plan, { idea: {}, scenes: [] })));
  check(validate(KEYS.episodes, [{ id: "a" }, { title: "no id" }]).length === 1 && validate(KEYS.episodes, [{ id: "a" }]).length === 0, "planned episodes without an id are reported (the series map rule)");
  check(validate(KEYS.bible, [{ name: "", aka: "" }]).length === 0 && validate(KEYS.bible, [{ name: 1 }]).length === 1, "a half-typed bible card is fine, a bible name that is not text is not");
  check(validate(KEYS.ledger, { states: [{ name: "", asOf: "", text: "" }], threads: [] }).length === 0 && validate(KEYS.ledger, { states: [{ name: 1 }], threads: [] }).length > 0,
    "a half-typed ledger card is fine, a state whose name is not text is not");
  // The contest brief: its own durable key, so backups carry it and a restore puts it back; the shape check is light.
  check(KEYS.contest === "storyline-contest" && SPEC[KEYS.contest].kind === "json" && SPEC[KEYS.contest].durable === true && SPEC[KEYS.contest].label === "Contest brief"
    && DURABLE.includes(KEYS.contest) && RESTORABLE.includes(KEYS.contest) && !LEGACY.includes(KEYS.contest), "the contest brief is a durable, restorable JSON key labelled Contest brief", show(SPEC[KEYS.contest]));
  const savedBrief = { name: "The Billionaire Next Door", genre: "Drama", dates: { opens: null, joinBy: "2026-12-29", wordsBy: "2027-01-29", results: null }, prizes: ["1st $2,000"] };
  check(validate(KEYS.contest, savedBrief).length === 0 && validate(KEYS.contest, {}).length === 0, "a saved brief, or an empty object, passes the light check (validateBrief is the real one)");
  check(["a brief", [], 7, null].every((v) => validate(KEYS.contest, v).length === 1) && validate(KEYS.contest, { name: 3 }).length === 1 && validate(KEYS.contest, { dates: "soon" }).length === 1,
    "a brief that is not an object, or whose name or dates are the wrong kind, is refused", show(validate(KEYS.contest, "a brief")));

  // ---------- boards ----------
  check(boardKey({ answers: { tone: "t", idea: "i", extra: "x" }, name: "N" }) === boardKey({ name: "N", answers: { idea: "i", tone: "t" } }), "boardKey compares content, not key order or extra fields");
  check(boardKey(null) === "" && boardKey({ answers: { idea: "" } }) === "" && !hasAnswers({ answers: { idea: "  " } }) && hasAnswers({ answers: { cast: "Tom" } }), "an empty board has no key and no answers");
  const full = { answers: { idea: "i", characters: "c", world: "w" } };
  const two = { answers: { idea: "j", tone: "t", cast: " " } };
  check(answerCount(full) === 3 && answerCount(two) === 2 && answerCount(null) === 0, "answerCount counts the answers with something typed");
  check(planArchive(null, two).write && planArchive(two, full).reason === "kept" && planArchive(full, full).write,
    "a board is kept as the previous storyboard when there is none, or the kept one has no more answers (equal: the newer wins)");
  const better = planArchive(full, two);
  check(!better.write && better.reason === "better-kept", "a kept previous storyboard with more answers is never written over", show(better));
  check(!planArchive(full, { answers: { idea: " " } }).write && planArchive(null, { answers: {} }).reason === "empty", "a board with no answers is not kept");
  check(shouldAdopt({ incoming: "new", current: "old", saved: "old", streaming: false }) === "adopt", "another tab's text is shown when nothing here is unsaved");
  check(shouldAdopt({ incoming: "new", current: "typing", saved: "old", streaming: false }) === "keep" && shouldAdopt({ incoming: "new", current: "old", saved: "old", streaming: true }) === "keep",
    "unsaved text here, or a draft streaming in, is kept");
  check(shouldAdopt({ incoming: "same", current: "same", saved: "old", streaming: false }) === "same" && shouldAdopt({ incoming: null, current: "x", saved: "x", streaming: false }) === "same",
    "text this tab already shows (or a removal) is nothing to adopt");
  check(byteLength("é") === 2 && byteLength("😀") === 4 && byteLength("abc") === 3, "byteLength counts UTF-8 bytes");

  // ---------- the browser wrapper ----------
  const ls = fakeStorage(400);
  const listeners = [];
  globalThis.window = { localStorage: ls, addEventListener: (t, h) => listeners.push([t, h]), removeEventListener: (t, h) => { const i = listeners.findIndex((x) => x[1] === h); if (i >= 0) listeners.splice(i, 1); } };
  const store = await import("../store.js");
  check(store.write(KEYS.notes, "Once upon a time.") === true && ls.map.get(KEYS.notes) === "Once upon a time.", "write stores text and returns true");
  check(store.write(KEYS.bible, [{ id: "b1", name: "Mara" }]) && store.read(KEYS.bible)[0].name === "Mara", "write and read round-trip JSON");
  check(store.read(KEYS.plan, "fallback") === "fallback", "read gives the fallback for a missing key");
  ls.map.set(KEYS.settings, "{broken");
  check(store.read(KEYS.settings, { ok: 1 }).ok === 1, "read gives the fallback for broken JSON");
  check(store.write(KEYS.notes, "x".repeat(1000)) === false && ls.map.get(KEYS.notes) === "Once upon a time.", "a full browser makes write return false (no throw), and nothing is half-written");
  check(store.write("storyline-unknown", "x") === false, "a key outside the registry can't be written");
  check(store.write(KEYS.bible, null) === true && !ls.map.has(KEYS.bible), "write(key, null) removes it");
  const strictMissing = store.readRawStrict(KEYS.bible);
  check(strictMissing.ok && strictMissing.raw === null && store.readRawStrict(KEYS.notes).raw === "Once upon a time." && !store.readRawStrict("storyline-unknown").ok,
    "readRawStrict tells a missing key from a stored one and refuses an unknown key");
  ls.map.set(KEYS.settings, "{broken");
  check(store.writeRaw(KEYS.voice, "rowan") && ls.map.get(KEYS.voice) === "rowan" && !store.writeRaw(KEYS.voice, null) && !store.writeRaw("storyline-unknown", "x"),
    "writeRaw puts a raw string back for a known key only");
  check(store.writeRaw(KEYS.notes, "y".repeat(1000)) === false, "writeRaw on a full browser returns false (no throw)");
  ls.map.delete(KEYS.voice);
  ls.map.set(KEYS.assistantLink, "1");
  const snap = store.snapshot();
  check(snap[KEYS.notes] === "Once upon a time." && snap[KEYS.settings] === "{broken" && !(KEYS.assistantLink in snap) && !(KEYS.bible in snap), "snapshot holds the durable keys present, raw as stored, and leaves the link switch out", show(Object.keys(snap)));
  const seen = [];
  const stop = store.subscribe((e) => seen.push(e.key));
  listeners.forEach(([t, h]) => t === "storage" && h({ key: KEYS.episode, oldValue: "a", newValue: "b" }));
  listeners.forEach(([t, h]) => t === "storage" && h({ key: "someone-else", oldValue: "a", newValue: "b" }));
  stop();
  check(seen.length === 1 && seen[0] === KEYS.episode && listeners.length === 0, "subscribe passes on the studio's own keys from other tabs, and stops when asked", show(seen));
  ls.blocked = true;
  let threw = false;
  let results;
  try { results = [store.write(KEYS.notes, "x"), store.read(KEYS.notes, "fb"), store.remove(KEYS.notes), Object.keys(store.snapshot()).length, store.readRawStrict(KEYS.notes).ok, store.writeRaw(KEYS.notes, "x")]; } catch { threw = true; }
  check(!threw && results[0] === false && results[1] === "fb" && results[2] === false && results[3] === 0 && results[4] === false && results[5] === false,
    "blocked storage never throws: write, remove and writeRaw say false, read gives the fallback, readRawStrict says it could not read", show(results));
  ls.blocked = false;

  // ---------- the older episode keys are read only ----------
  const big = fakeStorage();
  window.localStorage = big;
  big.map.set(KEYS.episode, "Old opening.");
  check(store.write(KEYS.episode, "new") === false && store.writeRaw(KEYS.plan, "{}") === false && store.remove(KEYS.episode) === false && big.map.get(KEYS.episode) === "Old opening." && !big.map.has(KEYS.plan),
    "the older episode keys can't be written, written raw or removed: they stay as they were for one release");

  // ---------- the episodes document: migration on first load ----------
  const plan = { idea: { title: "A Door Left Open" }, scenes: [{ n: 1, place: "The lighthouse", beats: ["Mara climbs"] }], range: "1,800-2,000 words" };
  const legacy = {
    [KEYS.episode]: "Mara climbed the stairs.", [KEYS.episodeTitle]: "The Letter", [KEYS.episodeStatus]: "published", [KEYS.plan]: JSON.stringify(plan),
    [KEYS.episodes]: JSON.stringify([{ id: "e2", n: 2, title: "The Storm", beat: "b", arc: 1, status: "planned" }]),
    [KEYS.aiSanction]: JSON.stringify({ hash: "h1", at: 5 }),
  };
  for (const [k, v] of Object.entries(legacy)) big.map.set(k, v);
  const legacyOf = (m) => show(Object.fromEntries([...m].filter(([k]) => LEGACY.includes(k)).sort()));
  const legacyBefore = legacyOf(big.map);
  const first = store.ensureSeriesDoc({ now: new Date("2026-12-02T10:00:00.000Z") });
  const storedDoc = JSON.parse(big.map.get(KEYS.series) || "null");
  check(first.ok && first.migrated && storedDoc && storedDoc.migratedAt === "2026-12-02T10:00:00.000Z" && show(storedDoc) === show(first.doc),
    "on first load the document is made from the older keys, saved, read back, and only then stamped migratedAt", show(first));
  check(storedDoc.episodes.length === 2 && storedDoc.episodes[0].text === "Mara climbed the stairs." && storedDoc.episodes[0].status.status === "published" && storedDoc.episodes[0].plan.idea.title === "A Door Left Open"
    && storedDoc.episodes[0].aiReview.sanction.hash === "h1" && storedDoc.episodes[1].id === "e2" && storedDoc.episodes[1].arc === 1 && storedDoc.currentEpisodeId === storedDoc.episodes[0].id,
    "the migrated document holds episode 1 (text, title, status, plan, review stamp) and the planned episode with its id", show(storedDoc.episodes.map((e) => e.id)));
  check(legacyOf(big.map) === legacyBefore, "the migration leaves every older key exactly as it was");
  const second = store.ensureSeriesDoc({ now: new Date("2027-01-01T00:00:00.000Z") });
  check(second.ok && !second.migrated && big.map.get(KEYS.series) === JSON.stringify(storedDoc), "a second load changes nothing (the migration runs once)");
  big.map.set(KEYS.series, JSON.stringify({ ...storedDoc, migratedAt: null }));
  const stampOnly = store.ensureSeriesDoc({ now: new Date("2026-12-03T00:00:00.000Z") });
  const stamped = JSON.parse(big.map.get(KEYS.series));
  check(stampOnly.ok && !stampOnly.migrated && stamped.migratedAt === "2026-12-03T00:00:00.000Z" && stamped.episodes[0].id === storedDoc.episodes[0].id,
    "a stored document not yet stamped is stamped, never migrated again");
  big.map.set(KEYS.series, '{"schema":2,"episodes":[]}');
  const damaged = store.ensureSeriesDoc();
  check(!damaged.ok && damaged.damaged && big.map.get(KEYS.series) === '{"schema":2,"episodes":[]}' && damaged.doc.episodes[0].text === "Mara climbed the stairs.",
    "a damaged stored document is reported and left as it is (nothing is written over it)", show({ ok: damaged.ok, error: damaged.error }));
  const blockedSave = store.updateSeriesDoc((d) => ({ ok: true, doc: d }));
  check(!blockedSave.ok && blockedSave.reason === "damaged" && big.map.get(KEYS.series) === '{"schema":2,"episodes":[]}', "while the stored document is damaged, nothing saves over it, and the result says damaged");
  const tiny = fakeStorage(120);
  window.localStorage = tiny;
  tiny.map.set(KEYS.episode, "Words that fit.");
  const refused = store.ensureSeriesDoc();
  check(!refused.ok && !refused.migrated && !tiny.map.has(KEYS.series) && refused.doc.episodes[0].text === "Words that fit." && tiny.map.get(KEYS.episode) === "Words that fit.",
    "a browser that refuses the document leaves nothing half-written and the older keys untouched", show({ ok: refused.ok, error: refused.error }));

  // ---------- the episodes document: saving one episode ----------
  window.localStorage = big;
  big.map.set(KEYS.series, JSON.stringify(storedDoc));
  const id1 = storedDoc.episodes[0].id, id2 = storedDoc.episodes[1].id;
  const edited = store.updateSeriesDoc((d) => ({ ok: true, doc: { ...d, episodes: d.episodes.map((e) => (e.id === id2 ? { ...e, text: "The storm came." } : e)) } }));
  const afterEdit = JSON.parse(big.map.get(KEYS.series));
  check(edited.ok && afterEdit.episodes[1].text === "The storm came." && show(afterEdit.episodes[0]) === show(storedDoc.episodes[0]), "updateSeriesDoc saves the change to one episode and leaves the others as they were");
  // Another tab changed episode 1 meanwhile: the next save re-reads the document, so that change is kept.
  big.map.set(KEYS.series, JSON.stringify({ ...afterEdit, episodes: [{ ...afterEdit.episodes[0], text: "Changed in another tab." }, afterEdit.episodes[1]] }));
  store.updateSeriesDoc((d) => ({ ok: true, doc: { ...d, episodes: [d.episodes[0], { ...d.episodes[1], text: "The storm came at dusk." }] } }));
  const afterBoth = JSON.parse(big.map.get(KEYS.series));
  check(afterBoth.episodes[0].text === "Changed in another tab." && afterBoth.episodes[1].text === "The storm came at dusk.", "each save starts from the stored document, so another tab's change to a different episode survives");
  const invalid = store.updateSeriesDoc((d) => ({ ok: true, doc: { ...d, episodes: [] } }));
  const refusedFn = store.updateSeriesDoc(() => ({ ok: false, error: "no" }));
  check(invalid.reason === "rejected" && refusedFn.reason === "rejected", "a rejected change says so (reason rejected), not that the browser refused it");
  const snug = fakeStorage(KEYS.series.length + JSON.stringify(afterBoth).length + 5);
  snug.map.set(KEYS.series, JSON.stringify(afterBoth));
  window.localStorage = snug;
  const grown = store.updateSeriesDoc((d) => ({ ok: true, doc: { ...d, episodes: [{ ...d.episodes[0], text: "x".repeat(200) }, d.episodes[1]] } }));
  window.localStorage = big;
  check(!grown.ok && grown.reason === "refused" && snug.map.get(KEYS.series) === JSON.stringify(afterBoth), "a write the browser refuses says so (reason refused) and leaves the stored document as it was", show(grown.reason));
  check(!invalid.ok && !refusedFn.ok && refusedFn.error === "no" && big.map.get(KEYS.series) === JSON.stringify(afterBoth), "a change that breaks the document's shape, or is refused, is not saved");
  check(store.readSeriesDoc().ok && store.readSeriesDoc().doc.episodes[0].id === id1, "readSeriesDoc reads the stored document");

  // ---------- planned records with blank ids (review round 1) ----------
  const blank = fakeStorage();
  window.localStorage = blank;
  blank.map.set(KEYS.episode, "Opening line.");
  blank.map.set(KEYS.episodes, JSON.stringify([{ id: "", n: 2, title: "Blank id", beat: "b2", arc: 2 }, { id: "  ", n: 3, title: "Spaces id", beat: "b3", arc: 1 }, { id: "p4", n: 4, title: "Kept" }]));
  const blankEns = store.ensureSeriesDoc({ now: new Date("2026-12-02T10:00:00.000Z") });
  const blankDoc = JSON.parse(blank.map.get(KEYS.series) || "null");
  check(blankEns.ok && blankDoc && blankDoc.episodes.length === 4 && blankDoc.episodes.every((e) => typeof e.id === "string" && e.id.trim() !== "")
    && blankDoc.episodes[1].title === "Blank id" && blankDoc.episodes[1].beat === "b2" && blankDoc.episodes[1].arc === 2 && blankDoc.episodes[2].title === "Spaces id" && blankDoc.episodes[3].id === "p4",
    "planned records with a blank id migrate on first load with new ids, keeping title, beat and arc", show(blankDoc && blankDoc.episodes.map((e) => [e.id, e.title])));
  check(store.readSeriesDoc().ok && store.readSeriesDoc().doc.episodes.length === 4, "the migrated document reads back as sound (validateDoc finds no problems)");
  const blankEdit = store.updateSeriesDoc((d) => ({ ok: true, doc: { ...d, episodes: d.episodes.map((e, i) => (i === 1 ? { ...e, text: "Typed into the re-id'd episode." } : e)) } }));
  check(blankEdit.ok && JSON.parse(blank.map.get(KEYS.series)).episodes[1].text === "Typed into the re-id'd episode.", "the editor's save path (updateSeriesDoc) works on that document", show(blankEdit.error));

  // ---------- reading without writing (review round 1) ----------
  const quiet = fakeStorage();
  window.localStorage = quiet;
  const view0 = store.viewSeriesDoc();
  check(view0.ok && !view0.stored && view0.doc.episodes.length === 1 && quiet.map.size === 0, "viewSeriesDoc in an empty browser shows one empty episode and writes nothing", show([...quiet.map.keys()]));
  quiet.map.set(KEYS.episode, "Legacy words.");
  const view1 = store.viewSeriesDoc();
  check(view1.ok && !view1.stored && view1.doc.episodes[0].text === "Legacy words." && !quiet.map.has(KEYS.series), "with only the older keys, viewSeriesDoc migrates in memory and stores nothing");
  const viaFallback = store.updateSeriesDoc((d) => ({ ok: true, doc: { ...d, episodes: d.episodes.map((e) => ({ ...e, title: "Named on the map" })) } }), { fallback: view1.doc });
  check(viaFallback.ok && JSON.parse(quiet.map.get(KEYS.series)).episodes[0].id === view1.doc.episodes[0].id, "a first change with a fallback stores the document the page showed, with the ids it knows");
  quiet.map.set(KEYS.series, "{broken");
  const view2 = store.viewSeriesDoc();
  check(!view2.ok && view2.damaged && view2.doc.episodes[0].text === "Legacy words." && quiet.map.get(KEYS.series) === "{broken", "a damaged document is reported by viewSeriesDoc and left as it is");
  window.localStorage = ls;

  // The contest brief through the wrapper: written, read back, and removed by writing null.
  const roomy = fakeStorage();
  window.localStorage = roomy;
  check(store.write(KEYS.contest, savedBrief) && store.read(KEYS.contest).dates.wordsBy === "2027-01-29" && KEYS.contest in store.snapshot(), "the contest brief is written, read back and carried in a snapshot");
  check(store.write(KEYS.contest, null) && !roomy.map.has(KEYS.contest) && store.read(KEYS.contest, "none") === "none", "writing null removes the contest brief (the page's Clear brief)");
  window.localStorage = ls;

  // ---------- two tabs saving (decision record 0006): the document by episode and field, Notes by appending ----------
  {
    const { mergeEpisodePatch, copyBeforeWrite } = await import("./doc-merge.mjs");
    const tabs = fakeStorage();
    window.localStorage = tabs;
    const ep = (id, title, text) => ({ id, title, text, status: { status: "draft", publishedAt: null }, plan: null, beat: "", arc: 0, createdAt: "2026-12-29T09:00:00.000Z", updatedAt: "2026-12-29T09:00:00.000Z" });
    tabs.map.set(KEYS.series, JSON.stringify({ schema: 2, currentEpisodeId: "ep-1", migratedAt: "2026-12-29T09:00:00.000Z", episodes: [ep("ep-1", "Pilot", ""), ep("ep-2", "Second", "")] }));
    tabs.map.set(KEYS.notes, "Kept note.");
    // The editor's save (saveField): this tab's field on the document as stored now, the other tab's text into Notes first
    // (copyBeforeWrite on the Notes as stored now, appended through appendToNotes), as the page wires it.
    const save = (id, field, value, base) => store.updateSeriesDoc((d) => mergeEpisodePatch(d, id, { [field]: value }, { [field]: base }), {
      beforeWrite: (out) => { const now = store.readRawStrict(KEYS.notes); return copyBeforeWrite(out, { notes: now.ok ? now.raw : "", time: "10:00", append: (e) => store.appendToNotes(e).ok }); },
    });
    const a = save("ep-1", "text", "Alpha words.", "");
    const b = save("ep-2", "text", "Beta words.", "");
    const after = JSON.parse(tabs.map.get(KEYS.series));
    check(a.ok && b.ok && after.episodes[0].text === "Alpha words." && after.episodes[1].text === "Beta words." && tabs.map.get(KEYS.notes) === "Kept note.",
      "two tabs saving different episodes: both texts are stored and Notes are not touched", show(after.episodes.map((e) => e.text)));
    const c = save("ep-1", "text", "Gamma words.", "");
    const afterC = JSON.parse(tabs.map.get(KEYS.series));
    check(c.ok && afterC.episodes[0].text === "Gamma words." && c.conflicts.length === 1 && tabs.map.get(KEYS.notes) === "Kept note.\n\nEpisode 1 text saved in another tab, replaced by this tab's (10:00):\nAlpha words.",
      "a save over another tab's newer text of the same episode wins, and that text is in Notes, after the note already there", show(tabs.map.get(KEYS.notes)));
    // The same save tried again after the browser refused the episodes (the copy into Notes was already made): the retry
    // stores the text and does not copy the other tab's text a second time.
    const setItem = tabs.setItem;
    tabs.setItem = (k, v) => { if (k === KEYS.series) { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; } return setItem.call(tabs, k, v); };
    const notesBeforeTry = tabs.map.get(KEYS.notes), seriesBeforeTry = tabs.map.get(KEYS.series);
    const firstTry = save("ep-1", "text", "Epsilon.", "Alpha words.");
    const notesAfterTry = tabs.map.get(KEYS.notes);
    tabs.setItem = setItem;
    const retry = save("ep-1", "text", "Epsilon.", "Alpha words.");
    check(!firstTry.ok && retry.ok && notesAfterTry === `${notesBeforeTry}

Episode 1 text saved in another tab, replaced by this tab's (10:00):
Gamma words.`
      && tabs.map.get(KEYS.notes) === notesAfterTry && JSON.parse(tabs.map.get(KEYS.series)).episodes[0].text === "Epsilon.",
      "a save retried after the browser refused the episodes stores the text with the other tab's text in Notes once", show(tabs.map.get(KEYS.notes)));
    tabs.map.set(KEYS.series, seriesBeforeTry); tabs.map.set(KEYS.notes, notesBeforeTry); // back to the state the next checks start from
    // A copy into Notes that the browser refuses stops the save: nothing is written and the other tab's text stays.
    const before = tabs.map.get(KEYS.series);
    const refusedCopy = store.updateSeriesDoc((d) => mergeEpisodePatch(d, "ep-1", { text: "Delta." }, { text: "Alpha words." }), { beforeWrite: () => false });
    const thrown = store.updateSeriesDoc((d) => mergeEpisodePatch(d, "ep-1", { text: "Delta." }, { text: "Alpha words." }), { beforeWrite: () => { throw new Error("no"); } });
    check(!refusedCopy.ok && !thrown.ok && /Notes/.test(refusedCopy.error) && tabs.map.get(KEYS.series) === before, "when the copy into Notes is refused (or fails), the save is not made and the stored text stays", show(refusedCopy.error));
    // Notes from two tabs: each saves onto what is stored now, so neither overwrites the other.
    tabs.map.set(KEYS.notes, "");
    const na = store.saveNotes({ base: "", mine: "From tab A." });
    const nb = store.saveNotes({ base: "", mine: "From tab B." });
    const nAgain = store.saveNotes({ base: na.notes, mine: na.notes });
    check(na.ok && nb.ok && tabs.map.get(KEYS.notes) === "From tab A.From tab B." && nb.notes === tabs.map.get(KEYS.notes) && nAgain.ok && nAgain.notes === "From tab A.From tab B.",
      "Notes typed in two tabs: the second save adds to the first instead of replacing it, and a tab with nothing new writes nothing", show(tabs.map.get(KEYS.notes)));
    const ap = store.appendToNotes("An entry.");
    check(ap.ok && tabs.map.get(KEYS.notes) === "From tab A.From tab B.\n\nAn entry." && ap.notes === tabs.map.get(KEYS.notes), "appendToNotes adds an entry at the end of the stored Notes");
    tabs.blocked = true;
    const blockedNotes = [store.saveNotes({ base: "", mine: "x" }), store.appendToNotes("y")];
    tabs.blocked = false;
    check(blockedNotes.every((r) => !r.ok && r.notes === null) && tabs.map.get(KEYS.notes) === "From tab A.From tab B.\n\nAn entry.", "Notes that can't be read are not written over");
    const full = fakeStorage(tabs.used() + 5);
    for (const [k, v] of tabs.map) full.map.set(k, v);
    window.localStorage = full;
    const fullNotes = store.appendToNotes("A long entry that does not fit.");
    const fullSave = save("ep-1", "text", "Epsilon.", "Alpha words.");
    check(!fullNotes.ok && fullNotes.notes === "From tab A.From tab B.\n\nAn entry." && !fullSave.ok && full.map.get(KEYS.series) === tabs.map.get(KEYS.series),
      "a full browser refuses the copy into Notes, so the conflicting save is not made either (nothing lost, NOT SAVED shows)", show(fullSave.error));
    window.localStorage = ls;
  }

  let asked = 0;
  Object.defineProperty(globalThis, "navigator", { value: { storage: { persisted: async () => false, persist: async () => { asked++; return true; } } }, configurable: true });
  const [p1, p2] = await Promise.all([store.persist(), store.persist()]);
  check(p1 === true && p2 === true && asked === 1, "persist asks the browser once per page", show({ p1, p2, asked }));
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
