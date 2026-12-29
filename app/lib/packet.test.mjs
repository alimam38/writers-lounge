// The drafting packet: as of this episode only. Run: npm run test:packet
import { isDeepStrictEqual } from "node:util";
import { cappedRows, cleanLedger, cleanPublishProgress, progressProblems, PROGRESS_REFUSED, connectorLedger, EMPTY_LEDGER_JSON, ENDING_WORDS, episodePacket, fullEpisodes, fullEpisodesByRow, ledgerHadOnConnect, ledgerIds, ledgerProblems, ledgerUnsent, mergeLedgerIn, sendableLedger, STATE_MAX, STATE_PER_EPISODE, STATES_MAX, THREADS_PER_EPISODE, THREADS_MAX } from "./packet.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);
const same = isDeepStrictEqual;

const words = (n, mark) => Array.from({ length: n }, (_, i) => (i === 0 && mark ? mark : `w${i + 1}`)).join(" ");
const plan = { idea: { title: "The yard", setup: "s", stakes: "t", cliff: "the lamp stays dark" }, scenes: [{ n: 1, place: "The yard", beats: ["She waits"] }], range: "1,500–1,800 words" };
const ep = (id, text, extra = {}) => ({ id, title: id, text, plan: extra.plan ?? null });

const series = {
  episodes: [
    ep("ep-1", words(200, "OPENING"), { plan }),
    ep("ep-2", "She is on the pier.", { plan: { ...plan, idea: { ...plan.idea, title: "The pier" } } }),
    ep("ep-3", "Later."),
  ],
  ledger: {
    states: [
      { name: "Sera Voss", asOf: "ep-1", text: "Kinetic Pulse was fired once. Ten minutes before it can fire again." },
      { name: "Sera Voss", asOf: "ep-2", text: "The cooldown has passed. Kinetic Pulse is ready." },
      { name: "Sera Voss", asOf: "ep-3", text: "She is spent. Kinetic Pulse cannot fire." },
      { name: "Mara Ellison", asOf: "ep-1", text: "On the night pier. No tier is named." },
    ],
    threads: [
      { id: "lamp", what: "The lamp on pier six is dark.", opened: "ep-1", due: "ep-2", closed: null },
      { id: "door", what: "The man has not answered his door.", opened: "ep-1", due: "ep-1", closed: "ep-1" },
      { id: "wire", what: "Someone on the wire is naming a tier.", opened: "ep-3", due: "ep-3", closed: null },
      { id: "rain", what: "The rain has not stopped.", opened: "ep-1", due: "ep-3", closed: null },
    ],
  },
};

const ids = series.episodes.map((e) => e.id);
check(ledgerProblems(series.ledger, ids).length === 0, "a sound ledger has no problems", show(ledgerProblems(series.ledger, ids)));
const cleaned = cleanLedger(series.ledger);
check(cleaned.states[0].name === "Sera Voss" && cleaned.threads[0].due === "ep-2" && cleaned.threads[1].closed === "ep-1", "cleanLedger keeps name, due and closed");

const bad = ledgerProblems({ states: [{ name: "", asOf: "nope", text: "" }, { name: "Sera Voss", asOf: "ep-1", text: "x" }, { name: "Sera Voss", asOf: "ep-1", text: "y" }], threads: [{ id: "a", what: "", opened: "ep-1" }] }, ids);
check(bad.some((p) => p.includes("name")) && bad.some((p) => p.includes("asOf")) && bad.some((p) => p.includes("repeats")) && bad.some((p) => p.includes("what")),
  "a ledger with a blank name, an unknown episode, a repeated state and a blank thread is refused", show(bad));

const first = episodePacket(series, "ep-1");
check(first.n === 1 && first.previous === null && same(first.plan, plan), "episode 1 has its plan and no previous ending", show(first.previous));
check(first.state.map((s) => s.name).sort().join(",") === "Mara Ellison,Sera Voss" && first.state.find((s) => s.name === "Sera Voss").text.includes("Ten minutes"),
  "episode 1 sees only state recorded at episode 1", show(first.state));
