// The history as changes (mcp/history.mjs): diff and apply, and the history kept newest whole with older entries as
// diffs. Run: npm run test:history
import { isDeepStrictEqual } from "node:util";
import { same, diff, apply, encodeEntry, decodeHistory, historyEntries, needsCompaction, compactHistory, pushHistory, isDiffEntry, entryMeta } from "./history.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);
// apply(diff(a, b), a) deep-equals b, a is left as it was, and the diff survives a trip through JSON (it is stored).
const roundTrips = (a, b) => {
  const before = JSON.stringify(a);
  const d = diff(a, b);
  const stored = d === undefined ? undefined : JSON.parse(JSON.stringify(d));
  const got = apply(stored, JSON.parse(JSON.stringify(a)));
  return isDeepStrictEqual(JSON.parse(JSON.stringify(got ?? null)), JSON.parse(JSON.stringify(b ?? null))) && JSON.stringify(a) === before;
};

// A seeded random source, so a failure can be run again.
function rng(seed) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) >>> 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
const VOCAB = "the harbor lamp was dark and Sera waited by the pier while rain came in off the grey water she counted the boats".split(" ");
const prose = (r, words) => {
  const out = [];
  for (let i = 0; i < words; i++) out.push(VOCAB[Math.floor(r() * VOCAB.length)] + (i % 14 === 13 ? ".\n\n" : ""));
  return out.join(" ").replace(/ \n\n /g, "\n\n");
};
const plan = (n) => ({ idea: { title: `Episode ${n}`, setup: "Sera waits.", stakes: "The lamp.", cliff: "The door opens." }, scenes: [{ n: 1, place: "The pier", beats: ["She waits", "The boat comes in"] }], range: "1,500–1,800 words", chosenAt: "2026-12-01T00:00:00.000Z" });
const episodes = (r, count, words) => Array.from({ length: count }, (_, i) => ({ id: `ep-${i + 1}`, title: `Episode ${i + 1}`, text: prose(r, words), plan: plan(i + 1), aiReview: null, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" }));
const ledger = (eps) => ({
  states: eps.flatMap((e) => Array.from({ length: 6 }, (_, k) => ({ name: `Person ${k + 1}`, asOf: e.id, text: `As of ${e.id}, person ${k + 1} holds the lamp key and has not spoken to Sera since the storm.` }))),
  threads: eps.flatMap((e) => Array.from({ length: 3 }, (_, k) => ({ id: `${e.id}-t${k + 1}`, what: `Thread ${k + 1} opened in ${e.id}: who lit the lamp?`, opened: e.id, due: null, closed: null }))),
});
const board = { name: "Harbor Lights", answers: { idea: "A lamp keeper's daughter.", characters: "Sera Voss, wants the truth.", cast: "Mara, a friend", world: "A harbor town", tone: "Quiet", themes: "Truth" } };
const bible = [{ id: 1, name: "Sera Voss", aka: "Sera", note: "The lead" }, { name: "Mara Ellison" }, { id: "b3", name: "Pier Six" }];

// ---------- same ----------
check(same({ a: 1, b: [1, { c: "x" }] }, { b: [1, { c: "x" }], a: 1 }) && !same({ a: 1 }, { a: 1, b: 2 }) && same({ a: 1, b: undefined }, { a: 1 })
  && !same([1, 2], [2, 1]) && !same(null, {}) && !same([], {}) && same("x", "x") && !same(1, "1"),
"same: key order does not matter, undefined fields are absent, list order matters, null and [] are not {}");

// ---------- diff and apply on the series' parts ----------
{
  const r = rng(7);
  const eps = episodes(r, 5, 300);
  const a = { episodes: eps };
  const edited = eps.map((e, i) => (i === 2 ? { ...e, text: e.text.slice(0, 400) + " A gull cried once. " + e.text.slice(400) } : e));
  const appended = eps.map((e, i) => (i === 4 ? { ...e, text: e.text + "\n\nThe tide turned." } : e));
  const prepended = eps.map((e, i) => (i === 0 ? { ...e, text: "Before dawn. " + e.text } : e));
  const added = [...eps, { id: "ep-6", title: "Six", text: "New.", plan: null, aiReview: null, createdAt: null, updatedAt: null }];
  const removed = eps.filter((e) => e.id !== "ep-3");
  const reordered = [eps[4], ...eps.slice(0, 4)];
  const renamed = eps.map((e, i) => (i === 1 ? { ...e, title: "The Second" } : e));
  const replanned = eps.map((e, i) => (i === 3 ? { ...e, plan: { ...e.plan, scenes: [...e.plan.scenes, { n: 2, place: "The house", beats: ["Mara knocks"] }] } } : e));
  const reviewed = eps.map((e, i) => (i === 0 ? { ...e, aiReview: { tier1: [{ id: "a", label: "Pace", why: "Holds", status: "open" }], by: "assistant", at: 1, baseVersion: 3, reviewedLen: 10, reviewedHash: 99 } } : e));
  const rekeyed = eps.map((e, i) => (i === 0 ? { ...e, id: "ep-x" } : e));
  const allNew = episodes(rng(8), 5, 300);
  const cases = { edited, appended, prepended, added, removed, reordered, renamed, replanned, reviewed, rekeyed, allNew, empty: [] };
  const bad = Object.entries(cases).filter(([, eps2]) => !roundTrips(a, { episodes: eps2 }) || !roundTrips({ episodes: eps2 }, a)).map(([k]) => k);
  check(bad.length === 0, "episodes: apply(diff(a, b), a) deep-equals b, both ways, for a passage added, an append, a prepend, an episode added, removed, reordered, renamed, replanned, reviewed, rekeyed, all replaced and none left", show(bad));
  const one = diff({ episodes: eps }, { episodes: edited });
  check(JSON.stringify(one).length < 200 && one.set.episodes.op === "arr" && one.set.episodes.each.filter(Boolean).length === 1,
    "a passage added to one episode is a diff of that episode's text alone (under 200 characters, not the episode)", `${JSON.stringify(one).length}: ${JSON.stringify(one).slice(0, 200)}`);
}
{
  const r = rng(11);
  const eps = episodes(r, 4, 50);
  const l = ledger(eps);
  const rowAdded = { ...l, states: [...l.states.slice(0, 7), { name: "Person 9", asOf: "ep-2", text: "New." }, ...l.states.slice(7)] };
  const rowGone = { ...l, threads: l.threads.filter((t) => t.id !== "ep-2-t2") };
  const rowEdited = { ...l, threads: l.threads.map((t) => (t.id === "ep-1-t1" ? { ...t, closed: "ep-3" } : t)) };
  const textEdited = { ...l, states: l.states.map((s, i) => (i === 3 ? { ...s, text: s.text.replace("storm", "second storm") } : s)) };
  const cleared = { states: [], threads: [] };
  const bad = Object.entries({ rowAdded, rowGone, rowEdited, textEdited, cleared, none: null }).filter(([, b]) => !roundTrips({ ledger: l }, { ledger: b }) || !roundTrips({ ledger: b }, { ledger: l })).map(([k]) => k);
  check(bad.length === 0, "ledger: round trips both ways for a state row added, a thread removed, a thread closed, a state's text edited, a cleared ledger and none", show(bad));
}
{
  const boardCases = {
    answer: { ...board, answers: { ...board.answers, tone: "Tense" } },
    added: { ...board, answers: { ...board.answers, extra: "x" } },
    gone: { ...board, answers: { idea: board.answers.idea } },
    renamed: { ...board, name: "Harbor Lights II" },
    blank: { name: "", answers: {} },
  };
  const bibleCases = {
    added: [...bible, { name: "The Lamp" }],
    aka: bible.map((e, i) => (i === 0 ? { ...e, aka: "Sera, S." } : e)),
    gone: bible.slice(1),
    numberId: bible.map((e, i) => (i === 1 ? { ...e, id: 42 } : e)),
    note: bible.map((e, i) => (i === 2 ? { ...e, note: "Where the lamp is" } : e)),
    empty: [],
  };
  const badBoard = Object.entries(boardCases).filter(([, b]) => !roundTrips({ board }, { board: b }) || !roundTrips({ board: b }, { board })).map(([k]) => k);
  const badBible = Object.entries(bibleCases).filter(([, b]) => !roundTrips({ bible }, { bible: b }) || !roundTrips({ bible: b }, { bible })).map(([k]) => k);
  check(badBoard.length === 0 && badBible.length === 0, "board and bible: round trips both ways (an answer changed, added, removed, the name, a blank board; a bible entry added, its aka, removed, a number id, a note, an empty bible)", show({ badBoard, badBible }));
}
{
  const long = "A".repeat(80);
  const emoji = `${long}\u{1F30A} the tide ${long}`;
  const pairs = [
    [emoji, emoji.replace("\u{1F30A}", "\u{1F30B}")], // the two emoji share their high surrogate
    [emoji, emoji.replace("\u{1F30A}", "")],
    [`${long}\u{1F30A}`, `${long}\u{1F30A}\u{1F30A}`],
    ["short", "shorter"], ["", long], [long, ""], [long, long + long],
  ];
  const bad = pairs.map(([a, b], i) => [i, roundTrips({ t: a }, { t: b }) && roundTrips({ t: b }, { t: a })]).filter(([, ok]) => !ok).map(([i]) => i);
  const d = diff(emoji, emoji.replace("\u{1F30A}", "\u{1F30B}"));
  const halves = d.op === "str" && [...d.v].every((ch) => ch.length === 2 || !/[\uD800-\uDFFF]/.test(ch));
  check(bad.length === 0 && halves, "text: round trips with emoji at the cut, and a cut never splits a surrogate pair (the stored middle is whole characters)", show({ bad, d }));
}
{
  const types = [[{ a: [1] }, { a: { b: 1 } }], [{ a: null }, { a: { b: 1 } }], [{ a: 1 }, { a: "1" }], [[1, 2, 3], { x: 1 }], [null, [1]], [{ a: [null, 1] }, { a: [1, null] }], [{ c: null }, { c: { name: "Brief" } }]];
  const bad = types.map(([a, b], i) => [i, roundTrips(a, b) && roundTrips(b, a)]).filter(([, ok]) => !ok).map(([i]) => i);
  check(bad.length === 0 && diff({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }) === undefined && diff({ a: 1, u: undefined }, { a: 1 }) === undefined,
    "a change of kind (list to object, null to object, number to text) round trips; equal values (any key order, undefined fields) have no diff", show(bad));
}

// Random series and random edits: every diff round trips. Seeded; the seed of a failure is printed.
{
  const fails = [];
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed);
    const pick = (list) => list[Math.floor(r() * list.length)];
    const a = { board, bible, episodes: episodes(r, 1 + Math.floor(r() * 6), 20 + Math.floor(r() * 120)), currentEpisodeId: "ep-1", ledger: null, contest: null };
    a.ledger = r() < 0.5 ? ledger(a.episodes) : null;
    let b = JSON.parse(JSON.stringify(a));
    for (let k = 0, edits = 1 + Math.floor(r() * 5); k < edits; k++) {
      const what = pick(["text", "insert", "remove", "swap", "title", "ledger", "bible", "board", "current", "contest"]);
      const i = Math.floor(r() * b.episodes.length);
      if (what === "text") { const e = b.episodes[i]; const at = Math.floor(r() * (e.text.length + 1)); const cut = Math.floor(r() * 40); e.text = e.text.slice(0, at) + prose(r, Math.floor(r() * 30)) + e.text.slice(at + cut); }
      if (what === "insert") b.episodes.splice(i, 0, { id: `ep-n${seed}-${k}`, title: "New", text: prose(r, 40), plan: null, aiReview: null, createdAt: null, updatedAt: null });
      if (what === "remove" && b.episodes.length > 1) b.episodes.splice(i, 1);
      if (what === "swap" && b.episodes.length > 1) { const j = Math.floor(r() * b.episodes.length); [b.episodes[i], b.episodes[j]] = [b.episodes[j], b.episodes[i]]; }
      if (what === "title") b.episodes[i].title = prose(r, 3);
      if (what === "ledger") b.ledger = b.ledger && r() < 0.7 ? { ...b.ledger, states: b.ledger.states.filter(() => r() < 0.9) } : ledger(b.episodes);
      if (what === "bible") b.bible = r() < 0.5 ? [...b.bible, { name: prose(r, 2) }] : b.bible.slice(1);
      if (what === "board") b.board = { ...b.board, answers: { ...b.board.answers, tone: prose(r, 4) } };
      if (what === "current") b.currentEpisodeId = b.episodes[i].id;
      if (what === "contest") b.contest = b.contest ? null : { name: "Spring", wordTarget: 100000 };
    }
    if (!roundTrips(a, b) || !roundTrips(b, a)) fails.push(seed);
  }
  check(fails.length === 0, "300 random series with up to five random edits each (text, episodes added, removed, swapped, titles, ledger, bible, board, current episode, contest): every diff round trips both ways", show(fails));
}

// apply refuses a diff that does not fit what it is applied to, instead of building a wrong series.
{
  const a = { text: "x".repeat(1000), list: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ n, note: "a note long enough to be worth a diff" })) };
  const d = diff(a, { text: "x".repeat(500) + "y" + "x".repeat(500), list: a.list.map((r, i) => (i === 4 ? { ...r, n: 99 } : r)) });
  const throws = (fn) => { try { fn(); return false; } catch (e) { return /does not fit/.test(e.message); } };
  check(throws(() => apply(d, { ...a, text: "x".repeat(999) })) && throws(() => apply(d, { ...a, list: a.list.slice(1) })) && throws(() => apply({ op: "nope" }, a)) && throws(() => apply(d, null)),
    "apply refuses a diff on a text or list of another length, an unknown op, or the wrong kind of value");
}

