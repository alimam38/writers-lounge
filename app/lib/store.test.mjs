// Checks the studio's key registry (lib/store-core.mjs) and the browser wrapper (app/store.js) against a fake
// localStorage, including a full one. store.js is a client module, but it touches window only when called, so Node
// can import it (Node 22.7 or newer reads a .js file with import syntax as a module). Run: npm run test:store
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { KEYS, SPEC, DURABLE, ALL_KEYS, serialize, deserialize, validate, boardKey, hasAnswers, byteLength, isKnown, answerCount, planArchive, shouldAdopt } from "./store-core.mjs";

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
  const audited = ["storyline-episode-1", "storyline-episode-1-title", "storyline-episode-1-status", "storyline-notes", "storyline-settings", "storyline-ownership", "storyline-storyboard", "storyline-bible", "storyline-plan", "storyline-draft-request", "storyline-assistant-link", "storyline-link-sync", "storyline-ai-review-status", "storyline-ai-sanctioned-hash", "storyline-episodes", "storyline-voice", "storyline-laser-seen", "storyline-tip-seen", "storyline-recent-chats", "storyline-demo-user"];
  check(audited.every(isKnown) && isKnown("storyline-storyboard-prev"), "the registry holds every key the studio writes, plus the kept previous storyboard", show(audited.filter((k) => !isKnown(k))));
  check(DURABLE.includes(KEYS.episode) && DURABLE.includes(KEYS.notes) && DURABLE.includes(KEYS.storyboardPrev) && !DURABLE.includes(KEYS.assistantLink) && !DURABLE.includes(KEYS.linkSync) && !DURABLE.includes(KEYS.draftRequest),
    "durable keys are the writer's work; the link switch, link bookkeeping and the open draft request are not", show(DURABLE));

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
  check(store.write(KEYS.episode, "Once upon a time.") === true && ls.map.get(KEYS.episode) === "Once upon a time.", "write stores text and returns true");
  check(store.write(KEYS.bible, [{ id: "b1", name: "Mara" }]) && store.read(KEYS.bible)[0].name === "Mara", "write and read round-trip JSON");
  check(store.read(KEYS.plan, "fallback") === "fallback", "read gives the fallback for a missing key");
  ls.map.set(KEYS.settings, "{broken");
  check(store.read(KEYS.settings, { ok: 1 }).ok === 1, "read gives the fallback for broken JSON");
  check(store.write(KEYS.notes, "x".repeat(1000)) === false && !ls.map.has(KEYS.notes), "a full browser makes write return false (no throw), and nothing is half-written");
  check(store.write("storyline-unknown", "x") === false, "a key outside the registry can't be written");
  check(store.write(KEYS.plan, null) === true && !ls.map.has(KEYS.plan), "write(key, null) removes it");
  const strictMissing = store.readRawStrict(KEYS.plan);
  check(strictMissing.ok && strictMissing.raw === null && store.readRawStrict(KEYS.episode).raw === "Once upon a time." && !store.readRawStrict("storyline-unknown").ok,
    "readRawStrict tells a missing key from a stored one and refuses an unknown key");
  ls.map.set(KEYS.settings, "{broken");
  check(store.writeRaw(KEYS.voice, "rowan") && ls.map.get(KEYS.voice) === "rowan" && !store.writeRaw(KEYS.voice, null) && !store.writeRaw("storyline-unknown", "x"),
    "writeRaw puts a raw string back for a known key only");
  check(store.writeRaw(KEYS.notes, "y".repeat(1000)) === false, "writeRaw on a full browser returns false (no throw)");
  ls.map.delete(KEYS.voice);
  ls.map.set(KEYS.assistantLink, "1");
  const snap = store.snapshot();
  check(snap[KEYS.episode] === "Once upon a time." && snap[KEYS.settings] === "{broken" && !(KEYS.assistantLink in snap) && !(KEYS.plan in snap), "snapshot holds the durable keys present, raw as stored, and leaves the link switch out", show(Object.keys(snap)));
  const seen = [];
  const stop = store.subscribe((e) => seen.push(e.key));
  listeners.forEach(([t, h]) => t === "storage" && h({ key: KEYS.episode, oldValue: "a", newValue: "b" }));
  listeners.forEach(([t, h]) => t === "storage" && h({ key: "someone-else", oldValue: "a", newValue: "b" }));
  stop();
  check(seen.length === 1 && seen[0] === KEYS.episode && listeners.length === 0, "subscribe passes on the studio's own keys from other tabs, and stops when asked", show(seen));
  ls.blocked = true;
  let threw = false;
  let results;
  try { results = [store.write(KEYS.episode, "x"), store.read(KEYS.episode, "fb"), store.remove(KEYS.episode), Object.keys(store.snapshot()).length, store.readRawStrict(KEYS.episode).ok, store.writeRaw(KEYS.episode, "x")]; } catch { threw = true; }
  check(!threw && results[0] === false && results[1] === "fb" && results[2] === false && results[3] === 0 && results[4] === false && results[5] === false,
    "blocked storage never throws: write, remove and writeRaw say false, read gives the fallback, readRawStrict says it could not read", show(results));
  ls.blocked = false;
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