check(first.threads.map((t) => t.id).sort().join(",") === "door,lamp,rain" && first.threads.find((t) => t.id === "door").dueNow === true && first.threads.find((t) => t.id === "lamp").dueNow === false,
  "episode 1 still holds a thread that closes during episode 1, and a later thread is absent", show(first.threads));

const second = episodePacket(series, "ep-2");
const endingWords = second.previous.ending.split(/\s+/);
check(second.previous.episodeId === "ep-1" && second.previous.n === 1 && endingWords.length === ENDING_WORDS && endingWords[0] !== "OPENING" && second.previous.words === ENDING_WORDS,
  "episode 2 carries the previous episode's last 150 words, not its opening", show({ first: endingWords[0], n: endingWords.length }));
check(second.state.find((s) => s.name === "Sera Voss").asOf === "ep-2" && !second.state.some((s) => s.text.includes("spent")),
  "episode 2 uses the latest state up to itself and leaves episode 3's state out", show(second.state));
check(second.threads.map((t) => t.id).sort().join(",") === "lamp,rain" && second.threads.find((t) => t.id === "lamp").dueNow === true,
  "a thread closed on episode 1 is gone by episode 2; the one due now is marked", show(second.threads));
check(same(second.plan.idea.title, "The pier"), "the packet carries this episode's plan, not the previous one");

const half = sendableLedger({ states: [{ name: "Sera", asOf: "", text: "typing" }, { name: "Sera Voss", asOf: "ep-1", text: "Ready." }], threads: [{ id: "x", what: "", opened: "ep-1" }] }, ids);
check(half.states.length === 1 && half.states[0].text === "Ready." && half.threads.length === 0, "a half-typed card is left out of what gets stored", show(half));

// ---------- PR 14 review: the link never lets the connector's ledger delete the writer's rows ----------
const J = (l, i = ids) => JSON.stringify(sendableLedger(l, i));
const mine = { states: [{ name: "Sera Voss", asOf: "ep-1", text: "Typed before linking." }], threads: [] };

// 1. An older connector (started before the ledger) serves no ledger field. The PR read that as an empty ledger
// (s.ledger ?? empty), which replaced the writer's rows on the first adopt.
check(connectorLedger({ version: 3, episodes: [] }) === undefined && same(connectorLedger({ ledger: null }), { states: [], threads: [] }) && same(connectorLedger({ ledger: mine }), mine),
  "review 1: a body with no ledger field leaves the browser's ledger alone (undefined); null is an empty stored ledger", show(connectorLedger({ version: 3 })));

// 2. First link, or a reload: no record of what the connector had. The PR's rule (unsent only when a record exists)
// let the connector's ledger replace rows typed before linking or in the quiet window before a reload.
const prRule = ({ mine: m, had }) => typeof had === "string" && m !== had;
const empty = EMPTY_LEDGER_JSON;
check(prRule({ mine: J(mine), had: undefined }) === false && ledgerUnsent({ mine: J(mine), had: undefined, theirs: empty }) === true,
  "review 2: with no record, the writer's non-empty ledger is unsent and kept (the PR's rule let the connector's empty one replace it)");
check(ledgerUnsent({ mine: J(mine), had: undefined, theirs: J(mine) }) === false && ledgerUnsent({ mine: empty, had: undefined, theirs: J(mine) }) === false,
  "review 2: with no record, an equal ledger or an empty browser ledger takes the connector's");
check(ledgerUnsent({ mine: J(mine), had: empty, theirs: empty }) === true && ledgerUnsent({ mine: J(mine), had: J(mine), theirs: empty }) === false,
  "review 2: with a record, a change since the last send is unsent; no change takes the connector's (another tab removed the row)");

