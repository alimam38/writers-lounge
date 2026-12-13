// Checks the audio style gate (app/lib/eval/style-gate.mjs): reading Vale's JSON output (empty, one alert, several files,
// every severity, malformed), the combined gate status (Vale errors block; Vale warnings and stylometry warnings send it
// to review), and what happens when vale or the stylometry script is missing or fails. The gate never runs the real
// tools here: a fake runner stands in for the gate's injectable runner argument. Run: npm run test:style
import { isDeepStrictEqual } from "node:util";
import { runAudioStyleGate, parseValeJson } from "./style-gate.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);
const same = isDeepStrictEqual;

const fresh = () => ({ vale: { errors: [], warnings: [], suggestions: [] }, stylometry: null, wordCount: 0, gateStatus: "PASS" });
const alert = (Check, Severity, Line = 1, Message = `${Check} message`, Match = "m") => ({ Check, Severity, Line, Message, Match });
const valeJson = (files) => JSON.stringify(files);
const stylo = (extra = {}) => JSON.stringify({ distance: 0.1, status: "OK", word_count: 1500, closest_gold: [], top_drift_words: [], ...extra });

// A fake runner with the same call shape as the one the gate uses by default. `vale` and `python` are each a string (the
// tool's stdout), an Error to throw, or a function. Every call is recorded so a test can see what the gate asked for.
const fakeRunner = ({ vale = valeJson({}), python = stylo() } = {}) => {
  const calls = [];
  const run = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    const out = cmd === "vale" ? vale : python;
    const v = typeof out === "function" ? out(cmd, args, opts) : out;
    if (v instanceof Error) throw v;
    return v;
  };
  run.calls = calls;
  return run;
};
// What the runner throws when the tool ran but exited non-zero (Vale does this whenever it finds an error or warning).
const exitedNonZero = (stdout) => Object.assign(new Error("Command failed: vale --output=JSON ep.md"), { status: 1, stdout });
// What it throws when the program is not installed.
const notInstalled = (cmd) => Object.assign(new Error(`spawnSync ${cmd} ENOENT`), { code: "ENOENT", errno: -2, syscall: `spawnSync ${cmd}` });

