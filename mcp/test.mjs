// Starts the connector as an assistant would, calls every action, and checks the editor link's
// rules (this computer only, local pages only, versioned edits). Run: npm run test:mcp
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { Agent, createServer, request } from "node:http";
import { networkInterfaces, tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { PARTS, CONFIRM, PRE_RESTORE_NAME, PRE_MIGRATION_NAME, PRE_RECOVERY_NAME, parseSource, parseParts, normalizeBoard, partsFromSeries, partsFromBackupText, readSourceText, summaryOf, planRestore, describePoint, sortPoints, preRestoreStamp, preRestoreName, undoSentence } from "./restore.mjs";
import { buildBackup } from "../app/lib/backup.mjs";
import { KEYS, serialize } from "../app/lib/store-core.mjs";
import { migrateFlat, recoverStray, RECOVERED_TITLE, applyLinkEpisodes, pickEpisode, normalizeSeries } from "./series-file.mjs";
import { contentHash } from "./storyline-mcp.mjs";
import { historyEntries, isDiffEntry } from "./history.mjs";
import { wc } from "../app/lib/plan.mjs";

const here = dirname(fileURLToPath(import.meta.url));
let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };

// A series file read as the older checks read it: the current episode's title, text, plan and aiReview at the top
// (the file keeps them in episodes[] since phase 2).
const flatView = (f) => {
  const e = Array.isArray(f.episodes) ? f.episodes.find((x) => x.id === f.currentEpisodeId) || f.episodes[0] : null;
  return e ? { ...f, title: e.title, text: e.text, plan: e.plan, aiReview: e.aiReview } : f;
};
// A series file with the current episode's fields changed (for checks that edit the file by hand).
const wordsOf = (f) => f.episodes.reduce((t, e) => t + wc(e.text), 0);
const withCurrent = (f, fields) => ({ ...f, episodes: f.episodes.map((e) => (e.id === f.currentEpisodeId ? { ...e, ...fields } : e)) });

const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });

const port = await freePort();
const data = mkdtempSync(join(tmpdir(), "storyline-test-"));
const child = spawn(process.execPath, [join(here, "storyline-mcp.mjs")], { env: { ...process.env, STORYLINE_DATA: data, STORYLINE_PORT: String(port) }, stdio: ["pipe", "pipe", "pipe"] });
let stderr = "";
child.stderr.on("data", (d) => { stderr += d; });
child.stdin.on("error", () => {}); // a write after the connector has died is reported by the check waiting on its answer

// JSON-RPC over the child's stdin/stdout. A batch comes back as one line holding a list.
const waiting = new Map();
const stray = []; // answers nobody was waiting for
let buf = "";
child.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    for (const m of Array.isArray(msg) ? msg : [msg]) {
      const answer = waiting.get(m.id);
      if (answer) { waiting.delete(m.id); answer(m); } else stray.push(m);
    }
  }
});
// If the connector dies, whoever is waiting for an answer is released at once (with null) instead of timing out.
child.on("exit", () => { for (const [id, answer] of waiting) { waiting.delete(id); answer(null); } });
let nextId = 1;
const rpc = (method, params) => new Promise((res, rej) => {
  const id = nextId++;
  const t = setTimeout(() => rej(new Error(`timeout on ${method}`)), 5000);
  waiting.set(id, (m) => { clearTimeout(t); res(m); });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
});
// The answer to a request id that was sent by hand (for example inside a batch).
const reply = (id) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error(`timeout waiting for id ${id}`)), 5000);
  waiting.set(id, (m) => { clearTimeout(t); res(m); });
});
const call = async (name, args = {}) => (await rpc("tools/call", { name, arguments: args })).result;