// ---------- the history ----------
// Twenty-one states of a series, each one edit after the last (the way commit() makes them), newest first.
const states = (() => {
  const r = rng(99);
  let s = { version: 0, board, bible, episodes: episodes(r, 6, 200), currentEpisodeId: "ep-1", ledger: null, contest: null, at: "2026-12-01T00:00:00.000Z", by: "writer" };
  const out = [s];
  for (let v = 1; v <= 21; v++) {
    const eps = s.episodes.map((e, i) => (i === v % 6 ? { ...e, text: `${e.text}\n\nSave ${v}: ${prose(r, 25)}` } : e));
    s = { ...s, version: v, episodes: eps, at: `2026-12-01T00:${String(v).padStart(2, "0")}:00.000Z`, by: v % 2 ? "assistant" : "writer", ...(v === 5 ? { note: "restored from history:2", preRestore: "series.pre-restore-x.json" } : {}), ...(v === 7 ? { ledger: ledger(eps) } : {}) };
    if (v !== 5) delete s.note, delete s.preRestore;
    out.push(s);
  }
  return out.reverse();
})();
{
  const full = states.slice(0, 20);
  const c = compactHistory(full);
  const decoded = historyEntries(c.history);
  check(needsCompaction(full) && c.changed && !isDiffEntry(c.history[0]) && c.history.slice(1).every(isDiffEntry) && !needsCompaction(c.history)
    && decoded.length === 20 && decoded.every((e, i) => isDeepStrictEqual(e, full[i])),
  "compactHistory: a history of 20 whole entries becomes the newest whole and 19 diffs, and rebuilding gives back every entry exactly", show(decoded.map((e, i) => isDeepStrictEqual(e, full[i]))));
  const meta = c.history[15];
  check(meta.of === full[15].version && meta.by === full[15].by && meta.at === full[15].at && !("episodes" in meta) && c.history.find((h) => h.of === 5)?.note === "restored from history:2"
    && isDeepStrictEqual(entryMeta(meta), { version: full[15].version, at: full[15].at, by: full[15].by }) && entryMeta(c.history[0]).version === full[0].version,
    "a diff entry keeps its version (as of), by, at and note beside its patch, and entryMeta reads them from a diff entry or a whole one without rebuilding", show(Object.keys(meta)));
  // A connector from before this change reads only history entries with an integer version (dc7afec,
  // listRestorePoints and sourceParts), so a diff entry must have none at the top: it is passed over, not read as an
  // entry with no episodes and no ledger that a restore could take.
  check(c.history.slice(1).every((h) => h.kind === "diff" && !("version" in h) && !("diff" in h) && Number.isInteger(h.of) && typeof h.base === "string" && typeof h.patch?.op === "string")
    && c.history.filter((h) => Number.isInteger(h.version)).length === 1,
  "a diff entry is { kind: \"diff\", of, at, by, note, base, patch } with no top-level version, so only the newest (whole) entry has one", show(Object.keys(c.history[1])));
  const again = compactHistory(c.history);
  check(!again.changed && isDeepStrictEqual(again.history, c.history), "compacting a compacted history changes nothing");
  const before = JSON.stringify(full).length;
  const after = JSON.stringify(c.history).length;
  check(after * 5 < before, "the compacted history of a six-episode series is under a fifth of the whole one", `${before} -> ${after}`);
}
{
  // pushHistory: the way commit() adds an entry; 20 entries at most, the oldest goes.
  let h = [];
  for (let i = states.length - 1; i >= 0; i--) h = pushHistory(states[i], h, 20);
  const decoded = historyEntries(h);
  check(h.length === 20 && !isDiffEntry(h[0]) && h.slice(1).every(isDiffEntry) && decoded.every((e, i) => isDeepStrictEqual(e, states[i])),
    "pushHistory: 22 changes leave 20 entries, newest whole, the rest diffs, each rebuilt exactly", show(decoded.map((e, i) => isDeepStrictEqual(e, states[i]))));
}
{
  // An older connector (from before this) puts a whole entry in front of a compacted history: the chain still holds
  // (each diff is against the entry just newer), and compactHistory rewrites only the whole entry under the newest.
  const c = compactHistory(states.slice(1, 21)).history;
  const mixed = [states[0], ...c].slice(0, 20);
  const decoded = historyEntries(mixed);
  const fixed = compactHistory(mixed);
  check(decoded.every((e, i) => isDeepStrictEqual(e, states[i])) && needsCompaction(mixed) && fixed.changed && fixed.history.slice(1).every(isDiffEntry)
    && historyEntries(fixed.history).every((e, i) => isDeepStrictEqual(e, states[i])),
  "a whole entry an older connector put in front reads correctly, and compactHistory rewrites it as a diff");
}
{
  // A damaged diff: that entry and the diffs after it are not ok (their base is unknown), the ones before still read,
  // and a whole entry further down reads again. compactHistory keeps what it can't rebuild as it was.
  const c = compactHistory(states.slice(0, 8)).history.map((h) => ({ ...h }));
  c[3] = { ...c[3], patch: { op: "obj", set: { episodes: { op: "arr", n: 999, p: 0, s: 0, put: [] } } } };
  const withWhole = [...c.slice(0, 6), states[6], encodeEntry(states[6], states[7])];
  const dec = decodeHistory(withWhole);
  const kept = compactHistory(withWhole);
  check(dec.map((d) => d.ok).join() === "true,true,true,false,false,false,true,true" && /does not fit/.test(dec[3].error) && /could not be read/.test(dec[4].error)
    && kept.history[3] === withWhole[3] && kept.history[4] === withWhole[4] && kept.history[5] === withWhole[5] && kept.history[6] === withWhole[6] && isDiffEntry(kept.history[7]),
  "a damaged diff: it and the diffs after it read as unreadable (not as a wrong series), entries before it and a whole one after still read, and compacting keeps the damaged ones as they were", show(dec.map((d) => d.ok)));
  const v1 = { version: 1, board: { name: "A", answers: {} } };
  check(decodeHistory([null, v1, encodeEntry(v1, { version: 0, board: { name: "B", answers: {} } })]).map((d) => d.ok).join() === "false,true,true"
    && decodeHistory([v1, { kind: "diff", of: 0, patch: { op: "obj" } }]).map((d) => d.ok).join() === "true,false" && decodeHistory([v1, { version: 0, diff: { op: "obj" } }]).map((d) => d.ok).join() === "true,false" && historyEntries("not a list").length === 0,
  "an entry that is not an object is passed over as unreadable; a diff entry with no base is unreadable; a history that is not a list has no entries");
}
{
  // A diff is applied only to the entry it was stored against (its base, a fingerprint of that entry). Here the newest
  // whole entry was lost (deleted by hand), so the diff entry left in front has nothing to rebuild from. The next change
  // puts a new whole entry in front: the old diff must not be rebuilt against it (its board-only diff would fit any
  // entry), so it and the diffs under it stay unreadable, and no restore can take a wrong series from them.
  const board1 = { version: 1, board: { name: "One", answers: { tone: "Quiet" } }, episodes: [{ id: "e", text: "x".repeat(200) }] };
  const board2 = { version: 2, board: { name: "Two", answers: { tone: "Quiet" } }, episodes: [{ id: "e", text: "x".repeat(200) }] };
  const board3 = { version: 3, board: { name: "Three", answers: { tone: "Loud" } }, episodes: [{ id: "e", text: "y".repeat(201) }] };
  const h = [board3, encodeEntry(board3, board2), encodeEntry(board2, board1)];
  const lost = h.slice(1); // the newest whole entry deleted by hand
  const pushed = pushHistory({ version: 4, board: { name: "Four", answers: { tone: "Loud" } }, episodes: board3.episodes }, lost, 20);
  const dec = decodeHistory(pushed);
  check(decodeHistory(h).every((d) => d.ok) && dec.map((d) => d.ok).join() === "true,false,false" && /another entry/.test(dec[1].error) && historyEntries(pushed).length === 1,
    "a diff left in front with its base gone is not rebuilt against the new entry pushed in front of it: it and the diffs under it stay unreadable", show(dec.map((d) => [d.ok, d.error])));
  const edited = [{ ...board3, board: { ...board3.board, name: "Three, edited" } }, ...h.slice(1)];
  check(decodeHistory(edited).map((d) => d.ok).join() === "true,false,false", "an entry edited by hand above a diff makes that diff (and those under it) unreadable instead of rebuilding a wrong one");
}
{
  // Keys named like Object's own properties are data: added, changed, removed and rebuilt like any other key.
  const odd = (extra) => JSON.parse(`{"name":"Spring","rules":{"a":1${extra}}}`);
  const pairs = [
    [odd(""), odd(',"constructor":"x","toString":"y"')],
    [odd(',"valueOf":"v","hasOwnProperty":"h"'), odd(',"valueOf":"w"')],
    [odd(""), odd(',"__proto__":{"polluted":true}')],
    [odd(',"__proto__":{"a":1}'), odd(',"__proto__":{"a":2}')],
  ];
  const bad = pairs.map(([a, b], i) => [i, roundTrips({ contest: a }, { contest: b }) && roundTrips({ contest: b }, { contest: a })]).filter(([, ok]) => !ok).map(([i]) => i);
  const rebuilt = apply(JSON.parse(JSON.stringify(diff(pairs[2][0], pairs[2][1]))), pairs[2][0]);
  check(bad.length === 0 && Object.getPrototypeOf(rebuilt.rules) === Object.prototype && Object.prototype.hasOwnProperty.call(rebuilt.rules, "__proto__") && ({}).polluted === undefined,
    "keys named constructor, toString, valueOf, hasOwnProperty or __proto__ round trip as data (no key dropped, no prototype set)", show(bad));
}

