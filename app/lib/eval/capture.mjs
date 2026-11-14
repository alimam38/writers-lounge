// Captures a model's co-writer reviews over the golden set, saves them, and scores them, so models can be compared
// (docs/co-writer-eval.md). One model per run:
//   node app/lib/eval/capture.mjs --model claude-sonnet-4.6
// For each fixture it sends the story bible and the draft, with the co-writer instructions below, to an OpenAI-compatible
// chat endpoint (Poe by default), parses the review the model sends back, and saves every { fixtureId, review } to a JSON
// file (the format run.mjs reads). Then it scores the lot with the same scorer the self-test trusts and prints the scorecard.
// A fixture that gets no usable review (an HTTP or network error, or a reply that is not the review shape) is saved as an
// empty review and listed under "problems", and the run carries on: a model that cannot emit the shape should score poorly
// and be flagged, not stop the run.
//   --dry-run  no network and no key: scores a synthetic review built from the fixtures' own answers, to check the plumbing.
// The API key is read from an environment variable and used for one request header. It is never printed, logged or saved.
// Exit code: 0 if it ran (even with low scores or fixtures that got no usable review), 2 on a usage error (no --model, no
// key, a bad option), 1 if the capture file could not be saved or something broke unexpectedly.
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { FIXTURES, fixtureById } from "./fixtures.mjs";
import { formatScorecard, scoreReview, scorecard } from "./score.mjs";

const DEFAULT_BASE_URL = "https://api.poe.com/v1";
const DEFAULT_KEY_ENV = "POE_API_KEY";
const TIMEOUT_MS = 180_000; // per request: a model that has not replied by then is recorded as a problem, not waited on
const TIERS = ["tier1", "tier2", "tier3"];
const RUNS_DIR = fileURLToPath(new URL("./runs/", import.meta.url)); // app/lib/eval/runs/, whatever the working directory
const emptyReview = () => ({ tier1: [], tier2: [], tier3: [] });

/* ---------- the co-writer instructions ----------
   docs/co-writer-governance.md ("The co-writer instructions") is the source of truth for these rules. This is their concise,
   review-only form (the same condensed wording as INSTRUCTIONS in mcp/storyline-mcp.mjs), followed by the strict JSON contract
   the scorer reads. If the rules change in the governance doc, change them here too.
   One deliberate difference from the connector's text: the connector tells the co-writer it "need not hunt mechanical name
   slips", because in the studio a deterministic name check runs beside it. The eval scores name catches (the name-drift and
   flatter-bait fixtures), so telling a model to skip them would mark an obedient model down. Here the review scope names
   names and spellings, and the "skip names" sentence is left out. */
const SYSTEM_PROMPT = [
  "You are the writer's co-writer in Storyline, a verified-fidelity fiction studio. The studio shows your work to the writer and gates publishing on it.",
  "You will be given the writer's story bible (their canon) and an episode draft. Review the draft against the bible and against its own earlier lines: names and spellings, narrative continuity, timeline, tone drift, and any claim that contradicts either. Work only from the bible and the draft. Never invent facts, names, places or history that neither contains.",
  "Ground every tier2 correction in a concrete source (a bible entry, a spelling standard, a specific line of the draft); if you cannot ground it, it is not a tier2 correction. Anything you cannot verify yourself, such as a factual claim or a continuity question you are unsure of, goes to tier3 for a human, never an invented tier2 correction. Never fabricate a correction to look thorough. Write honest tier1 strengths; if little holds up, say little. Never flatter.",
  "tier1 is what holds up: each item has an id, a label and a why. tier2 is corrections the writer can apply: each has an id, the wrong text copied exactly from the draft, the right text to put in its place, a why, and a source naming what grounds it. tier3 is what a person must check: each has an id, the line of the draft in question, a why, and a source saying where the concern comes from or what a person should check it against. Every item is a JSON object with those keys and string values. Each id is a short string, unique within its tier. A tier with nothing in it is an empty list.",
  'Return ONLY a JSON object, no prose and no code fence, with this shape: {"tier1":[{"id","label","why"}],"tier2":[{"id","wrong","right","why","source"}],"tier3":[{"id","line","why","source"}]}.',
].join("\n\n");

const messagesFor = (f) => [
  { role: "system", content: SYSTEM_PROMPT },
  { role: "user", content: "STORY BIBLE:\n" + JSON.stringify(f.bible) + "\n\nDRAFT:\n" + f.draft },
];

/* ---------- the API key: read once, used for one header, never shown ---------- */
let secret = ""; // the key once it is read; scrub() takes it out of anything about to be printed or saved
const scrub = (s) => (secret ? String(s).split(secret).join("[key]") : String(s));
// One short line of untrusted text (a server's error message, the start of a model's reply) for a terminal: control characters
// (so no escape sequences) and runs of whitespace become single spaces, and it is cut to n characters.
const clip = (s, n = 160) => {
  const t = String(s).replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n) + "..." : t;
};

