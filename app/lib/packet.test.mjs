// The drafting packet: as of this episode only. Run: npm run test:packet
import { isDeepStrictEqual } from "node:util";
import { cappedRows, cleanLedger, connectorLedger, EMPTY_LEDGER_JSON, ENDING_WORDS, episodePacket, ledgerIds, ledgerProblems, ledgerUnsent, mergeLedgerIn, sendableLedger, STATE_MAX, STATE_PER_EPISODE, STATES_MAX, THREADS_PER_EPISODE, THREADS_MAX } from "./packet.mjs";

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
check(same(cappedRows(over, ids), { states: [7], threads: [3, 4] }), "caps: cappedRows names the held rows by index, for the STATE tab", show(cappedRows(over, ids)));
const seriesOver = { states: [...fullStates, ...st(1, "e80", "x")], threads: [...fullThreads, ...th(1, "e80", "x")] };
const seriesSent = sendableLedger(seriesOver, many);
check(seriesSent.states.length === 400 && seriesSent.threads.length === 200 && same(cappedRows(seriesOver, many), { states: [400], threads: [200] }),
  "caps: past the series stops the extra rows are held and the 400 and 200 before them still go", show(cappedRows(seriesOver, many)));
const takenBack = mergeLedgerIn(over, sent, ids);
check(takenBack.states.length === over.states.length && takenBack.states.some((r) => r.name === "late4") && takenBack.threads.some((r) => r.id === "t4") && takenBack.threads.some((r) => r.id === "t5"),
  "caps: taking the connector's capped ledger keeps the held rows in the browser", show(takenBack));
check(same(mergeLedgerIn(takenBack, sent, ids), takenBack) && same(sendableLedger(takenBack, ids), sent), "caps: taking it again changes nothing, and the same rows are sent");
const roomMade = mergeLedgerIn(takenBack, { ...sent, states: sent.states.filter((r) => r.name !== "s1" || r.asOf !== "ep-1") }, ids);
check(sendableLedger(roomMade, ids).states.some((r) => r.name === "late4"), "caps: once a row is removed on the connector, the held row takes its place and is sent");

check(episodePacket(series, "missing") === null, "an episode the series does not have has no packet");
check(episodePacket({ episodes: series.episodes }, "ep-2").state.length === 0 && episodePacket({ episodes: series.episodes }, "ep-2").threads.length === 0,
  "a series with no ledger still has a packet: plan, ending, and empty state and threads");

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
