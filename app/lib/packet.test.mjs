// The drafting packet: as of this episode only. Run: npm run test:packet
import { isDeepStrictEqual } from "node:util";
import { cleanLedger, ENDING_WORDS, episodePacket, ledgerProblems, sendableLedger } from "./packet.mjs";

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

check(episodePacket(series, "missing") === null, "an episode the series does not have has no packet");
check(episodePacket({ episodes: series.episodes }, "ep-2").state.length === 0 && episodePacket({ episodes: series.episodes }, "ep-2").threads.length === 0,
  "a series with no ledger still has a packet: plan, ending, and empty state and threads");

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