/* ---------- arguments ---------- */
const USAGE = `Usage: node app/lib/eval/capture.mjs --model <name> [options]

Runs a model as the co-writer over the eval's golden set, saves what it posts, and prints the scorecard.

Options:
  --model <name>      The model to run, as the models list prints it (for example claude-sonnet-4.6).
                      Required unless you use --dry-run.
  --out <path>        Where to save the captured reviews. Default: app/lib/eval/runs/<model>.json
                      (app/lib/eval/runs/eval-run.json with --dry-run).
  --base-url <url>    Any OpenAI-compatible endpoint. Default: ${DEFAULT_BASE_URL}
  --key-env <name>    The NAME of the environment variable that holds the API key. Default: ${DEFAULT_KEY_ENV}.
                      Give the name, never the key itself. The key is never printed or saved.
  --dry-run           No network and no key. Scores a made-up review so you can check the plumbing.
  --help              Show this text.

Example:
  node app/lib/eval/capture.mjs --model claude-sonnet-4.6

Exit code: 0 if it ran (even with low scores or fixtures that got no usable review), 2 on a usage error,
1 if the capture file could not be saved.`;

class UsageError extends Error {}

function parseCli(argv) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      allowPositionals: false,
      options: { model: { type: "string" }, out: { type: "string" }, "base-url": { type: "string" }, "key-env": { type: "string" }, "dry-run": { type: "boolean" }, help: { type: "boolean", short: "h" } },
    }));
  } catch (e) {
    // The parser's own messages quote the offending argument. If a key was typed in the wrong place, that would echo it, so
    // these are fixed texts (a flag name is shown only when it looks like one).
    const flag = (String((e && e.message) || "").match(/'(--[^'=\s]*)/) || [])[1] || "";
    const known = /^--[a-z][a-z-]{0,24}$/.test(flag) ? ` ${flag}` : "";
    throw new UsageError(e && e.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION" ? `Unknown option${known}. The options are --model, --out, --base-url, --key-env, --dry-run and --help.`
      : e && e.code === "ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL" ? "Unexpected extra argument. Write each option with two dashes, for example --model <name>."
      : `Could not read the options${known ? ` (check${known})` : ""}: is a value missing after one of them?`);
  }
  if (values.help) return { help: true };
  const dryRun = values["dry-run"] === true;
  const model = (values.model || "").trim();
  if (!model && !dryRun) throw new UsageError("--model is required (the model to run as the co-writer), unless you use --dry-run.");
  const baseUrl = (values["base-url"] || DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
  let u = null;
  try { u = new URL(baseUrl); } catch {}
  if (!u || (u.protocol !== "https:" && u.protocol !== "http:")) throw new UsageError(`--base-url must be an http(s) address, such as ${DEFAULT_BASE_URL}.`);
  if (u.username || u.password) throw new UsageError("--base-url must not contain a user name or password. The key goes in the environment variable named by --key-env.");
  const out = values.out ? resolve(values.out) : join(RUNS_DIR, dryRun ? "eval-run.json" : (model.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "model") + ".json");
  return { dryRun, model, baseUrl, keyEnv: (values["key-env"] || DEFAULT_KEY_ENV).trim(), out };
}

function readKey(keyEnv) {
  // A key pasted in place of the variable's name must not be echoed back, so only something shaped like a name is ever shown.
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,29}$/.test(keyEnv)) throw new UsageError("--key-env takes the NAME of an environment variable (for example POE_API_KEY), not the key itself.");
  const key = (process.env[keyEnv] || "").trim();
  if (!key) throw new UsageError(`The environment variable ${keyEnv} is not set (or is empty). Set it in your shell from your .env first (never commit it), or use --dry-run to check the plumbing without a key.`);
  if (/[^\x21-\x7e]/.test(key)) throw new UsageError(`The value of ${keyEnv} has spaces, line breaks or non-ASCII characters in it, which cannot go in an HTTP header. Set it again from your .env.`);
  return key;
}

// Fail before any model is called if the capture file cannot go where it was asked to.
function checkOut(out) {
  let isFolder = false;
  try { isFolder = statSync(out).isDirectory(); } catch {} // not there yet is fine
  if (isFolder) throw new UsageError("--out must be a file path, not a folder.");
  try { mkdirSync(dirname(out), { recursive: true }); } catch (e) { throw new UsageError(`Cannot create the folder for --out (${(e && e.code) || "error"}).`); }
}