try {
  // ---- parseValeJson -------------------------------------------------------------------------------------------------
  {
    const empty = ["", "   \n\t", valeJson({})].map((raw) => { const r = fresh(); parseValeJson(raw, r); return r.vale; });
    check(empty.every((v) => same(v, { errors: [], warnings: [], suggestions: [] })),
      "parseValeJson: an empty string, whitespace, and {} (a clean file) all leave the report empty and do not throw", show(empty));

    const one = fresh();
    parseValeJson(valeJson({ "ep.md": [alert("Storyline.Hedging", "warning", 7, "Cut the hedge.", "seemed to")] }), one);
    check(same(one.vale, { errors: [], warnings: [{ rule: "Storyline.Hedging", line: 7, message: "Cut the hedge.", match: "seemed to" }], suggestions: [] }),
      "parseValeJson: one alert becomes one entry with rule, line, message and match (Check, Line, Message, Match renamed)", show(one.vale));

    const sorted = fresh();
    parseValeJson(valeJson({ "ep.md": [alert("A.Err", "error"), alert("B.Warn", "warning"), alert("C.Sugg", "suggestion"), alert("D.Info", "info"), alert("E.NoSeverity", undefined)] }), sorted);
    check(sorted.vale.errors.map((e) => e.rule).join() === "A.Err" && sorted.vale.warnings.map((e) => e.rule).join() === "B.Warn"
      && sorted.vale.suggestions.map((e) => e.rule).join() === "C.Sugg,D.Info,E.NoSeverity",
    "parseValeJson: error and warning go to their own lists; suggestion, any other severity, and a missing severity all land in suggestions", show(sorted.vale));

    const many = fresh();
    parseValeJson(valeJson({
      "ep1.md": [alert("R1", "error", 1), alert("R2", "warning", 2)],
      "ep2.md": [alert("R3", "error", 3)],
      "ep3.md": [],
      "ep4.md": [alert("R4", "suggestion", 4)],
    }), many);
    check(many.vale.errors.length === 2 && many.vale.warnings.length === 1 && many.vale.suggestions.length === 1 && many.vale.errors[1].line === 3,
      "parseValeJson: alerts from several files are all collected, in file order, and a file with no alerts adds nothing", show(many.vale));

    const keep = fresh();
    keep.vale.errors.push({ rule: "Earlier" });
    parseValeJson(valeJson({ "ep.md": [alert("Later", "error")] }), keep);
    check(keep.vale.errors.map((e) => e.rule).join() === "Earlier,Later", "parseValeJson: adds to what the report already holds rather than replacing it");

    const bad = ["not json", "{", "[1,2", "Error: config not found", "<html>"].map((raw) => {
      try { parseValeJson(raw, fresh()); return "no throw"; } catch (e) { return e instanceof SyntaxError ? "SyntaxError" : String(e); }
    });
    check(bad.every((b) => b === "SyntaxError"),
      "parseValeJson: malformed input throws a SyntaxError (the caller, runAudioStyleGate, is what contains it)", show(bad));
  }

  // ---- runAudioStyleGate: what it asks the tools for ----------------------------------------------------------------
  {
    const run = fakeRunner();
    runAudioStyleGate("episodes/ep-12.md", run);
    const [v, p] = run.calls;
    check(run.calls.length === 2 && v.cmd === "vale" && same(v.args, ["--output=JSON", "episodes/ep-12.md"]) && v.opts.encoding === "utf-8",
      "runAudioStyleGate: runs vale --output=JSON on the episode, asking for utf-8 text", show(v));
    check(p.cmd === "python3" && same(p.args, ["scripts/stylometric_distance.py", "episodes/ep-12.md"]) && p.opts.encoding === "utf-8",
      "runAudioStyleGate: then runs scripts/stylometric_distance.py on the same episode (path relative to the working directory)", show(p));
  }

  // ---- runAudioStyleGate: gate status --------------------------------------------------------------------------------
  {
    const clean = runAudioStyleGate("ep.md", fakeRunner());
    check(clean.gateStatus === "PASS" && clean.wordCount === 1500 && clean.stylometry.status === "OK" && same(clean.vale, { errors: [], warnings: [], suggestions: [] }),
      "gate: a clean Vale run and an OK stylometry give PASS and carry the stylometry's word count", show(clean));

    const sugg = runAudioStyleGate("ep.md", fakeRunner({ vale: valeJson({ "ep.md": [alert("S", "suggestion")] }) }));
    check(sugg.gateStatus === "PASS" && sugg.vale.suggestions.length === 1, "gate: Vale suggestions alone never move the status off PASS", sugg.gateStatus);

    const warn = runAudioStyleGate("ep.md", fakeRunner({ vale: exitedNonZero(valeJson({ "ep.md": [alert("W", "warning")] })) }));
    check(warn.gateStatus === "REVIEW" && warn.vale.warnings.length === 1 && warn.vale.errors.length === 0,
      "gate: a Vale warning gives REVIEW, read from the stdout of the non-zero exit Vale makes", show(warn));

    const err = runAudioStyleGate("ep.md", fakeRunner({ vale: exitedNonZero(valeJson({ "ep.md": [alert("E", "error", 4)] })) }));
    check(err.gateStatus === "BLOCK" && err.vale.errors[0].rule === "E" && err.vale.errors[0].line === 4,
      "gate: a Vale error gives BLOCK (stdout of the non-zero exit is parsed, not thrown away)", show(err));

    const errAndStylo = runAudioStyleGate("ep.md", fakeRunner({ vale: valeJson({ "ep.md": [alert("E", "error"), alert("W", "warning")] }), python: stylo({ status: "STRONG WARNING", distance: 0.5 }) }));
    check(errAndStylo.gateStatus === "BLOCK", "gate: a Vale error outranks warnings and a stylometry warning: still BLOCK", errAndStylo.gateStatus);

    const byStatus = Object.fromEntries(["OK", "WARNING", "STRONG WARNING", "SKIPPED"].map((status) =>
      [status, runAudioStyleGate("ep.md", fakeRunner({ python: stylo({ status }) })).gateStatus]));
    check(same(byStatus, { OK: "PASS", WARNING: "REVIEW", "STRONG WARNING": "REVIEW", SKIPPED: "PASS" }),
      "gate: stylometry WARNING and STRONG WARNING give REVIEW (never BLOCK); OK and SKIPPED (no gold corpus yet) leave PASS", show(byStatus));

    const skipped = runAudioStyleGate("ep.md", fakeRunner({ python: JSON.stringify({ distance: null, status: "SKIPPED", reason: "No gold corpus .md files found", closest_gold: [], top_drift_words: [] }) }));
    check(skipped.wordCount === 0 && skipped.stylometry.distance === null,
      "gate: a SKIPPED stylometry result has no word_count, so wordCount stays 0", show(skipped));
  }

  // ---- runAudioStyleGate: tools absent or failing --------------------------------------------------------------------
  {
    let threw = null, noVale;
    try { noVale = runAudioStyleGate("ep.md", fakeRunner({ vale: notInstalled("vale") })); } catch (e) { threw = e; }
    check(threw === null && noVale && noVale.vale.errors.length === 1 && noVale.vale.errors[0].rule === "ValeRuntime" && /ENOENT/.test(noVale.vale.errors[0].message),
      "vale absent: the gate does not throw; it records one ValeRuntime error carrying the ENOENT message", threw ? String(threw) : show(noVale?.vale));
    check(noVale && noVale.gateStatus === "BLOCK" && noVale.stylometry.status === "OK",
      "vale absent: the status is BLOCK today (a missing vale counts as an error) and the stylometry still runs and is reported", noVale?.gateStatus);

    const crashed = runAudioStyleGate("ep.md", fakeRunner({ vale: Object.assign(new Error("vale crashed"), { status: 2 }) }));
    check(crashed.gateStatus === "BLOCK" && crashed.vale.errors[0].rule === "ValeRuntime" && crashed.vale.errors[0].message === "vale crashed",
      "vale fails with no stdout: one ValeRuntime error with the failure's message, BLOCK", show(crashed.vale));

    for (const [label, vale] of [["ok exit, malformed JSON", "Error: could not find .vale.ini"], ["non-zero exit, malformed JSON", exitedNonZero("Error: could not find .vale.ini")]]) {
      let t = null, r;
      try { r = runAudioStyleGate("ep.md", fakeRunner({ vale })); } catch (e) { t = e; }
      check(t === null && r && r.gateStatus === "BLOCK" && r.vale.errors.length === 1 && r.vale.errors[0].rule === "ValeRuntime",
        `vale output unreadable (${label}): the gate does not throw; it records a ValeRuntime error and BLOCKs`, t ? String(t) : show(r?.vale));
    }

    const noPython = runAudioStyleGate("ep.md", fakeRunner({ python: notInstalled("python3") }));
    check(noPython.stylometry.status === "ERROR" && /ENOENT/.test(noPython.stylometry.reason) && noPython.wordCount === 0 && noPython.gateStatus === "PASS",
      "python absent: stylometry becomes {status: ERROR, reason}, wordCount 0, and the gate does not throw; with Vale clean the status stays PASS", show(noPython));

    const badStylo = runAudioStyleGate("ep.md", fakeRunner({ python: "Traceback (most recent call last):" }));
    check(badStylo.stylometry.status === "ERROR" && badStylo.gateStatus === "PASS",
      "stylometry output that is not JSON: reported as ERROR, no throw", show(badStylo.stylometry));

    const bothDown = runAudioStyleGate("ep.md", fakeRunner({ vale: notInstalled("vale"), python: notInstalled("python3") }));
    check(bothDown.gateStatus === "BLOCK" && bothDown.vale.errors.length === 1 && bothDown.stylometry.status === "ERROR",
      "both tools absent: still a report, not a throw (BLOCK, with both failures recorded)", show(bothDown));
  }
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