// 2b. The connector file rebuilt (blank, version 0) or gone back: this browser's record says the connector had the
// writer's rows, so with the record kept they would be replaced by its empty ledger. The link drops the record then.
check(ledgerUnsent({ mine: J(mine), had: J(mine), theirs: empty }) === false && ledgerUnsent({ mine: J(mine), had: undefined, theirs: empty }) === true,
  "review 2b: against a rebuilt connector the kept record would let its empty ledger win; with the record dropped the writer's rows go across");

// 3. A row naming an episode the connector does not have (restored away, removed in another browser, kept only here).
// The PR sent it, the connector refused the whole PUT (400) every turn, and the writer's words never went across.
// A reconnect for a missing open episode keeps the ledger's record: the ledger is still the connector's own, so a row
// removed here is not adopted back and a row not sent yet is still sent. Only a file that went back or starts blank
// drops it. The assistant link's reconnect paths pass pre for the missing episode, not only for a file that went back.
check(ledgerHadOnConnect({ version: 9, wentBack: false }) === "keep" && ledgerHadOnConnect({ version: 9 }) === "keep",
  "reconnect: an ordinary reconnect, including one for a missing open episode, keeps the ledger's record");
check(ledgerHadOnConnect({ version: 9, wentBack: true }) === undefined && ledgerHadOnConnect({ version: 0, wentBack: false }) === undefined,
  "reconnect: the record drops only when the connector's file went back or starts blank");
check(ledgerUnsent({ mine: J(mine), had: J(mine), theirs: J(mine) }) === false && ledgerUnsent({ mine: J(mine), had: J(mine), theirs: empty }) === false && ledgerUnsent({ mine: empty, had: J(mine), theirs: J(mine) }) === true,
  "reconnect: a kept record sends a removed row again, keeps an unsent row and does not adopt an unchanged one");
const docIds = ["ep-1", "ep-2", "ep-3"];
const withGone = { states: [{ name: "Sera Voss", asOf: "ep-3", text: "Spent." }, { name: "Mara", asOf: "ep-1", text: "On the pier." }], threads: [] };
check(ledgerProblems(sendableLedger(withGone, docIds), ["ep-1", "ep-2"]).length > 0,
  "review 3: the PR's ids (every browser episode) put an ep-3 row in the PUT, which the connector refuses whole");
const putIds = ledgerIds(docIds, ["ep-1", "ep-2"]);
check(same(putIds, ["ep-1", "ep-2"]) && ledgerProblems(sendableLedger(withGone, putIds), ["ep-1", "ep-2"]).length === 0 && sendableLedger(withGone, putIds).states.length === 1,
  "review 3: ledgerIds keeps only episodes the connector has, so the PUT is accepted and the ep-3 row is held back", show(putIds));
check(same(ledgerIds(docIds, ["ep-1"], { add: ["ep-2"], drop: ["ep-1"] }), ["ep-2"]) && same(ledgerIds(docIds, null), docIds),
  "review 3: episodes this PUT sends count, episodes it removes do not; before any read every browser episode counts");

// 4. Rows the link does not send (half-typed, over the limit, a repeat, naming an episode the connector lacks) were
// deleted from the browser the next time the connector's ledger arrived (the page kept half-typed cards only).
const long = "x".repeat(STATE_MAX + 1);
const local = {
  states: [{ name: "Sera Voss", asOf: "ep-1", text: "Kinetic Pulse fired." }, { name: "Theo", asOf: "ep-1", text: long }, { name: "Sera Voss", asOf: "ep-1", text: "A second note." }, { name: "Sera Voss", asOf: "ep-3", text: "Spent." }, { name: "", asOf: "ep-1", text: "" }],
  threads: [{ id: "t1", what: "Who holds the key", opened: "ep-1", due: null, closed: "" }, { id: "t2", what: "", opened: "ep-1" }],
};
const remote = sendableLedger(local, ["ep-1", "ep-2"]);
const prPage = { states: [...remote.states, ...local.states.filter((r) => !(r.name || "").trim() || !(r.text || "").trim() || !r.asOf)], threads: [...remote.threads, ...local.threads.filter((r) => !(r.what || "").trim() || !r.opened)] };
const merged = mergeLedgerIn(local, remote, ["ep-1", "ep-2"]);
check(prPage.states.length === 2 && !prPage.states.some((r) => r.text === long || r.asOf === "ep-3" || r.text === "A second note."),
  "review 4: the PR's page merge deleted the long row, the repeat and the ep-3 row", show(prPage.states.map((r) => r.text.slice(0, 12))));