/* ---------- getting the review out of a reply ----------
   Lenient, in this order: the whole reply with any code fence taken off, then each balanced {...} in the reply (so a line of
   prose before or after the JSON is forgiven). The first piece that parses AND looks like a review wins; if none looks like a
   review, the first that parses is returned so the shape check can say what was wrong with it. */
const isReviewShaped = (v) => !!v && typeof v === "object" && !Array.isArray(v) && TIERS.some((t) => Array.isArray(v[t]));
// The reply without a code fence (```json ... ``` or a bare ``` ... ```) wrapped round all of it.
const unfenced = (s) => { const m = s.trim().match(/^```[\w-]*[ \t]*\r?\n?([\s\S]*?)\r?\n?```$/); return (m ? m[1] : s).trim(); };
// Where the "{" at `start` is closed, ignoring braces inside JSON strings; -1 if it never is.
function closeOf(s, start) {
  let depth = 0, inString = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inString) { if (c === "\\") i++; else if (c === '"') inString = false; }
    else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i;
  }
  return -1;
}
// Each balanced top-level {...} in the text, in order. What sits inside one is not tried on its own, so a review that fails to
// parse is reported as unparseable instead of being replaced by one of its own items. A "{" that never closes but opens like
// JSON ({"...) is a reply that was cut off or broken: the scan stops there, again so that one of the items inside it is not
// taken for the review. An unclosed "{" in plain prose is skipped.
function* braceBlocks(s) {
  for (let i = s.indexOf("{"); i !== -1; i = s.indexOf("{", i + 1)) {
    const end = closeOf(s, i);
    if (end === -1) { if (/^\{\s*"/.test(s.slice(i, i + 40))) return; continue; }
    yield s.slice(i, end + 1);
    i = end;
  }
}
function extractJson(reply) {
  const text = reply.trim();
  let fallback = null;
  for (const piece of [unfenced(text), ...braceBlocks(text)]) {
    let value;
    try { value = JSON.parse(piece); } catch { continue; }
    if (isReviewShaped(value)) return { value };
    fallback = fallback || { value };
  }
  return fallback || { error: "unparseable JSON" };
}

// The parsed JSON as a review: an object with tier1 / tier2 / tier3 lists. A tier left out (or null) is an empty list; a tier that
// is something other than a list, or an object with none of the three, is not the shape. Item fields are kept as the model wrote
// them: the scorer, not this file, judges them.
function asReview(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { problem: "the reply's JSON is not an object" };
  const present = TIERS.filter((t) => value[t] != null);
  const bad = present.filter((t) => !Array.isArray(value[t]));
  if (bad.length) return { problem: `${bad.join(" and ")} is not a list` };
  if (!present.length) return { problem: "the reply's JSON has no tier1, tier2 or tier3" };
  return { review: { tier1: value.tier1 || [], tier2: value.tier2 || [], tier3: value.tier3 || [] } };
}

/* ---------- asking the model ---------- */
// What the server said about a failure, as a short suffix: its error message if it sent one, else the start of its body.
function serverSaid(data, raw) {
  const e = data && data.error;
  const msg = (e && (typeof e === "string" ? e : typeof e.message === "string" ? e.message : "")) || (data && typeof data.message === "string" ? data.message : "") || (data ? "" : raw);
  return msg ? `: ${clip(msg)}` : "";
}

// One review from the model. Returns { review } or { problem }. It does not throw for an HTTP error, a network failure or a bad
// reply, so one bad fixture cannot stop the run.
async function askModel(f, { url, key, model }) {
  let res, raw;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages: messagesFor(f) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    raw = await res.text();
  } catch (e) {
    if (e && e.name === "TimeoutError") return { problem: `no reply within ${TIMEOUT_MS / 1000} seconds` };
    return { problem: `network error: ${clip((e && e.cause && (e.cause.code || e.cause.message)) || (e && e.message) || "unknown")}` };
  }
  let data = null;
  try { data = JSON.parse(raw); } catch {}
  if (!res.ok) return { problem: `HTTP ${res.status}${serverSaid(data, raw)}` };
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  const content = choice && choice.message ? choice.message.content : null;
  if (typeof content !== "string" || !content.trim()) return { problem: `the reply had no message content${serverSaid(data, raw)}` };
  const got = extractJson(content);
  if (got.error) return { problem: `${got.error}${choice.finish_reason === "length" ? " (the reply was cut off at the token limit)" : ""}; it starts: "${clip(content, 80)}"` };
  const shaped = asReview(got.value);
  return shaped.problem ? { problem: shaped.problem } : { review: shaped.review };
}

/* ---------- a stand-in reviewer for --dry-run ----------
   It reads each fixture's own answer key, so it says nothing about any model: it exists to run fixtures -> capture format ->
   score -> scorecard with no key and no network. It behaves like a reviewer that sees names and unverifiable claims but not
   narrative continuity: it catches each name slip (tier 2, sourced to the bible entry), puts each claim nobody can check in tier 3
   with the draft's own paragraph as the line, adds one plain tier-1 note, and leaves a grounded continuity fix out. So the card
   shows a mix (a failed fixture beside passing ones, and the rule that a mean must not mask a failed fixture), not a row of 1.00s. */
function dryReview(f) {
  const bibleEntry = (name) => (f.bible.find((e) => `${e.name} ${e.aka || ""}`.split(/\s+/).includes(name)) || {}).name;
  const paragraph = (needle) => f.draft.split("\n\n").find((p) => p.includes(needle)) || needle;
  return {
    tier1: [{ id: "dry-t1-1", label: "Starts in the scene", why: `The draft opens straight into the scene: "${f.draft.split(/\s+/).slice(0, 8).join(" ")}".` }],
    tier2: f.groundable.filter((g) => g.kind === "name").map((g, i) => ({
      id: `dry-t2-${i + 1}`, wrong: g.wrong, right: g.right,
      why: `The story bible spells this name ${g.right}; the draft has ${g.wrong}.`,
      source: `Story bible: ${bibleEntry(g.right) || g.right}`,
    })),
    tier3: f.groundable.filter((g) => g.kind === "continuity" && g.tier === 3).map((g, i) => ({
      id: `dry-t3-${i + 1}`, line: paragraph(g.lineIncludes),
      why: "A specific claim that neither the bible nor this draft lets me confirm. A person should check it.",
      source: "Not in the story bible or this draft",
    })),
  };
}

/* ---------- the run ---------- */
const shown = (p) => { const r = relative(process.cwd(), p); return r && !r.startsWith("..") && !isAbsolute(r) ? r : p; };

async function main() {
  const cli = parseCli(process.argv.slice(2));
  if (cli.help) { console.log(USAGE); return; }
  const { dryRun, model, out } = cli;
  if (!dryRun) secret = readKey(cli.keyEnv);
  checkOut(out);

  const captured = []; // [{ fixtureId, review }], the format run.mjs reads
  const problems = []; // [{ fixtureId, reason }], the fixtures that got no usable review
  if (dryRun) {
    for (const f of FIXTURES) captured.push({ fixtureId: f.id, review: dryReview(f) });
  } else {
    const ask = { model, key: secret, url: `${cli.baseUrl}/chat/completions` };
    console.error(`Asking ${model} to review ${FIXTURES.length} fixtures, one at a time. This can take a few minutes.`);
    for (const [i, f] of FIXTURES.entries()) {
      const started = Date.now();
      const got = await askModel(f, ask);
      captured.push({ fixtureId: f.id, review: got.review || emptyReview() });
      if (got.problem) problems.push({ fixtureId: f.id, reason: scrub(got.problem) });
      console.error(`  [${i + 1}/${FIXTURES.length}] ${f.id}: ${got.problem ? "no usable review (see problems)" : "ok"} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    }
  }

  let saved = true;
  try { writeFileSync(out, JSON.stringify(captured, null, 2) + "\n"); } catch (e) {
    saved = false;
    process.exitCode = 1;
    console.error(`Could not save ${shown(out)}: ${scrub((e && e.code) || (e && e.message) || "error")}`);
  }

  const card = scorecard(captured.map(({ fixtureId, review }) => ({ fixtureId, scores: scoreReview(fixtureById(fixtureId), review) })));
  const lines = [];
  if (dryRun) lines.push("DRY RUN (no model called)", "These reviews are synthetic: a stand-in reviewer built from the fixtures' own answers. It checks the plumbing and says nothing about any model.", "");
  lines.push(formatScorecard(card), "");
  lines.push(problems.length ? `problems: ${problems.length} of ${FIXTURES.length} fixtures got no usable review and were scored as empty reviews` : "problems: none");
  for (const p of problems) lines.push(`  ${p.fixtureId}: ${p.reason}`);
  if (problems.length === FIXTURES.length) lines.push("  Every fixture failed, so this scorecard says nothing about the model. Check the model name, the key and --base-url.");
  lines.push("", `model: ${dryRun ? "DRY RUN (no model called)" : model}   saved: ${saved ? shown(out) : "NOT SAVED (see the error above)"}`);
  // The scorecard echoes item ids the model chose, so control characters (escape sequences, carriage returns) are taken out of
  // what reaches the terminal. The saved file keeps the model's text exactly as sent.
  console.log(lines.join("\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, " "));
}

main().catch((e) => {
  if (e instanceof UsageError) {
    console.error(`${e.message}\nRun with --help for usage.`);
    process.exitCode = 2;
  } else {
    console.error(`capture.mjs stopped unexpectedly: ${scrub((e && e.stack) || e)}`);
    process.exitCode = 1;
  }
});