// HTTP to the editor link.
const http = (method, path, { headers = {}, body, raw } = {}) => new Promise((res, rej) => {
  const req = request({ host: "127.0.0.1", port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (r) => {
    let s = ""; r.on("data", (c) => { s += c; }); r.on("end", () => res({ status: r.statusCode, headers: r.headers, body: s ? JSON.parse(s) : null }));
  });
  req.on("error", rej);
  if (raw !== undefined) req.write(raw); // a body sent as given, for text that isn't valid JSON
  else if (body !== undefined) req.write(JSON.stringify(body));
  req.end();
});
const H = { "x-storyline": "1", origin: "http://127.0.0.1:5555" };
let restoreChild = null; // the second connector the restore checks start, stopped and removed at the end
let episodesChild = null; // the third connector (phase 2: many episodes), likewise
let strayChild = null; // the fourth (words an older connector left beside the episodes), likewise
let ledgerChild = null; // the fifth (the episode ledger: version, hash, stale PUT, tools and restore), likewise
let contestChild = null; // the sixth (the contest brief: link PUT and GET, get_contest_brief, history and restore), likewise
const scaleChildren = []; // the seventh and eighth (two processes on one series: history as changes, poll cache, lock), likewise

try {
  // Wait for the link to open.
  for (let i = 0; i < 50 && !stderr.includes("Editor link on"); i++) await new Promise((r) => setTimeout(r, 100));
  check(stderr.includes(`http://127.0.0.1:${port}/series`), "editor link opened on 127.0.0.1", stderr);

  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  check(init.result?.serverInfo?.name === "storyline" && init.result.protocolVersion === "2025-06-18" && init.result.capabilities?.tools, "initialize answers with name, protocol and tools capability");
  // The co-writer discipline (docs/co-writer-governance.md) reaches the assistant through initialize's `instructions`, the
  // same channel as the tools. Each pattern below is one rule that a rewrite of that text must not drop.
  const told = typeof init.result?.instructions === "string" ? init.result.instructions : "";
  const unmet = Object.entries({
    "usage guidance": /get_series[\s\S]*expected_version[\s\S]*replace_passage/,
    "draft from the bible": /bible/i,
    "never invent": /never invent/i,
    "ground in a source": /ground/i,
    "source": /\bsource\b/i,
    "tier2": /tier2/i,
    "unverifiable goes to tier3": /tier3/i,
    "never flatter": /flatter/i,
    "items post open": /\bopen\b/i,
    "routing does not clear": /not clear/i,
    "name check left to the studio": /name-drift/i,
    "help verify a routed claim": /help\b[^.;]*\bverify/i,
    "never imply it cleared": /never imply/i,
    "other edits make the review stale": /stale/i,
    "re-read before posting": /re-read/i,
    "post a review with the version read": /Post a review with base_version, the version get_series returned when you read/,
    "suggest precise right text": /precise/i,
  }).filter(([, rule]) => !rule.test(told)).map(([name]) => name);
  check(told.trim() !== "" && unmet.length === 0,
    "initialize returns instructions: the usage guidance plus the co-writer discipline (bible, never invent, tier2 grounded in a source, name check left to the studio, tier3 for the unverifiable, no flattery, items open, routing does not clear, help verify a routed claim, stale and re-read)",
    told.trim() === "" ? "instructions is missing or empty" : `missing: ${unmet.join(", ")}`);
  // The drafting brief: what a requested draft must be. Each pattern is one rule a rewrite must not drop.
  const briefUnmet = Object.entries({
    "draftRequest is the ask": /draftRequest[^.]*the writer's ask/,
    "fulfil with write_episode, then stop": /fulfil it with write_episode, then stop/,
    "length 1,500 to 1,800": /1,500 to 1,800 words/,
    "never under 1,000": /never under 1,000/,
    "follow the plan in order": /Follow the plan: its scenes in order/,
    "dramatise beats in action and dialogue": /action and dialogue/,
    "no summary sentences": /no summary sentences/,
    "open inside the first scene": /Open inside the first scene/,
    "end on the cliffhanger": /End on the plan's cliffhanger/,
    "no headings or beat notes": /Do not include scene headings or beat notes/,
    "list the episodes first": /call list_episodes or get_series first/,
    "name the episode in every write": /Name the episode \(its id, or its number from 1\) in every write/,
    "write into the request's episode": /Write into the episode its episodeId names/,
    "premises: read the brief": /premises for a contest, call get_contest_brief/,
    "premises: exactly three with rationale": /exactly three premise variants, each with a one-paragraph rationale/,
    "premises: wait for the choice": /wait for the writer's choice before writing anything/,
  }).filter(([, rule]) => !rule.test(told)).map(([name]) => name);
  check(briefUnmet.length === 0 && !told.includes(String.fromCharCode(0x2014)), "initialize instructions carry the drafting brief (draftRequest, length, plan order, dialogue, cliffhanger, no beat notes) and the episode rules (list first, name the episode in every write, write into the request's episode) with no em dash", `missing: ${briefUnmet.join(", ")}`);
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

  const list = await rpc("tools/list", {});
  const names = list.result.tools.map((t) => t.name).sort();
  check(JSON.stringify(names) === JSON.stringify(["check_continuity", "get_contest_brief", "get_series", "list_episodes", "list_restore_points", "plan_vertical_cut", "post_review", "replace_passage", "restore_series", "review_episode", "set_current_episode", "set_episode_title", "set_plan", "update_storyboard", "write_episode"]), "fifteen actions listed", names.join(","));
  const briefTool = list.result.tools.find((t) => t.name === "get_contest_brief");
  check(briefTool?.annotations?.readOnlyHint === true && briefTool.inputSchema.additionalProperties === false && Object.keys(briefTool.inputSchema.properties).join() === "today" && !briefTool.inputSchema.required,
    "get_contest_brief is read-only, with one optional argument, today", JSON.stringify(briefTool?.inputSchema));
  check(list.result.tools.every((t) => t.inputSchema?.type === "object" && t.description), "every action has a description and an input schema");
  const rsTool = list.result.tools.find((t) => t.name === "restore_series");
  const partRe = new RegExp(rsTool?.inputSchema?.properties?.parts?.items?.pattern || "^$");
  check(["text", "title", "board", "bible", "plan", "episodes", "ledger", "episode:ep-2"].every((p) => partRe.test(p)) && !partRe.test("notes")
    && /text, title, board, bible, plan, episodes, ledger or episode:<id>/.test(rsTool.description) && /ledger puts back the series' STATE ledger/.test(rsTool.description) && /never the ledger unless asked/.test(rsTool.description)
    && /story bible and ledger are used/.test(rsTool.description) && /ledger only when named/.test(rsTool.inputSchema.properties.parts.description) && /with the parts you named/.test(rsTool.description) && /every source has a ledger part/.test(rsTool.description) && !/saved before ledgers existed, or a ledger that still fails/.test(rsTool.description) && /works on every series/.test(rsTool.description),
  "restore_series: the parts pattern takes ledger, and the description says what ledger restores, that it is never a default, that a browser backup's ledger is used that every source has a ledger part (none is an empty one) and how to undo a ledger restore (the undo names the parts, and works on every series)", rsTool?.description);

  let r = await call("get_series");
  check(r.structuredContent.version === 0 && r.structuredContent.episode.words === 0, "get_series on a new series: version 0, no words");
  check(r.structuredContent.packet?.n === 1 && r.structuredContent.packet.previous === null && r.structuredContent.packet.state.length === 0 && r.structuredContent.packet.threads.length === 0,
    "get_series includes a packet for episode 1: no previous ending, and no state or threads until a ledger is stored", JSON.stringify(r.structuredContent.packet));

  r = await call("update_storyboard", { name: "The Lighthouse Letters", characters: "Mara Quinn, an archivist who wants answers", cast: "Theo, her brother; Ines, the clerk", world: "A grey coastal town", tone: "Quiet and tense" });
  check(r.structuredContent?.version === 1 && r.structuredContent.changed.includes("cast"), "update_storyboard saves fields (version 1)", JSON.stringify(r));

  r = await call("write_episode", { text: "Mara found the letter.", mode: "replace" });
  check(r.isError && /expected_version/.test(r.content[0].text), "replacing the whole episode without a version is refused");

  const story = [
    "The letter lay face down on the mat, and Mara almost stepped on it.",
    "\"You knew about this,\" she said. \"You knew and you said nothing.\"",
    "\"I knew it was coming,\" Theo said. \"Not this soon.\"",
    "Ines handed her the box and did not say a word.",
  ].join("\n\n");
  r = await call("write_episode", { text: story, mode: "replace", expected_version: 1 });
  check(r.structuredContent?.version === 2 && r.structuredContent.words > 30, "write_episode replace with the right version (version 2)", JSON.stringify(r));

  r = await call("write_episode", { text: "\"Who sent it?\" she asked. Theo would not recieve the question.", mode: "append" });
  check(r.structuredContent?.version === 3, "write_episode append (version 3)");

  r = await call("replace_passage", { find: "did not say a word", replace: "kept her eyes on the floor" });
  check(r.structuredContent?.version === 4, "replace_passage changes one exact passage (version 4)");
  r = await call("replace_passage", { find: "not in the story at all", replace: "x" });
  check(r.isError && /isn't in the episode/.test(r.content[0].text), "replace_passage refuses a passage that isn't there");
  r = await call("replace_passage", { find: "Theo", replace: "T." });
  check(r.isError && /appears 2 times/.test(r.content[0].text), "replace_passage refuses a passage that appears more than once", r.content[0].text);

  r = await call("set_episode_title", { title: "The Letter", expected_version: 4 });
  check(r.structuredContent?.version === 5 && r.structuredContent.title === "The Letter", "set_episode_title (version 5)");
  r = await call("set_episode_title", { title: "Stale", expected_version: 3 });
  check(r.isError && /changed since version 3/.test(r.content[0].text), "an edit based on an old version is refused");

  r = await call("get_series");
  const s = r.structuredContent;
  check(s.version === 5 && s.episode.title === "The Letter" && s.episode.text.includes("kept her eyes on the floor") && s.cast.length === 3 && s.series === "The Lighthouse Letters", "get_series shows every change and the cast of three", JSON.stringify(s).slice(0, 300));

  r = await call("review_episode");
  const rv = r.structuredContent;
  check(Array.isArray(rv.tier1) && Array.isArray(rv.tier2) && Array.isArray(rv.tier3) && rv.tier2.some((x) => x.wrong === "recieve" && x.right === "receive"), "review_episode returns the three tiers and the misspelling as a tier-2 correction", JSON.stringify(rv).slice(0, 300));
  check(rv.tier2.some((x) => /publishing opens at/.test(x.why)), "review_episode says how many words are left before publishing");
  check(rv.tier1.every((x) => x.why) && rv.tier2.every((x) => x.why) && rv.tier3.every((x) => x.why), "every review item carries a why");

  // The text already says "Mara"; a bible that spells her "Marina" makes that a drift. Read-only, so the version stays 5 for the link checks below.
  r = await call("check_continuity", { bible: [{ name: "Marina" }] });
  const ci = r.structuredContent;
  check(Array.isArray(ci.items), "check_continuity returns an items array", JSON.stringify(ci).slice(0, 200));
  check(ci.items.some((x) => x.wrong === "Mara" && x.right === "Marina" && x.blocks === true), "check_continuity flags a name that drifts from the bible as a blocking correction", JSON.stringify(ci).slice(0, 300));

  r = await call("plan_vertical_cut");
  const pv = r.structuredContent;
  check(pv.aspect === "9:16" && pv.clips.length >= 1 && pv.clips[0].shots.length === 5, "plan_vertical_cut: one shot per paragraph", JSON.stringify(pv).slice(0, 300));

  const bad = await rpc("tools/call", { name: "delete_everything", arguments: {} });
  check(bad.error?.code === -32602, "an unknown action is refused");
  const nomethod = await rpc("resources/list", {});
  check(nomethod.error?.code === -32601, "an unknown method is refused");

  // ---- the editor link ----
  let h = await http("GET", "/series", { headers: { origin: "http://127.0.0.1:5555" } });
  check(h.status === 403, "link refuses a request without the x-storyline header");
  h = await http("GET", "/series", { headers: H });
  check(h.status === 200 && h.body.version === 5 && h.headers["access-control-allow-origin"] === "http://127.0.0.1:5555", "link serves the series to a page from this computer");
  h = await http("GET", "/series?since=5", { headers: H });
  check(h.status === 204, "link answers 'no change' when the editor is up to date");
  h = await http("GET", "/series", { headers: { ...H, origin: "https://evil.example" } });
  check(h.status === 403 && !h.headers["access-control-allow-origin"], "link refuses pages from other websites");
  h = await http("GET", "/series", { headers: { ...H, host: "evil.example" } });
  check(h.status === 403, "link refuses a request addressed to another host name");
  h = await http("OPTIONS", "/series", { headers: { origin: "http://localhost:3000", "access-control-request-method": "PUT", "access-control-request-headers": "content-type,x-storyline" } });
  check(h.status === 204 && /x-storyline/.test(h.headers["access-control-allow-headers"] || ""), "link allows the editor's preflight from localhost");

  h = await http("PUT", "/series", { headers: { ...H, "content-type": "application/json" }, body: { base_version: 4, text: "old" } });
  check(h.status === 409 && h.body.version === 5 && h.body.text.includes("kept her eyes"), "link refuses a writer edit based on an old version and returns the latest");
  h = await http("PUT", "/series", { headers: { ...H, "content-type": "application/json" }, body: { base_version: 5, text: s.episode.text + "\n\nThe lighthouse blinked once.", title: "The Letter" } });
  check(h.status === 200 && h.body.version === 6, "link saves the writer's edit (version 6)");
  r = await call("get_series");
  check(r.structuredContent.changed_by === "writer" && r.structuredContent.episode.text.endsWith("The lighthouse blinked once."), "the assistant reads the writer's latest words");

  const outside = Object.values(networkInterfaces()).flat().find((n) => n && n.family === "IPv4" && !n.internal);
  if (outside) {
    const reached = await new Promise((res) => {
      const q = request({ host: outside.address, port, path: "/series", timeout: 1500 }, () => res(true));
      q.on("error", () => res(false)); q.on("timeout", () => { q.destroy(); res(false); }); q.end();
    });
    check(!reached, `link can't be reached from this computer's network address (${outside.address})`);
  } else console.log("SKIP  no network address on this computer to test outside access from");

  const file = JSON.parse(readFileSync(join(data, "series.json"), "utf8"));
  check(file.version === 6 && Array.isArray(file.episodes) && file.episodes.length === 1 && !("text" in file) && file.history.length === 6 && file.history[0].version === 5, "the series file keeps earlier versions in its history");

  // ---- A6: the writer's bible and the co-writer's review cross the link ----
  // These start from version 6 (the writer's last edit above) and only add to it, so the version
  // numbers in the checks before this block are untouched.
  const putLink = (body) => http("PUT", "/series", { headers: { ...H, "content-type": "application/json" }, body });
  const getLink = (query = "") => http("GET", "/series" + query, { headers: H });
  // The version now, read over the link (not get_series, so the assistant's last-read version is left as it was).
  const at = async () => (await getLink()).body.version;

  const tool = list.result.tools.find((t) => t.name === "post_review");
  check(!!tool && tool.annotations?.readOnlyHint !== true && tool.inputSchema.required?.includes("review") && tool.inputSchema.required?.includes("base_version") && tool.inputSchema.properties.base_version?.type === "integer" && tool.inputSchema.additionalProperties === false
    && ["tier1", "tier2", "tier3"].every((k) => tool.inputSchema.properties.review.properties[k]?.type === "array"),
  "post_review is a mutating action that takes a review with the three tier lists and requires base_version, the version read");

  // The bible: the writer's canon, saved and served by the link.
  const bible = [
    { id: "b-0-marina-quinn", name: "Marina Quinn", aka: "Marina", note: "The archivist; the lead" },
    { name: "Theo Quinn", aka: "Theo" },
  ];
  h = await putLink({ base_version: 6, bible });
  const bibleSaved = h.status === 200 && h.body.version === 7;
  h = await getLink();
  check(bibleSaved && isDeepStrictEqual(h.body.bible, bible) && h.body.aiReview === null && h.body.text.endsWith("The lighthouse blinked once."),
    "the writer's bible round-trips through the link (PUT, then GET) and the draft is untouched (version 7)", JSON.stringify(h.body.bible));

  const messy = [...bible, { aka: "no name" }, { name: "" }, { name: "   " }, { name: 42 }, null, "Mara", { name: "Ines Vale", aka: "Ines", id: { nested: true }, note: 5, extra: "dropped" }];
  const kept = [...bible, { name: "Ines Vale", aka: "Ines" }];
  h = await putLink({ base_version: 7, bible: messy });
  const messySaved = h.status === 200 && h.body.version === 8;
  h = await getLink();
  check(messySaved && isDeepStrictEqual(h.body.bible, kept), "the link drops bible entries with no name and any field it doesn't know (version 8)", JSON.stringify(h.body.bible));

  h = await putLink({ base_version: 8, bible: "not a list" });
  const notListA = h.status === 200 && h.body.version === 8;
  h = await putLink({ base_version: 8, bible: { name: "Not a list either" } });
  check(notListA && h.status === 200 && h.body.version === 8, "a bible that isn't a list is ignored: no change, no new version", JSON.stringify(h.body));

  h = await getLink("?since=8");
  const noChange = h.status === 204;
  h = await getLink("?since=7");
  check(noChange && h.status === 200 && h.body.version === 8 && h.body.bible.length === 3, "since still answers 'no change' at the current version, and sends the bible when the editor is behind");

  // review_episode now reads the stored bible. `rv` above was taken before one existed.
  r = await call("review_episode");
  const rb = r.structuredContent;
  check(rb.version === 8 && rv.tier2.every((x) => !(x.wrong === "Mara" && x.right === "Marina")) && rb.tier2.some((x) => x.wrong === "Mara" && x.right === "Marina" && x.blocks === true && /^Story bible/.test(x.source)),
    "review_episode reads the stored bible: Mara against Marina is flagged (it was not before a bible was stored)", JSON.stringify(rb.tier2).slice(0, 300));

  // post_review: the co-writer's review, stored for the studio to show.
  const before = (await call("get_series")).structuredContent;
  const honest = {
    tier1: [{ id: "cw-hold-1", label: "The letter opens the scene", why: "The first line puts a concrete object on the page, so the listener is in the scene at once." }],
    tier2: [{ id: "cw-name-1", span: "Mara", wrong: "Mara", right: "Marina", why: "The bible spells her Marina; the draft says Mara.", source: "Story bible: Marina Quinn", blocks: true }],
    tier3: [{ id: "cw-open-1", line: "I knew it was coming, Theo said.", why: "Whether Theo could know this depends on events outside this episode that I can't confirm.", source: "Needs your co-writer" }],
    words: 77,
  };
  r = await call("post_review", { review: honest, base_version: 8 });
  const posted = r.structuredContent?.aiReview;
  check(r.structuredContent?.version === 9 && posted?.by === "assistant" && posted.baseVersion === 8 && Math.abs(Date.now() - posted.at) < 60_000 && posted.words === 77
    && posted.tier1.length === 1 && posted.tier2.length === 1 && posted.tier3.length === 1 && posted.tier2[0].source === "Story bible: Marina Quinn" && posted.tier2[0].blocks === true,
  "post_review stores the review and stamps it: by assistant, when, and the version it was run against (version 9)", JSON.stringify(r).slice(0, 300));
  h = await getLink();
  check(isDeepStrictEqual(h.body.aiReview, posted) && h.body.aiReview?.by === "assistant" && h.body.version === 9 && h.body.text === before.episode.text && h.body.title === before.episode.title && isDeepStrictEqual(h.body.bible, kept),
    "the link serves the review to the editor, and the draft, title and bible are unchanged");

  // Honesty: only the writer moves an item out of open, and the caller can't dress up the stamp.
  const sneaky = {
    tier1: [{ id: "n1", label: "Holds up", why: "A reason.", status: "keep" }],
    tier2: [{ id: "n2", span: "teh", wrong: "teh", right: "the", why: "A misspelling.", source: "Standard spelling", status: "fixed" }],
    tier3: [
      { id: "n3", line: "A specific claim.", why: "A person must check it.", source: "Needs your co-writer", status: "reviewed" },
      { id: "n4", line: "Another claim.", why: "A person must check it.", source: "Needs your co-writer", status: "routed" },
    ],
    by: "writer", at: 1, baseVersion: 0, extra: "dropped",
  };
  r = await call("post_review", { review: sneaky, base_version: 9 });
  const postOk = !r.isError;
  h = await getLink();
  const stored = h.body.aiReview;
  const items = [...stored.tier1, ...stored.tier2, ...stored.tier3];
  check(postOk && items.length === 4 && items.every((x) => x.status === "open"), "post_review stores every item as open: a sneaked-in keep, fixed, reviewed or routed is ignored", JSON.stringify(items.map((x) => x.status)));
  check(stored.by === "assistant" && stored.baseVersion === 9 && Math.abs(Date.now() - stored.at) < 60_000 && !("extra" in stored) && h.body.version === 10,
    "a caller can't set the review's by, at or baseVersion, or add other fields to it (version 10)", JSON.stringify({ by: stored.by, at: stored.at, baseVersion: stored.baseVersion, extra: stored.extra }));

  // A tier-2 correction must say what grounds it; one that can't belongs in tier 3.
  const bare = { id: "x", wrong: "a", right: "b", why: "A reason." };
  const refusals = [];
  for (const item of [bare, ...["", "   ", 7, null].map((source) => ({ ...bare, source }))]) {
    const q = await call("post_review", { review: { tier2: [item] }, base_version: 10 });
    refusals.push(q.isError === true && /source/.test(q.content[0].text));
  }
  const beside = await call("post_review", { review: { tier2: [{ ...bare, source: "Standard spelling" }, { id: "bad", why: "No source." }] }, base_version: 10 });
  refusals.push(beside.isError === true && /tier2\[1\]/.test(beside.content[0].text));
  check(refusals.every(Boolean), "post_review refuses a tier-2 item with no source (missing, blank or not text), even beside a good one", JSON.stringify(refusals));

  const malformed = [{}, { review: null }, { review: "a review" }, { review: [] }, { review: {} }, { review: { words: 5 } }, { review: { tier2: "nope" } }, { review: { tier1: [], tier3: {} } }, { review: { tier3: [null] } }, { review: { tier1: ["text"] } }];
  const clear = [];
  for (const a of malformed) {
    const q = await call("post_review", { ...a, base_version: 10 });
    clear.push(q.isError === true && !/Something went wrong/.test(q.content[0].text));
  }
  check(clear.every(Boolean), "post_review answers a missing or malformed review with a clear message, not a crash", JSON.stringify(clear));

  h = await getLink();
  check(h.body.version === 10 && isDeepStrictEqual(h.body.aiReview, stored), "a refused review stores nothing: same version, same review as before");

  // The editor's link can read the review but never write it.
  h = await putLink({ base_version: 10, aiReview: { tier1: [], tier2: [], tier3: [], by: "writer", at: 1, baseVersion: 0 } });
  const forgedIgnored = h.status === 200 && h.body.version === 10;
  h = await getLink();
  check(forgedIgnored && isDeepStrictEqual(h.body.aiReview, stored), "the editor's link can't write the review: a PUT carrying aiReview changes nothing");

  // The editor adopts a refused (409) edit's body as it would a GET, so it must carry the review too.
  h = await putLink({ base_version: 9, text: "A stale edit." });
  check(h.status === 409 && h.body.version === 10 && isDeepStrictEqual(h.body.aiReview, stored) && isDeepStrictEqual(h.body.bible, kept),
    "a refused (stale) editor edit returns the latest bible and review along with the story");

  // A series file saved before A6 has neither field: it must still read, and the next save writes them.
  // A file where they are null rather than missing must read the same way.
  // (Since phase 2 the review lives on each episode, so it is removed there.)
  const legacy = JSON.parse(readFileSync(join(data, "series.json"), "utf8"));
  delete legacy.bible;
  legacy.episodes = legacy.episodes.map(({ aiReview: _r, ...e }) => e);
  writeFileSync(join(data, "series.json"), JSON.stringify({ ...legacy, bible: null, episodes: legacy.episodes.map((e) => ({ ...e, aiReview: null })) }));
  h = await getLink();
  r = await call("review_episode");
  const nullReads = h.status === 200 && isDeepStrictEqual(h.body.bible, []) && h.body.aiReview === null && !r.isError && Array.isArray(r.structuredContent.tier2);
  writeFileSync(join(data, "series.json"), JSON.stringify(legacy));
  h = await getLink();
  r = await call("review_episode");
  const missingReads = h.status === 200 && isDeepStrictEqual(h.body.bible, []) && h.body.aiReview === null && !r.isError && Array.isArray(r.structuredContent.tier2);
  r = await call("set_episode_title", { title: "The Letter", expected_version: 10 });
  const migrated = JSON.parse(readFileSync(join(data, "series.json"), "utf8"));
  check(nullReads && missingReads && !r.isError && Array.isArray(migrated.bible) && migrated.episodes.every((e) => "aiReview" in e && e.aiReview === null),
    "a series file saved before A6 (no bible, no review, or null ones) still reads as [] and null, review_episode runs, and the next save writes both fields", JSON.stringify({ nullReads, missingReads, bible: migrated.bible, aiReview: migrated.aiReview }));

  // ---- Batch 1.5: get_series shows the canon and the review; the review carries a draft fingerprint ----
  // This starts from version 11 (the migrated file above) and uses relative versions after that.
  // The test's own FNV-1a (32-bit, over UTF-16 code units), written with BigInt so it shares no code
  // with the connector. The connector must stamp exactly this; "" and "foobar" are also pinned below
  // to the published FNV-1a vectors.
  const fnv1a = (t) => { let x = 0x811c9dc5n; for (let i = 0; i < t.length; i++) x = ((x ^ BigInt(t.charCodeAt(i))) * 0x01000193n) & 0xffffffffn; return Number(x); };
  const seriesFile = join(data, "series.json");

  // With no canon and no review yet, and with nulls in the file, get_series still returns [] and null.
  r = await call("get_series");
  const noneShown = isDeepStrictEqual(r.structuredContent.bible, []) && r.structuredContent.aiReview === null;
  const onDisk = readFileSync(seriesFile, "utf8");
  writeFileSync(seriesFile, JSON.stringify(withCurrent({ ...JSON.parse(onDisk), bible: null }, { aiReview: null })));
  r = await call("get_series");
  const nullsShown = isDeepStrictEqual(r.structuredContent.bible, []) && r.structuredContent.aiReview === null;
  writeFileSync(seriesFile, onDisk);
  check(noneShown && nullsShown, "get_series returns bible [] and aiReview null when there are none, even if the file holds nulls");

  // The co-writer can read the canon and its own review. The forged fingerprint sent here must be ignored.
  const full = {
    tier1: [{ id: "g1", label: "Quick, clean opening", why: "The first paragraph is short, so the listener is in the scene at once." }],
    tier2: [{ id: "g2", span: "recieve", wrong: "recieve", right: "receive", why: "This looks like a misspelling of receive.", source: "Standard spelling" }],
    tier3: [{ id: "g3", line: "I knew it was coming, Theo said.", why: "Whether Theo could know this depends on an earlier episode I can't confirm.", source: "Needs your co-writer" }],
  };
  h = await putLink({ base_version: 11, bible: kept });
  const canonSaved = h.status === 200 && h.body.version === 12;
  r = await call("post_review", { review: { ...full, reviewedLen: 1, reviewedHash: 1 }, base_version: 12 });
  const stamp1 = r.structuredContent?.aiReview;
  r = await call("get_series");
  const gs = r.structuredContent;
  check(canonSaved && gs.version === 13 && ["updated", "changed_by", "series", "storyboard", "cast", "episode"].every((k) => k in gs) && gs.series === "The Lighthouse Letters" && gs.cast.length === 3
    && isDeepStrictEqual(gs.bible, kept) && isDeepStrictEqual(gs.aiReview, stamp1) && gs.aiReview.tier1[0].status === "open" && gs.aiReview.tier2[0].status === "open",
  "get_series shows the writer's bible and the review you posted (every item open), and still every field it had before", JSON.stringify(gs).slice(0, 200));

  // The review is stamped with the length and fingerprint of the draft it was posted against.
  const text1 = gs.episode.text;
  h = await getLink();
  check(Number.isInteger(stamp1.reviewedHash) && stamp1.reviewedHash >= 0 && stamp1.reviewedHash <= 0xffffffff && stamp1.reviewedLen === text1.length && stamp1.reviewedHash === fnv1a(text1) && isDeepStrictEqual(h.body.aiReview, stamp1),
    "post_review stamps reviewedLen and reviewedHash from the stored draft (values the caller sent are ignored), and the link serves them", JSON.stringify({ len: stamp1.reviewedLen, hash: stamp1.reviewedHash, want: [text1.length, fnv1a(text1)] }));

  // The fingerprint follows the draft: an added line changes it, the same draft repeats it, and a
  // same-length edit (a typo fix) still changes it, which the length alone would miss.
  const post = async () => (await call("post_review", { review: full, base_version: await at() })).structuredContent.aiReview;
  await call("write_episode", { text: "A new line.", mode: "append" });
  const afterAppend = await post();
  const again = await post();
  await call("replace_passage", { find: "A new line.", replace: "A new lone." });
  const afterTypo = await post();
  check(afterAppend.reviewedHash !== stamp1.reviewedHash && afterAppend.reviewedLen > stamp1.reviewedLen
    && again.reviewedHash === afterAppend.reviewedHash && again.reviewedLen === afterAppend.reviewedLen
    && afterTypo.reviewedLen === afterAppend.reviewedLen && afterTypo.reviewedHash !== afterAppend.reviewedHash,
  "reviewedHash follows the draft: it changes when text is added, repeats for the same draft, and changes for a same-length edit", JSON.stringify([stamp1, afterAppend, again, afterTypo].map((x) => [x.reviewedLen, x.reviewedHash])));

  // Pinned to the published FNV-1a vectors, so the editor can be built against a standard rather than against this file.
  let v = (await call("get_series")).structuredContent.version;
  h = await putLink({ base_version: v, text: "" });
  const emptyStamp = await post();
  v = (await call("get_series")).structuredContent.version;
  await call("write_episode", { text: "foobar", mode: "replace", expected_version: v });
  const foobarStamp = await post();
  check(h.status === 200 && emptyStamp.reviewedLen === 0 && emptyStamp.reviewedHash === 0x811c9dc5 && foobarStamp.reviewedLen === 6 && foobarStamp.reviewedHash === 0xbf9cf968,
    "the fingerprint is FNV-1a: an empty draft stamps 0x811c9dc5 and 'foobar' stamps 0xbf9cf968 (the published test vectors)", JSON.stringify({ emptyStamp: [emptyStamp.reviewedLen, emptyStamp.reviewedHash], foobarStamp: [foobarStamp.reviewedLen, foobarStamp.reviewedHash] }));

  // Every item needs an id and its text: tier 1 label and why, tier 2 why (and source), tier 3 line and why.
  // One bad item refuses the whole review, and the message names the tier and field.
  const withoutField = (tier, field) => ({ ...full, [tier]: full[tier].map(({ [field]: _gone, ...rest }) => rest) });
  const withField = (tier, field, value) => ({ ...full, [tier]: full[tier].map((item) => ({ ...item, [field]: value })) });
  const beforeRefusals = (await getLink()).body;
  const named = [];
  for (const [tier, field] of [["tier1", "id"], ["tier2", "id"], ["tier3", "id"], ["tier1", "label"], ["tier1", "why"], ["tier2", "why"], ["tier3", "line"], ["tier3", "why"]]) {
    const q = await call("post_review", { review: withoutField(tier, field), base_version: await at() });
    named.push(q.isError === true && q.content[0].text.includes(`${tier}[0].${field}`));
  }
  for (const [tier, field, value] of [["tier2", "id", 5], ["tier1", "id", ""], ["tier3", "id", "   "], ["tier1", "label", 7], ["tier3", "line", null], ["tier2", "why", ""]]) {
    const q = await call("post_review", { review: withField(tier, field, value), base_version: await at() });
    named.push(q.isError === true && q.content[0].text.includes(`${tier}[0].${field}`));
  }
  check(named.every(Boolean), "post_review refuses an item with no id, a tier-1 item with no label or why, a tier-2 item with no why, a tier-3 item with no line or why (or one blank or not text), naming the tier and field", JSON.stringify(named));

  // Refusals store nothing, and a fully formed review still goes through (tier-1 items too, stored open).
  const afterRefusals = (await getLink()).body;
  r = await call("post_review", { review: full, base_version: await at() });
  h = await getLink();
  check(afterRefusals.version === beforeRefusals.version && isDeepStrictEqual(afterRefusals.aiReview, beforeRefusals.aiReview)
    && !r.isError && r.structuredContent.version === beforeRefusals.version + 1 && h.body.aiReview.tier1[0].id === "g1" && h.body.aiReview.tier1[0].status === "open" && h.body.aiReview.tier3[0].line === full.tier3[0].line,
  "refused items store nothing (same version, same review), and a fully formed review still stores", JSON.stringify(r).slice(0, 200));

  // The refusal lists every problem at once, so the review can be fixed in one pass.
  r = await call("post_review", { review: { tier1: [{ id: "a", why: "A reason." }], tier2: [{ id: "b", why: "A reason." }], tier3: [{ why: "A reason." }] }, base_version: await at() });
  const listed = r.isError ? r.content[0].text : "";
  check(["tier1[0].label", "tier2[0].source", "tier3[0].id", "tier3[0].line"].every((p) => listed.includes(p)), "post_review names every problem in one refusal, so a review can be fixed in one pass", listed);

  // ---- Batch 1.6: check_continuity defaults to the stored bible; tier-3 sources; ids unique within a tier ----
  const currentVersion = async () => (await call("get_series")).structuredContent.version;

  // With no bible argument, check_continuity checks the writer's stored bible, so leaving it out never reads
  // as "no drift" with nothing checked against. A list passed in (even an empty one) is used as given.
  r = await call("write_episode", { text: "Mara found the letter.\n\nTheo said nothing.", mode: "replace", expected_version: await currentVersion() });
  const draftSet = !r.isError;
  const out = (q) => q.structuredContent ?? { items: null, note: "" }; // an error result fails the check instead of throwing
  const flagsMara = (q) => !!out(q).items?.some((x) => x.wrong === "Mara" && x.right === "Marina" && x.blocks === true && /^Story bible: Marina Quinn/.test(x.source));
  const byDefault = await call("check_continuity");
  const emptyGiven = await call("check_continuity", { bible: [] });
  const otherGiven = await call("check_continuity", { bible: [{ name: "Mara" }] });
  const notAList = await call("check_continuity", { bible: "Marina" });
  check(draftSet && flagsMara(byDefault) && /stored bible \(3 entries\)/.test(out(byDefault).note)
    && out(emptyGiven).items?.length === 0 && out(otherGiven).items?.length === 0 && /the bible you passed \(1 entry\)/.test(out(otherGiven).note)
    && flagsMara(notAList),
  "check_continuity with no bible argument checks the stored bible (Mara against Marina is flagged); a list passed in, even an empty one, overrides it; a non-list is ignored", JSON.stringify([byDefault, emptyGiven, otherGiven, notAList].map((q) => out(q).items?.length)));

  // And when the bible it used is empty, it says nothing was checked rather than returning a bare "no items".
  h = await putLink({ base_version: await currentVersion(), bible: [] });
  const storedEmptied = h.status === 200;
  const nothingStored = out(await call("check_continuity"));
  const nothingPassed = out(await call("check_continuity", { bible: [] }));
  check(storedEmptied && nothingStored.items?.length === 0 && /stored bible \(0 entries\)\. It is empty, so nothing was checked/.test(nothingStored.note)
    && nothingPassed.items?.length === 0 && /bible you passed \(0 entries\)\. It is empty, so nothing was checked/.test(nothingPassed.note),
  "check_continuity says so when the bible it used is empty: no items, and the note says nothing was checked", JSON.stringify([nothingStored.note, nothingPassed.note]));

  // Tier-3 items need a source too: the same receipt rule as tier 2.
  const tier3Item = (patch) => ({ tier3: [{ id: "s1", line: "A claim.", why: "A person must check it.", ...patch }] });
  const beforeTier3 = (await getLink()).body;
  const refusedTier3 = [];
  for (const review of [tier3Item({}), tier3Item({ source: "" }), tier3Item({ source: "   " }), tier3Item({ source: 7 }), tier3Item({ source: null })]) {
    const q = await call("post_review", { review, base_version: await at() });
    refusedTier3.push(q.isError === true && q.content[0].text.includes("tier3[0].source"));
  }
  const afterTier3 = (await getLink()).body;
  check(refusedTier3.every(Boolean) && afterTier3.version === beforeTier3.version && isDeepStrictEqual(afterTier3.aiReview, beforeTier3.aiReview),
    "post_review refuses a tier-3 item with no source (missing, blank or not text), naming tier3 and source, and stores nothing", JSON.stringify(refusedTier3));
  r = await call("post_review", { review: tier3Item({ source: "Episode 3, which I can't see" }), base_version: await at() });
  h = await getLink();
  check(!r.isError && h.body.version === beforeTier3.version + 1 && h.body.aiReview.tier3[0].source === "Episode 3, which I can't see" && h.body.aiReview.tier3[0].status === "open",
    "a tier-3 item with a source stores fine, and still reads open", JSON.stringify(r).slice(0, 200));

  // Ids are unique within a tier (the editor keys items by tier and id), but may repeat across tiers.
  const tier1Item = (id) => ({ id, label: "Holds up", why: "A reason." });
  const tier2Item = (id) => ({ id, wrong: "teh", right: "the", why: "A misspelling.", source: "Standard spelling" });
  const tier3Made = (id) => ({ id, line: "A claim.", why: "A person must check it.", source: "Needs your co-writer" });
  const beforeDupes = (await getLink()).body;
  const dupes = [];
  for (const [tier, make] of [["tier1", tier1Item], ["tier2", tier2Item], ["tier3", tier3Made]]) {
    const q = await call("post_review", { review: { [tier]: [make("dup"), make("other"), make("dup")] }, base_version: await at() });
    dupes.push(q.isError === true && q.content[0].text.includes(`${tier}[2].id "dup" repeats ${tier}[0]`));
  }
  const alongside = await call("post_review", { review: { tier2: [tier2Item("d"), { id: "d", why: "A reason." }] }, base_version: await at() });
  const alongsideText = alongside.isError ? alongside.content[0].text : "";
  const afterDupes = (await getLink()).body;
  check(dupes.every(Boolean) && alongsideText.includes('tier2[1].id "d" repeats tier2[0]') && alongsideText.includes("tier2[1].source")
    && afterDupes.version === beforeDupes.version && isDeepStrictEqual(afterDupes.aiReview, beforeDupes.aiReview),
  "post_review refuses a repeated id within a tier (tier 1, 2 and 3), naming the tier and id, in the same refusal as any other problem, and stores nothing", JSON.stringify({ dupes, alongsideText }));
  r = await call("post_review", { review: { tier1: [tier1Item("x")], tier2: [tier2Item("x")], tier3: [tier3Made("x")] }, base_version: await at() });
  h = await getLink();
  check(!r.isError && ["tier1", "tier2", "tier3"].every((t) => h.body.aiReview[t][0].id === "x") && h.body.version === beforeDupes.version + 1,
    "the same id in different tiers is allowed, and a clean review still stores", JSON.stringify(r).slice(0, 200));

  // ---- post_review names the version the reviewer read (ChatGPT review, 2026-12-28) ----
  // A review read at one version and posted after the writer changed the text used to be stamped against text the
  // reviewer never saw, so the studio showed it as current. Now the post carries base_version, and any other version
  // than the current one is refused with nothing stored.
  const readAt = (await call("get_series")).structuredContent; // the reviewer reads the episode here
  const prepared = { tier1: [tier1Item("v-1")], tier2: [tier2Item("v-2")] };
  h = await putLink({ base_version: readAt.version, text: readAt.episode.text + "\n\nShe leaves." }); // the writer types meanwhile
  const writerEdited = h.status === 200 && h.body.version === readAt.version + 1;
  const bytesBeforeStale = readFileSync(seriesFile, "utf8");
  r = await call("post_review", { review: prepared, base_version: readAt.version });
  const staleWant = `The series changed since you read it (version ${readAt.version} to ${readAt.version + 1}). The current text is included; read it, then post with base_version ${readAt.version + 1}.`;
  check(writerEdited && r.isError === true && r.content[0].text === staleWant && r.structuredContent?.code === 409
    && r.structuredContent.base_version === readAt.version && r.structuredContent.version === readAt.version + 1 && readFileSync(seriesFile, "utf8") === bytesBeforeStale,
  "post_review with an older base_version (read at v, the writer typed, v+1 now) is refused (409) with the plain sentence, and nothing is stored: the series file is byte for byte the same", JSON.stringify(r).slice(0, 300));

  const nowText = (await call("get_series")).structuredContent.episode;
  check(r.structuredContent?.text === nowText.text && r.structuredContent.text.endsWith("She leaves.") && r.structuredContent.title === nowText.title && r.structuredContent.episode === nowText.id && r.structuredContent.n === nowText.n,
    "the 409 payload carries the episode's current text (the writer's sentence included) and title, so a retry has read them", JSON.stringify(r.structuredContent).slice(0, 300));

  const ahead = await call("post_review", { review: prepared, base_version: readAt.version + 5 });
  check(ahead.isError === true && ahead.structuredContent?.code === 409 && /base_version \d+ is newer than the story/.test(ahead.content[0].text) && readFileSync(seriesFile, "utf8") === bytesBeforeStale,
    "post_review with a base_version newer than the story is refused (409), and nothing is stored", JSON.stringify(ahead).slice(0, 300));

  const missing = [];
  for (const extra of [{}, { base_version: null }, { base_version: "3" }, { base_version: 1.5 }, { base_version: -1 }, { base_version: 1e300 }]) {
    const q = await call("post_review", { review: prepared, ...extra });
    missing.push(q.isError === true && q.structuredContent?.code === 400 && /^base_version (is needed|must be)/.test(q.content[0].text) && /Nothing was posted\.$/.test(q.content[0].text)
      && !/story is at version|"version"/.test(q.content[0].text + JSON.stringify(q.structuredContent)));
  }
  check(missing.every(Boolean) && readFileSync(seriesFile, "utf8") === bytesBeforeStale,
    "post_review without base_version (left out, null, text, a fraction, below zero, 1e300) is refused (400) with a sentence naming base_version, without the current version number, and nothing is stored", JSON.stringify(missing));

  // Read again, then post: accepted, and stamped from the text the reviewer read, the writer's sentence included.
  const reread = (await call("get_series")).structuredContent;
  r = await call("post_review", { review: prepared, base_version: reread.version });
  const fresh = r.structuredContent?.aiReview;
  check(!r.isError && reread.episode.text.endsWith("She leaves.") && r.structuredContent.version === reread.version + 1 && fresh.baseVersion === reread.version
    && fresh.reviewedLen === reread.episode.text.length && fresh.reviewedHash === fnv1a(reread.episode.text) && isDeepStrictEqual((await getLink()).body.aiReview, fresh),
  "post_review at the version read (the current one) is accepted, stamped with that version and that text's length and fingerprint", JSON.stringify(fresh).slice(0, 300));

  // Two reviewers read the same version: the first post raises the version, so the second is refused and must read
  // again (the check is series-wide, so a post counts as a change: conservative, never stamping unread text).
  const shared = await at();
  const first = await call("post_review", { review: prepared, base_version: shared });
  const second = await call("post_review", { review: prepared, base_version: shared });
  const third = await call("post_review", { review: prepared, base_version: await at() });
  check(!first.isError && second.isError === true && second.structuredContent?.code === 409 && !third.isError,
    "two reviewers who read the same version: the first post is accepted, the second is refused (409) until it reads again, then accepted", JSON.stringify([first.isError, second.isError, third.isError]));

  // ---- Drafting: the plan and the draft request ----
  // A series file saved before these existed has neither field: get_series and the link read both as null.
  const beforePlanFile = JSON.parse(readFileSync(seriesFile, "utf8"));
  delete beforePlanFile.draftRequest;
  beforePlanFile.episodes = beforePlanFile.episodes.map(({ plan: _p, ...e }) => e);
  writeFileSync(seriesFile, JSON.stringify(beforePlanFile));
  const gsOld = (await call("get_series")).structuredContent;
  h = await getLink();
  const vOld = await currentVersion();
  r = await call("set_episode_title", { title: "The Letter", expected_version: vOld });
  const savedOld = JSON.parse(readFileSync(seriesFile, "utf8"));
  check(gsOld.plan === null && gsOld.draftRequest === null && h.status === 200 && h.body.plan === null && h.body.draftRequest === null
    && !r.isError && savedOld.episodes.every((e) => "plan" in e && e.plan === null) && "draftRequest" in savedOld && savedOld.draftRequest === null,
  "a series file with no plan or draftRequest reads both as null (get_series and the link), and the next save writes them as null", JSON.stringify({ plan: gsOld.plan, dr: gsOld.draftRequest, link: [h.body.plan, h.body.draftRequest], saved: [savedOld.plan, savedOld.draftRequest] }));

  const plan = {
    idea: { title: "The First Crack", setup: "Open in a grey coastal town.", stakes: "Mara could lose the archive.", cliff: "Theo is already on the way." },
    scenes: [
      { n: 1, place: "The archive, a grey coastal town", beats: ["We meet Mara on an ordinary day.", "A letter arrives."] },
      { place: "The lighthouse", beats: ["Mara opens the letter.", "", "She decides to stay."] },
    ],
    range: "1,800-2,000 words",
    chosenAt: "2026-11-16T10:00:00.000Z",
  };
  const planStored = { ...plan, scenes: [plan.scenes[0], { n: 2, place: "The lighthouse", beats: ["Mara opens the letter.", "She decides to stay."] }] };

  // set_plan needs the version, and an edit on an old version is refused with nothing stored.
  const vPlan = await currentVersion();
  const noVersion = await call("set_plan", { plan });
  const stalePlan = await call("set_plan", { plan, expected_version: vPlan - 1 });
  const afterStale = (await call("get_series")).structuredContent;
  check(noVersion.isError && /expected_version/.test(noVersion.content[0].text) && stalePlan.isError && /changed since version/.test(stalePlan.content[0].text)
    && afterStale.version === vPlan && afterStale.plan === null,
  "set_plan without expected_version, or on an old version, is refused and stores nothing", JSON.stringify([noVersion.content?.[0]?.text, stalePlan.content?.[0]?.text]));

  // A round trip: set_plan stores it (scene numbers filled in, blank beats dropped), get_series and the link serve it.
  r = await call("set_plan", { plan, expected_version: vPlan });
  const gsPlan = (await call("get_series")).structuredContent;
  h = await getLink();
  check(!r.isError && r.structuredContent.version === vPlan + 1 && isDeepStrictEqual(r.structuredContent.plan, planStored) && isDeepStrictEqual(gsPlan.plan, planStored)
    && isDeepStrictEqual(h.body.plan, planStored) && gsPlan.changed_by === "assistant",
  "set_plan round-trips through get_series and the link (scene numbers filled in, blank beats dropped)", JSON.stringify(gsPlan.plan).slice(0, 300));

  // A malformed plan is refused whole, every problem named, nothing stored.
  const badPlan = await call("set_plan", { plan: { idea: { setup: "No title." }, scenes: [] }, expected_version: vPlan + 1 });
  const badScene = await call("set_plan", { plan: { idea: { title: "T" }, scenes: [{ place: 3, beats: [] }] }, expected_version: vPlan + 1 });
  const afterBad = (await call("get_series")).structuredContent;
  check(badPlan.isError && /plan\.idea\.title/.test(badPlan.content[0].text) && /plan\.scenes must be/.test(badPlan.content[0].text)
    && badScene.isError && /scenes\[0\]\.place/.test(badScene.content[0].text) && /scenes\[0\]\.beats/.test(badScene.content[0].text)
    && afterBad.version === vPlan + 1 && isDeepStrictEqual(afterBad.plan, planStored),
  "a malformed plan is refused with every problem named, and nothing is stored", JSON.stringify([badPlan.content?.[0]?.text, badScene.content?.[0]?.text]));

  // The studio's PUT carries the plan and the draft request; the request's minWords never goes under 1,000.
  const request1 = { id: "dr-1", requestedAt: "2026-11-16T10:05:00.000Z", scenes: "all", mode: "full", range: "1,800-2,000 words", minWords: 400, note: "Write the full episode from the plan." };
  const studioPlan = { ...plan, idea: { ...plan.idea, title: "A Door Left Open" } };
  let vNow = await currentVersion();
  h = await putLink({ base_version: vNow, plan: studioPlan, draftRequest: request1 });
  const putOk = h.status === 200 && h.body.version === vNow + 1;
  h = await getLink();
  const gsReq = (await call("get_series")).structuredContent;
  check(putOk && h.body.plan?.idea.title === "A Door Left Open" && isDeepStrictEqual(h.body.draftRequest, { ...request1, minWords: 1000, episodeId: h.body.currentEpisodeId })
    && isDeepStrictEqual(gsReq.draftRequest, h.body.draftRequest) && isDeepStrictEqual(gsReq.plan, h.body.plan) && gsReq.changed_by === "writer",
  "a PUT carrying plan and draftRequest is accepted, both are served back, and minWords is raised to 1,000", JSON.stringify(h.body.draftRequest));

  // A malformed plan or request on the link is a 400 and saves nothing (not even the text sent beside it).
  vNow = await currentVersion();
  const badPut1 = await putLink({ base_version: vNow, text: "Should not land.", plan: { idea: {}, scenes: "nope" } });
  const badPut2 = await putLink({ base_version: vNow, draftRequest: { id: "x", mode: "everything", scenes: [0] } });
  const afterBadPut = (await getLink()).body;
  check(badPut1.status === 400 && /plan\.idea\.title/.test(badPut1.body?.error || "") && badPut2.status === 400 && /draftRequest\.mode/.test(badPut2.body?.error || "") && /draftRequest\.scenes/.test(badPut2.body?.error || "")
    && afterBadPut.version === vNow && !afterBadPut.text.includes("Should not land.") && isDeepStrictEqual(afterBadPut.draftRequest, { ...request1, minWords: 1000, episodeId: afterBadPut.currentEpisodeId }),
  "a malformed plan or draftRequest on the link gets a 400 naming the problems, and nothing in that PUT is saved", JSON.stringify([badPut1.body, badPut2.body]));

  // A refused (stale) PUT returns the plan and the request, so the editor can adopt them as from a GET.
  h = await putLink({ base_version: vNow - 1, text: "A stale edit." });
  check(h.status === 409 && h.body.plan?.idea.title === "A Door Left Open" && h.body.draftRequest?.id === "dr-1",
    "a refused (stale) editor edit returns the plan and the draft request along with the story");

  // replace_passage does not fulfil a request; write_episode does: it clears the request and logs who fulfilled it.
  await call("write_episode", { text: "Scene one opens on the archive steps.", mode: "append" }).then(() => null); // fulfils dr-1
  const cleared1 = (await call("get_series")).structuredContent;
  const file1 = JSON.parse(readFileSync(seriesFile, "utf8"));
  vNow = cleared1.version;
  h = await putLink({ base_version: vNow, draftRequest: { ...request1, id: "dr-2", mode: "scene", scenes: [2, 1, 2] } });
  const req2Saved = h.status === 200;
  await call("replace_passage", { find: "archive steps", replace: "archive's front steps" });
  const stillOpen = (await call("get_series")).structuredContent;
  r = await call("write_episode", { text: "Mara climbed the lighthouse stair.", mode: "replace", expected_version: stillOpen.version });
  const cleared2 = (await call("get_series")).structuredContent;
  const file2 = JSON.parse(readFileSync(seriesFile, "utf8"));
  const logged = file2.history[0].draftRequest;
  check(cleared1.draftRequest === null && file1.history[0].draftRequest?.id === "dr-1" && file1.history[0].draftRequest.fulfilledBy === "co-writer"
    && req2Saved && isDeepStrictEqual(stillOpen.draftRequest?.scenes, [1, 2]) && stillOpen.draftRequest.mode === "scene"
    && !r.isError && r.structuredContent.fulfilledRequest === "dr-2" && cleared2.draftRequest === null && cleared2.episode.text === "Mara climbed the lighthouse stair."
    && logged?.id === "dr-2" && logged.fulfilledBy === "co-writer" && logged.fulfilledVersion === cleared2.version && typeof logged.fulfilledAt === "string"
    && cleared2.plan?.idea.title === "A Door Left Open",
  "write_episode (append or replace) clears the draftRequest and records fulfilledBy co-writer in history; replace_passage leaves it open; the plan stays", JSON.stringify({ c1: cleared1.draftRequest, h1: file1.history[0].draftRequest, still: stillOpen.draftRequest, logged }));

  // A write with no request open records none, and the writer cancels a request by sending null.
  r = await call("write_episode", { text: "One more line.", mode: "append" });
  const file3 = JSON.parse(readFileSync(seriesFile, "utf8"));
  vNow = await currentVersion();
  h = await putLink({ base_version: vNow, draftRequest: { ...request1, id: "dr-3" } });
  const opened3 = (await getLink()).body.draftRequest?.id === "dr-3";
  h = await putLink({ base_version: vNow + 1, draftRequest: null });
  const cancelled = (await getLink()).body;
  check(!r.isError && !("fulfilledRequest" in r.structuredContent) && !("draftRequest" in file3.history[0]) && opened3 && h.status === 200 && cancelled.draftRequest === null && cancelled.plan?.idea.title === "A Door Left Open",
    "a write with no open request records none, and a PUT with draftRequest null cancels the request (the plan is kept)", JSON.stringify({ hist: file3.history[0].draftRequest, cancelled: cancelled.draftRequest }));

  // Valid JSON that isn't an object used to crash the connector (it read base_version off null). This check and
  // the ones after it go last on purpose: if one regresses, the connector dies and nothing after it could run.
  const refusedBodies = [];
  for (const body of [null, [], 42, "text", true]) {
    const q = await putLink(body).catch(() => ({ status: 0 }));
    refusedBodies.push(q.status === 400 && /JSON object/.test(q.body?.error || ""));
  }
  h = await getLink().catch(() => ({ status: 0 }));
  check(refusedBodies.every(Boolean) && h.status === 200 && child.exitCode === null,
    "a PUT whose body is null, a list, a number, text or true gets a 400, and the connector keeps running (the next request is served)", JSON.stringify({ refusedBodies, status: h.status, exited: child.exitCode }));

  // A body that isn't JSON at all keeps the 400 it always had (the new catch for a failed save must not turn it into a 500).
  const notJson = [];
  for (const raw of ["{not json", "", "[1,", "undefined"]) {
    const q = await http("PUT", "/series", { headers: { ...H, "content-type": "application/json" }, raw }).catch(() => ({ status: 0 }));
    notJson.push(q.status === 400 && q.body?.error === "Bad JSON.");
  }
  h = await getLink().catch(() => ({ status: 0 }));
  check(notJson.every(Boolean) && h.status === 200 && child.exitCode === null,
    "a PUT whose body isn't JSON at all gets a 400 (Bad JSON.), not a 500, and the connector keeps running", JSON.stringify({ notJson, status: h.status, exited: child.exitCode }));

  // A request path that isn't a valid URL (such as "//") used to throw in the link and kill the connector,
  // even without the x-storyline header, because the path was parsed before any check.
  const badUrls = [];
  for (const path of ["//", "///", "//[", "//x:99999", "http://"]) {
    const q = await http("GET", path, { headers: { origin: "http://127.0.0.1:5555" } }).catch(() => ({ status: 0 }));
    badUrls.push(q.status === 400 && q.body?.error === "Bad request URL.");
  }
  h = await getLink().catch(() => ({ status: 0 }));
  check(badUrls.every(Boolean) && h.status === 200 && child.exitCode === null,
    "a request whose path isn't a valid URL (//, ///, //[, //x:99999, http://) gets a 400, and the connector keeps running (the next request is served)", JSON.stringify({ badUrls, status: h.status, exited: child.exitCode }));

  // ---- Data layer: copies before each save, fuller history, unchecked-edit warning, content hash, damaged files ----
  {
    const readSeries = () => flatView(JSON.parse(readFileSync(seriesFile, "utf8")));
    const bakFile = join(data, "series.bak");
    const snapDir = join(data, "snapshots");
    const d = new Date();
    const today = `series-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`;

    // series.bak holds the file as it was before the last save; today's snapshot exists.
    let before = readFileSync(seriesFile, "utf8");
    let cur = readSeries();
    h = await putLink({ base_version: cur.version, text: cur.text + "\n\nA gull cried once." });
    const bak = existsSync(bakFile) ? readFileSync(bakFile, "utf8") : "";
    check(h.status === 200 && bak === before && JSON.parse(bak).version === h.body.version - 1 && existsSync(join(snapDir, today)),
      "before each save the old file is copied to series.bak, and the first save of the day to snapshots/series-<date>.json", JSON.stringify({ status: h.status, bakVersion: bak && JSON.parse(bak).version, snaps: existsSync(snapDir) && readdirSync(snapDir) }));

    // Only the newest 14 snapshots are kept.
    rmSync(join(snapDir, today), { force: true });
    for (let i = 1; i <= 16; i++) writeFileSync(join(snapDir, `series-2020-01-${String(i).padStart(2, "0")}.json`), "{}");
    writeFileSync(join(snapDir, "notes.txt"), "not a snapshot");
    cur = readSeries();
    h = await putLink({ base_version: cur.version, title: "The Gull" });
    const snaps = readdirSync(snapDir).filter((n) => n.startsWith("series-")).sort();
    check(h.status === 200 && snaps.length === 14 && snaps.includes(today) && !snaps.includes("series-2020-01-03.json") && snaps.includes("series-2020-01-04.json") && existsSync(join(snapDir, "notes.txt")),
      "snapshots keep the newest 14 (older ones are pruned, other files are left alone)", JSON.stringify(snaps));

    // History entries now carry the bible, the plan and the review.
    // Since phase 2 an entry holds the whole series: every episode (title, text, plan, review) and the current one.
    const entry = readSeries().history[0];
    check(["bible", "board", "episodes", "currentEpisodeId"].every((k) => k in entry) && Array.isArray(entry.bible)
      && entry.episodes.length >= 1 && entry.episodes.every((e) => ["id", "title", "text", "plan", "aiReview"].every((k) => k in e)),
      "each history entry carries the bible, the board and every episode with its title, text, plan and review", JSON.stringify(Object.keys(entry)));

    // A save that changes nothing but the time and author adds no history entry.
    cur = readSeries();
    h = await putLink({ base_version: cur.version, text: cur.text, title: cur.title });
    const after = readSeries();
    check(h.status === 200 && after.version === cur.version + 1 && after.history.length === cur.history.length && after.history[0].version === cur.history[0].version,
      "a save with identical content raises the version but adds no history entry", JSON.stringify({ v: [cur.version, after.version], top: [cur.history[0].version, after.history[0].version] }));

    // An edit without expected_version after the writer changed the series since the assistant's last read carries a warning.
    const warning = "written without a version check; the writer changed the series since your last read";
    await call("get_series");
    r = await call("set_episode_title", { title: "The Gull Again" });
    const quietAfterRead = !r.isError && !("warning" in r.structuredContent);
    cur = readSeries();
    h = await putLink({ base_version: cur.version, text: cur.text + " The writer added this." });
    r = await call("replace_passage", { find: "The writer added this.", replace: "The writer added this line." });
    const warnedReplace = !r.isError && r.structuredContent.warning === warning;
    r = await call("update_storyboard", { tone: "Quiet and tense" });
    const warnedAgain = r.structuredContent?.warning === warning; // still unread: the writer's change is newer than the last get_series
    r = await call("write_episode", { mode: "append", text: "The tide turned." });
    const warnedAppend = r.structuredContent?.warning === warning;
    const s2 = (await call("get_series")).structuredContent;
    r = await call("write_episode", { mode: "append", text: "Then it was quiet." });
    const quietAppend = !r.isError && !("warning" in r.structuredContent);
    cur = readSeries();
    h = await putLink({ base_version: cur.version, title: "Writer's Title" });
    r = await call("set_episode_title", { title: "Checked Title", expected_version: h.body.version });
    const quietVersioned = !r.isError && !("warning" in r.structuredContent);
    check(quietAfterRead && warnedReplace && warnedAgain && warnedAppend && s2.version > 0 && quietAppend && quietVersioned,
      "an edit without expected_version warns when the writer changed the series since get_series (replace_passage, update_storyboard, append); none after a fresh read or with a version", JSON.stringify({ quietAfterRead, warnedReplace, warnedAgain, warnedAppend, quietAppend, quietVersioned }));

    // The link serves a content hash: 204 needs the version and, when sent, the hash to match.
    h = await getLink();
    const v = h.body.version, hash = h.body.hash;
    const same = await getLink(`?since=${v}&hash=${hash}`);
    const noHash = await getLink(`?since=${v}`);
    const otherHash = await getLink(`?since=${v}&hash=deadbeef`);
    const edited = { text: "Edited by hand, same version." };
    writeFileSync(seriesFile, JSON.stringify(withCurrent(JSON.parse(readFileSync(seriesFile, "utf8")), edited)));
    const afterEdit = await getLink(`?since=${v}&hash=${hash}`);
    check(/^[0-9a-f]{8}$/.test(hash) && same.status === 204 && noHash.status === 204 && otherHash.status === 200
      && afterEdit.status === 200 && afterEdit.body.version === v && afterEdit.body.text === edited.text && afterEdit.body.hash !== hash,
      "GET /series serves a content hash; a file changed without a new version answers 200 to the old hash instead of 204", JSON.stringify({ hash, same: same.status, noHash: noHash.status, other: otherHash.status, afterEdit: [afterEdit.status, afterEdit.body?.hash] }));
    h = await putLink({ base_version: v, title: "Hash Check" });
    const stale = await putLink({ base_version: v, title: "Too late" });
    check(h.status === 200 && /^[0-9a-f]{8}$/.test(h.body.hash) && stale.status === 409 && stale.body.hash === h.body.hash,
      "a saved PUT returns the new hash, and a refused one returns the current hash with the story", JSON.stringify({ put: h.body, stale: stale.body?.hash }));

    // A damaged series file is moved aside, never written over; the connector starts blank.
    const corruptFiles = () => readdirSync(data).filter((n) => /^series\.corrupt-.*\.json$/.test(n));
    const damaged = '{"version": 7, "text": "half a sentence';
    writeFileSync(seriesFile, damaged);
    h = await getLink();
    const moved = corruptFiles();
    const blankServed = h.status === 200 && h.body.version === 0 && h.body.text === "";
    const put = await putLink({ base_version: 0, text: "A fresh start." });
    const keptIntact = moved.length === 1 && readFileSync(join(data, moved[0]), "utf8") === damaged && !moved[0].includes(":");
    check(blankServed && keptIntact && put.status === 200 && readSeries().text === "A fresh start." && corruptFiles().length === 1,
      "a series file that doesn't parse is renamed series.corrupt-<time>.json (content intact, no ':' in the name), a blank series is served, and the next save does not touch it", JSON.stringify({ moved, blankServed, status: put.status }));
    writeFileSync(seriesFile, JSON.stringify({ text: "No version here." }));
    r = await call("get_series");
    check(corruptFiles().length === 2 && r.structuredContent.version === 0 && stderr.includes("has no version number"),
      "a series file without a version number is moved aside too, and the move is logged", JSON.stringify(corruptFiles()));

    // A snapshot that can't be kept does not stop the save: `snapshots` is a file here, so the folder can't be made.
    const waitLog = async (needle) => { for (let i = 0; i < 20 && !stderr.includes(needle); i++) await new Promise((res) => setTimeout(res, 50)); return stderr.includes(needle); };
    h = await putLink({ base_version: 0, text: "Saved before the snapshot folder broke." }); // the damaged file was moved aside: a new one to copy from
    rmSync(snapDir, { recursive: true, force: true });
    writeFileSync(snapDir, "not a folder");
    cur = readSeries();
    const noSnap = await putLink({ base_version: cur.version, text: "Saved without a snapshot." });
    const snapLogged = await waitLog("could not keep today's snapshot");
    check(h.status === 200 && noSnap.status === 200 && readSeries().text === "Saved without a snapshot." && snapLogged,
      "when today's snapshot can't be kept (snapshots is a file), the save still lands (200) and the failure is logged", JSON.stringify({ status: noSnap.status, snapLogged }));
    rmSync(snapDir, { force: true });

    // Writing the new copy fails (series.json.<pid>.tmp, the connector process's own temporary name, is a folder): 500,
    // logged, and series.json is left as it was.
    // A failure of the final rename alone is not simulated: on Windows a rename onto a file fails only while another
    // program holds it open without sharing, and on Linux and macOS only through permissions, so no setup here would
    // make just that step fail on every system.
    const tmpDir = `${seriesFile}.${child.pid}.tmp`;
    mkdirSync(tmpDir);
    const keptFile = readFileSync(seriesFile, "utf8");
    const errsBefore = (stderr.match(/\[storyline\] error/g) || []).length;
    const noWrite = await putLink({ base_version: readSeries().version, text: "This copy can't be written." });
    for (let i = 0; i < 20 && (stderr.match(/\[storyline\] error/g) || []).length <= errsBefore; i++) await new Promise((res) => setTimeout(res, 50));
    check(noWrite.status === 500 && noWrite.body?.error === "Could not save the story." && readFileSync(seriesFile, "utf8") === keptFile && (stderr.match(/\[storyline\] error/g) || []).length > errsBefore,
      "when the new copy can't be written, the PUT gets a 500, the failure is logged and series.json is unchanged", JSON.stringify({ status: noWrite.status, body: noWrite.body }));
    rmSync(tmpDir, { recursive: true, force: true });
  }

  // A save that fails used to throw inside the link's PUT handler and kill the connector. Make every save fail
  // (series.json becomes a directory: load() can't read it (EISDIR), marks the state unreadable, and save() refuses
  // to replace what it could not read) and the editor must
  // get a 500, the failure must be logged, and the connector must keep serving. Last of all, because it changes
  // the series file and because a regression kills the connector.
  const within = (promise, ms = 3000) => new Promise((resolve) => { // a refused or hung request is a failure, not a stall
    const timer = setTimeout(() => resolve({ status: 0 }), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, () => { clearTimeout(timer); resolve({ status: 0 }); });
  });
  const loggedErrors = () => (stderr.match(/\[storyline\] error/g) || []).length;
  rmSync(seriesFile, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  mkdirSync(seriesFile);
  const errorsBefore = loggedErrors();
  const saveFailed = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const q = await within(putLink({ base_version: 0, title: "This cannot be saved" }));
    saveFailed.push(q.status === 500 && q.body?.error === "Could not save the story.");
  }
  for (let i = 0; i < 20 && loggedErrors() < errorsBefore + 2; i++) await new Promise((r) => setTimeout(r, 50)); // stderr can arrive a moment after the response
  h = await within(getLink());
  check(saveFailed.every(Boolean) && loggedErrors() === errorsBefore + 2 && h.status === 200 && child.exitCode === null,
    "a PUT whose save fails gets a 500 (Could not save the story.), twice in a row, each failure is logged, and the connector keeps running (the next request is served)", JSON.stringify({ saveFailed, logged: loggedErrors() - errorsBefore, status: h.status, exited: child.exitCode }));

  // The connector's other door. Valid-JSON-but-malformed lines on stdin (a null message, a batch holding null,
  // params: null) used to kill it. Each message is now handled on its own: a request (it has an id) gets an internal
  // error carrying that id, anything else is dropped, the stack is logged, and the connector keeps serving. Last of
  // all, because a regression kills the connector. No fixed waits: lines are handled in order, so a well-formed
  // ping sent after the bad line is only answered if the connector survived it, and that answer is the
  // synchronization point (a dead connector releases every waiter at once).
  const alive = async () => { const p = await rpc("ping", {}).catch(() => null); return !!p?.result && child.exitCode === null; };
  const logsArrive = async (target) => { for (let i = 0; i < 20 && loggedErrors() < target; i++) await new Promise((r) => setTimeout(r, 50)); return loggedErrors(); };

  const logsBeforeNull = loggedErrors();
  const strayBefore = stray.length;
  const survived = [];
  for (const line of ["null", "[null]", '[1, null, "x"]']) {
    child.stdin.write(line + "\n");
    survived.push(await alive());
  }
  const loggedNull = await logsArrive(logsBeforeNull + 3);
  check(survived.every(Boolean) && loggedNull === logsBeforeNull + 3 && stray.length === strayBefore,
    "a line of null, or a batch holding null, no longer kills the connector: each is logged, nothing is answered for it, and the next request is served", JSON.stringify({ survived, logged: loggedNull - logsBeforeNull, stray: stray.length - strayBefore }));

  const logsBeforeParams = loggedErrors();
  const toolsCallId = nextId;
  const noToolsParams = await rpc("tools/call", null).catch(() => null);
  const initializeId = nextId;
  const noInitParams = await rpc("initialize", null).catch(() => null);
  const aliveAfterParams = await alive();
  const loggedParams = await logsArrive(logsBeforeParams + 2);
  check(noToolsParams?.id === toolsCallId && noToolsParams.error?.code === -32603 && !noToolsParams.result
    && noInitParams?.id === initializeId && noInitParams.error?.code === -32603 && !noInitParams.result
    && aliveAfterParams && loggedParams === logsBeforeParams + 2,
  "tools/call or initialize with params: null gets an internal error carrying the request's id, is logged, and the connector keeps serving", JSON.stringify({ noToolsParams, noInitParams, logged: loggedParams - logsBeforeParams }));

  const badId = nextId++, goodId = nextId++;
  const waitBad = reply(badId), waitGood = reply(goodId);
  const logsBeforeBatch = loggedErrors();
  child.stdin.write(JSON.stringify([{ jsonrpc: "2.0", id: badId, method: "tools/call", params: null }, null, { jsonrpc: "2.0", id: goodId, method: "ping" }]) + "\n");
  const [answerBad, answerGood] = await Promise.all([waitBad, waitGood]).catch(() => [null, null]);
  const loggedBatch = await logsArrive(logsBeforeBatch + 2);
  const aliveAfterBatch = await alive();
  check(answerBad?.id === badId && answerBad.error?.code === -32603 && answerGood?.id === goodId && !!answerGood.result && !answerGood.error && loggedBatch === logsBeforeBatch + 2 && aliveAfterBatch,
    "a bad message inside a batch is answered on its own and does not take the good one with it", JSON.stringify({ answerBad, answerGood, logged: loggedBatch - logsBeforeBatch }));

  const idPing = nextId++, idList = nextId++;
  const waitPing = reply(idPing), waitList = reply(idList);
  child.stdin.write(JSON.stringify([{ jsonrpc: "2.0", id: idPing, method: "ping" }, { jsonrpc: "2.0", id: idList, method: "tools/list" }]) + "\n");
  const [answerPing, answerList] = await Promise.all([waitPing, waitList]).catch(() => [null, null]);
  check(answerPing?.id === idPing && !!answerPing.result && !answerPing.error && answerList?.id === idList && Array.isArray(answerList.result?.tools) && answerList.result.tools.length === 15,
    "a batch of well-formed requests still gets one answer for each", JSON.stringify({ answerPing, tools: answerList?.result?.tools?.length }));

  // ---- Restore through the connector: the pure rules (mcp/restore.mjs), then list_restore_points and restore_series ----
  {
    // parseSource names every kind of source and refuses anything else with the forms it takes.
    const winAbs = (p) => /^[A-Za-z]:[\\/]/.test(p);
    const src = (x) => parseSource(x, winAbs);
    check(isDeepStrictEqual(src("bak"), { ok: true, kind: "bak" }) && isDeepStrictEqual(src("snapshot:2026-11-29"), { ok: true, kind: "snapshot", date: "2026-11-29" })
      && isDeepStrictEqual(src("history:57"), { ok: true, kind: "history", version: 57 }) && isDeepStrictEqual(src("pre-restore:2026-11-30T10-15-30.123Z"), { ok: true, kind: "pre-restore", stamp: "2026-11-30T10-15-30.123Z" })
      && isDeepStrictEqual(src("file:C:\\Users\\me\\backup.json"), { ok: true, kind: "file", path: "C:\\Users\\me\\backup.json" })
      && ["", null, "snapshot:yesterday", "history:x", "history:", "pre-restore:../series", "pre-restore:a/b", "pre-restore:..\\..\\x", "file:relative\\x.json", "file:", "current", "nonsense"].every((x) => { const r = src(x); return r.ok === false && /bak, snapshot:YYYY-MM-DD/.test(r.error); }),
    "parseSource reads bak, snapshot:<date>, history:<version>, pre-restore:<time> and file:<absolute path>, and refuses anything else (a path in a pre-restore time, a backslash traversal, a relative file) naming the forms");
    const unc = [src("file:\\\\server\\share\\x.json"), src("file://server/share/x.json"), src("file:\\\\?\\C:\\x.json")];
    check(unc.every((r) => r.ok === false && /network \(UNC\) path/.test(r.error) && /bak, snapshot:YYYY-MM-DD/.test(r.error)) && src("file:C:\\Users\\me\\x.json").ok,
      "parseSource refuses a network (UNC) path for file: (two backslashes, two slashes, the \\\\?\\ form) with a clear message, and still takes a local absolute path", JSON.stringify(unc));

    // parseParts: every part by default, known names in a fixed order, unknown ones named.
    const pp = [parseParts(undefined), parseParts(["plan", "text"]), parseParts(["text", "notes", "voice"]), parseParts([]), parseParts("text")];
    check(pp[0].ok && pp[0].parts === null && isDeepStrictEqual(pp[1].parts, ["text", "plan"]) && !pp[2].ok && /"notes", "voice"/.test(pp[2].error) && !pp[3].ok && !pp[4].ok && isDeepStrictEqual(PARTS, ["text", "title", "board", "bible", "plan", "episodes", "ledger"]),
      "parseParts: left out means every part, names come back in the order text, title, board, bible, plan, episodes, ledger, and unknown or empty lists are refused with the names", JSON.stringify(pp));
    // ledger (docs/decisions/0005-ledger-restore-part.md) combines with episodes and with the named parts; episodes still refuses text, title, plan and episode:<id>.
    const ppL = [parseParts(["ledger"]), parseParts(["ledger", "episodes"]), parseParts(["ledger", "text", "board"]), parseParts(["episodes", "ledger", "text"]), parseParts(["ledger", "episode:ep-2"]), parseParts(["ledgers"])];
    check(isDeepStrictEqual(ppL.slice(0, 3).map((r) => r.parts), [["ledger"], ["episodes", "ledger"], ["text", "board", "ledger"]]) && !ppL[3].ok && /episodes already restores every episode/.test(ppL[3].error)
      && isDeepStrictEqual(ppL[4].parts, ["ledger", "episode:ep-2"]) && !ppL[5].ok && /Unknown part: "ledgers". The parts are text, title, board, bible, plan, episodes, ledger or episode:<id>/.test(ppL[5].error),
      "parseParts: ledger alone, with episodes, with named parts or with episode:<id> is taken in the fixed order; episodes with text is still refused; a misspelt ledger is named", JSON.stringify(ppL));

    // partsFromSeries and normalizeBoard: what a connector-format file holds, with bad shapes left out and named.
    const goodPlan = { idea: { title: "T", setup: "", stakes: "", cliff: "" }, scenes: [{ n: 1, place: "P", beats: ["b"] }], range: "1,800-2,000 words", chosenAt: "2026-11-01T00:00:00.000Z" };
    const fromFull = partsFromSeries({ version: 3, text: "Hello there.", title: "  T1  ", board: { name: "N", answers: { idea: "i", extra: "x", tone: 5 }, more: 1 }, bible: [{ name: "Mara" }], plan: goodPlan });
    const fromBad = partsFromSeries({ version: 3, text: 7, title: 9, board: "x", bible: "x", plan: { idea: {}, scenes: [] } });
    const fromOld = partsFromSeries({ version: 2, text: "Old.", title: "Old", board: { name: "", answers: {} } });
    check(isDeepStrictEqual(fromFull.parts, { text: "Hello there.", title: "T1", plan: goodPlan, episodes: [{ id: "ep-1", title: "T1", text: "Hello there.", plan: goodPlan, aiReview: null }], board: { name: "N", answers: { idea: "i" } }, bible: [{ name: "Mara" }], ledger: { states: [], threads: [] } }) && fromFull.warnings.length === 0 && fromFull.currentEpisodeId === "ep-1"
      && isDeepStrictEqual(fromBad.parts, { ledger: { states: [], threads: [] } }) && fromBad.warnings.length === 5 && fromBad.warnings.some((w) => /plan is left out/.test(w))
      && isDeepStrictEqual(Object.keys(fromOld.parts), ["text", "title", "episodes", "board", "ledger"]) && normalizeBoard(null) === null && normalizeBoard({ name: "x" }) === null,
    "partsFromSeries takes text, title (trimmed), board (six answers, text only), bible and a plan that passes shapes.mjs, and reads a flat file as one episode (ep-1); bad shapes are left out and named; an old file without bible or plan offers neither; every source has a ledger part (empty when it has none)", JSON.stringify({ fromFull, fromBad, fromOld }));

    // partsFromBackupText: a studio browser backup maps its five keys onto the parts and lists the rest as ignored.
    const raw = (key, value) => serialize(key, value).raw;
    const backup = buildBackup({
      [KEYS.episode]: "Backup words here.", [KEYS.episodeTitle]: "From the browser", [KEYS.notes]: "A note.",
      [KEYS.storyboard]: raw(KEYS.storyboard, { name: "S", answers: { idea: "An idea" } }), [KEYS.bible]: raw(KEYS.bible, [{ name: "Mara" }, { name: "Theo" }]),
      [KEYS.plan]: raw(KEYS.plan, goodPlan), [KEYS.settings]: raw(KEYS.settings, { range: "1,800-2,000 words" }),
    }, { exportedAt: "2026-11-29T09:00:00.000Z" });
    const fb = partsFromBackupText(backup.text);
    const fbEmpty = partsFromBackupText(buildBackup({ [KEYS.notes]: "Only notes." }).text);
    check(fb.ok && fb.parts.text === "Backup words here." && fb.parts.title === "From the browser" && isDeepStrictEqual(fb.parts.board, { name: "S", answers: { idea: "An idea" } })
      && fb.parts.bible.length === 2 && isDeepStrictEqual(fb.parts.plan, goodPlan) && fb.parts.episodes?.length === 1 && isDeepStrictEqual(fb.ignored, ["storyline-notes", "storyline-settings"]) && fb.exportedAt === "2026-11-29T09:00:00.000Z"
      && !fbEmpty.ok && /none of the parts/.test(fbEmpty.errors.join(" ")),
    "partsFromBackupText maps the episodes document (built here from storyline-episode-1, -title and plan), storyboard and bible onto episodes, text, title, board, bible, plan, lists the other keys as ignored, and refuses a backup with none of them", JSON.stringify({ fb, fbEmpty }));

    // readSourceText tells the two formats apart and refuses anything else.
    const rs = [readSourceText(JSON.stringify({ version: 4, updated: "2026-11-28T00:00:00.000Z", text: "x" })), readSourceText(backup.text), readSourceText("{not json"), readSourceText("{}"), readSourceText(""), readSourceText(JSON.stringify({ app: "storyline", schema: 9, keys: {} }))];
    check(rs[0].ok && rs[0].format === "series" && rs[0].version === 4 && rs[0].updated === "2026-11-28T00:00:00.000Z" && rs[1].ok && rs[1].format === "backup" && rs[1].version === null
      && rs.slice(2).every((r) => r.ok === false && typeof r.error === "string") && /newer Storyline/.test(rs[5].error),
    "readSourceText reads a connector series file or a browser backup, and refuses invalid JSON, a file with neither shape, an empty file and a newer backup schema", JSON.stringify(rs.map((r) => r.error || r.format)));

    // summaryOf and planRestore: what would change, the noop, a part the source lacks.
    const now = { version: 9, title: "Now", text: "one two three", board: { name: "", answers: {} }, bible: [{ name: "A" }], plan: null };
    const pr = planRestore(now, { text: "one two", title: "Now", bible: [{ name: "A" }, { name: "B" }], plan: goodPlan }, null);
    const prTitle = planRestore(now, { text: "one two", title: "Then" }, ["title"]);
    const prSame = planRestore(now, { title: "Now", bible: [{ name: "A" }] }, null);
    const prMissing = planRestore(now, { title: "Then" }, ["board", "title"]);
    const prNothing = planRestore(now, {}, null);
    // Key order never counts as a change: a board with answers in another order, a bible entry or plan with keys in another order.
    const orderNow = { version: 4, title: "T", text: "x", board: { name: "N", answers: { tone: "t", idea: "i" }, extra: 1 }, bible: [{ name: "Mara", role: "lead" }], plan: goodPlan };
    const orderSrc = { title: "T", text: "x", board: { name: "N", answers: { idea: "i", tone: "t" } }, bible: [{ role: "lead", name: "Mara" }], plan: { chosenAt: goodPlan.chosenAt, range: goodPlan.range, scenes: [{ beats: ["b"], place: "P", n: 1 }], idea: { cliff: "", stakes: "", setup: "", title: "T" } } };
    const prOrder = planRestore(orderNow, orderSrc, null);
    const prOrderDiff = planRestore(orderNow, { ...orderSrc, bible: [{ role: "lead", name: "Theo" }], board: { name: "N", answers: { idea: "i", tone: "other" } } }, null);
    // An open draft request is named in the summary when a restore will clear it, and only then.
    const dr = { id: "dr-9", scenes: "all", mode: "full" };
    const prDraft = planRestore({ ...now, draftRequest: dr }, { text: "one two" }, null);
    const prDraftNoop = planRestore({ ...now, draftRequest: dr }, { title: "Now" }, null);
    check(prOrder.ok && prOrder.noop && prOrder.changes.length === 0 && prOrder.after.version === 4 && !prOrderDiff.noop && isDeepStrictEqual(prOrderDiff.changes, ["board", "bible"])
      && prDraft.lines.includes("The open draft request (id dr-9) will be cleared; undo does not bring it back.") && !prDraftNoop.lines.some((l) => /draft request/.test(l)) && !pr.lines.some((l) => /draft request/.test(l)),
    "planRestore compares boards (answers in any order, extra keys dropped), the bible and the plan without regard to key order, so a reordered copy is a no-op; a real difference still counts; an open draft request is named when a restore will clear it", JSON.stringify({ prOrder: prOrder.changes, prOrderDiff: prOrderDiff.changes, lines: prDraft.lines }));
    check(isDeepStrictEqual(summaryOf(now), { version: 9, title: "Now", words: 3, episodes: 1, totalWords: 3, bible: 1, scenes: 0 })
      && pr.ok && isDeepStrictEqual(pr.changes, ["text", "bible", "plan"]) && isDeepStrictEqual(pr.unchanged, ["title"]) && isDeepStrictEqual(Object.keys(pr.patch), ["text", "bible", "plan"])
      && isDeepStrictEqual(pr.after, { version: 10, title: "Now", words: 2, episodes: 1, totalWords: 2, bible: 2, scenes: 1 }) && !pr.noop && pr.lines.some((l) => /3 words now, 2 after the restore \(1 fewer\)/.test(l)) && pr.lines.some((l) => /from 9 to 10/.test(l))
      && isDeepStrictEqual(prTitle.patch, { title: "Then" }) && prTitle.after.words === 3 && prTitle.lines.some((l) => /Not touched: text, board, bible, plan/.test(l))
      && prSame.ok && prSame.noop && prSame.after.version === 9 && prSame.lines.some((l) => /Nothing would change/.test(l))
      && !prMissing.ok && /no board/.test(prMissing.error) && !prNothing.ok,
    "planRestore lists the parts that change, patches only those, counts words, bible entries and scenes before and after, says when nothing would change, and refuses a part the source lacks", JSON.stringify({ pr, prTitle, prSame, prMissing }));

    // The ledger part (docs/decisions/0005-ledger-restore-part.md): checked against the episodes after the restore; rows
    // naming an episode that will not exist, then rows over the caps, are dropped and counted; anything else refuses it.
    const twoEps = { version: 3, episodes: [{ id: "ep-1", title: "One", text: "a b" }, { id: "ep-2", title: "Two", text: "c" }], currentEpisodeId: "ep-1", bible: [], board: { name: "", answers: {} }, ledger: null };
    const srcL = { states: [{ name: "Sera", asOf: "ep-1", text: "A." }, { name: "Sera", asOf: "ep-2", text: "B." }, { name: "Theo", asOf: "ep-2", text: "C." }], threads: [{ id: "lamp", what: "Lamp.", opened: "ep-1", due: "ep-2", closed: null }, { id: "door", what: "Door.", opened: "ep-1", due: null, closed: null }] };
    const oneEpSrc = { text: "a b", title: "One", episodes: [{ id: "ep-1", title: "One", text: "a b", plan: null, aiReview: null }], currentEpisodeId: "ep-1", ledger: srcL };
    const lAlone = planRestore(twoEps, oneEpSrc, ["ledger"]);
    const lWithEps = planRestore(twoEps, oneEpSrc, ["episodes", "ledger"]);
    const lDefault = planRestore(twoEps, oneEpSrc, null);
    const { ledger: _noKey, ...preField } = oneEpSrc; // a source saved before the field existed: no ledger key at all
    const withRows = { ...twoEps, ledger: srcL };
    const lNone = planRestore(withRows, preField, ["ledger"]); // no key: an empty ledger part, so naming it clears the rows
    const lNoneEps = planRestore(twoEps, preField, ["episodes", "ledger"]);
    const lBad = planRestore(twoEps, { ...oneEpSrc, ledger: { states: [{ name: "Sera", asOf: "ep-1", text: "x" }, { name: "Sera", asOf: "ep-1", text: "y" }], threads: [] } }, ["ledger"]);
    const lCap = planRestore(twoEps, { ...oneEpSrc, ledger: { states: Array.from({ length: 8 }, (_, i) => ({ name: `s${i}`, asOf: "ep-1", text: "x" })), threads: [] } }, ["ledger"]);
    check(lAlone.ok && isDeepStrictEqual(lAlone.changes, ["ledger"]) && isDeepStrictEqual(lAlone.apply, { ledger: srcL }) && lAlone.refused === null && lAlone.lines.includes("Ledger: no ledger now, 3 state rows and 2 threads after.") && lAlone.lines.includes("Not touched: text, title, board, bible, plan, episodes.")
      && isDeepStrictEqual(lWithEps.changes, ["episodes", "ledger"]) && isDeepStrictEqual(lWithEps.apply.ledger, { states: [srcL.states[0]], threads: [srcL.threads[1]] }) && lWithEps.lines.includes("2 state rows and 1 thread name episodes that will not exist and are left out.") && isDeepStrictEqual(lWithEps.ledger.missing, { states: 2, threads: 1 })
      && lDefault.noop && !("ledger" in lDefault.apply) && lDefault.lines.includes("The source also has a ledger (3 state rows and 2 threads); it is restored only when the part ledger is named."),
    "planRestore: ledger alone is restored against the current episodes; with episodes, rows naming an episode the restored list lacks (a thread through its due) are dropped and counted; by default the ledger is left alone and the summary says the source has one", JSON.stringify({ lAlone: lAlone.lines, lWithEps: lWithEps.lines, lDefault: lDefault.lines }));
    check(lNone.ok && lNone.refused === null && !("available" in lNone.ledger) && isDeepStrictEqual(lNone.changes, ["ledger"]) && lNone.apply.ledger === null && lNone.lines.includes("Ledger: 3 state rows and 2 threads now, none after.")
      && !lNone.lines.some((l) => /no ledger, so|saved without one/.test(l)) && lNoneEps.ok && lNoneEps.refused === null && isDeepStrictEqual(lNoneEps.changes, ["episodes"])
      && /^The source's ledger can't be restored: ledger\.states\[1\] repeats a state for Sera at that episode\. Nothing was restored\.$/.test(lBad.refused) && !("ledger" in lBad.apply)
      && isDeepStrictEqual(lCap.apply.ledger.states.map((r) => r.name), ["s0", "s1", "s2", "s3", "s4", "s5"]) && lCap.lines.includes("2 state rows are over the row caps (6 state rows and 3 threads per episode, 400 and 200 in all) and are left out."),
    "planRestore: a source with no ledger key gives an empty ledger part (naming it clears the rows, nothing is refused); a ledger that still fails ledgerProblems (a repeat) gives the refusal sentence; rows over a cap are dropped in array order and counted", JSON.stringify({ lNone: lNone.lines, lBad: lBad.refused, lCap: lCap.lines }));
    // A source that HAS the ledger key provides the part, even null or empty: it clears the series' ledger (stored as null).
    const lNull = planRestore(withRows, { ...oneEpSrc, ledger: null }, ["ledger"]);
    const lEmpty = planRestore(withRows, { ...oneEpSrc, ledger: { states: [], threads: [] } }, ["ledger"]);
    const lNullNow = planRestore(twoEps, { ...oneEpSrc, ledger: null }, ["ledger"]);
    const lNullDef = planRestore(withRows, { ...oneEpSrc, ledger: null }, null);
    check(lNull.ok && lNull.refused === null && isDeepStrictEqual(lNull.changes, ["ledger"]) && lNull.apply.ledger === null && lNull.lines.includes("Ledger: 3 state rows and 2 threads now, none after.")
      && lEmpty.refused === null && isDeepStrictEqual(lEmpty.changes, ["ledger"]) && lEmpty.apply.ledger === null && lEmpty.lines.includes("Ledger: 3 state rows and 2 threads now, none after.")
      && lNullNow.noop === true && lNullNow.refused === null && lNullNow.lines.includes("Nothing would change: the source's ledger already matches what is saved now.")
      && lNullDef.noop === true && !lNullDef.lines.some((l) => /also has a ledger/.test(l)),
    "planRestore: a source whose ledger is null or empty provides an empty ledger part (restorable, clears the ledger, stored as null; nothing changes when there is none now); left unnamed it adds no 'also has a ledger' line", JSON.stringify({ lNull: lNull.lines, lNullNow: lNullNow.lines }));
    // Half-typed cards (a state with no name or text, a thread with no what) are dropped and counted, as the link leaves them out; the rest still refuses.
    const halfL = { states: [{ name: "Sera", asOf: "ep-1", text: "A." }, { name: "Theo", asOf: "ep-1", text: "" }], threads: [{ id: "lamp", what: "Lamp.", opened: "ep-1", due: null, closed: "" }] };
    const lHalf = planRestore(twoEps, { ...oneEpSrc, ledger: halfL }, ["ledger"]);
    const lHalf2 = planRestore(withRows, { ...oneEpSrc, ledger: { states: [{ name: " ", asOf: "ep-1", text: "x" }], threads: [{ id: "t1", what: "", opened: "ep-1", due: null, closed: null }, { id: "t2", what: " ", opened: "ep-1", due: null, closed: null }] } }, ["ledger"]);
    const lDup = planRestore(twoEps, { ...oneEpSrc, ledger: { ...halfL, threads: [{ id: "t", what: "A.", opened: "ep-1" }, { id: "t", what: "B.", opened: "ep-1" }] } }, ["ledger"]);
    check(lHalf.refused === null && isDeepStrictEqual(lHalf.apply.ledger, { states: [halfL.states[0]], threads: [{ ...halfL.threads[0], closed: null }] }) && isDeepStrictEqual(lHalf.ledger.unfinished, { states: 1, threads: 0 })
      && lHalf.lines.includes("1 state row is unfinished and is left out.") && lHalf.lines.includes("Ledger: no ledger now, 1 state row and 1 thread after.")
      && lHalf2.refused === null && lHalf2.apply.ledger === null && lHalf2.lines.includes("1 state row and 2 threads are unfinished and are left out.")
      && /repeats an earlier thread/.test(lDup.refused),
    "planRestore: half-typed cards are left out and counted ('1 state row is unfinished and is left out.', plural for several), and only the remaining problems (a repeated thread id) still refuse the part", JSON.stringify({ lHalf: lHalf.lines, lHalf2: lHalf2.lines, lDup: lDup.refused }));
    const ledgerBackup = buildBackup({ [KEYS.episode]: "Backup words.", [KEYS.ledger]: raw(KEYS.ledger, { states: [{ name: "Ines", asOf: "ep-1", text: "From the backup." }], threads: [] }) }, { exportedAt: "2026-12-13T09:00:00.000Z" });
    const fbL = partsFromBackupText(ledgerBackup.text);
    check(fbL.ok && isDeepStrictEqual(fbL.parts.ledger, { states: [{ name: "Ines", asOf: "ep-1", text: "From the backup." }], threads: [] }) && !fbL.ignored.includes(KEYS.ledger) && isDeepStrictEqual(fb.parts.ledger, { states: [], threads: [] }),
      "partsFromBackupText reads storyline-ledger as the part ledger and no longer lists it as ignored; a backup without it gives an empty ledger part", JSON.stringify({ parts: Object.keys(fbL.parts), ignored: fbL.ignored }));
    // Every source has a ledger part: one without a ledger (no key, null or empty) has an empty one.
    const emptyBackup = buildBackup({ [KEYS.episode]: "Backup words.", [KEYS.ledger]: raw(KEYS.ledger, { states: [], threads: [] }) }, { exportedAt: "2026-12-13T09:00:00.000Z" });
    const fbE = partsFromBackupText(emptyBackup.text);
    const sNull = partsFromSeries({ text: "a", title: "T", ledger: null });
    const sEmpty = partsFromSeries({ text: "a", title: "T", ledger: { states: [], threads: [] } });
    const sNoKey = partsFromSeries({ text: "a", title: "T" });
    const sBad = partsFromSeries({ text: "a", title: "T", ledger: "rows" });
    check(isDeepStrictEqual(fbE.parts.ledger, { states: [], threads: [] }) && isDeepStrictEqual(sNull.parts.ledger, { states: [], threads: [] }) && isDeepStrictEqual(sEmpty.parts.ledger, { states: [], threads: [] })
      && isDeepStrictEqual(sNoKey.parts.ledger, { states: [], threads: [] }) && sNoKey.warnings.length === 0 && isDeepStrictEqual(sBad.parts.ledger, { states: [], threads: [] }) && sBad.warnings.some((w) => /ledger is not an object.*read as an empty ledger/.test(w)),
    "partsFromSeries and partsFromBackupText: a source without a ledger (null, empty, no key at all, or a backup's empty or missing storyline-ledger) gives an empty ledger part; a ledger that is not an object is read as empty with a warning", JSON.stringify({ fbE: fbE.parts.ledger, sNull: sNull.parts.ledger, sNoKey: sNoKey.parts }));

    // describePoint, sortPoints and the pre-restore name.
    const dp = describePoint({ id: "snapshot:2026-11-02", kind: "snapshot", file: "x.json", problem: "the file is not valid JSON" });
    const ok1 = describePoint({ id: "bak", kind: "bak", when: "2026-11-29T00:00:00.000Z", version: 3, parts: { text: "a b", title: "T" } });
    const sorted = sortPoints([
      { id: "a", kind: "history", when: "2026-11-01T00:00:00.000Z", version: 1 }, { id: "b", kind: "bak", when: null, version: 5 },
      { id: "c", kind: "snapshot", when: "2026-11-03T00:00:00.000Z", version: 2 }, { id: "current", kind: "current", when: "2026-10-01T00:00:00.000Z", version: 9 },
    ]).map((p) => p.id);
    const stamp = preRestoreStamp(new Date("2026-11-30T10:15:30.123Z"));
    check(dp.usable === false && dp.unreadable === true && dp.problem === "the file is not valid JSON" && dp.title === null && ok1.usable === true && ok1.words === 2 && isDeepStrictEqual(ok1.parts, ["text", "title"])
      && describePoint({ id: "e", kind: "bak", parts: { ledger: { states: [], threads: [] } } }).usable === false && describePoint({ id: "r", kind: "bak", parts: { ledger: { states: [{ name: "A", asOf: "ep-1", text: "x" }], threads: [] } } }).usable === true
      && isDeepStrictEqual(sorted, ["current", "c", "a", "b"])
      && stamp === "2026-11-30T10-15-30.123Z" && preRestoreName(stamp) === "series.pre-restore-2026-11-30T10-15-30.123Z.json" && PRE_RESTORE_NAME.test(preRestoreName(stamp))
      && undoSentence(stamp) === "The writer can undo this with restore_series source=pre-restore:2026-11-30T10-15-30.123Z." && CONFIRM === "RESTORE"
      && undoSentence(stamp, null) === undoSentence(stamp) && undoSentence(stamp, ["ledger"]) === 'The writer can undo this with restore_series source=pre-restore:2026-11-30T10-15-30.123Z parts=["ledger"].'
      && undoSentence(stamp, ["episodes", "ledger"]) === 'The writer can undo this with restore_series source=pre-restore:2026-11-30T10-15-30.123Z parts=["episodes","ledger"].',
    "describePoint marks an unreadable point unusable with its reason; sortPoints puts the series now first, then newest first, then points with no time; the pre-restore name has no ':' and the undo sentence names it and, when the restore named parts, the same parts", JSON.stringify({ dp, sorted, stamp }));

    // The co-writer's instructions carry the restore discipline.
    check(/offer a restore only when the writer asks/.test(told) && /never restore on your own initiative/.test(told) && /list_restore_points/.test(told) && /dry_run/.test(told) && /type RESTORE/.test(told),
      "initialize instructions say: offer a restore only when asked, list the points and dry-run first, the writer types RESTORE, never on your own initiative");

    // ---- A second connector with its own folder and port, so the restore checks start from a known series ----
    const data2 = mkdtempSync(join(tmpdir(), "storyline-restore-"));
    const port2 = await freePort();
    const c2 = spawn(process.execPath, [join(here, "storyline-mcp.mjs")], { env: { ...process.env, STORYLINE_DATA: data2, STORYLINE_PORT: String(port2) }, stdio: ["pipe", "pipe", "pipe"] });
    restoreChild = { child: c2, data: data2 };
    let err2 = "";
    c2.stderr.on("data", (d) => { err2 += d; });
    c2.stdin.on("error", () => {});
    const wait2 = new Map();
    let buf2 = "";
    c2.stdout.on("data", (d) => {
      buf2 += d;
      let i;
      while ((i = buf2.indexOf("\n")) >= 0) { const line = buf2.slice(0, i); buf2 = buf2.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line); const a = wait2.get(m.id); if (a) { wait2.delete(m.id); a(m); } }
    });
    c2.on("exit", () => { for (const [id, a] of wait2) { wait2.delete(id); a(null); } });
    let id2 = 1;
    const call2 = (name, args = {}) => new Promise((res, rej) => {
      const id = id2++;
      const t = setTimeout(() => rej(new Error(`timeout on ${name}`)), 5000);
      wait2.set(id, (m) => { clearTimeout(t); res(m && m.result); });
      c2.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n");
    });
    const link2 = (method, body) => new Promise((res, rej) => {
      const req = request({ host: "127.0.0.1", port: port2, method, path: "/series", headers: { host: `127.0.0.1:${port2}`, ...H, "content-type": "application/json" } }, (r) => {
        let t = ""; r.on("data", (c) => { t += c; }); r.on("end", () => res({ status: r.statusCode, body: t ? JSON.parse(t) : null }));
      });
      req.on("error", rej);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
    for (let i = 0; i < 50 && !err2.includes("Editor link on"); i++) await new Promise((r) => setTimeout(r, 100));
    const file2 = join(data2, "series.json");
    const read2 = () => flatView(JSON.parse(readFileSync(file2, "utf8")));
    const preFiles = () => readdirSync(data2).filter((n) => PRE_RESTORE_NAME.test(n)).sort();
    const d = new Date();
    const todayDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    // Seed: two writer saves (v1 Alpha, v2 Beta), an assistant rewrite (v3), and an open draft request (v4).
    const textA = "Alpha words, the first version of the episode.";
    const textB = "Beta words, the second version.";
    const textC = "Gamma words written by the assistant, the third version of it all.";
    const planA = { idea: { title: "The First Crack", setup: "s", stakes: "t", cliff: "c" }, scenes: [{ n: 1, place: "The archive", beats: ["Mara finds the letter."] }], range: "1,800-2,000 words", chosenAt: "2026-11-28T10:00:00.000Z" };
    const seeded = [];
    seeded.push((await link2("PUT", { base_version: 0, text: textA, title: "Alpha", bible: [{ name: "Mara" }], plan: planA })).status);
    seeded.push((await link2("PUT", { base_version: 1, text: textB, title: "Beta", bible: [{ name: "Mara" }, { name: "Theo" }] })).status);
    seeded.push((await call2("write_episode", { text: textC, mode: "replace", expected_version: 2 }))?.structuredContent?.version);
    seeded.push((await link2("PUT", { base_version: 3, draftRequest: { id: "dr-r", scenes: "all", mode: "full" } })).status);
    // Points a list must survive: an older snapshot, an unreadable one, a folder where a snapshot should be, two corrupt files.
    writeFileSync(join(data2, "snapshots", "series-2026-11-01.json"), JSON.stringify({ version: 1, updated: "2026-11-01T08:00:00.000Z", text: "An old snapshot.", title: "Old", bible: [], plan: null, board: { name: "", answers: {} } }));
    writeFileSync(join(data2, "snapshots", "series-2026-11-02.json"), "{not json");
    mkdirSync(join(data2, "snapshots", "series-2026-11-03.json"));
    writeFileSync(join(data2, "series.corrupt-2026-11-04T00-00-00.000Z.json"), '{"version": 2, "updated": "2026-11-04T00:00:00.000Z", "text": "A series cut off in the mid'); // truncated JSON, the usual damage
    writeFileSync(join(data2, "series.corrupt-2026-11-05T00-00-00.000Z.json"), backup.text); // a browser backup copied over series.json has no version number, so it was quarantined
    writeFileSync(join(data2, "lacks-plan.json"), JSON.stringify({ version: 2, text: "A file with no plan.", title: "No plan" }));
    const s4 = read2();
    check(isDeepStrictEqual(seeded, [200, 200, 3, 200]) && s4.version === 4 && s4.text === textC && s4.draftRequest?.id === "dr-r" && JSON.parse(readFileSync(join(data2, "series.bak"), "utf8")).version === 3
      && flatView(JSON.parse(readFileSync(join(data2, "snapshots", `series-${todayDate}.json`), "utf8"))).text === textA,
    "restore fixture: two writer saves, an assistant rewrite and a draft request (version 4); series.bak holds version 3 and today's snapshot holds version 1", JSON.stringify({ seeded, v: s4.version }));

    // Refusals: each writes nothing (same version, no pre-restore copy).
    const refuse = async (args, pattern) => { const r = await call2("restore_series", args); return r?.isError === true && pattern.test(r.content[0].text) && read2().version === 4 && preFiles().length === 0 ? r : null; };
    const noConfirm = await refuse({ source: "history:2", expected_version: 4 }, /needs confirm "RESTORE"/);
    const wrongConfirm = await refuse({ source: "history:2", expected_version: 4, confirm: "restore" }, /must be exactly "RESTORE" \(got "restore"\)/);
    const wrongVersion = await refuse({ source: "history:2", expected_version: 3, confirm: "RESTORE" }, /changed since version 3 \(it is now version 4/);
    const unknownPart = await refuse({ source: "history:2", expected_version: 4, confirm: "RESTORE", parts: ["text", "notes"] }, /Unknown part: "notes"/);
    const unreadable = await refuse({ source: "snapshot:2026-11-02", expected_version: 4, confirm: "RESTORE" }, /snapshot:2026-11-02 can't be used: the file is not valid JSON/);
    const folder = await refuse({ source: "snapshot:2026-11-03", expected_version: 4, confirm: "RESTORE" }, /could not be read/);
    const missing = await refuse({ source: "snapshot:1999-01-01", expected_version: 4, confirm: "RESTORE" }, /no such file/);
    const noHistory = await refuse({ source: "history:99", expected_version: 4, confirm: "RESTORE" }, /history has no version 99 \(it holds 3, 2, 1, 0\)/);
    const badSource = await refuse({ source: "yesterday", expected_version: 4, confirm: "RESTORE" }, /not a restore source/);
    const relFile = await refuse({ source: "file:series.json", expected_version: 4, confirm: "RESTORE" }, /absolute path/);
    const lacks = await refuse({ source: `file:${join(data2, "lacks-plan.json")}`, expected_version: 4, confirm: "RESTORE", parts: ["plan"] }, /The source has no plan \(it has text, title, episodes; its episodes are ep-1\)/);
    check(!!noConfirm && !!wrongConfirm && !!wrongVersion && wrongVersion.structuredContent?.version === 4 && wrongVersion.structuredContent.text === textC && /^[0-9a-f]{8}$/.test(wrongVersion.structuredContent.hash) && !!unknownPart,
      "restore_series refuses with nothing written: no confirm, a confirm that is not exactly RESTORE, an old expected_version (returning the current state with its hash, like the link's 409), an unknown part", JSON.stringify({ noConfirm: !!noConfirm, wrongConfirm: !!wrongConfirm, wrongVersion: wrongVersion?.structuredContent?.version, unknownPart: !!unknownPart }));
    check(!!unreadable && !!folder && !!missing && !!noHistory && !!badSource && !!relFile,
      "restore_series refuses an unreadable source (bad JSON, a folder, a missing file, a history version that isn't there, a malformed source, a relative file path) with the reason, and writes nothing", JSON.stringify({ unreadable: !!unreadable, folder: !!folder, missing: !!missing, noHistory: !!noHistory, badSource: !!badSource, relFile: !!relFile }));

    // A no-op: series.bak (version 3) holds the same text, title, board, bible and plan as now, so nothing is written.
    const noop = await call2("restore_series", { source: "bak", expected_version: 4, confirm: "RESTORE" });
    check(!noop?.isError && noop.structuredContent.restored === false && noop.structuredContent.changes.length === 0 && /Nothing would change/.test(noop.structuredContent.note) && read2().version === 4 && preFiles().length === 0 && !!lacks,
      "a restore that would change nothing (series.bak matches every part) says so and writes nothing; a part the source lacks is refused", JSON.stringify(noop?.structuredContent));

    // A dry run reports the change and writes nothing.
    const before4 = readFileSync(file2, "utf8");
    const dry = await call2("restore_series", { source: "history:2", expected_version: 4, dry_run: true });
    const ds = dry?.structuredContent;
    check(!dry?.isError && ds.dry_run === true && ds.restored === false && isDeepStrictEqual(ds.changes, ["text"]) && ds.before.words === 12 && ds.after.words === 5 && ds.before.version === 4 && ds.after.version === 5
      && ds.source_version === 2 && ds.noop === false && ds.lines.some((l) => /Replaced: text/.test(l)) && ds.lines.includes("The open draft request (id dr-r) will be cleared; undo does not bring it back.") && readFileSync(file2, "utf8") === before4 && preFiles().length === 0,
    "a dry run (no confirm needed) reports what would change, the words and versions before and after, and writes nothing", JSON.stringify(ds));

    // Restore from history:2: the text comes back, the pre-restore copy is the file as it was, the history says so.
    const fromHistory = await call2("restore_series", { source: "history:2", expected_version: 4, confirm: "RESTORE" });
    const rh = fromHistory?.structuredContent;
    const s5 = read2();
    const pre1 = preFiles();
    check(!fromHistory?.isError && rh.restored === true && rh.version === 5 && s5.version === 5 && s5.text === textB && s5.title === "Beta" && s5.by === "assistant" && s5.draftRequest === null
      && pre1.length === 1 && rh.pre_restore === pre1[0] && readFileSync(join(data2, pre1[0]), "utf8") === before4 && !pre1[0].includes(":")
      && rh.lines.includes("The open draft request (id dr-r) will be cleared; undo does not bring it back.") && s5.history[0].version === 4 && s5.history[0].note === "restored from history:2" && s5.history[0].preRestore === pre1[0]
      && rh.undo === `The writer can undo this with restore_series source=pre-restore:${pre1[0].match(PRE_RESTORE_NAME)[1]}.`,
    "restore from history:<version>: the text comes back (version 5, by assistant, draft request cleared), series.pre-restore-<time>.json is a byte-for-byte copy of the file it replaced, and the history entry says restored from history:2", JSON.stringify({ rh, pre1, note: s5.history[0].note }));

    // The link shows the restored version and a new hash.
    const got = await link2("GET");
    check(got.status === 200 && got.body.version === 5 && got.body.text === textB && got.body.hash === rh.hash && got.body.hash !== wrongVersion.structuredContent.hash,
      "after a restore, GET /series shows the new version, the restored text and the new hash", JSON.stringify({ status: got.status, v: got.body?.version, hash: got.body?.hash }));

    // Restore from bak (now version 4: textC), from today's snapshot (version 1: Alpha), and a partial restore.
    const fromBak = (await call2("restore_series", { source: "bak", expected_version: 5, confirm: "RESTORE" }))?.structuredContent;
    const s6 = read2();
    const fromSnap = (await call2("restore_series", { source: `snapshot:${todayDate}`, expected_version: 6, confirm: "RESTORE" }))?.structuredContent;
    const s7 = read2();
    check(fromBak?.restored && s6.version === 6 && s6.text === textC && s6.history[0].note === "restored from bak"
      && fromSnap?.restored && s7.version === 7 && s7.text === textA && s7.title === "Alpha" && s7.bible.length === 1 && s7.plan?.idea.title === "The First Crack" && isDeepStrictEqual(fromSnap.changes, ["text", "title", "bible"]) && s7.history[0].note === `restored from snapshot:${todayDate}`,
    "restore from bak and from a snapshot:<date> bring back that file's text, title and bible, each with its history note", JSON.stringify({ fromBak: fromBak?.changes, fromSnap: fromSnap?.changes }));
    const partial = (await call2("restore_series", { source: "history:2", expected_version: 7, confirm: "RESTORE", parts: ["title"] }))?.structuredContent;
    const s8 = read2();
    check(partial?.restored && isDeepStrictEqual(partial.parts, ["title"]) && s8.version === 8 && s8.title === "Beta" && s8.text === textA && s8.bible.length === 1,
      "parts: a restore of only the title changes the title and leaves the text and bible as they were", JSON.stringify({ partial: partial?.changes, title: s8.title }));

    // Restore from a studio browser backup file (buildBackup), with the other keys listed as ignored.
    const backupPath = join(data2, "storyline-backup-test.json");
    writeFileSync(backupPath, backup.text);
    const fromBackup = (await call2("restore_series", { source: `file:${backupPath}`, expected_version: 8, confirm: "RESTORE" }))?.structuredContent;
    const s9 = read2();
    check(fromBackup?.restored && s9.version === 9 && s9.text === "Backup words here." && s9.title === "From the browser" && isDeepStrictEqual(s9.board, { name: "S", answers: { idea: "An idea" } })
      && s9.bible.length === 2 && s9.plan?.idea.title === "T" && isDeepStrictEqual(fromBackup.ignored, ["storyline-notes", "storyline-settings"]) && s9.history[0].note === `restored from file:${backupPath}`,
    "restore from a browser backup file maps the episode text, title, storyboard, bible and plan, and lists notes and settings as ignored", JSON.stringify(fromBackup));

    // The list: every kind, newest first, unreadable points marked, nothing thrown.
    const listed = (await call2("list_restore_points"))?.structuredContent;
    const pts = listed?.points || [];
    const kinds = new Set(pts.map((p) => p.kind));
    const byId = (id) => pts.find((p) => p.id === id);
    const times = pts.slice(1).map((p) => (p.when ? Date.parse(p.when) : -Infinity));
    const corrupt = pts.filter((p) => p.kind === "corrupt");
    check(listed?.version === 9 && pts[0].id === "current" && pts[0].usable === false && pts[0].words === 3
      && ["bak", "snapshot", "history", "pre-restore", "corrupt", "current"].every((k) => kinds.has(k)) && pts.filter((p) => p.kind === "pre-restore").length === 5
      && times.every((t, i) => i === 0 || t <= times[i - 1])
      && byId("snapshot:2026-11-02")?.unreadable === true && byId("snapshot:2026-11-02").usable === false && byId("snapshot:2026-11-03")?.unreadable === true
      && byId("snapshot:2026-11-01")?.usable === true && byId("snapshot:2026-11-01").title === "Old" && byId("history:8")?.note === "restored from file:" + backupPath
      && corrupt.length === 2 && corrupt.some((p) => p.usable === false && p.unreadable) && corrupt.some((p) => p.usable === true && p.title === "From the browser" && p.id.startsWith("file:")) && corrupt.every((p) => /failed to parse as a series/.test(p.note) && /after it has been repaired/.test(p.note)),
    "list_restore_points lists the series now first, then bak, snapshots, history, pre-restore copies and corrupt files newest first; unreadable ones are marked; every corrupt point says it failed to parse and is usable only through file:<path> after repair, and a browser backup in that slot reads and is usable through its file: id", JSON.stringify(pts.map((p) => [p.id.replace(data2, "~"), p.kind, p.version, p.usable, p.unreadable || false])));

    // Undo: the pre-restore copy written by the backup restore brings back what was there before it.
    const undoStamp = fromBackup.pre_restore.match(PRE_RESTORE_NAME)[1];
    const preCountBeforeUndo = preFiles().length;
    const undone = (await call2("restore_series", { source: `pre-restore:${undoStamp}`, expected_version: 9, confirm: "RESTORE" }))?.structuredContent;
    const s10 = read2();
    check(undone?.restored && s10.version === 10 && s10.text === textA && s10.title === "Beta" && s10.bible.length === 1 && s10.history[0].note === `restored from pre-restore:${undoStamp}` && fromBackup.undo.includes(`pre-restore:${undoStamp}`)
      && isDeepStrictEqual(s10.plan, s8.plan) && isDeepStrictEqual(s10.board, s8.board) && isDeepStrictEqual(s10.bible, s8.bible) && s10.draftRequest === null
      && existsSync(join(data2, pre1[0])) && readFileSync(join(data2, pre1[0]), "utf8") === before4 && preFiles().length === preCountBeforeUndo + 1,
      "undo: restore_series source=pre-restore:<time> brings back the text, title, board, bible and plan from before the restore (the draft request stays cleared), keeps the first pre-restore file byte for byte and writes exactly one more", JSON.stringify({ text: s10.text, title: s10.title, plan: isDeepStrictEqual(s10.plan, s8.plan), board: isDeepStrictEqual(s10.board, s8.board), draft: s10.draftRequest, pre: [preCountBeforeUndo, preFiles().length] }));

    // Key order: answers saved as tone then idea (two update_storyboard calls) are not a change against a copy that holds them as idea, tone.
    await call2("update_storyboard", { tone: "Quiet and tense", expected_version: 10 });
    await call2("update_storyboard", { idea: "A letter that should not exist", expected_version: 11 });
    const s12 = read2();
    const reordered = { ...s12, board: { ...s12.board, answers: { idea: s12.board.answers.idea, tone: s12.board.answers.tone } } };
    const orderStamp = "2026-12-01T00-00-00.000Z";
    writeFileSync(join(data2, preRestoreName(orderStamp)), JSON.stringify(reordered, null, 2));
    const filesBeforeOrder = readdirSync(data2).sort().join("|");
    const bytesBeforeOrder = readFileSync(file2, "utf8");
    const orderNoop = (await call2("restore_series", { source: `pre-restore:${orderStamp}`, expected_version: 12, confirm: "RESTORE" }))?.structuredContent;
    check(isDeepStrictEqual(Object.keys(s12.board.answers), ["tone", "idea"]) && isDeepStrictEqual(Object.keys(reordered.board.answers), ["idea", "tone"]) && s12.version === 12
      && orderNoop?.noop === true && orderNoop.restored === false && orderNoop.changes.length === 0 && read2().version === 12 && readFileSync(file2, "utf8") === bytesBeforeOrder && readdirSync(data2).sort().join("|") === filesBeforeOrder,
    "a restore from a copy with identical content but the storyboard answers in another key order is a no-op: noop true, nothing restored, no pre-restore file written, version unchanged", JSON.stringify({ keys: Object.keys(s12.board.answers), orderNoop }));

    // Refusals that write nothing: a file over 20 MB, a network path, and a backslash traversal in a pre-restore time.
    const bigPath = join(data2, "too-big.json");
    writeFileSync(bigPath, Buffer.alloc(20 * 1024 * 1024 + 1, 0x20));
    const filesBeforeRefusals = readdirSync(data2).sort().join("|");
    const refuse2 = async (source, pattern) => { const r = await call2("restore_series", { source, expected_version: 12, confirm: "RESTORE" }); return r?.isError === true && pattern.test(r.content[0].text) && read2().version === 12 && readFileSync(file2, "utf8") === bytesBeforeOrder && readdirSync(data2).sort().join("|") === filesBeforeRefusals; };
    const bigRefused = await refuse2(`file:${bigPath}`, /larger than 20 MB/);
    const uncRefused = await refuse2("file:\\\\server\\share\\series.json", /network \(UNC\) path/);
    const slashRefused = await refuse2("file://server/share/series.json", /network \(UNC\) path/);
    const traversalRefused = await refuse2("pre-restore:..\\..\\x", /pre-restore needs the time/);
    check(bigRefused && uncRefused && slashRefused && traversalRefused,
      "restore_series refuses, writing nothing: a file of 20 MB + 1 byte (larger than 20 MB), a UNC path (two backslashes and two slashes) and pre-restore:..\\..\\x", JSON.stringify({ bigRefused, uncRefused, slashRefused, traversalRefused }));
  }
  // ---- Phase 2: many episodes (mcp/series-file.mjs). A third connector, in its own folder, starts from a file saved by
  // the phase-1 connector (flat: title, text, plan and aiReview at the top) ----
  {
    const data3 = mkdtempSync(join(tmpdir(), "storyline-episodes-"));
    const port3 = await freePort();
    const file3 = join(data3, "series.json");
    const raw3 = () => readFileSync(file3, "utf8");
    const read3 = () => JSON.parse(raw3());
    const ep3 = (f, id) => f.episodes.find((e) => e.id === id);
    const planP = { idea: { title: "The First Crack", setup: "s", stakes: "t", cliff: "c" }, scenes: [{ n: 1, place: "The archive", beats: ["Mara finds the letter."] }], range: "1,800-2,000 words", chosenAt: "2026-11-28T10:00:00.000Z" };
    const flat = {
      version: 7, updated: "2026-12-01T10:00:00.000Z", by: "writer", board: { name: "The Lighthouse Letters", answers: { idea: "A letter" } }, bible: [{ name: "Mara" }],
      title: "Pilot", text: "Mara found the letter on the mat.", plan: planP, aiReview: null,
      draftRequest: { id: "dr-f", requestedAt: "2026-12-01T09:00:00.000Z", scenes: "all", mode: "full", range: "1,800-2,000 words", minWords: 1000, note: "" },
      history: [{ version: 6, board: { name: "The Lighthouse Letters", answers: { idea: "A letter" } }, bible: [], text: "Mara.", title: "Pilot", plan: null, aiReview: null, at: "2026-12-01T09:59:00.000Z", by: "writer" }],
    };
    const flatText = JSON.stringify(flat, null, 2);
    writeFileSync(file3, flatText);
    const c3 = spawn(process.execPath, [join(here, "storyline-mcp.mjs")], { env: { ...process.env, STORYLINE_DATA: data3, STORYLINE_PORT: String(port3) }, stdio: ["pipe", "pipe", "pipe"] });
    episodesChild = { child: c3, data: data3 };
    let err3 = "";
    c3.stderr.on("data", (d) => { err3 += d; });
    c3.stdin.on("error", () => {});
    const wait3 = new Map();
    let buf3 = "";
    c3.stdout.on("data", (d) => {
      buf3 += d;
      let i;
      while ((i = buf3.indexOf("\n")) >= 0) { const line = buf3.slice(0, i); buf3 = buf3.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line); const a = wait3.get(m.id); if (a) { wait3.delete(m.id); a(m); } }
    });
    c3.on("exit", () => { for (const [id, a] of wait3) { wait3.delete(id); a(null); } });
    let id3 = 1;
    const call3 = (name, args = {}) => new Promise((res, rej) => {
      const id = id3++;
      const t = setTimeout(() => rej(new Error(`timeout on ${name}`)), 5000);
      wait3.set(id, (m) => { clearTimeout(t); res(m && m.result); });
      c3.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n");
    });
    const link3 = (method, body, query = "", raw) => new Promise((res, rej) => {
      const req = request({ host: "127.0.0.1", port: port3, method, path: "/series" + query, headers: { host: `127.0.0.1:${port3}`, ...H, "content-type": "application/json" } }, (r) => {
        let t = ""; r.on("data", (c) => { t += c; }); r.on("end", () => { let b = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } res({ status: r.statusCode, body: b }); });
      });
      req.on("error", rej);
      if (raw !== undefined) req.write(raw); else if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
    for (let i = 0; i < 50 && !err3.includes("Editor link on"); i++) await new Promise((r) => setTimeout(r, 100));
    const preMig = () => readdirSync(data3).filter((n) => PRE_MIGRATION_NAME.test(n));

    // Migration: the first read turns the flat file into one episode, after a byte-for-byte copy; the version stays.
    let g = await link3("GET");
    const m1 = read3();
    const mid = m1.episodes?.[0]?.id;
    const pre = preMig();
    check(g.status === 200 && g.body.version === 7 && m1.version === 7 && m1.episodes.length === 1 && !("text" in m1) && !("title" in m1) && !("plan" in m1) && typeof m1.migratedAt === "string"
      && ep3(m1, mid).text === flat.text && ep3(m1, mid).title === "Pilot" && isDeepStrictEqual(ep3(m1, mid).plan, planP) && ep3(m1, mid).provisional === true
      && m1.currentEpisodeId === mid && m1.draftRequest?.episodeId === mid && pre.length === 1 && readFileSync(join(data3, pre[0]), "utf8") === flatText && !pre[0].includes(":"),
    "a flat (phase 1) series file is migrated on the first read: one episode holding its title, text and plan, the draft request given that episode, the version unchanged, and series.pre-migration-<time>.json a byte-for-byte copy written first", JSON.stringify({ status: g.status, pre, keys: Object.keys(m1) }));

    // Idempotent: reading again (link and tools) changes nothing and writes no second copy; the pure function agrees.
    const bytes1 = raw3();
    g = await link3("GET");
    await call3("get_series");
    const again = migrateFlat(m1);
    check(raw3() === bytes1 && preMig().length === 1 && again.migrated === false && again.series === m1 && migrateFlat(flat, { newId: () => "ep-x", now: "2026-12-07T00:00:00.000Z" }).series.episodes[0].id === "ep-x",
      "migration is idempotent: a second read leaves the file byte for byte and writes no second copy, and migrateFlat returns a migrated series unchanged", JSON.stringify({ pre: preMig() }));
    // The migrated episode's id is a fingerprint of the file's text and its times are the file's updated, so migrating the
    // same file twice (a read whose save failed, then the next read) makes the same episode; another file, another id.
    const mA = migrateFlat(flat, { raw: flatText, now: "2026-12-07T00:00:00.000Z" }).series;
    const mB = migrateFlat(flat, { raw: flatText, now: "2026-12-29T00:00:00.000Z" }).series;
    const mC = migrateFlat({ ...flat, text: flat.text + " More." }, { raw: flatText.replace(flat.text, flat.text + " More.") }).series;
    const mNoTime = migrateFlat({ ...flat, updated: null }, { raw: "{}" }).series;
    check(/^ep-migrated-[0-9a-f]{8}$/.test(mA.episodes[0].id) && isDeepStrictEqual(mA.episodes, mB.episodes) && mA.currentEpisodeId === mB.currentEpisodeId && mA.draftRequest?.episodeId === mA.episodes[0].id
      && mC.episodes[0].id !== mA.episodes[0].id && mA.episodes[0].createdAt === flat.updated && mA.episodes[0].updatedAt === flat.updated && mNoTime.episodes[0].createdAt === null
      && mid === mA.episodes[0].id && mA.migratedAt === "2026-12-07T00:00:00.000Z",
      "migrateFlat: the episode id is a fingerprint of the file's text and its times are the file's updated, so the same file migrates to the same episode at any time (the connector's own migration made this id); another file gets another id", JSON.stringify({ a: mA.episodes[0].id, c: mC.episodes[0].id, mid }));

    // Aliases: the link and get_series keep title, text, plan and aiReview as the current episode's, and add the list.
    const gs0 = (await call3("get_series"))?.structuredContent;
    check(g.body.title === "Pilot" && g.body.text === flat.text && isDeepStrictEqual(g.body.plan, planP) && g.body.aiReview === null && g.body.currentEpisodeId === mid
      && g.body.episodes.length === 1 && g.body.episodes[0].n === 1 && g.body.episodes[0].words === 7 && g.body.episodes[0].text === flat.text && /^[0-9a-f]{8}$/.test(g.body.hash)
      && gs0.currentEpisodeId === mid && isDeepStrictEqual(gs0.episodes, [{ id: mid, n: 1, title: "Pilot", words: 7, status: "unknown" }]) && gs0.episode.id === mid && gs0.episode.text === flat.text && isDeepStrictEqual(gs0.plan, planP),
    "GET /series and get_series keep title, text, plan and aiReview as the current episode's, and add episodes (id, n, title, words) and currentEpisodeId", JSON.stringify({ alias: [g.body.title, g.body.episodes?.[0]], list: gs0?.episodes }));

    // Rekey: the studio gives the provisional episode the id it uses; the current episode and the draft request follow.
    let p = await link3("PUT", { base_version: 7, rekey: { [mid]: "ep-A" } });
    const rk = read3();
    const rekeyAgain = await link3("PUT", { base_version: 8, rekey: { "ep-A": "ep-Q" } });
    check(p.status === 200 && p.body.version === 8 && rk.episodes[0].id === "ep-A" && !("provisional" in rk.episodes[0]) && rk.currentEpisodeId === "ep-A" && rk.draftRequest.episodeId === "ep-A" && rk.episodes[0].text === flat.text
      && rekeyAgain.status === 400 && /only rename an episode the connector made/.test(rekeyAgain.body.error) && read3().version === 8,
    "rekey gives the provisional episode the studio's id (current episode and draft request follow), once: renaming an episode that is not provisional is refused with a 400", JSON.stringify({ p: p.body, again: rekeyAgain.body }));

    // Unknown ids append; order puts them in place. Without order they keep the order they came in.
    p = await link3("PUT", { base_version: 8, episodes: [{ id: "ep-C", title: "Third", text: "Gamma words here." }, { id: "ep-B", title: "Second", text: "Beta words, the second episode." }], order: ["ep-A", "ep-B", "ep-C"] });
    const ap = read3();
    const noOrder = applyLinkEpisodes({ episodes: [{ id: "a", title: "A", text: "" }], currentEpisodeId: "a", draftRequest: null }, { episodes: [{ id: "z", text: "z" }, { id: "y", text: "y" }] }, (x) => x, "2026-12-07T00:00:00.000Z");
    check(p.status === 200 && p.body.version === 9 && isDeepStrictEqual(ap.episodes.map((e) => e.id), ["ep-A", "ep-B", "ep-C"]) && ep3(ap, "ep-B").title === "Second" && ep3(ap, "ep-C").text === "Gamma words here."
      && ep3(ap, "ep-A").text === flat.text && ap.currentEpisodeId === "ep-A" && typeof ep3(ap, "ep-B").createdAt === "string"
      && noOrder.ok && isDeepStrictEqual(noOrder.patch.episodes.map((e) => e.id), ["a", "z", "y"]),
    "a PUT with unknown episode ids adds them (ordered by order when given, else as sent, at the end); the episodes already there are untouched", JSON.stringify(ap.episodes.map((e) => [e.id, e.title])));

    // With more than one episode, a write that names none is refused with the list, and nothing is written.
    const v9 = read3().version;
    const bytes9 = raw3();
    const refusals = [];
    for (const [name, args] of [["set_episode_title", { title: "X" }], ["write_episode", { text: "More.", mode: "append" }], ["replace_passage", { find: "Gamma", replace: "Delta" }], ["set_plan", { plan: planP, expected_version: v9 }], ["post_review", { review: { tier1: [{ id: "a", label: "L", why: "W" }] }, base_version: v9 }]]) {
      const q = await call3(name, args);
      refusals.push(q?.isError === true && /Name the episode to change with episode/.test(q.content[0].text) && /1\. "Pilot" \(id ep-A, 7 words, current\); 2\. "Second" \(id ep-B/.test(q.content[0].text)
        && q.structuredContent?.episodes?.length === 3);
    }
    check(refusals.every(Boolean) && raw3() === bytes9,
      "with more than one episode, set_episode_title, write_episode, replace_passage, set_plan and post_review without episode are refused, listing the episodes (n, title, id, words, current), and nothing is written", JSON.stringify(refusals));
    const badN = await call3("write_episode", { text: "x", mode: "append", episode: 9 });
    const badId = await call3("write_episode", { text: "x", mode: "append", episode: "nope" });
    check(badN?.isError && /no episode number 9/.test(badN.content[0].text) && badId?.isError && /no episode with id "nope"/.test(badId.content[0].text) && raw3() === bytes9,
      "an episode number or id the series lacks is refused with the list, and nothing is written");

    // Per-episode writes and reads: by id, by number and by number as text; the other episodes stay byte for byte.
    const before9 = read3();
    let w = await call3("write_episode", { text: "Theo read it twice.", mode: "append", episode: "ep-B" });
    const a10 = read3();
    check(!w?.isError && w.structuredContent.episode === "ep-B" && w.structuredContent.n === 2 && ep3(a10, "ep-B").text === "Beta words, the second episode.\n\nTheo read it twice."
      && isDeepStrictEqual(ep3(a10, "ep-A"), ep3(before9, "ep-A")) && isDeepStrictEqual(ep3(a10, "ep-C"), ep3(before9, "ep-C")),
    "write_episode with episode (an id) changes that episode only; the others are untouched, times included", JSON.stringify(w?.structuredContent));
    w = await call3("write_episode", { text: "Gamma, rewritten.", mode: "replace", episode: 3, expected_version: a10.version });
    const t1 = await call3("set_episode_title", { title: "The Second", episode: "2" });
    const a12 = read3();
    check(!w?.isError && ep3(a12, "ep-C").text === "Gamma, rewritten." && !t1?.isError && ep3(a12, "ep-B").title === "The Second" && ep3(a12, "ep-A").title === "Pilot",
      "an episode can be named by its number (3) or its number as text (\"2\")");
    const rv2 = (await call3("review_episode", { episode: 2 }))?.structuredContent;
    const cc2 = (await call3("check_continuity", { episode: "ep-B", bible: [{ name: "Thea", aka: "Theo" }] }))?.structuredContent;
    const pv3 = (await call3("plan_vertical_cut", { episode: 3 }))?.structuredContent;
    const rvCur = (await call3("review_episode"))?.structuredContent;
    const gs2 = (await call3("get_series", { episode: 2 }))?.structuredContent;
    check(rv2?.episode === "ep-B" && rv2.n === 2 && cc2?.episode === "ep-B" && Array.isArray(cc2.items) && pv3?.episode === "ep-C" && pv3.clips.length >= 1 && rvCur?.episode === "ep-A"
      && gs2.episode.id === "ep-B" && gs2.episode.n === 2 && gs2.episode.text.includes("Theo read it twice.") && gs2.currentEpisodeId === "ep-A",
    "review_episode, check_continuity, plan_vertical_cut and get_series read the episode named, and the current one when none is", JSON.stringify({ rv2: rv2?.episode, cc2: cc2?.episode, pv3: pv3?.episode, cur: rvCur?.episode, gs2: gs2?.episode?.id }));
    const planB = { ...planP, idea: { ...planP.idea, title: "Episode Two Plan" } };
    const sp = await call3("set_plan", { plan: planB, episode: "ep-B", expected_version: a12.version });
    const pr = await call3("post_review", { review: { tier1: [{ id: "h1", label: "Holds", why: "A reason." }] }, episode: 3, base_version: read3().version });
    const a14 = read3();
    const gsC = (await call3("get_series", { episode: "ep-C" }))?.structuredContent;
    check(!sp?.isError && ep3(a14, "ep-B").plan.idea.title === "Episode Two Plan" && isDeepStrictEqual(ep3(a14, "ep-A").plan, planP) && ep3(a14, "ep-C").plan === null
      && !pr?.isError && ep3(a14, "ep-C").aiReview?.by === "assistant" && ep3(a14, "ep-C").aiReview.reviewedLen === "Gamma, rewritten.".length && ep3(a14, "ep-A").aiReview === null && ep3(a14, "ep-B").aiReview === null
      && gsC.aiReview?.tier1?.[0]?.id === "h1" && gsC.plan === null,
    "set_plan and post_review change the named episode's plan and review only, stamped from that episode's text; get_series with episode returns them", JSON.stringify({ sp: sp?.isError, pr: pr?.isError }));

    // The draft request names its episode: a write to another episode leaves it open; a write to that one clears it.
    const v14 = a14.version;
    p = await link3("PUT", { base_version: v14, draftRequest: { id: "dr-b", scenes: "all", mode: "full", episodeId: "ep-B" } });
    const wA = await call3("write_episode", { text: "Pilot, one more line.", mode: "append", episode: "ep-A" });
    const openStill = read3().draftRequest;
    const wB = await call3("write_episode", { text: "The draft for two.", mode: "append", episode: "ep-B" });
    const a17 = read3();
    const ghost = await link3("PUT", { base_version: a17.version, draftRequest: { id: "dr-g", scenes: "all", mode: "full", episodeId: "ghost" } });
    const older = await link3("PUT", { base_version: a17.version, draftRequest: { id: "dr-o", scenes: "all", mode: "full" } });
    const a18 = read3();
    check(p.status === 200 && !wA?.isError && !("fulfilledRequest" in wA.structuredContent) && openStill?.id === "dr-b" && openStill.episodeId === "ep-B"
      && wB?.structuredContent?.fulfilledRequest === "dr-b" && a17.draftRequest === null && a17.history[0].draftRequest?.id === "dr-b" && a17.history[0].draftRequest.episodeId === "ep-B"
      && ghost.status === 400 && /episodeId must name one of the episodes/.test(ghost.body.error) && older.status === 200 && a18.draftRequest.episodeId === "ep-A",
    "the draft request is scoped by episodeId: a write to another episode leaves it open, a write to its episode clears it (history records it); a request naming no episode the series has is a 400; an older studio's request without episodeId is for the current episode", JSON.stringify({ openStill, dr: a17.draftRequest, ghost: ghost.body, older: a18.draftRequest?.episodeId }));

    // PUT a subset: only the episodes present change, the others stay byte for byte (times included).
    p = await link3("PUT", { base_version: a18.version, episodes: [{ id: "ep-C", text: "Gamma, the writer's turn." }] });
    const a19 = read3();
    check(p.status === 200 && ep3(a19, "ep-C").text === "Gamma, the writer's turn." && ep3(a19, "ep-C").title === "Third" && isDeepStrictEqual(ep3(a19, "ep-A"), ep3(a18, "ep-A")) && isDeepStrictEqual(ep3(a19, "ep-B"), ep3(a18, "ep-B")) && a19.by === "writer",
      "a PUT carrying some episodes changes those only (a missing title is kept); every other episode stays as it was, times included", JSON.stringify(p.body));

    // An older studio's PUT (top-level text and title, no episodes) changes the current episode only.
    p = await link3("PUT", { base_version: a19.version, text: "Old studio words.", title: "Old Studio Title" });
    const a20 = read3();
    check(p.status === 200 && ep3(a20, "ep-A").text === "Old studio words." && ep3(a20, "ep-A").title === "Old Studio Title" && isDeepStrictEqual(ep3(a20, "ep-B"), ep3(a19, "ep-B")) && isDeepStrictEqual(ep3(a20, "ep-C"), ep3(a19, "ep-C")),
      "an older studio's PUT (top-level text and title) changes the current episode and nothing else", JSON.stringify(p.body));

    // A refused (stale) PUT returns the whole series: every episode in full, the aliases and the hash.
    p = await link3("PUT", { base_version: a20.version - 1, episodes: [{ id: "ep-B", text: "Stale." }] });
    check(p.status === 409 && p.body.version === a20.version && p.body.episodes.length === 3 && p.body.episodes.map((e) => e.text).join("|") === a20.episodes.map((e) => e.text).join("|")
      && p.body.episodes.every((e, i) => e.n === i + 1 && typeof e.words === "number") && p.body.text === "Old studio words." && p.body.currentEpisodeId === "ep-A" && /^[0-9a-f]{8}$/.test(p.body.hash) && ep3(read3(), "ep-B").text !== "Stale.",
    "a stale PUT gets a 409 with the full state: every episode in full (with n and words), the current episode's aliases and the hash; nothing is saved", JSON.stringify({ status: p.status, n: p.body?.episodes?.length }));
    // The guard on remove and rekey is the same version check, made before either is read: a studio that last read an
    // older version can't remove or rename an episode changed since (the 409 body lets it see the change).
    const bytes20 = raw3();
    const staleRm = await link3("PUT", { base_version: a20.version - 1, remove: ["ep-C"] });
    const staleRk = await link3("PUT", { base_version: a20.version - 1, rekey: { "ep-C": "ep-Q" }, remove: ["ep-B"] });
    check(staleRm.status === 409 && staleRk.status === 409 && staleRm.body.episodes.some((e) => e.id === "ep-C") && raw3() === bytes20,
      "a stale PUT carrying remove or rekey is refused (409) before either is looked at; nothing is removed or renamed", JSON.stringify({ rm: staleRm.status, rk: staleRk.status }));

    // set_current_episode and list_episodes. Choosing the current episode raises the version and adds no history entry.
    const le = (await call3("list_episodes"))?.structuredContent;
    const sc = await call3("set_current_episode", { episode: 2, expected_version: a20.version });
    const a21 = read3();
    const scNone = await call3("set_current_episode", {});
    g = await link3("GET");
    check(le?.episodes?.length === 3 && le.episodes[0].current === true && le.episodes[1].hasPlan === true && le.episodes[2].hasReview === true && le.draftRequest?.episodeId === "ep-A" && /Name the episode/.test(le.note)
      && !sc?.isError && sc.structuredContent.currentEpisodeId === "ep-B" && a21.version === a20.version + 1 && a21.currentEpisodeId === "ep-B" && a21.history.length === a20.history.length && a21.by === "assistant"
      && scNone?.isError && g.body.text === ep3(a21, "ep-B").text && g.body.title === "The Second",
    "list_episodes shows each episode (current, plan, review) and the draft request's episode; set_current_episode is versioned, changes no content (no history entry) and moves the aliases; without episode it is refused", JSON.stringify({ le: le?.episodes, sc: sc?.structuredContent }));

    // The content hash covers board, bible, every episode and the draft request, not which episode is current.
    const base = { board: { name: "", answers: {} }, bible: [], episodes: [{ id: "a", title: "A", text: "x" }, { id: "b", title: "B", text: "y" }], draftRequest: null, currentEpisodeId: "a" };
    const h0 = contentHash(base);
    check(contentHash({ ...base, currentEpisodeId: "b", version: 9, updated: "now" }) === h0 && contentHash({ ...base, episodes: [base.episodes[0], { ...base.episodes[1], text: "z" }] }) !== h0
      && contentHash({ ...base, board: { name: "N", answers: {} } }) !== h0 && contentHash({ ...base, bible: [{ name: "M" }] }) !== h0 && contentHash({ ...base, draftRequest: { id: "d" } }) !== h0
      && contentHash({ ...base, episodes: [base.episodes[1], base.episodes[0]] }) !== h0 && g.body.hash === contentHash(a21)
      && contentHash({ ...base, episodes: [base.episodes[0], { ...base.episodes[1], title: "B, renamed" }] }) !== h0
      && contentHash({ ...base, episodes: [base.episodes[0], { ...base.episodes[1], plan: { idea: { title: "P" } } }] }) !== h0,
    "the content hash covers the board, the bible, every episode (a change to one that is not current, its title alone or its plan alone, or a new order) and the draft request, but not the current episode, the version or the time");

    // hash: a series without publish progress hashes exactly as before the field existed. The expected values come from
    // the connector at 365776e (CONTENT was board, bible, episodes, draftRequest, ledger, contest; with no brief its
    // hash left contest out), worked out again here and pinned as that code printed them for these two series.
    const fnvHex = (t) => { let x = 0x811c9dc5; for (let i = 0; i < t.length; i++) x = Math.imul(x ^ t.charCodeAt(i), 0x01000193); return (x >>> 0).toString(16).padStart(8, "0"); };
    const oldHash = (f) => fnvHex(JSON.stringify((f.contest == null ? ["board", "bible", "episodes", "draftRequest", "ledger"] : ["board", "bible", "episodes", "draftRequest", "ledger", "contest"]).map((k) => f[k] ?? null)));
    const F1 = { board: { name: "Pier Six", answers: { idea: "A lamp keeper" } }, bible: [{ name: "Mara" }], episodes: [{ id: "ep-1", title: "One", text: "Mara walks the pier." }], draftRequest: null, ledger: null, currentEpisodeId: "ep-1", version: 3 };
    const F2 = { ...F1, contest: { name: "The Billionaire Next Door" } };
    const FP = { publishedWords: 4, publishedEpisodes: 1, startedOn: null };
    check(oldHash(F1) === "ea14cb0e" && oldHash(F2) === "eeeb0e6d" && contentHash(F1) === "ea14cb0e" && contentHash(F2) === "eeeb0e6d"
      && contentHash({ ...F1, publishProgress: null }) === "ea14cb0e" && contentHash({ ...F2, publishProgress: null }) === "eeeb0e6d",
      "hash: a series with no publish progress (absent or null) hashes as the connector at 365776e hashed it, with and without a contest brief (ea14cb0e, eeeb0e6d)", JSON.stringify([contentHash(F1), contentHash(F2), oldHash(F1), oldHash(F2)]));
    check(contentHash({ ...F1, publishProgress: FP }) !== contentHash(F1) && contentHash({ ...F2, publishProgress: FP }) !== contentHash(F2)
      && contentHash({ ...F1, publishProgress: FP }) !== contentHash({ ...F2, publishProgress: FP }) && contentHash({ ...F1, publishProgress: { ...FP, publishedWords: 5 } }) !== contentHash({ ...F1, publishProgress: FP })
      && contentHash({ ...F1, contest: FP }) !== contentHash({ ...F1, publishProgress: FP }),
      "hash: progress changes the hash, a different aggregate gives a different hash, and a brief and progress cannot stand in for each other");

    // 2 MB per request: a bigger PUT is refused with a 413 and a sentence, nothing is saved, and the connection is kept:
    // the next request on the same kept-alive connection is served (it used to be destroyed, so the editor saw a reset
    // connection, status 0 here, instead of the answer). Once with a Content-Length, once streamed without one.
    const keep = new Agent({ keepAlive: true, maxSockets: 1 });
    const onKept = (method, raw, chunked = false) => new Promise((res, rej) => {
      const headers = { host: `127.0.0.1:${port3}`, ...H, "content-type": "application/json", ...(chunked ? {} : { "content-length": Buffer.byteLength(raw || "") }) };
      const req = request({ host: "127.0.0.1", port: port3, method, path: "/series", agent: keep, headers }, (r) => {
        let t = ""; r.on("data", (c) => { t += c; }); r.on("end", () => { let b = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } res({ status: r.statusCode, body: b, reused: req.reusedSocket }); });
      });
      req.on("error", rej);
      if (raw !== undefined) { if (chunked) { for (let i = 0; i < raw.length; i += 65536) req.write(raw.slice(i, i + 65536)); } else req.write(raw); }
      req.end();
    });
    const bigBody = JSON.stringify({ base_version: a21.version, episodes: [{ id: "ep-A", text: "x".repeat(2_000_001) }] });
    const big = await onKept("PUT", bigBody).catch((e) => ({ status: 0, error: e.code || e.message }));
    const afterBig = await onKept("GET").catch((e) => ({ status: 0, error: e.code || e.message }));
    const bigStreamed = await onKept("PUT", bigBody, true).catch((e) => ({ status: 0, error: e.code || e.message }));
    const afterStreamed = await onKept("GET").catch((e) => ({ status: 0, error: e.code || e.message }));
    keep.destroy();
    check(big.status === 413 && /^Too large: the link takes at most 2 MB in one save, so nothing was saved\. Send only the episodes that changed\.$/.test(big.body?.error || "")
      && afterBig.status === 200 && afterBig.reused === true && bigStreamed.status === 413 && afterStreamed.status === 200 && afterStreamed.reused === true
      && read3().version === a21.version && ep3(read3(), "ep-A").text === "Old studio words.",
      "a PUT over 2 MB (with a Content-Length, and streamed without one) gets a 413 with a sentence, nothing is saved, and the connection is kept (the next GET reuses it)", JSON.stringify({ big: [big.status, big.body, big.error], afterBig: [afterBig.status, afterBig.reused], streamed: [bigStreamed.status, bigStreamed.error], afterStreamed: [afterStreamed.status, afterStreamed.reused] }));

    // remove: the studio removed an episode; the last one can't go.
    p = await link3("PUT", { base_version: a21.version, remove: ["ep-C"] });
    const a22 = read3();
    check(p.status === 200 && isDeepStrictEqual(a22.episodes.map((e) => e.id), ["ep-A", "ep-B"]) && a22.history[0].episodes.length === 3,
      "a PUT with remove takes those episodes out (the history entry keeps the whole series as it was)", JSON.stringify(p.body));

    // Restore parts: episode:<id> puts one episode back (at the end, here), episodes puts back the whole list, and the
    // default parts change only the current episode. A flat history entry reads through the migration.
    const hv = a21.version; // the history entry holding ep-C
    const dryOne = (await call3("restore_series", { source: `history:${hv}`, expected_version: a22.version, parts: ["episode:ep-C"], dry_run: true }))?.structuredContent;
    const one = (await call3("restore_series", { source: `history:${hv}`, expected_version: a22.version, parts: ["episode:ep-C"], confirm: "RESTORE" }))?.structuredContent;
    const a23 = read3();
    const dryAll = (await call3("restore_series", { source: "history:6", expected_version: a23.version, parts: ["episodes"], dry_run: true }))?.structuredContent;
    const dryDefault = (await call3("restore_series", { source: "history:6", expected_version: a23.version, dry_run: true }))?.structuredContent;
    const both = await call3("restore_series", { source: "history:6", expected_version: a23.version, parts: ["episodes", "text"], dry_run: true });
    check(dryOne?.dry_run && isDeepStrictEqual(dryOne.changes, ["episode:ep-C"]) && dryOne.after.episodes === 3 && dryOne.before.episodes === 2
      && one?.restored && isDeepStrictEqual(a23.episodes.map((e) => e.id), ["ep-A", "ep-B", "ep-C"]) && ep3(a23, "ep-C").text === "Gamma, the writer's turn." && isDeepStrictEqual(ep3(a23, "ep-A"), ep3(a22, "ep-A")) && isDeepStrictEqual(ep3(a23, "ep-B"), ep3(a22, "ep-B"))
      && dryAll?.after.episodes === 1 && dryAll.before.episodes === 3 && dryAll.lines.some((l) => /Episodes: 3 now, 1 after/.test(l))
      && dryDefault?.lines.some((l) => /Every other episode stays as it is/.test(l)) && dryDefault.after.episodes === 3
      && both?.isError && /episodes already restores every episode/.test(both.content[0].text),
    "restore_series parts: episode:<id> puts one episode back and leaves the others; episodes would put back the whole list (a flat history entry read as one episode); the default parts leave the other episodes; episodes with text is refused", JSON.stringify({ dryOne: dryOne?.changes, dryAll: dryAll?.after, dryDefault: dryDefault?.lines }));

    // A schema-2 studio backup is a file: source: its episodes (ids, titles, text, plans) are read.
    const doc2 = { schema: 2, currentEpisodeId: "ep-A", migratedAt: "2026-12-01T00:00:00.000Z", episodes: [
      { id: "ep-A", title: "Pilot (backup)", text: "From the backup, episode one.", status: { status: "draft", publishedAt: null }, plan: null, beat: "", arc: 0, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" },
      { id: "ep-Z", title: "Zed", text: "A backup-only episode.", status: { status: "draft", publishedAt: null }, plan: planB, beat: "", arc: 0, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" },
    ] };
    const bk = buildBackup({ [KEYS.series]: serialize(KEYS.series, doc2).raw, [KEYS.notes]: "A note." }, { exportedAt: "2026-12-02T00:00:00.000Z" });
    const bkPath = join(data3, "storyline-backup-schema2.json");
    writeFileSync(bkPath, bk.text);
    const curNow = read3();
    const bkAll = (await call3("restore_series", { source: `file:${bkPath}`, expected_version: curNow.version, parts: ["episodes"], dry_run: true }))?.structuredContent;
    const bkOne = (await call3("restore_series", { source: `file:${bkPath}`, expected_version: curNow.version, parts: ["episode:ep-A"], confirm: "RESTORE" }))?.structuredContent;
    const a24 = read3();
    const pts = (await call3("list_restore_points"))?.structuredContent?.points || [];
    const pm = pts.find((x) => x.kind === "pre-migration");
    const h6 = pts.find((x) => x.id === "history:6");
    check(bkAll?.after.episodes === 2 && bkAll.after.totalWords === 8 && bkAll.ignored?.includes("storyline-notes")
      && bkOne?.restored && ep3(a24, "ep-A").text === "From the backup, episode one." && ep3(a24, "ep-A").title === "Pilot (backup)" && isDeepStrictEqual(ep3(a24, "ep-B"), ep3(curNow, "ep-B"))
      && pts[0].episodes === 3 && pts[0].words === wordsOf(a24) && pm?.usable === true && pm.episodes === 1 && pm.id.startsWith("file:") && h6?.episodes === 1 && h6.words === 1,
    "a schema-2 studio backup works as a file: source (its episodes by id); list_restore_points gives each point's episode count and words, lists the pre-migration copy (usable through file:) and reads a flat history entry as one episode", JSON.stringify({ bkAll: bkAll?.after, ignored: bkAll?.ignored, pm, h6 }));

    // The pure rules of the episode list (mcp/series-file.mjs) the tools and the link rest on.
    const s3 = normalizeSeries({ episodes: [{ id: "a", text: "one" }, { id: "a", text: "two" }, "junk", { text: "no id" }], currentEpisodeId: "zz", draftRequest: { id: "d" } });
    const pk = [pickEpisode(s3, undefined), pickEpisode(s3, undefined, { write: true }), pickEpisode(s3, 2), pickEpisode(s3, "a-2"), pickEpisode(s3, 0), pickEpisode(s3, 1.5), pickEpisode(s3, true)];
    check(isDeepStrictEqual(s3.episodes.map((e) => e.id), ["a", "a-2", "ep-n3"]) && s3.currentEpisodeId === "a" && s3.draftRequest.episodeId === "a" && s3.episodes[0].title === "Untitled Episode"
      && pk[0].ok && pk[0].ep.id === "a" && !pk[1].ok && pk[2].ep.id === "a-2" && pk[3].n === 2 && !pk[4].ok && !pk[5].ok && !pk[6].ok
      && normalizeSeries({ episodes: [] }).episodes[0].id === "ep-1",
    "normalizeSeries keeps every episode with a unique id (repeats get -2), drops non-objects, makes a lost current episode the first and gives a draft request its episode; pickEpisode reads the current one, refuses a write with none named, and takes an id or a number from 1 only", JSON.stringify({ ids: s3.episodes.map((e) => e.id), pk: pk.map((x) => x.ok) }));
  }

  // ---- Words an older connector left beside the episodes (mcp/series-file.mjs recoverStray). A connector process still
  // running the phase-1 code, writing into a file that holds episodes, saves title and text at the top. A fourth
  // connector, in its own folder, reads such files ----
  {
    const data4 = mkdtempSync(join(tmpdir(), "storyline-stray-"));
    const port4 = await freePort();
    const file4 = join(data4, "series.json");
    const raw4 = () => readFileSync(file4, "utf8");
    const preRec = () => readdirSync(data4).filter((n) => PRE_RECOVERY_NAME.test(n));
    const c4 = spawn(process.execPath, [join(here, "storyline-mcp.mjs")], { env: { ...process.env, STORYLINE_DATA: data4, STORYLINE_PORT: String(port4) }, stdio: ["pipe", "pipe", "pipe"] });
    strayChild = { child: c4, data: data4 };
    let err4 = "";
    c4.stderr.on("data", (d) => { err4 += d; });
    c4.stdin.on("error", () => {});
    const wait4 = new Map();
    let buf4 = "";
    c4.stdout.on("data", (d) => {
      buf4 += d;
      let i;
      while ((i = buf4.indexOf("\n")) >= 0) { const line = buf4.slice(0, i); buf4 = buf4.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line); const a = wait4.get(m.id); if (a) { wait4.delete(m.id); a(m); } }
    });
    c4.on("exit", () => { for (const [id, a] of wait4) { wait4.delete(id); a(null); } });
    let id4 = 1;
    const call4 = (name, args = {}) => new Promise((res, rej) => {
      const id = id4++;
      const t = setTimeout(() => rej(new Error(`timeout on ${name}`)), 5000);
      wait4.set(id, (m) => { clearTimeout(t); res(m && m.result); });
      c4.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n");
    });
    const link4 = (method, body) => new Promise((res, rej) => {
      const req = request({ host: "127.0.0.1", port: port4, method, path: "/series", headers: { host: `127.0.0.1:${port4}`, ...H, "content-type": "application/json" } }, (r) => {
        let t = ""; r.on("data", (c) => { t += c; }); r.on("end", () => { let b = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } res({ status: r.statusCode, body: b }); });
      });
      req.on("error", rej);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
    for (let i = 0; i < 50 && !err4.includes("Editor link on"); i++) await new Promise((r) => setTimeout(r, 100));
    const epA = { id: "ep-A", title: "Pilot", text: "Episode words.", plan: null, aiReview: null, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" };
    const fileWith = (extra) => JSON.stringify({ version: 4, updated: "2026-12-07T10:00:00.000Z", by: "assistant", board: { name: "The Lighthouse Letters", answers: {} }, bible: [], episodes: [epA], currentEpisodeId: "ep-A", draftRequest: null, history: [], ...extra }, null, 2);

    // Nothing stray: a clean file, and one carrying only what the older connector saves on every write (the default
    // title, blank text, a null plan and review) or the current episode's own title, are read without a write; the pure
    // rule agrees.
    const unchanged = [];
    for (const text of [fileWith({}), fileWith({ title: "Untitled Episode", text: "  \n", plan: null, aiReview: null }), fileWith({ title: "Pilot", text: "" })]) {
      writeFileSync(file4, text);
      const g = await link4("GET");
      const gs = (await call4("get_series"))?.structuredContent;
      unchanged.push(g.status === 200 && g.body.version === 4 && g.body.episodes.length === 1 && gs?.episodes?.length === 1 && raw4() === text && preRec().length === 0);
    }
    const clean = normalizeSeries({ episodes: [epA], currentEpisodeId: "ep-A" });
    const noise = recoverStray({ ...clean, title: "Untitled Episode", text: "", plan: null, aiReview: null });
    check(unchanged.every(Boolean) && recoverStray(clean).series === clean && recoverStray(clean).recovered === false && noise.recovered === false && !("title" in noise.series) && !("text" in noise.series),
      "a file with episodes and nothing stray at the top (none of the old keys; only the default title, blank text and null plan and review an older connector saves on any write; or the current episode's own title) is read without a write or a pre-recovery copy", JSON.stringify({ unchanged, files: readdirSync(data4) }));

    // Stray text is recovered once: a byte-for-byte pre-recovery copy first, then a new last episode holding the words,
    // the stray keys gone, the version raised and the recovery in history. A second read changes nothing.
    const strayFile = fileWith({ title: "Untitled Episode", text: "OLD CONNECTOR WORDS from a window left open.", plan: null, aiReview: null });
    writeFileSync(file4, strayFile);
    const g1 = await link4("GET");
    const f1 = JSON.parse(raw4());
    const rec = f1.episodes?.[1];
    const pre1 = preRec();
    const gs1 = (await call4("get_series", { episode: 2 }))?.structuredContent;
    const bytes1 = raw4();
    await link4("GET");
    await call4("list_episodes");
    const pts4 = (await call4("list_restore_points"))?.structuredContent?.points || [];
    check(g1.status === 200 && g1.body.version === 5 && g1.body.episodes.length === 2 && f1.version === 5 && f1.episodes.length === 2 && isDeepStrictEqual(f1.episodes[0], epA)
      && rec?.text === "OLD CONNECTOR WORDS from a window left open." && rec.title === RECOVERED_TITLE && rec.id.startsWith("ep-recovered-") && rec.createdAt === "2026-12-07T10:00:00.000Z" && f1.currentEpisodeId === "ep-A"
      && ["title", "text", "plan", "aiReview"].every((k) => !(k in f1)) && f1.history[0].version === 4 && f1.history[0].recoveredEpisode === rec.id && /recovered/.test(f1.history[0].note) && f1.history[0].episodes.length === 1
      && pre1.length === 1 && f1.history[0].preRecovery === pre1[0] && readFileSync(join(data4, pre1[0]), "utf8") === strayFile && !pre1[0].includes(":")
      && gs1?.episode?.text === rec.text && raw4() === bytes1 && preRec().length === 1 && pts4.some((x) => x.kind === "pre-recovery" && x.usable === true && x.id === `file:${join(data4, pre1[0])}`),
    "stray text an older connector left at the top is recovered once: series.pre-recovery-<time>.json a byte-for-byte copy first, then a new last episode titled \"Recovered from older connector\" with the words, the stray keys removed, the version raised and history recording the recovery; a second read changes nothing and list_restore_points lists the copy", JSON.stringify({ g1: g1.body?.version, keys: Object.keys(f1), rec, pre1, h: f1.history?.[0] }));

    // A stray title (besides the default and the current episode's) names the recovered episode; the id is the same on
    // every read of the same words, and never one the series already has.
    const titled = recoverStray({ ...clean, title: "  The Old Window ", text: "" });
    const again = recoverStray({ ...clean, title: "  The Old Window ", text: "" });
    const taken = recoverStray({ ...clean, episodes: [...clean.episodes, { ...epA, id: titled.episode.id }], title: "  The Old Window ", text: "" });
    const planOnly = recoverStray({ ...clean, plan: { idea: { title: "P" } } });
    check(titled.recovered && titled.episode.title === "The Old Window" && titled.episode.text === "" && again.episode.id === titled.episode.id && taken.episode.id === `${titled.episode.id}-2`
      && planOnly.recovered && planOnly.episode.title === RECOVERED_TITLE && planOnly.episode.plan.idea.title === "P",
    "recoverStray: a stray title names the recovered episode, the id is stable for the same words and never repeats an episode's, and a stray plan alone is recovered too", JSON.stringify({ titled: titled.episode, planOnly: planOnly.episode }));

    // The copy can't be written (file creation denied in the folder): the file stays byte for byte, the words show in
    // memory with the same id on every read, and a tool write or a link PUT is refused with the reason. Once the folder
    // is writable again, the next read recovers them.
    const strayFile2 = fileWith({ title: "Untitled Episode", text: "Second window, more old words.", plan: null, aiReview: null });
    writeFileSync(file4, strayFile2);
    const filesBefore = readdirSync(data4).sort().join("|");
    // Windows: a deny entry for this account on the folder alone (the System32 tools by path, so a Unix whoami on PATH
    // is not used); elsewhere a read-only folder.
    const sys32 = (exe) => join(process.env.SystemRoot || "C:\\Windows", "System32", exe);
    let sid = null;
    const deny = () => {
      if (process.platform === "win32") {
        sid = execFileSync(sys32("whoami.exe"), ["/user", "/fo", "csv", "/nh"], { encoding: "utf8" }).trim().split(",").pop().replace(/"/g, "");
        execFileSync(sys32("icacls.exe"), [data4, "/deny", `*${sid}:(WD,AD)`], { stdio: "ignore" });
      } else chmodSync(data4, 0o555);
    };
    const allow = () => { if (process.platform === "win32") { if (sid) execFileSync(sys32("icacls.exe"), [data4, "/remove:d", `*${sid}`], { stdio: "ignore" }); } else chmodSync(data4, 0o755); };
    let denied = false;
    const blocked = {};
    try {
      deny();
      try { writeFileSync(join(data4, "probe.json"), ""); rmSync(join(data4, "probe.json")); } catch { denied = true; }
      if (denied) {
        const ga = await link4("GET");
        const gb = await link4("GET");
        const w = await call4("write_episode", { text: "New words.", mode: "append", episode: 1 });
        const put = await link4("PUT", { base_version: 4, episodes: [{ id: "ep-A", text: "Writer words." }] });
        blocked.shown = ga.status === 200 && ga.body.version === 4 && ga.body.episodes.length === 2 && ga.body.episodes[1].text === "Second window, more old words." && gb.body.episodes[1].id === ga.body.episodes[1].id && gb.body.hash === ga.body.hash;
        blocked.toolRefused = w?.isError === true && /Nothing was saved/.test(w.content[0].text) && /pre-recovery/.test(w.content[0].text) && /writable/.test(w.content[0].text);
        blocked.putRefused = put.status === 500 && /Nothing was saved/.test(put.body?.error || "");
        blocked.fileSame = raw4() === strayFile2 && readdirSync(data4).sort().join("|") === filesBefore;
      }
    } finally { allow(); }
    if (denied) {
      await link4("GET");
      const f2 = JSON.parse(raw4());
      blocked.recoveredLater = f2.episodes.length === 2 && f2.episodes[1].text === "Second window, more old words." && !("text" in f2) && preRec().length === 2;
      check(Object.values(blocked).every(Boolean) && Object.keys(blocked).length === 5,
        "when the pre-recovery copy can't be written (file creation denied), the file stays byte for byte and no file is added, the words show in memory with a stable id, write_episode and a link PUT are refused saying nothing was saved and why; once the folder is writable the next read recovers them", JSON.stringify(blocked));
    } else console.log("SKIP  the pre-recovery copy failure (this account can create files in a read-only folder, so the failure can't be staged)");

    // The pre-migration copy can't be written (file creation denied): the flat file stays byte for byte, and every read
    // shows the same migrated episode (its id a fingerprint of the file, its times the file's updated), with the same
    // content hash, so the link does not see a new episode each second. Once the folder is writable, the migration that
    // lands keeps that id.
    if (denied) {
      const flat4 = JSON.stringify({ version: 3, updated: "2026-12-06T09:00:00.000Z", by: "writer", board: { name: "The Lighthouse Letters", answers: {} }, bible: [], title: "Flat Pilot", text: "Flat words from before episodes.", plan: null, aiReview: null, draftRequest: null, history: [] }, null, 2);
      writeFileSync(file4, flat4);
      const filesB = readdirSync(data4).sort().join("|");
      const mig = {};
      try {
        deny();
        const ga = await link4("GET");
        const gb = await link4("GET");
        const gs = (await call4("get_series"))?.structuredContent;
        const id = ga.body?.episodes?.[0]?.id;
        mig.id = id;
        mig.same = ga.status === 200 && ga.body.episodes.length === 1 && ga.body.episodes[0].text === "Flat words from before episodes." && /^ep-migrated-[0-9a-f]{8}$/.test(id || "")
          && gb.body.episodes[0].id === id && gb.body.hash === ga.body.hash && gs?.currentEpisodeId === id;
        mig.fileSame = raw4() === flat4 && readdirSync(data4).sort().join("|") === filesB;
      } finally { allow(); }
      await link4("GET");
      const f3 = JSON.parse(raw4());
      mig.landed = Array.isArray(f3.episodes) && f3.episodes.length === 1 && f3.episodes[0].id === mig.id && f3.episodes[0].text === "Flat words from before episodes." && readdirSync(data4).filter((n) => PRE_MIGRATION_NAME.test(n)).length === 1;
      check(mig.same && mig.fileSame && mig.landed,
        "when the pre-migration copy can't be written (file creation denied), the flat file stays byte for byte and every read shows the same migrated episode (id from the file's bytes, same content hash); once the folder is writable the migration lands with that id", JSON.stringify(mig));
    } else console.log("SKIP  the pre-migration copy failure (this account can create files in a read-only folder, so the failure can't be staged)");
  }

  // ---- The episode ledger (PR 14 review). A fifth connector, in its own folder. The ledger rides the version and the
  // content hash, a stale PUT cannot touch it, the co-writer's tools and a restore leave it as it is ----
  {
    const data5 = mkdtempSync(join(tmpdir(), "storyline-ledger-"));
    const port5 = await freePort();
    const file5 = join(data5, "series.json");
    const read5 = () => JSON.parse(readFileSync(file5, "utf8"));
    const c5 = spawn(process.execPath, [join(here, "storyline-mcp.mjs")], { env: { ...process.env, STORYLINE_DATA: data5, STORYLINE_PORT: String(port5) }, stdio: ["pipe", "pipe", "pipe"] });
    ledgerChild = { child: c5, data: data5 };
    c5.stdin.on("error", () => {});
    const wait5 = new Map();
    let buf5 = "";
    c5.stdout.on("data", (d) => {
      buf5 += d;
      let i;
      while ((i = buf5.indexOf("\n")) >= 0) { const line = buf5.slice(0, i); buf5 = buf5.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line); const a = wait5.get(m.id); if (a) { wait5.delete(m.id); a(m); } }
    });
    c5.on("exit", () => { for (const [id, a] of wait5) { wait5.delete(id); a(null); } });
    let id5 = 1;
    const call5 = (name, args = {}) => new Promise((res, rej) => {
      const id = id5++;
      const t = setTimeout(() => rej(new Error(`timeout on ${name}`)), 5000);
      wait5.set(id, (m) => { clearTimeout(t); res(m && m.result); });
      c5.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n");
    });
    const link5 = (method, body) => new Promise((res, rej) => {
      const req = request({ host: "127.0.0.1", port: port5, method, path: "/series", headers: { host: `127.0.0.1:${port5}`, ...H, "content-type": "application/json" } }, (r) => {
        let t = ""; r.on("data", (c) => { t += c; }); r.on("end", () => { let b = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } res({ status: r.statusCode, body: b }); });
      });
      req.on("error", rej);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
    for (let i = 0; i < 50 && (await link5("GET").catch(() => ({ status: 0 }))).status !== 200; i++) await new Promise((r) => setTimeout(r, 100));

    const L = {
      states: [{ name: "Sera Voss", asOf: "ep-1", text: "Kinetic Pulse fired. Ten minutes to recharge." }, { name: "Sera Voss", asOf: "ep-2", text: "Ready again." }],
      threads: [{ id: "lamp", what: "The lamp on pier six is dark.", opened: "ep-1", due: "ep-2", closed: null }],
    };
    const seeded = await link5("PUT", { base_version: 0, episodes: [{ id: "ep-1", title: "One", text: "Mara walks the pier." }, { id: "ep-2", title: "Two", text: "Mara finds the lamp." }], currentEpisodeId: "ep-1" });
    const before = await link5("GET");
    const putL = await link5("PUT", { base_version: before.body.version, ledger: L });
    const after = await link5("GET");
    check(seeded.status === 200 && putL.status === 200 && after.body.version === before.body.version + 1 && after.body.hash !== before.body.hash && isDeepStrictEqual(after.body.ledger, L),
      "ledger: a PUT with a ledger raises the version and changes the content hash, and GET serves it back", JSON.stringify({ seeded: seeded.status, put: putL, v: [before.body.version, after.body.version], hash: [before.body.hash, after.body.hash] }));

    const staleEmpty = await link5("PUT", { base_version: before.body.version, ledger: { states: [], threads: [] } });
    const staleText = await link5("PUT", { base_version: before.body.version, episodes: [{ id: "ep-1", text: "Old words." }] });
    const afterStale = await link5("GET");
    check(staleEmpty.status === 409 && staleText.status === 409 && isDeepStrictEqual(staleEmpty.body.ledger, L) && afterStale.body.version === after.body.version && isDeepStrictEqual(afterStale.body.ledger, L) && afterStale.body.hash === after.body.hash,
      "ledger: a stale PUT (old base_version), with an empty ledger or without one, is refused (409, carrying the stored ledger) and the ledger is unchanged", JSON.stringify({ a: staleEmpty.status, b: staleText.status, v: afterStale.body.version }));

    const ghost = await link5("PUT", { base_version: after.body.version, ledger: { states: [{ name: "X", asOf: "ghost", text: "y" }], threads: [] } });
    check(ghost.status === 400 && /ledger was not saved/.test(ghost.body?.error || "") && isDeepStrictEqual((await link5("GET")).body.ledger, L),
      "ledger: a ledger naming an episode the series does not have is refused whole (400) and the stored one is unchanged", JSON.stringify(ghost));

    const w = await call5("write_episode", { text: "More pier.", mode: "append", episode: "ep-1" });
    const v1 = read5().version;
    const sp = await call5("set_plan", { plan: { idea: { title: "The lamp" }, scenes: [{ place: "Pier six", beats: ["She lights it."] }] }, episode: "ep-2", expected_version: v1 });
    const afterTools = read5();
    const pk = (await call5("get_series", { episode: "ep-2" }))?.structuredContent?.packet;
    check(!w?.isError && !sp?.isError && isDeepStrictEqual(afterTools.ledger, L) && isDeepStrictEqual(afterTools.history[0].ledger, L)
      && pk && pk.state.length === 1 && pk.state[0].text === "Ready again." && pk.threads[0].id === "lamp" && pk.threads[0].dueNow === true,
      "ledger: write_episode and set_plan keep it, history entries carry it, and get_series' packet for episode 2 reads it as of episode 2", JSON.stringify({ w: w?.isError, sp: sp?.isError, ledger: afterTools.ledger, pk }));

    // Restore the episodes from the first save (one episode): a dry run writes nothing, a real one keeps the ledger as it
    // is (it is not a restore part), even though it now names an episode the series no longer has.
    const vNow = read5().version;
    const dry = await call5("restore_series", { source: "history:1", parts: ["episodes"], expected_version: vNow, dry_run: true });
    const afterDry = read5();
    const real = await call5("restore_series", { source: "history:1", parts: ["episodes"], expected_version: vNow, confirm: "RESTORE" });
    const afterReal = read5();
    check(!dry?.isError && afterDry.version === vNow && isDeepStrictEqual(afterDry.ledger, L)
      && !real?.isError && real.structuredContent.restored === true && afterReal.version === vNow + 1 && isDeepStrictEqual(afterReal.ledger, L),
      "ledger: restore_series of episodes leaves it alone, on a dry run and on a real restore", JSON.stringify({ dry: dry?.content?.[0]?.text?.slice(0, 300), real: real?.content?.[0]?.text?.slice(0, 300), eps: afterReal.episodes.map((e) => e.id) }));

    // Row caps (docs/decisions/0003-ledger-row-cap.md): 6 state rows on one episode are kept, a 7th refuses the whole
    // PUT and the stored ledger stays as it was; the series stop refuses a 401st state row the same way.
    const rows = (n, asOf, tag = "s") => Array.from({ length: n }, (_, i) => ({ name: `${tag}${i + 1}`, asOf, text: `State ${i + 1}.` }));
    const six = { states: rows(6, "ep-1"), threads: [] };
    const g0 = (await link5("GET")).body;
    const put6 = await link5("PUT", { base_version: g0.version, ledger: six });
    const g6 = (await link5("GET")).body;
    check(put6.status === 200 && g6.version === g0.version + 1 && isDeepStrictEqual(g6.ledger, six),
      "ledger caps: a PUT with exactly 6 state rows on one episode is accepted and raises the version", JSON.stringify({ put6, v: [g0.version, g6.version] }));
    const put7 = await link5("PUT", { base_version: g6.version, ledger: { states: rows(7, "ep-1"), threads: [] } });
    const g7 = (await link5("GET")).body;
    check(put7.status === 400 && put7.body?.error === "The ledger was not saved. Episode ep-1 has more than 6 state rows." && g7.version === g6.version && g7.hash === g6.hash && isDeepStrictEqual(g7.ledger, six),
      "ledger caps: a PUT with 7 state rows on one episode is refused (400, named) and the stored ledger is unchanged", JSON.stringify({ put7, v: g7.version }));
    const threads = (n, opened, tag = "t") => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i + 1}`, what: `Thread ${i + 1}.`, opened, due: null, closed: null }));
    const put4t = await link5("PUT", { base_version: g7.version, ledger: { states: rows(6, "ep-1"), threads: threads(4, "ep-1") } });
    const g4t = (await link5("GET")).body;
    check(put4t.status === 400 && put4t.body?.error === "The ledger was not saved. Episode ep-1 opens more than 3 threads." && g4t.version === g7.version && g4t.hash === g7.hash && isDeepStrictEqual(g4t.ledger, six),
      "ledger caps: a PUT with 4 threads opened in one episode is refused (400, named) and the stored ledger is unchanged", JSON.stringify({ put4t, v: g4t.version }));
    const both = await link5("PUT", { base_version: g7.version, ledger: { states: rows(7, "ep-1"), threads: threads(4, "ep-1") } });
    check(both.status === 400 && both.body?.error === "The ledger was not saved. Episode ep-1 has more than 6 state rows. Episode ep-1 opens more than 3 threads.",
      "ledger caps: two problems read as two sentences", JSON.stringify(both));
    const manyEps = Array.from({ length: 80 }, (_, i) => ({ id: `e${i + 1}`, title: `E${i + 1}`, text: "Words." }));
    const put401 = await link5("PUT", { base_version: g7.version, episodes: manyEps, ledger: { states: [...manyEps.flatMap((e) => rows(5, e.id, e.id)), ...rows(1, "e80", "x")], threads: [] } });
    const g401 = (await link5("GET")).body;
    check(put401.status === 400 && put401.body?.error === "The ledger was not saved. More than 400 state rows." && g401.version === g7.version && g401.episodes.length === g7.episodes.length && isDeepStrictEqual(g401.ledger, six),
      "ledger caps: a 401st state row across the series refuses the whole PUT (400, named), its episodes with it, and nothing changes", JSON.stringify({ put401, v: g401.version, eps: g401.episodes.length }));
    const put201 = await link5("PUT", { base_version: g7.version, episodes: manyEps, ledger: { states: [], threads: [...manyEps.flatMap((e) => threads(3, e.id, e.id)).slice(0, 200), ...threads(1, "e80", "x")] } });
    const g201 = (await link5("GET")).body;
    check(put201.status === 400 && put201.body?.error === "The ledger was not saved. More than 200 threads." && g201.version === g7.version && g201.episodes.length === g7.episodes.length && isDeepStrictEqual(g201.ledger, six),
      "ledger caps: a 201st thread across the series refuses the whole PUT (400, named), its episodes with it, and nothing changes", JSON.stringify({ put201, v: g201.version, eps: g201.episodes.length }));

    // The part ledger (docs/decisions/0005-ledger-restore-part.md). Store the ledger L (version vL), remove ep-2 (vG: one
    // episode, L still naming ep-2), add ep-2 back, then clear the ledger (PUT null, vC). history:vL holds L with both
    // episodes, history:vG holds L with ep-1 only, history:1 holds no ledger at all.
    const pre5 = () => readdirSync(data5).filter((n) => PRE_RESTORE_NAME.test(n)).sort();
    const gA = (await link5("GET")).body;
    const putL2 = await link5("PUT", { base_version: gA.version, ledger: L });
    const vL = putL2.body?.version;
    const vG = (await link5("PUT", { base_version: vL, remove: ["ep-2"] })).body?.version;
    const putBack = await link5("PUT", { base_version: vG, episodes: [{ id: "ep-2", title: "Two", text: "Mara finds the lamp." }] });
    const cleared = await link5("PUT", { base_version: putBack.body?.version, ledger: null });
    const vC = cleared.body?.version;
    const fileC = readFileSync(file5, "utf8");
    const preBefore = pre5(); // the episodes restore above kept one
    const lDry = (await call5("restore_series", { source: `history:${vL}`, parts: ["ledger"], expected_version: vC, dry_run: true }))?.structuredContent;
    const lDef = (await call5("restore_series", { source: `history:${vL}`, expected_version: vC, dry_run: true }))?.structuredContent;
    // A source saved before the ledger field existed: a series file with no ledger key at all (history:1 has the key, null).
    const preFieldPath = join(data5, "pre-field-series.json");
    const { ledger: _dropped, history: _h, ...preFieldSeries } = JSON.parse(fileC);
    writeFileSync(preFieldPath, JSON.stringify(preFieldSeries));
    const nDry = await call5("restore_series", { source: `file:${preFieldPath}`, parts: ["ledger"], expected_version: vC, dry_run: true });
    const nReal = await call5("restore_series", { source: `file:${preFieldPath}`, parts: ["ledger"], expected_version: vC, confirm: "RESTORE" });
    check(putL2.status === 200 && putBack.status === 200 && cleared.status === 200 && read5().ledger === null && lDry?.ledger?.refused === null && lDry.restored === false && isDeepStrictEqual(lDry.changes, ["ledger"])
      && lDry.lines.includes("Ledger: no ledger now, 2 state rows and 1 thread after.") && lDry.lines.includes("Not touched: text, title, board, bible, plan, episodes.")
      && lDef?.noop === true && lDef.lines.includes("The source also has a ledger (2 state rows and 1 thread); it is restored only when the part ledger is named.")
      && !nDry?.isError && nDry.structuredContent.noop === true && nDry.structuredContent.ledger.refused === null && !("available" in nDry.structuredContent.ledger) && nDry.structuredContent.lines.includes("Ledger: no ledger now, none after.") && nDry.structuredContent.lines.includes("Nothing would change: the source's ledger already matches what is saved now.")
      && !nReal?.isError && nReal.structuredContent.restored === false && nReal.structuredContent.noop === true
      && readFileSync(file5, "utf8") === fileC && pre5().length === preBefore.length,
    "ledger restore: a dry run lists the ledger from a point that has one (and the default dry run says the source has one); a file with no ledger key (a series that never had one) gives an empty part, so naming ledger from it changes nothing when the series has none, and is never refused; nothing is written", JSON.stringify({ lDry: lDry?.lines, nDry: nDry?.structuredContent?.lines, nReal: nReal?.structuredContent?.note }));

    const lReal = (await call5("restore_series", { source: `history:${vL}`, parts: ["ledger"], expected_version: vC, confirm: "RESTORE" }))?.structuredContent;
    const afterL = read5();
    const gL = (await link5("GET")).body;
    const preL = pre5().filter((n) => !preBefore.includes(n));
    check(lReal?.restored === true && afterL.version === vC + 1 && isDeepStrictEqual(afterL.ledger, L) && isDeepStrictEqual(gL.ledger, L) && gL.hash !== cleared.body.hash
      && afterL.episodes.length === 2 && preL.length === 1 && JSON.parse(readFileSync(join(data5, preL[0]), "utf8")).ledger === null && afterL.history[0].note === `restored from history:${vL}`
      && lReal.undo === `The writer can undo this with restore_series source=pre-restore:${preL[0].match(PRE_RESTORE_NAME)[1]} parts=["ledger"].`,
    "ledger restore: a real restore of ledger alone replaces it and raises the version; GET serves it; the pre-restore copy holds the ledger it replaced (null here) and the undo names that copy and the part ledger", JSON.stringify({ v: [vC, afterL.version], ledger: afterL.ledger, undo: lReal?.undo }));

    // The undo of that restore: the pre-restore copy has ledger null, an empty ledger part, so naming ledger in the undo
    // is not refused and brings back "none". Then L goes back for the checks below.
    const undoStamp = preL[0].match(PRE_RESTORE_NAME)[1];
    const kDry = (await call5("restore_series", { source: `file:${preFieldPath}`, parts: ["ledger"], expected_version: afterL.version, dry_run: true }))?.structuredContent; // the keyless file, with the ledger stored
    const uDry = (await call5("restore_series", { source: `pre-restore:${undoStamp}`, parts: ["ledger"], expected_version: afterL.version, dry_run: true }))?.structuredContent;
    const uReal = await call5("restore_series", { source: `pre-restore:${undoStamp}`, parts: ["ledger"], expected_version: afterL.version, confirm: "RESTORE" });
    const afterU = read5();
    const gU = (await link5("GET")).body;
    check(kDry?.ledger?.refused === null && isDeepStrictEqual(kDry.changes, ["ledger"]) && kDry.lines.includes("Ledger: 2 state rows and 1 thread now, none after.") && !kDry.lines.some((l) => /saved without one|no ledger, so/.test(l)) && kDry.restored === false
      && uDry?.ledger?.refused === null && uDry.lines.includes("Ledger: 2 state rows and 1 thread now, none after.")
      && !uReal?.isError && uReal.structuredContent.restored === true && afterU.version === afterL.version + 1 && afterU.ledger === null && gU.ledger === null && afterU.episodes.length === 2,
    "ledger restore: undoing a ledger restore on a series that had no ledger before works (the dry run reads \"Ledger: 2 state rows and 1 thread now, none after.\") and brings back none", JSON.stringify({ uDry: uDry?.lines, ledger: afterU.ledger, v: afterU.version }));
    const vBack = (await call5("restore_series", { source: `history:${vL}`, parts: ["ledger"], expected_version: afterU.version, confirm: "RESTORE" }))?.structuredContent?.version;

    // episodes + ledger from history:vG: one episode (ep-1), with the ledger L, which names ep-2.
    const vE = vBack;
    const eReal = (await call5("restore_series", { source: `history:${vG}`, parts: ["episodes", "ledger"], expected_version: vE, confirm: "RESTORE" }))?.structuredContent;
    const gE = (await link5("GET")).body;
    const named = (l) => JSON.stringify(l).includes("ep-2");
    check(eReal?.restored === true && isDeepStrictEqual(eReal.changes, ["episodes", "ledger"]) && eReal.lines.includes("1 state row and 1 thread name episodes that will not exist and are left out.")
      && gE.version === vE + 1 && isDeepStrictEqual(gE.episodes.map((e) => e.id), ["ep-1"]) && isDeepStrictEqual(gE.ledger, { states: [L.states[0]], threads: [] }) && !named(gE.ledger),
    "ledger restore: episodes and ledger from a point whose episode list lacks ep-2 drop the rows naming ep-2, say how many in the summary, and GET shows no ep-2 rows", JSON.stringify({ lines: eReal?.lines, ledger: gE.ledger }));

    // A studio browser backup's storyline-ledger restores as the part ledger. Its threads hold closed "" (the STATE tab's
    // "none"), stored as null, as cleanLedger stores it.
    const bPath = join(data5, "storyline-backup-ledger.json");
    const bLedger = { states: [{ name: "Ines", asOf: "ep-1", text: "From the backup." }], threads: [{ id: "bell", what: "The bell rang once.", opened: "ep-1", due: "ep-1", closed: "" }] };
    writeFileSync(bPath, buildBackup({ [KEYS.episode]: "Backup words.", [KEYS.notes]: "A note.", [KEYS.ledger]: serialize(KEYS.ledger, bLedger).raw }).text);
    const bReal = (await call5("restore_series", { source: `file:${bPath}`, parts: ["ledger"], expected_version: gE.version, confirm: "RESTORE" }))?.structuredContent;
    const gB = (await link5("GET")).body;
    check(bReal?.restored === true && isDeepStrictEqual(gB.ledger, { ...bLedger, threads: [{ ...bLedger.threads[0], closed: null }] }) && gB.version === gE.version + 1 && isDeepStrictEqual(bReal.ignored, ["storyline-notes"]) && isDeepStrictEqual(gB.episodes.map((e) => e.id), ["ep-1"]),
      "ledger restore: a browser backup with storyline-ledger restores it (not listed as ignored; a blank closed is stored as null), and the episodes stay as they are", JSON.stringify({ bReal: bReal?.lines, ignored: bReal?.ignored, ledger: gB.ledger }));

    // A browser backup with half-typed cards (a state with no text, a thread with no what): the finished rows come back
    // and the summary counts the rest, instead of the whole part being refused.
    const hPath = join(data5, "storyline-backup-halfledger.json");
    const hLedger = { states: [{ name: "Ines", asOf: "ep-1", text: "Done." }, { name: "Half", asOf: "ep-1", text: "" }], threads: [{ id: "bell", what: "The bell rang once.", opened: "ep-1", due: null, closed: "" }, { id: "t2", what: "", opened: "ep-1", due: null, closed: "" }] };
    writeFileSync(hPath, buildBackup({ [KEYS.episode]: "Backup words.", [KEYS.ledger]: serialize(KEYS.ledger, hLedger).raw }).text);
    const hDry = (await call5("restore_series", { source: `file:${hPath}`, parts: ["ledger"], expected_version: gB.version, dry_run: true }))?.structuredContent;
    const hReal = (await call5("restore_series", { source: `file:${hPath}`, parts: ["ledger"], expected_version: gB.version, confirm: "RESTORE" }))?.structuredContent;
    const gH = (await link5("GET")).body;
    check(hDry?.ledger?.refused === null && hDry.lines.includes("1 state row and 1 thread are unfinished and are left out.") && hReal?.restored === true && hReal.lines.includes("Ledger: 1 state row and 1 thread now, 1 state row and 1 thread after.")
      && isDeepStrictEqual(gH.ledger, { states: [hLedger.states[0]], threads: [{ id: "bell", what: "The bell rang once.", opened: "ep-1", due: null, closed: null }] }) && gH.version === gB.version + 1,
      "ledger restore: a browser backup with a half-typed state and a half-typed thread restores the finished rows and says \"1 state row and 1 thread are unfinished and are left out.\"", JSON.stringify({ lines: hReal?.lines, ledger: gH.ledger }));

    // A series that never had a ledger: series.json has no ledger key (the connector adds it only when something sets one),
    // so its pre-restore copy has none either. Restore the ledger from a browser backup, then undo from the copy, naming
    // the parts the undo sentence names: the ledger goes back to none, and nothing is refused.
    const keyless = read5();
    delete keyless.ledger;
    writeFileSync(file5, JSON.stringify(keyless, null, 2));
    const gK = (await link5("GET")).body;
    const kPre = pre5();
    const kDryB = (await call5("restore_series", { source: `file:${bPath}`, parts: ["ledger"], expected_version: gK.version, dry_run: true }))?.structuredContent;
    const kRestore = (await call5("restore_series", { source: `file:${bPath}`, parts: ["ledger"], expected_version: gK.version, confirm: "RESTORE" }))?.structuredContent;
    const kNew = pre5().filter((n) => !kPre.includes(n));
    const kStamp = kNew[0]?.match(PRE_RESTORE_NAME)[1];
    const gR = (await link5("GET")).body;
    const kUndoSentence = `The writer can undo this with restore_series source=pre-restore:${kStamp} parts=["ledger"].`;
    const kUDry = (await call5("restore_series", { source: `pre-restore:${kStamp}`, parts: ["ledger"], expected_version: gR.version, dry_run: true }))?.structuredContent;
    const kUReal = await call5("restore_series", { source: `pre-restore:${kStamp}`, parts: ["ledger"], expected_version: gR.version, confirm: "RESTORE" });
    const gU2 = (await link5("GET")).body;
    check(gK.ledger === null && kDryB?.lines.includes("Ledger: no ledger now, 1 state row and 1 thread after.") && kRestore?.restored === true && kNew.length === 1 && !("ledger" in JSON.parse(readFileSync(join(data5, kNew[0]), "utf8")))
      && isDeepStrictEqual(gR.ledger?.states?.map((r) => r.name), ["Ines"]) && kRestore.undo === kUndoSentence
      && kUDry?.ledger?.refused === null && kUDry.lines.includes("Ledger: 1 state row and 1 thread now, none after.")
      && !kUReal?.isError && kUReal.structuredContent.restored === true && gU2.ledger === null && gU2.version === gR.version + 1,
    "ledger restore: on a series that never had a ledger (series.json and its pre-restore copy have no ledger key), restoring the ledger from a browser backup and then undoing from the copy with the parts the undo sentence names is not refused, reads \"... now, none after.\" and leaves GET ledger null", JSON.stringify({ kUDry: kUDry?.lines, undo: kRestore?.undo, ledger: gU2.ledger }));
  }

  // ---- The contest brief (docs/decisions/0004-contest-brief-through-the-connector.md). A sixth connector, in its own
  // folder. The browser PUTs the brief, the connector checks it with validateBrief and keeps it beside the ledger;
  // get_contest_brief serves it to the co-writer without prizes; history carries it and a restore leaves it ----
  {
    const data6 = mkdtempSync(join(tmpdir(), "storyline-contest-"));
    const port6 = await freePort();
    const file6 = join(data6, "series.json");
    const read6 = () => JSON.parse(readFileSync(file6, "utf8"));
    const c6 = spawn(process.execPath, [join(here, "storyline-mcp.mjs")], { env: { ...process.env, STORYLINE_DATA: data6, STORYLINE_PORT: String(port6) }, stdio: ["pipe", "pipe", "pipe"] });
    contestChild = { child: c6, data: data6 };
    c6.stdin.on("error", () => {});
    const wait6 = new Map();
    let buf6 = "";
    c6.stdout.on("data", (d) => {
      buf6 += d;
      let i;
      while ((i = buf6.indexOf("\n")) >= 0) { const line = buf6.slice(0, i); buf6 = buf6.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line); const a = wait6.get(m.id); if (a) { wait6.delete(m.id); a(m); } }
    });
    c6.on("exit", () => { for (const [id, a] of wait6) { wait6.delete(id); a(null); } });
    let id6 = 1;
    const call6 = (name, args = {}) => new Promise((res, rej) => {
      const id = id6++;
      const t = setTimeout(() => rej(new Error(`timeout on ${name}`)), 5000);
      wait6.set(id, (m) => { clearTimeout(t); res(m && m.result); });
      c6.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n");
    });
    const link6 = (method, body) => new Promise((res, rej) => {
      const req = request({ host: "127.0.0.1", port: port6, method, path: "/series", headers: { host: `127.0.0.1:${port6}`, ...H, "content-type": "application/json" } }, (r) => {
        let t = ""; r.on("data", (c) => { t += c; }); r.on("end", () => { let b = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } res({ status: r.statusCode, body: b }); });
      });
      req.on("error", rej);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
    for (let i = 0; i < 50 && (await link6("GET").catch(() => ({ status: 0 }))).status !== 200; i++) await new Promise((r) => setTimeout(r, 100));

    const PRIZES = ["1st $2,000", "2nd $1,200", "3rd $800"];
    const BRIEF = {
      name: "The Billionaire Next Door", genre: "Drama", contentRating: "unstated", wordTarget: 100000,
      episodeWords: { min: 1500, max: 1800, hardMin: 1000, hardMax: 5000 },
      dates: { opens: "2026-10-29", joinBy: "2026-12-29", wordsBy: "2027-01-29", results: "2027-03-02" },
      rubric: { layout: "chapter1_chapter5_hour5", items: [{ section: "chapter1", text: "A personal humiliation" }] },
      sourceUrl: "", readOn: null,
      requiredElements: ["the Secret Billionaire trope"], forbiddenElements: ["magic"], disqualifiers: [], judging: ["theme fit", "steady publishing"],
      premises: ["scholarship-student heir"], prizes: PRIZES,
    };
    const noPrize = (v) => !/\$|2,000|1,200|prize/i.test(JSON.stringify(v));

    const none = (await call6("get_contest_brief"))?.structuredContent;
    check(isDeepStrictEqual(none, { brief: null, note: "No contest brief yet. The writer fills one in at /create/contest/ in the studio." }) && (await link6("GET")).body.contest === null,
      "contest: with no brief, get_contest_brief says so and the link GET serves contest null", JSON.stringify(none));

    const seeded = await link6("PUT", { base_version: 0, episodes: [{ id: "ep-1", title: "One", text: "Mara walks the pier." }, { id: "ep-2", title: "Two", text: "Mara finds the lamp." }], currentEpisodeId: "ep-1" });
    const before = (await link6("GET")).body;
    const putB = await link6("PUT", { base_version: before.version, contest: BRIEF });
    const after = (await link6("GET")).body;
    check(seeded.status === 200 && putB.status === 200 && after.version === before.version + 1 && after.hash !== before.hash && isDeepStrictEqual(after.contest, BRIEF) && JSON.stringify(after.contest) === JSON.stringify(BRIEF),
      "contest: a PUT with a valid brief raises the version and changes the hash, and GET serves it back unaltered (prizes too: the browser is its author)", JSON.stringify({ put: putB, v: [before.version, after.version] }));

    const bad = await link6("PUT", { base_version: after.version, contest: { ...BRIEF, name: "", dates: { ...BRIEF.dates, wordsBy: "soon" } } });
    const notObj = await link6("PUT", { base_version: after.version, contest: "a brief" });
    const afterBad = (await link6("GET")).body;
    check(bad.status === 400 && bad.body?.error?.startsWith("The contest brief was not saved. The contest needs a name.") && /is not a date/.test(bad.body.error)
      && notObj.status === 400 && notObj.body?.error === "The contest brief was not saved. The brief is empty: fill in the contest's name, genre and dates."
      && afterBad.version === after.version && afterBad.hash === after.hash && isDeepStrictEqual(afterBad.contest, BRIEF),
      "contest: an invalid brief is refused whole (400, every problem named) and the stored one is unchanged", JSON.stringify({ bad, notObj }));

    const stale = await link6("PUT", { base_version: before.version, contest: null });
    check(stale.status === 409 && isDeepStrictEqual(stale.body.contest, BRIEF) && isDeepStrictEqual((await link6("GET")).body.contest, BRIEF),
      "contest: a stale PUT (old base_version) cannot clear it (409, carrying the stored brief)", JSON.stringify({ s: stale.status }));

    const r1 = (await call6("get_contest_brief"))?.structuredContent;
    check(!!r1 && !Object.prototype.hasOwnProperty.call(r1.brief, "prizes") && noPrize(r1) && r1.brief.name === BRIEF.name && isDeepStrictEqual(r1.brief.premises, BRIEF.premises),
      "contest: get_contest_brief returns the brief with no prizes key at all, and no prize text anywhere in its payload", JSON.stringify(r1 && Object.keys(r1.brief)));
    check(Array.isArray(r1.summary) && r1.summary[0] === "The Billionaire Next Door is a Drama contest." && r1.summary.includes("Required: the Secret Billionaire trope.")
      && !("publishedWords" in r1) && !("publishedEpisodes" in r1) && !("note" in r1),
      "contest: it returns the summary lines and no published counts and no note (the connector never learns publish status)", JSON.stringify(Object.keys(r1)));
    check(!("schedule" in r1), "contest: without today there is no schedule (the clock is never read)", JSON.stringify(Object.keys(r1)));
    const r2 = (await call6("get_contest_brief", { today: "2026-12-04" }))?.structuredContent;
    check(r2?.schedule?.ok === true && r2.schedule.daysLeft === 56 && r2.schedule.episodesNeeded === 61 && r2.schedule.joinToday.wordsPerDay === 1786 && r2.schedule.joinOnJoinBy.days === 31 && noPrize(r2)
      && r2.schedule.publishedWords === 0 && r2.schedule.publishedEpisodes === 0 && !("publishedWords" in r2) && !("publishedEpisodes" in r2)
      && r2.note === "Schedule from a standing start: the connector does not track published words. Progress lives in the studio's dashboard card.",
      "contest: with today it adds the schedule (the roadmap's worked example: 56 days, 61 episodes, 1,786 words a day; 31 days joining on the last day) from a standing start (0 words, 0 episodes) with the fixed note, no published counts of its own, still no prize", JSON.stringify(r2 && { keys: Object.keys(r2), d: r2.schedule?.daysLeft, e: r2.schedule?.episodesNeeded, note: r2.note }));
    const badDay = await call6("get_contest_brief", { today: "2027-02-30" });
    check(badDay?.isError === true && /today must be a real date written YYYY-MM-DD/.test(badDay.content?.[0]?.text || ""), "contest: a today that is not a real date is refused", JSON.stringify(badDay?.content));

    // ---- Publish progress over the link (the studio's aggregate; docs/plans/2026-12-29-publish-progress/plan.md) ----
    const PROGRESS = { publishedWords: 3300, publishedEpisodes: 2, startedOn: "2026-11-02" };
    const p0 = (await link6("GET")).body;
    const putP = await link6("PUT", { base_version: p0.version, publishProgress: PROGRESS });
    const p1 = (await link6("GET")).body;
    check(p0.publishProgress === null && putP.status === 200 && p1.version === p0.version + 1 && p1.hash !== p0.hash && isDeepStrictEqual(p1.publishProgress, PROGRESS)
      && isDeepStrictEqual(read6().publishProgress, PROGRESS) && p1.hash === contentHash(read6()) && putP.body.hash === p1.hash,
      "progress: GET serves publishProgress null before any; a PUT with it raises the version and changes the hash, and GET serves it back as sent", JSON.stringify({ p0: p0.publishProgress, putP, p1: p1.publishProgress }));
    const badProgress = [
      ["a list", [1, 2]], ["text", "lots"], ["a fraction", { ...PROGRESS, publishedWords: 10.5 }], ["a negative count", { ...PROGRESS, publishedEpisodes: -1 }],
      ["a count as text", { ...PROGRESS, publishedWords: "3300" }], ["a day that is not real", { ...PROGRESS, startedOn: "2026-02-30" }],
      ["a missing start", { publishedWords: 3300, publishedEpisodes: 2 }], ["an extra field", { ...PROGRESS, status: "published" }],
      ["words with no episode", { publishedWords: 5, publishedEpisodes: 0, startedOn: null }],
    ];
    const refusedP = [];
    for (const [what, value] of badProgress) {
      const r = await link6("PUT", { base_version: p1.version, publishProgress: value });
      if (!(r.status === 400 && typeof r.body?.error === "string" && r.body.error.startsWith("The publish progress was not saved. "))) refusedP.push([what, r.status, r.body]);
    }
    const withWords = await link6("PUT", { base_version: p1.version, episodes: [{ id: "ep-2", title: "Two", text: "Words that must not land alone." }], publishProgress: { ...PROGRESS, publishedWords: -5 } });
    const p2 = (await link6("GET")).body;
    check(refusedP.length === 0 && withWords.status === 400 && p2.version === p1.version && p2.hash === p1.hash && isDeepStrictEqual(p2.publishProgress, PROGRESS)
      && p2.episodes.find((e) => e.id === "ep-2")?.text === "Mara finds the lamp." && /publishedWords must be a whole number/.test(withWords.body.error),
      "progress: anything but whole counts and a real day or null (a list, text, fractions, negatives, a missing or extra field, words with no episode) is refused whole with 400 (The publish progress was not saved.), the words in the same PUT with it, and nothing changes", JSON.stringify({ refusedP, withWords }));
    const r3 = (await call6("get_contest_brief", { today: "2026-12-04" }))?.structuredContent;
    const r3n = (await call6("get_contest_brief"))?.structuredContent;
    check(r3?.schedule?.ok === true && r3.schedule.publishedWords === 3300 && r3.schedule.publishedEpisodes === 2 && r3.schedule.remainingWords === 96700
      && isDeepStrictEqual(r3.progress, PROGRESS) && !("note" in r3) && noPrize(r3) && isDeepStrictEqual(r3n.progress, PROGRESS) && !("schedule" in r3n),
      "progress: get_contest_brief plans from the stored progress (3,300 words and 2 episodes published, 96,700 to go), returns it as progress and drops the standing-start note", JSON.stringify(r3 && { keys: Object.keys(r3), pw: r3.schedule?.publishedWords, rem: r3.schedule?.remainingWords }));
    // A file edited by hand with progress that fails the check: the tool plans from a standing start again.
    const fileText = readFileSync(file6, "utf8");
    writeFileSync(file6, JSON.stringify({ ...JSON.parse(fileText), publishProgress: { publishedWords: "lots", publishedEpisodes: 2, startedOn: null } }, null, 2));
    const r4 = (await call6("get_contest_brief", { today: "2026-12-04" }))?.structuredContent;
    writeFileSync(file6, fileText);
    check(r4?.schedule?.publishedWords === 0 && !("progress" in r4) && /standing start/.test(r4.note || "") && (await link6("GET")).body.hash === p2.hash,
      "progress: a hand-edited progress that fails the check is not used: get_contest_brief plans from a standing start with the note", JSON.stringify(r4 && { keys: Object.keys(r4), note: r4.note }));

    // The co-writer's tools keep it, and history entries carry it (older entries are stored as diffs: rebuilt here).
    const w = await call6("write_episode", { text: "More pier.", mode: "append", episode: "ep-1" });
    const afterTools = read6();
    const rebuilt = historyEntries(afterTools.history);
    check(!w?.isError && isDeepStrictEqual(afterTools.contest, BRIEF) && isDeepStrictEqual(afterTools.history[0].contest, BRIEF) && rebuilt.length === afterTools.history.length && rebuilt.some((h) => h.contest === null),
      "contest: write_episode keeps it, and history entries carry it (null in the entries from before it was set)", JSON.stringify(rebuilt.map((h) => [h.version, !!h.contest])));

    // A restore leaves it as it is (it is not a restore part), on a dry run and a real restore from before it existed.
    const vNow = read6().version;
    const dry = await call6("restore_series", { source: "history:1", parts: ["episodes"], expected_version: vNow, dry_run: true });
    const afterDry = read6();
    const real = await call6("restore_series", { source: "history:1", parts: ["episodes"], expected_version: vNow, confirm: "RESTORE" });
    const afterReal = read6();
    check(!dry?.isError && afterDry.version === vNow && isDeepStrictEqual(afterDry.contest, BRIEF)
      && !real?.isError && real.structuredContent.restored === true && afterReal.version === vNow + 1 && isDeepStrictEqual(afterReal.contest, BRIEF),
      "contest: restore_series leaves it alone, on a dry run and on a real restore", JSON.stringify({ dry: dry?.content?.[0]?.text?.slice(0, 200), real: real?.content?.[0]?.text?.slice(0, 200) }));
    check(isDeepStrictEqual(afterTools.publishProgress, PROGRESS) && isDeepStrictEqual(afterTools.history[0].publishProgress, PROGRESS) && rebuilt.some((h) => h.publishProgress === null)
      && isDeepStrictEqual(afterDry.publishProgress, PROGRESS) && isDeepStrictEqual(afterReal.publishProgress, PROGRESS) && (await link6("GET")).body.hash === contentHash(afterReal),
      "progress: write_episode keeps it, history entries carry it (null before it was sent), and restore_series leaves it alone on a dry run and a real restore from before it existed", JSON.stringify({ h: rebuilt.map((h) => [h.version, !!h.publishProgress]), real: afterReal.publishProgress }));
    // A restore refused on an old version returns the series to the co-writer: the brief there has no prizes either.
    const old = await call6("restore_series", { source: "history:1", parts: ["episodes"], expected_version: 0, dry_run: true });
    check(old?.isError === true && old.structuredContent?.contest?.name === BRIEF.name && !Object.prototype.hasOwnProperty.call(old.structuredContent.contest, "prizes") && noPrize(old.structuredContent.contest),
      "contest: a restore refused on an old version returns the series with the brief stripped of prizes", JSON.stringify(old?.structuredContent?.contest && Object.keys(old.structuredContent.contest)));

    const g = (await link6("GET")).body;
    const cleared = await link6("PUT", { base_version: g.version, contest: null });
    const afterClear = (await link6("GET")).body;
    const gone = (await call6("get_contest_brief"))?.structuredContent;
    check(cleared.status === 200 && afterClear.version === g.version + 1 && afterClear.contest === null && read6().contest === null && gone?.brief === null,
      "contest: a PUT with contest null clears it; GET and get_contest_brief then read none", JSON.stringify({ cleared, c: afterClear.contest }));
    const pc = await link6("PUT", { base_version: afterClear.version, publishProgress: null });
    const afterPc = (await link6("GET")).body;
    check(pc.status === 200 && afterPc.publishProgress === null && read6().publishProgress === null && afterPc.hash === contentHash(read6()),
      "progress: a PUT with publishProgress null clears it; GET serves null", JSON.stringify({ pc, p: afterPc.publishProgress }));
  }

  // ---- Scale (docs/decisions/0008-history-as-changes.md): history kept as changes, with the once-only rewrite of a
  // whole history and its pre-history copy; the poll cache; two connector processes on one series under the lock ----
  {
    const data7 = mkdtempSync(join(tmpdir(), "storyline-scale-"));
    const file7 = join(data7, "series.json");
    const lock7 = join(data7, "series.lock");
    const read7 = () => JSON.parse(readFileSync(file7, "utf8"));
    const start7 = async (traced) => {
      const port = await freePort();
      const c = spawn(process.execPath, [join(here, "storyline-mcp.mjs")], { env: { ...process.env, STORYLINE_DATA: data7, STORYLINE_PORT: String(port), ...(traced ? { STORYLINE_TRACE: "1" } : {}) }, stdio: ["pipe", "pipe", "pipe"] });
      const me = { child: c, port, err: "", data: data7 };
      scaleChildren.push(me);
      c.stderr.on("data", (d) => { me.err += d; });
      c.stdin.on("error", () => {});
      const wait = new Map();
      let buf7 = "";
      c.stdout.on("data", (d) => {
        buf7 += d;
        let i;
        while ((i = buf7.indexOf("\n")) >= 0) { const line = buf7.slice(0, i); buf7 = buf7.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line); const a = wait.get(m.id); if (a) { wait.delete(m.id); a(m); } }
      });
      c.on("exit", () => { for (const [id, a] of wait) { wait.delete(id); a(null); } });
      let id7 = 1;
      me.call = (name, args = {}, ms = 5000) => new Promise((res, rej) => {
        const id = id7++;
        const t = setTimeout(() => rej(new Error(`timeout on ${name}`)), ms);
        wait.set(id, (m) => { clearTimeout(t); res(m && m.result); });
        c.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n");
      });
      me.link = (method, body, query = "") => new Promise((res, rej) => {
        const req = request({ host: "127.0.0.1", port, method, path: "/series" + query, headers: { host: `127.0.0.1:${port}`, ...H, "content-type": "application/json" } }, (r) => {
          let t = ""; r.on("data", (x) => { t += x; }); r.on("end", () => { let b = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } res({ status: r.statusCode, body: b }); });
        });
        req.on("error", rej);
        if (body !== undefined) req.write(JSON.stringify(body));
        req.end();
      });
      for (let i = 0; i < 50 && !me.err.includes("Editor link on"); i++) await new Promise((r) => setTimeout(r, 100));
      return me;
    };
    const reads = (me) => (me.err.match(/trace: read series\.json/g) || []).length;

    // A series saved by a connector from before this change: three episodes, and a history of five entries, each whole.
    const words = (n, tag) => Array.from({ length: n }, (_, i) => `${tag}${i}`).join(" ");
    const epOf = (id, text) => ({ id, title: id.toUpperCase(), text, plan: null, aiReview: null, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" });
    const seriesAt = (v) => ({ version: v, board: { name: "Scale", answers: { idea: "Many saves" } }, bible: [{ name: "Sera" }], episodes: [epOf("ep-1", words(300, "a") + ` v${v}`), epOf("ep-2", words(300, "b")), epOf("ep-3", words(300, "c") + (v > 2 ? " later" : ""))], currentEpisodeId: "ep-1", ledger: null, contest: null, at: `2026-12-0${v}T00:00:00.000Z`, by: v % 2 ? "assistant" : "writer" });
    const oldHistory = [5, 4, 3, 2, 1].map(seriesAt);
    const now7 = seriesAt(6);
    const { at: _at, by: _by, ...nowBody } = now7;
    const wholeFile = { ...nowBody, updated: "2026-12-06T00:00:00.000Z", by: "writer", draftRequest: null, history: oldHistory };
    const wholeText = JSON.stringify(wholeFile, null, 2);
    writeFileSync(file7, wholeText);
    const preHistory = () => readdirSync(data7).filter((n) => /^series\.pre-history-.*\.json$/.test(n));

    // Files a connector that stopped mid-step left beside the lock: a lock moved aside (.stale) and a probe file, one of
    // each older than 10 s, and a .stale one just made (another process may be checking it right now).
    const leftOld = ["series.lock.4321-0a1b2c3d.stale", "series.lock.4321-0a1b2c3e.probe"];
    const leftNew = "series.lock.4322-0a1b2c3f.stale";
    const longAgo = new Date(Date.now() - 60_000);
    for (const n of leftOld) { writeFileSync(join(data7, n), "4321 2026-12-01T00:00:00.000Z gone"); utimesSync(join(data7, n), longAgo, longAgo); }
    writeFileSync(join(data7, leftNew), "4322 just moved aside");

    const A = await start7(true);
    const B = await start7(false);
    check(A.err.includes("Editor link on") && B.err.includes("Editor link on"), "scale: two connector processes run on one series folder, each with its own link", A.err + B.err);
    check(leftOld.every((n) => !existsSync(join(data7, n))) && existsSync(join(data7, leftNew)) && /removed 2 files older than 10 s left beside the lock/.test(A.err) && leftOld.every((n) => A.err.includes(n)),
      "scale: on start the connector removes a moved-aside lock (.stale) and a probe file older than 10 s, logs their names, and leaves a .stale file just made", JSON.stringify({ files: readdirSync(data7), err: A.err.slice(0, 600) }));
    rmSync(join(data7, leftNew), { force: true });

    // Reading changes nothing on disk: the rewrite lands with the next save.
    const listed = (await A.call("list_restore_points"))?.structuredContent;
    const hist = (listed?.points || []).filter((p) => p.kind === "history");
    check(readFileSync(file7, "utf8") === wholeText && preHistory().length === 0 && hist.length === 5 && hist.every((p) => p.usable && p.episodes === 3),
      "scale: a whole history is read as it is (five restore points), and reading rewrites nothing", JSON.stringify({ hist: hist.map((p) => [p.id, p.usable]), pre: preHistory() }));

    let g = await A.link("GET");
    let p = await A.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-2", text: words(300, "b") + " edited once" }] });
    const once = read7();
    const pre = preHistory();
    const rebuiltOnce = historyEntries(once.history);
    check(p.status === 200 && once.version === 7 && once.history.length === 6 && !isDiffEntry(once.history[0]) && once.history.slice(1).every(isDiffEntry)
      && pre.length === 1 && readFileSync(join(data7, pre[0]), "utf8") === wholeText && !pre[0].includes(":")
      && rebuiltOnce.length === 6 && oldHistory.every((h, i) => isDeepStrictEqual(rebuiltOnce[i + 1], h)) && rebuiltOnce[0].version === 6 && A.err.includes("older entries are now kept as changes"),
    "scale: the first save keeps the file as it was (series.pre-history-<time>.json, byte for byte), then writes the newest history entry whole and the rest as diffs that rebuild every old entry exactly", JSON.stringify({ status: p.status, v: once.version, kinds: once.history.map((h) => (isDiffEntry(h) ? "diff" : "whole")), pre }));
    g = await A.link("GET");
    p = await A.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-2", text: words(300, "b") + " edited twice" }] });
    const pointsNow = (await B.call("list_restore_points"))?.structuredContent?.points || [];
    check(p.status === 200 && preHistory().length === 1 && read7().history.slice(1).every(isDiffEntry) && pointsNow.some((x) => x.kind === "pre-history" && x.usable && x.id === `file:${join(data7, pre[0])}`),
      "scale: the rewrite happens once (no second pre-history copy), and list_restore_points lists the copy as a pre-history point usable through its file: id", JSON.stringify(pointsNow.map((x) => x.kind)));

    // A diffed point restores like a whole one: dry run, then RESTORE, from the oldest entry.
    const vR = read7().version;
    const dryR = (await B.call("restore_series", { source: "history:1", parts: ["episodes"], expected_version: vR, dry_run: true }))?.structuredContent;
    const realR = (await B.call("restore_series", { source: "history:1", parts: ["episodes"], expected_version: vR, confirm: "RESTORE" }))?.structuredContent;
    const afterR = read7();
    check(dryR?.dry_run === true && dryR.after.totalWords === 901 && realR?.restored === true && afterR.version === vR + 1
      && isDeepStrictEqual(afterR.episodes.map((e) => [e.id, e.text]), seriesAt(1).episodes.map((e) => [e.id, e.text])) && afterR.history.slice(1).every(isDiffEntry),
    "scale: restore_series from a point stored as a diff (history:1, rebuilt through every diff above it) restores exactly that point's episodes", JSON.stringify({ dry: dryR?.lines, real: realR?.restored }));

    // The poll cache: after a save, the first poll reads the file once; the rest answer 204 without reading it.
    g = await A.link("GET");
    const polls = [];
    const r0 = reads(A);
    for (let i = 0; i < 10; i++) polls.push((await A.link("GET", undefined, `?since=${g.body.version}&hash=${g.body.hash}`)).status);
    const r1 = reads(A);
    check(polls.every((s) => s === 204) && r1 - r0 === 0,
      "scale: ten polls with nothing new answer 204 and read the file no more (it was read once, for the GET after the save)", JSON.stringify({ polls, reads: r1 - r0 }));
    p = await A.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-3", text: "Saved by A." }] });
    const r2 = reads(A);
    const pollsAfter = [];
    for (let i = 0; i < 10; i++) pollsAfter.push((await A.link("GET", undefined, `?since=${p.body.version}&hash=${p.body.hash}`)).status);
    const r3 = reads(A);
    // Another process saves: A's next poll reads the file once and serves it.
    const byB = await B.link("PUT", { base_version: p.body.version, episodes: [{ id: "ep-3", text: "Saved by B." }] });
    const seen = await A.link("GET", undefined, `?since=${p.body.version}&hash=${p.body.hash}`);
    const r4 = reads(A);
    const quiet = [];
    for (let i = 0; i < 5; i++) quiet.push((await A.link("GET", undefined, `?since=${byB.body.version}&hash=${byB.body.hash}`)).status);
    const r5 = reads(A);
    check(p.status === 200 && pollsAfter.every((s) => s === 204) && r3 - r2 === 1 && byB.status === 200 && seen.status === 200 && seen.body.version === byB.body.version
      && seen.body.episodes.find((e) => e.id === "ep-3").text === "Saved by B." && r4 - r3 === 1 && quiet.every((s) => s === 204) && r5 - r4 === 0,
    "scale: after its own save ten polls cause one read; a save by the other process is read once at the next poll and served; then polls read nothing", JSON.stringify({ afterOwn: r3 - r2, afterOther: r4 - r3, quiet: r5 - r4, seen: seen.status }));

    // Two processes interleaving writes: A's co-writer appends to ep-1 through the tool, while the editor PUTs ep-2 to A
    // and ep-3 to B (each retrying a refused PUT on the version it is told). Every write that answered success landed:
    // no append is missing, the version rose once per success, and no two successes share a version.
    const v0 = read7().version;
    const K = 12;
    const ok = [];
    const appends = (async () => { for (let i = 0; i < K; i++) { const r = await A.call("write_episode", { episode: "ep-1", mode: "append", text: `Append ${i}.` }, 15000); if (r && !r.isError) ok.push(r.structuredContent.version); } })();
    const putter = (me, id) => (async () => {
      for (let i = 0; i < K; i++) {
        for (let tries = 0; tries < 50; tries++) {
          const cur = await me.link("GET");
          const r = await me.link("PUT", { base_version: cur.body.version, episodes: [{ id, text: `${id} save ${i} from port ${me.port}.` }] });
          if (r.status === 200) { ok.push(r.body.version); break; }
          if (r.status !== 409 && r.status !== 503) break;
        }
      }
    })();
    await Promise.all([appends, putter(A, "ep-2"), putter(B, "ep-3")]);
    const fin = read7();
    const ep1 = fin.episodes.find((e) => e.id === "ep-1").text;
    const missing = Array.from({ length: K }, (_, i) => `Append ${i}.`).filter((t) => !ep1.includes(t));
    check(ok.length === 3 * K && fin.version === v0 + 3 * K && new Set(ok).size === ok.length && missing.length === 0
      && fin.episodes.find((e) => e.id === "ep-2").text === `ep-2 save ${K - 1} from port ${A.port}.` && fin.episodes.find((e) => e.id === "ep-3").text === `ep-3 save ${K - 1} from port ${B.port}.`
      && !existsSync(lock7) && readdirSync(data7).filter((n) => /\.tmp$/.test(n)).length === 0 && historyEntries(fin.history).length === fin.history.length,
    `scale: two processes interleaving ${3 * K} writes (tool appends on one, link PUTs on both) lose none: the version rose by ${3 * K}, every success has its own version, every append is there, and no lock or temporary file is left`,
    JSON.stringify({ successes: ok.length, rose: fin.version - v0, distinct: new Set(ok).size, missing, files: readdirSync(data7) }));

    // A stale lock (its process stopped while saving, more than 10 s ago) is reclaimed: the save goes ahead at once.
    writeFileSync(lock7, "99999 2026-12-01T00:00:00.000Z dead");
    const old = new Date(Date.now() - 20_000);
    utimesSync(lock7, old, old);
    g = await B.link("GET");
    const t0 = Date.now();
    p = await B.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-2", text: "After a stale lock." }] });
    const took = Date.now() - t0;
    check(p.status === 200 && took < 2000 && !existsSync(lock7) && /lock file older than 10 s was left by a connector that stopped while saving \(99999/.test(B.err),
      "scale: a lock file older than 10 s is reclaimed (logged with its owner) and the save goes ahead at once", JSON.stringify({ status: p.status, took, lock: existsSync(lock7), err: B.err.slice(-600) }));

    // A lock held by another process for more than 5 s: the PUT answers 503 with the sentence, the co-writer's edit is a
    // plain refusal, a reading action still answers, and nothing is saved.
    const heldBefore = readFileSync(file7, "utf8");
    writeFileSync(lock7, "4242 now held");
    g = await A.link("GET");
    const t1 = Date.now();
    const [busyPut, busyTool, reading] = await Promise.all([
      A.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-2", text: "Never saved." }] }),
      B.call("write_episode", { episode: "ep-1", mode: "append", text: "Never appended." }, 15000),
      B.call("list_episodes", {}, 15000),
    ]);
    const waited = Date.now() - t1;
    const heldAfter = readFileSync(file7, "utf8");
    rmSync(lock7, { force: true });
    p = await A.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-2", text: "Saved once the lock went." }] });
    check(busyPut.status === 503 && busyPut.body?.error === "Another assistant is saving; try again." && waited >= 4900
      && busyTool?.isError === true && busyTool.content?.[0]?.text === "Another assistant is saving the series; try again in a moment. Nothing was changed." && !busyTool.structuredContent
      && reading && !reading.isError && heldAfter === heldBefore && p.status === 200,
    "scale: with the lock held over 5 s, a PUT gets 503 \"Another assistant is saving; try again.\", the co-writer's write is a plain error, list_episodes still answers, nothing is saved, and the save goes through once the lock is gone",
    JSON.stringify({ put: [busyPut.status, busyPut.body], tool: busyTool?.content, waited, same: heldAfter === heldBefore, after: p.status }));

    // Another program holds series.json open without letting it be replaced (an antivirus scan, a backup or sync tool):
    // on Windows the rename over it fails EPERM. A reader that lets go within the retries (about 1.5 s) costs only a
    // wait; one that holds on longer gets a 503 with its sentence, a tool a plain refusal, nothing saved and no
    // temporary file left. The reader is a PowerShell process opening the file with FileShare.Read only.
    if (process.platform === "win32") {
      const holdFile = (ms, path = file7) => new Promise((res, rej) => {
        const ps = `$f=[System.IO.File]::Open($env:HOLD_FILE,'Open','Read','Read'); [Console]::Out.WriteLine('open'); [Console]::Out.Flush(); Start-Sleep -Milliseconds ${ms}; $f.Close()`;
        const c = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { env: { ...process.env, HOLD_FILE: path }, stdio: ["ignore", "pipe", "pipe"] });
        const done = new Promise((r) => c.on("exit", r));
        c.on("error", rej);
        c.stdout.on("data", (d) => { if (String(d).includes("open")) res({ done }); });
      });
      const tmps = () => readdirSync(data7).filter((n) => /\.tmp$/.test(n));
      g = await A.link("GET");
      const short = await holdFile(600);
      const t2 = Date.now();
      p = await A.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-2", text: "Saved while a reader held the file." }] });
      const tookShort = Date.now() - t2;
      await short.done;
      check(p.status === 200 && read7().version === g.body.version + 1 && read7().episodes.find((e) => e.id === "ep-2").text === "Saved while a reader held the file." && tookShort >= 200 && tmps().length === 0 && !/could not replace/.test(A.err),
        "scale: a program holding series.json open (no delete sharing) for 0.6 s while the editor saves: the rename is tried again and the save lands (200), with no temporary file left", JSON.stringify({ status: p.status, body: p.body, tookShort, tmps: tmps() }));

      g = await A.link("GET");
      const before7 = readFileSync(file7, "utf8");
      const long = await holdFile(5000);
      const t3 = Date.now();
      const longPut = await A.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-2", text: "Never saved past a reader." }] });
      const tookLong = Date.now() - t3;
      const longTool = await A.call("write_episode", { episode: "ep-1", mode: "append", text: "Never appended past a reader." }, 15000);
      const during = readFileSync(file7, "utf8");
      const tmpsDuring = tmps();
      await long.done;
      p = await A.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-2", text: "Saved once the reader let go." }] });
      check(longPut.status === 503 && longPut.body?.error === "Another program is reading the story; try again." && tookLong >= 1000
        && longTool?.isError === true && longTool.content?.[0]?.text === "Another program has the series file open, so it could not be replaced; try again in a moment. Nothing was changed."
        && during === before7 && tmpsDuring.length === 0 && !existsSync(lock7) && /could not replace .*EPERM after 10 tries/.test(A.err) && p.status === 200,
        "scale: a program holding series.json open for 5 s: after 10 tries the PUT gets 503 \"Another program is reading the story; try again.\", the co-writer's write a plain refusal, the file is unchanged, no temporary file or lock is left, and the save lands once it lets go",
        JSON.stringify({ put: [longPut.status, longPut.body], tookLong, tool: longTool?.content, same: during === before7, tmpsDuring, after: p.status }));

      // series.bak held open the same way: the copy is tried again, then the save goes ahead without it, and the log
      // counts the failure.
      const bak7 = join(data7, "series.bak");
      const bakBefore = readFileSync(bak7, "utf8");
      g = await A.link("GET");
      const bakHold = await holdFile(3000, bak7);
      p = await A.link("PUT", { base_version: g.body.version, episodes: [{ id: "ep-2", text: "Saved while series.bak was held." }] });
      const bakDuring = readFileSync(bak7, "utf8");
      await bakHold.done;
      check(p.status === 200 && read7().episodes.find((e) => e.id === "ep-2").text === "Saved while series.bak was held." && bakDuring === bakBefore
        && /could not copy the series to .*series\.bak \((EBUSY|EPERM|EACCES), after 10 tries\); 1 such failure since this connector started/.test(A.err),
        "scale: series.bak held open by another program: the copy is tried 10 times, the save still lands, and the log counts the failure", JSON.stringify({ status: p.status, err: A.err.slice(-400) }));
    } else console.log("SKIP  a program holding series.json open while the connector saves (only Windows refuses a rename over an open file)");

    // An older connector (from before the history as changes) saves: it puts a whole entry in front of the history,
    // so two whole entries lead. The next save here rewrites the second as a diff, with no second pre-history copy
    // (series.bak holds the file as it was), and every entry still rebuilds.
    const cur7 = read7();
    const olderSave = { ...cur7, version: cur7.version + 1, by: "assistant", updated: new Date().toISOString(), history: [{ version: cur7.version, board: cur7.board, bible: cur7.bible, episodes: cur7.episodes, currentEpisodeId: cur7.currentEpisodeId, ledger: cur7.ledger ?? null, contest: cur7.contest ?? null, at: cur7.updated, by: cur7.by }, ...cur7.history].slice(0, 20) };
    writeFileSync(file7, JSON.stringify(olderSave, null, 2));
    const wantEntries = historyEntries(olderSave.history);
    p = await A.link("PUT", { base_version: olderSave.version, episodes: [{ id: "ep-3", text: "After an older connector saved." }] });
    const afterOlder = read7();
    const gotEntries = historyEntries(afterOlder.history);
    check(p.status === 200 && preHistory().length === 1 && !isDiffEntry(afterOlder.history[0]) && afterOlder.history.slice(1).every(isDiffEntry)
      && gotEntries.length === afterOlder.history.length && wantEntries.slice(0, 19).every((e, i) => isDeepStrictEqual(gotEntries[i + 1], e)),
    "scale: after an older connector puts a whole entry in front, the next save rewrites it as a diff (no second pre-history copy) and every entry still rebuilds", JSON.stringify({ status: p.status, pre: preHistory().length, kinds: afterOlder.history.map((h) => (isDiffEntry(h) ? "d" : "w")).join("") }));

    // A read that has to write waits for the lock and reads again under it: with the lock held by another process, a
    // damaged file is not moved aside (the poll gets nothing saved over it); once the lock is gone, the next poll moves it.
    const corrupt7 = () => readdirSync(data7).filter((n) => /^series\.corrupt-.*\.json$/.test(n));
    writeFileSync(lock7, "4243 now held");
    writeFileSync(file7, '{"version": 3, "text": "cut off');
    const pollHeld = await A.link("GET");
    const stillThere = existsSync(file7) && readFileSync(file7, "utf8") === '{"version": 3, "text": "cut off' && corrupt7().length === 0;
    rmSync(lock7, { force: true });
    const pollFree = await A.link("GET");
    check(pollHeld.status === 200 && stillThere && pollFree.status === 200 && pollFree.body.version === 0 && corrupt7().length === 1 && !existsSync(file7),
      "scale: a damaged file is moved aside only with the lock held (not while another process holds it), then a blank series is served", JSON.stringify({ held: pollHeld.status, stillThere, free: [pollFree.status, pollFree.body?.version], corrupt: corrupt7() }));
  }
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  child.stdin.end();
  child.kill();
  rmSync(data, { recursive: true, force: true });
  if (restoreChild) { restoreChild.child.stdin.end(); restoreChild.child.kill(); await new Promise((r) => setTimeout(r, 100)); rmSync(restoreChild.data, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  if (episodesChild) { episodesChild.child.stdin.end(); episodesChild.child.kill(); await new Promise((r) => setTimeout(r, 100)); rmSync(episodesChild.data, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  if (strayChild) { strayChild.child.stdin.end(); strayChild.child.kill(); await new Promise((r) => setTimeout(r, 100)); rmSync(strayChild.data, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  if (ledgerChild) { ledgerChild.child.stdin.end(); ledgerChild.child.kill(); await new Promise((r) => setTimeout(r, 100)); rmSync(ledgerChild.data, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  if (contestChild) { contestChild.child.stdin.end(); contestChild.child.kill(); await new Promise((r) => setTimeout(r, 100)); rmSync(contestChild.data, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  if (scaleChildren.length) {
    for (const c of scaleChildren) { c.child.stdin.end(); c.child.kill(); }
    await new Promise((r) => setTimeout(r, 100));
    const dirs = [...new Set(scaleChildren.map((c) => c.data))];
    for (const d of dirs) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