check(merged.states.length === 5 && merged.states.some((r) => r.text === long) && merged.states.some((r) => r.asOf === "ep-3") && merged.states.some((r) => r.text === "A second note.") && merged.threads.length === 2,
  "review 4: mergeLedgerIn keeps every row the connector never had, and does not double the ones it has", show(merged));
check(same(mergeLedgerIn(merged, remote, ["ep-1", "ep-2"]), merged),
  "review 4: taking the same connector ledger again changes nothing (no growth on each poll)");
const removedThere = mergeLedgerIn({ states: [{ name: "Mara", asOf: "ep-1", text: "On the pier." }], threads: [] }, { states: [], threads: [] }, ["ep-1"]);
check(removedThere.states.length === 0, "review 4: a sent row the connector no longer has (removed in another tab) is removed here too");

// ---------- Row caps (docs/decisions/0003-ledger-row-cap.md): 6 states and 3 threads per episode, 400 and 200 in all ----------
check(STATE_PER_EPISODE === 6 && THREADS_PER_EPISODE === 3 && STATES_MAX === 400 && THREADS_MAX === 200, "the caps are 6 states and 3 threads per episode, 400 states and 200 threads in all");
const st = (n, asOf, tag = "s") => Array.from({ length: n }, (_, i) => ({ name: `${tag}${i + 1}`, asOf, text: `State ${i + 1}.` }));
const th = (n, opened, tag = "t") => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i + 1}`, what: `Thread ${i + 1}.`, opened, due: null, closed: null }));
const many = Array.from({ length: 80 }, (_, i) => `e${i + 1}`);
check(ledgerProblems({ states: st(6, "ep-1"), threads: th(3, "ep-1") }, ids).length === 0, "caps: 6 state rows and 3 threads on one episode are accepted", show(ledgerProblems({ states: st(6, "ep-1"), threads: th(3, "ep-1") }, ids)));
check(same(ledgerProblems({ states: st(7, "ep-1"), threads: [] }, ids), ["Episode ep-1 has more than 6 state rows"]), "caps: a 7th state row on one episode is refused, in plain words", show(ledgerProblems({ states: st(7, "ep-1"), threads: [] }, ids)));
check(same(ledgerProblems({ states: [], threads: th(4, "ep-2") }, ids), ["Episode ep-2 opens more than 3 threads"]), "caps: a 4th thread opened in one episode is refused, in plain words", show(ledgerProblems({ states: [], threads: th(4, "ep-2") }, ids)));
const fullStates = many.flatMap((e) => st(5, e, e)).slice(0, 400);
const fullThreads = many.flatMap((e) => th(3, e, e)).slice(0, 200);
check(ledgerProblems({ states: fullStates, threads: fullThreads }, many).length === 0, "caps: 400 state rows and 200 threads across the series are accepted");
check(same(ledgerProblems({ states: [...fullStates, ...st(1, "e80", "x")], threads: [...fullThreads, ...th(1, "e80", "x")] }, many), ["More than 400 state rows", "More than 200 threads"]),
  "caps: a 401st state row and a 201st thread are refused, in plain words", show(ledgerProblems({ states: [...fullStates, ...st(1, "e80", "x")], threads: [...fullThreads, ...th(1, "e80", "x")] }, many)));

// The browser holds the extras instead of sending a ledger the connector would refuse, counting in array order.
const over = { states: [...st(3, "ep-1"), { name: "half", asOf: "ep-1", text: "" }, ...st(4, "ep-1", "late"), ...st(2, "ep-2")], threads: [...th(5, "ep-1"), ...th(1, "ep-2", "u")] };
const sent = sendableLedger(over, ids);
check(ledgerProblems(sent, ids).length === 0 && same(sent.states.map((r) => r.name), ["s1", "s2", "s3", "late1", "late2", "late3", "s1", "s2"]) && same(sent.threads.map((r) => r.id), ["t1", "t2", "t3", "u1"]),
  "caps: sendableLedger sends the first 6 complete state rows and 3 threads per episode (a half-typed card does not use a place) and every other episode's", show(sent));
check(same(cappedRows(over, ids), { states: [7], threads: [3, 4], stop: { states: [], threads: [] } }), "caps: cappedRows names the held rows by index, for the STATE tab", show(cappedRows(over, ids)));
const seriesOver = { states: [...fullStates, ...st(1, "e80", "x")], threads: [...fullThreads, ...th(1, "e80", "x")] };
const seriesSent = sendableLedger(seriesOver, many);
check(seriesSent.states.length === 400 && seriesSent.threads.length === 200 && same(cappedRows(seriesOver, many), { states: [400], threads: [200], stop: { states: [400], threads: [200] } }),
  "caps: past the series stops the extra rows are held, named as held by the stop, and the 400 and 200 before them still go", show(cappedRows(seriesOver, many)));
// Review F2: a row past the series stop whose episode is also over its cap is held by the stop (that is named first).
const bothOver = { states: [...fullStates, ...st(7, "e80", "y")], threads: [] };
check(same(cappedRows(bothOver, many).stop.states, [400, 401, 402, 403, 404, 405, 406]), "caps: past the series stop the stop is the reason, even on an episode over its own cap", show(cappedRows(bothOver, many).stop));
const takenBack = mergeLedgerIn(over, sent, ids);
check(takenBack.states.length === over.states.length && takenBack.states.some((r) => r.name === "late4") && takenBack.threads.some((r) => r.id === "t4") && takenBack.threads.some((r) => r.id === "t5"),
  "caps: taking the connector's capped ledger keeps the held rows in the browser", show(takenBack));
check(same(mergeLedgerIn(takenBack, sent, ids), takenBack) && same(sendableLedger(takenBack, ids), sent), "caps: taking it again changes nothing, and the same rows are sent");
const roomMade = mergeLedgerIn(takenBack, { ...sent, states: sent.states.filter((r) => r.name !== "s1" || r.asOf !== "ep-1") }, ids);
check(sendableLedger(roomMade, ids).states.some((r) => r.name === "late4"), "caps: once a row is removed on the connector, the held row takes its place and is sent");

// ---------- Review F1: two tabs. A row another tab moved past a cap lives only in the saved ledger and that tab ----------
// The reviewer's case: A..F on ep-1 and X on ep-2. Tab 1 moves X to ep-1 (the 7th there, held) and saves; its next PUT
// leaves X out. Tab 2 still holds X@ep-2 in memory and last had A..F + X@ep-2 from the connector.
const S6 = ["A", "B", "C", "D", "E", "F"].map((n) => ({ name: n, asOf: "ep-1", text: `${n} text.` }));
const tab2 = { states: [...S6, { name: "X", asOf: "ep-2", text: "X text." }], threads: [] };
const saved1 = { states: [...S6, { name: "X", asOf: "ep-1", text: "X text." }], threads: [] };
const conn1 = sendableLedger(saved1, ids); // A..F: what tab 1 sent
const base2 = sendableLedger(tab2, ids); // A..F + X@ep-2: what tab 2 last had
const oldTake = mergeLedgerIn(tab2, conn1, ids);
check(!oldTake.states.some((r) => r.name === "X"), "F1: the take as it was (this tab's copy only) loses X, so writing it to the saved ledger deletes X", show(oldTake.states.map((r) => `${r.name}@${r.asOf}`)));
const take2 = mergeLedgerIn(tab2, conn1, ids, { stored: saved1, base: base2 });
check(same(take2.states.map((r) => `${r.name}@${r.asOf}`), ["A@ep-1", "B@ep-1", "C@ep-1", "D@ep-1", "E@ep-1", "F@ep-1", "X@ep-1"]),
  "F1: a held row in the saved ledger survives the take (X@ep-1 kept), and X@ep-2, which the connector had and no longer has, goes", show(take2.states.map((r) => `${r.name}@${r.asOf}`)));
check(same(sendableLedger(take2, ids), conn1) && same(mergeLedgerIn(take2, conn1, ids, { stored: take2, base: conn1 }), take2),
  "F1: after the take tab 2 sends nothing new (X stays held), and taking again changes nothing");
// A sendable row removed on the connector is dropped from the saved ledger too, not brought back from it.
const removed = { states: [S6[0], S6[1]], threads: [{ id: "k", what: "Key.", opened: "ep-1", due: null, closed: null }] };
const afterRemove = mergeLedgerIn(removed, { states: [S6[0]], threads: [] }, ids, { stored: removed, base: sendableLedger(removed, ids) });
check(same(afterRemove, { states: [S6[0]], threads: [] }), "F1: a sendable row (and thread) the connector had and removed is dropped, from this tab and from the saved ledger", show(afterRemove));
// A complete row another tab saved but has not sent yet (not on the connector, never on base) is not deleted by the take.
const unsentThere = { states: [S6[0], { name: "New", asOf: "ep-2", text: "Typed in tab 1." }], threads: [] };
const keptUnsent = mergeLedgerIn({ states: [S6[0]], threads: [] }, { states: [S6[0]], threads: [] }, ids, { stored: unsentThere, base: { states: [S6[0]], threads: [] } });
check(keptUnsent.states.some((r) => r.name === "New"), "F1: a complete row another tab saved and has not sent is kept (it was never on the connector)", show(keptUnsent));
// Order: the connector's rows in its order, then this tab's kept rows in theirs, then the saved ledger's; nothing doubled.
const blank = (asOf) => ({ name: "", asOf, text: "" });
const tabRows = { states: [blank("ep-1"), blank("ep-1"), { name: "Long", asOf: "ep-1", text: long }], threads: [] };
const savedRows = { states: [blank("ep-1"), blank("ep-1"), { name: "Long", asOf: "ep-1", text: long }, { name: "Gone", asOf: "ep-9", text: "Names a missing episode." }], threads: [] };
const ordered = mergeLedgerIn(tabRows, { states: [S6[1], S6[0]], threads: [] }, ids, { stored: savedRows, base: { states: [S6[1], S6[0]], threads: [] } });
check(same(ordered.states.map((r) => r.name || "(half)"), ["B", "A", "(half)", "(half)", "Long", "Gone"]),
  "F1: array order is stable (connector, this tab, saved) and rows in both copies are not doubled; two half-typed cards stay two", show(ordered.states.map((r) => r.name || "(half)")));
check(same(mergeLedgerIn(tab2, conn1, ids, { stored: null }), oldTake) && same(mergeLedgerIn(over, sent, ids, {}), takenBack),
  "F1: with nothing saved (or no options) the merge is as before");

// ---------- Review F1 part b: an episode at its cap is not offered when a row is moved ----------
const fe = { states: [...S6, { name: "X", asOf: "ep-2", text: "X." }, { name: "", asOf: "ep-3", text: "" }], threads: [...th(3, "ep-2"), ...th(1, "ep-3", "u")] };
check(same(fullEpisodes(fe, ids), { states: ["ep-1"], threads: ["ep-2"] }), "F1b: fullEpisodes names the episodes at their per-episode cap", show(fullEpisodes(fe, ids)));
check(same(fullEpisodes(fe, ids, { excludeRow: { kind: "states", index: 0 } }).states, []) && same(fullEpisodes(fe, ids, { excludeRow: { kind: "threads", index: 0 } }).threads, []),
  "F1b: the row being edited is not counted (moving a row of a full episode within it is still allowed)");
check(same(fullEpisodes({ states: [...st(5, "ep-1"), blank("ep-1"), blank("ep-1")], threads: [] }, ids).states, []),
  "F1b: half-typed cards do not count, as the connector counts complete rows");
check(same(fullEpisodes({ states: [...st(5, "ep-1"), { name: "s1", asOf: "ep-1", text: "Repeat." }], threads: [] }, ids).states, [])
  && same(fullEpisodes({ states: st(6, "ep-1"), threads: [] }, ["ep-2"]).states, []),
  "F1b: a repeat does not count, nor a row naming an episode the link cannot send");
// fullEpisodesByRow (what the STATE tab uses) matches fullEpisodes row by row, less the row's own episode, including
// at a series stop and with a repeated thread id, where leaving a row out can change another episode's count.
const byRowCases = [
  fe,
  over,
  { states: [...fullStates, ...st(2, "e2", "z")], threads: [...fullThreads.slice(0, 199), { id: "e1t1", what: "Same id.", opened: "e70", due: null, closed: null }, ...th(3, "e80", "w")] },
  { states: [], threads: [{ id: "r", what: "First.", opened: "ep-1", due: null, closed: null }, ...th(2, "ep-2"), { id: "r", what: "Repeat.", opened: "ep-2", due: null, closed: null }] },
];
const byRowOk = byRowCases.every((L) => {
  const idsFor = L === byRowCases[2] ? many : ids;
  const got = fullEpisodesByRow(L, idsFor);
  return ["states", "threads"].every((kind) => L[kind].every((row, i) => {
    const own = kind === "states" ? row.asOf : row.opened;
    return same(got[kind][i], fullEpisodes(L, idsFor, { excludeRow: { kind, index: i } })[kind].filter((id) => id !== own));
  }));
});
check(byRowOk, "F1b: fullEpisodesByRow equals fullEpisodes for each row (less its own episode), at a series stop and with a repeated thread id too");
check(same(fullEpisodesByRow(byRowCases[3], ids).threads[0], ["ep-2"]) && same(fullEpisodes(byRowCases[3], ids).threads, []),
  "F1b: leaving out a thread whose id a later thread repeats lets that thread count, so its episode is full for the moved row");

// A connector restore of the ledger (docs/decisions/0005-ledger-restore-part.md) hands a linked tab a ledger with fewer
// rows. The take is the same storage-aware merge: rows the connector no longer has that were sendable and on the tab's
// base go (the restore removed them on purpose); a held row stays (here a half-typed card, and a row naming an episode
// the connector does not have); a row the tab added and never sent stays and is sent at the next PUT.
{
  const rIds = ["ep-1", "ep-2"];
  const a = { name: "Sera", asOf: "ep-1", text: "Pulse fired." };
  const b = { name: "Sera", asOf: "ep-2", text: "Ready again." };
  const half = { name: "Theo", asOf: "ep-2", text: "" };
  const ghost = { name: "Ines", asOf: "ep-9", text: "Only in this browser." };
  const unsent = { name: "Mara", asOf: "ep-1", text: "Typed after the last PUT." };
  const t1 = { id: "lamp", what: "The lamp.", opened: "ep-1", due: null, closed: null };
  const t2 = { id: "door", what: "The door.", opened: "ep-2", due: null, closed: null };
  const tab = { states: [a, b, half, ghost, unsent], threads: [t1, t2] };
  const base = { states: [a, b], threads: [t1, t2] };
  const restored = { states: [a], threads: [t1] };
  const took = mergeLedgerIn(tab, restored, rIds, { stored: tab, base });
  check(same(took, { states: [a, half, ghost, unsent], threads: [t1] }) && same(sendableLedger(took, rIds), { states: [a, unsent], threads: [t1] }),
    "restore: a take after a connector restore with fewer rows drops the sendable rows that were on the tab's base, keeps held rows (half-typed, naming an episode the connector lacks) and the tab's unsent row, and sends that row next", show(took));
}

// ---------- publish progress over the link (cleanPublishProgress) ----------
{
  const P = { publishedWords: 3300, publishedEpisodes: 2, startedOn: "2026-11-02" };
  const ok = cleanPublishProgress(P);
  check(ok.ok === true && same(ok.value, P) && ok.value !== P && same(Object.keys(ok.value), ["publishedWords", "publishedEpisodes", "startedOn"]),
    "progress: whole counts and a real day are stored as a copy, in the fixed key order", show(ok));
  const keyOrder = cleanPublishProgress({ startedOn: null, publishedEpisodes: 0, publishedWords: 0 });
  check(keyOrder.ok && JSON.stringify(keyOrder.value) === '{"publishedWords":0,"publishedEpisodes":0,"startedOn":null}',
    "progress: nothing published (0, 0, null) is valid, and is stored in the same key order however it was sent", show(keyOrder));
  check(cleanPublishProgress({ publishedWords: 1650, publishedEpisodes: 1, startedOn: null }).ok, "progress: a published episode with no publish day gives startedOn null, which is valid");
  const bad = [
    null, undefined, [], "3300", 3300,
    { ...P, publishedWords: -1 }, { ...P, publishedWords: 1.5 }, { ...P, publishedWords: "3300" }, { ...P, publishedWords: Number.MAX_SAFE_INTEGER + 2 }, { ...P, publishedWords: NaN },
    { ...P, publishedEpisodes: -2 }, { ...P, publishedEpisodes: null },
    { ...P, startedOn: "2026-02-30" }, { ...P, startedOn: "2 Nov 2026" }, { ...P, startedOn: 1764000000000 }, { ...P, startedOn: undefined }, { publishedWords: 1, publishedEpisodes: 1 },
    { ...P, extra: true }, { publishedWords: 10, publishedEpisodes: 0, startedOn: null }, { publishedWords: 0, publishedEpisodes: 0, startedOn: "2026-11-02" },
  ];
  const wrong = bad.filter((v) => { const r = cleanPublishProgress(v); return r.ok !== false || typeof r.error !== "string" || !r.error.startsWith(PROGRESS_REFUSED + " ") || "value" in r; });
  check(wrong.length === 0, "progress: anything else is refused whole with \"The publish progress was not saved.\" and its problem (not an object, negative, fractional, text or unsafe counts, a day that is not real or not written YYYY-MM-DD, a missing or extra field, words or a start day with no published episode)", show(wrong));
  const named = progressProblems({ publishedWords: -1, publishedEpisodes: "two", startedOn: "soon", note: "x" });
  check(named.length === 4 && named.some((p) => /fields it does not use: note/.test(p)) && named.some((p) => /publishedWords must be a whole number/.test(p))
    && named.some((p) => /publishedEpisodes must be a whole number/.test(p)) && named.some((p) => /startedOn must be a date written YYYY-MM-DD, or null/.test(p)),
    "progress: every problem is named, not only the first", show(named));
  check(PROGRESS_REFUSED === "The publish progress was not saved.", "progress: the refusal sentence the link recognises");
}

check(episodePacket(series, "missing") === null, "an episode the series does not have has no packet");
check(episodePacket({ episodes: series.episodes }, "ep-2").state.length === 0 && episodePacket({ episodes: series.episodes }, "ep-2").threads.length === 0,
  "a series with no ledger still has a packet: plan, ending, and empty state and threads");

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