{
  // The shape this branch first wrote (version at the top, the patch under diff) is read, and compactHistory rewrites
  // it to diff entries with no top-level version, rebuilding every entry exactly.
  const draft = compactHistory(states.slice(0, 8)).history.map((h, i) => {
    if (i === 0) return h;
    const { kind: _k, of, patch, ...rest } = h;
    return { version: of, ...rest, diff: patch };
  });
  const fixed = compactHistory(draft);
  check(historyEntries(draft).every((e, i) => isDeepStrictEqual(e, states[i])) && needsCompaction(draft) && fixed.changed
    && fixed.history.slice(1).every((h) => h.kind === "diff" && !("version" in h)) && historyEntries(fixed.history).every((e, i) => isDeepStrictEqual(e, states[i])) && !needsCompaction(fixed.history),
  "a history in the first diff shape ({ version, base, diff }) reads, and compactHistory rewrites it to diff entries with no top-level version, every entry rebuilt exactly");
}
{
  // The exactness check: a rewrite that would not rebuild every entry as it was is never used. Here the encoder drops
  // one episode's words from the stored change; compactHistory must keep the whole history as it was.
  const full = states.slice(0, 6);
  const lossy = (newer, older) => encodeEntry(newer, { ...older, episodes: older.episodes.map((e, i) => (i === 0 ? { ...e, text: `${e.text} (lost)` } : e)) });
  const r = compactHistory(full, lossy);
  const good = compactHistory(full);
  check(!r.changed && r.history === full && r.history.every((h) => !isDiffEntry(h)) && good.changed,
    "compactHistory keeps every whole entry as it was when a rewritten entry would not rebuild exactly (here a lossy encoder)", show({ changed: r.changed, kinds: r.history.map((h) => (isDiffEntry(h) ? "d" : "w")).join("") }));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
