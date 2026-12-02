// Starts the connector as an assistant would, calls every action, and checks the editor link's
// rules (this computer only, local pages only, versioned edits). Run: npm run test:mcp
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { networkInterfaces, tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));
let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };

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
    "suggest precise right text": /precise/i,
  }).filter(([, rule]) => !rule.test(told)).map(([name]) => name);
  check(told.trim() !== "" && unmet.length === 0,
    "initialize returns instructions: the usage guidance plus the co-writer discipline (bible, never invent, tier2 grounded in a source, name check left to the studio, tier3 for the unverifiable, no flattery, items open, routing does not clear, help verify a routed claim, stale and re-read)",
    told.trim() === "" ? "instructions is missing or empty" : `missing: ${unmet.join(", ")}`);
  // The drafting brief: what a requested draft must be. Each pattern is one rule a rewrite must not drop.
  const briefUnmet = Object.entries({
    "draftRequest is the ask": /draftRequest[^.]*the writer's ask/,
    "fulfil with write_episode, then stop": /fulfil it with write_episode, then stop/,
    "length 1,800 to 2,000": /1,800 to 2,000 words/,
    "never under 1,000": /never under 1,000/,
    "follow the plan in order": /Follow the plan: its scenes in order/,
    "dramatise beats in action and dialogue": /action and dialogue/,
    "no summary sentences": /no summary sentences/,
    "open inside the first scene": /Open inside the first scene/,
    "end on the cliffhanger": /End on the plan's cliffhanger/,
    "no headings or beat notes": /Do not include scene headings or beat notes/,
  }).filter(([, rule]) => !rule.test(told)).map(([name]) => name);
  check(briefUnmet.length === 0 && !told.includes(String.fromCharCode(0x2014)), "initialize instructions carry the drafting brief (draftRequest, length, plan order, dialogue, cliffhanger, no beat notes) with no em dash", `missing: ${briefUnmet.join(", ")}`);
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

  const list = await rpc("tools/list", {});
  const names = list.result.tools.map((t) => t.name).sort();
  check(JSON.stringify(names) === JSON.stringify(["check_continuity", "get_series", "plan_vertical_cut", "post_review", "replace_passage", "review_episode", "set_episode_title", "set_plan", "update_storyboard", "write_episode"]), "ten actions listed", names.join(","));
  check(list.result.tools.every((t) => t.inputSchema?.type === "object" && t.description), "every action has a description and an input schema");

  let r = await call("get_series");
  check(r.structuredContent.version === 0 && r.structuredContent.episode.words === 0, "get_series on a new series: version 0, no words");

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
  check(file.version === 6 && file.history.length === 6 && file.history[0].version === 5, "the series file keeps earlier versions in its history");

  // ---- A6: the writer's bible and the co-writer's review cross the link ----
  // These start from version 6 (the writer's last edit above) and only add to it, so the version
  // numbers in the checks before this block are untouched.
  const putLink = (body) => http("PUT", "/series", { headers: { ...H, "content-type": "application/json" }, body });
  const getLink = (query = "") => http("GET", "/series" + query, { headers: H });

  const tool = list.result.tools.find((t) => t.name === "post_review");
  check(!!tool && tool.annotations?.readOnlyHint !== true && tool.inputSchema.required?.includes("review") && tool.inputSchema.additionalProperties === false
    && ["tier1", "tier2", "tier3"].every((k) => tool.inputSchema.properties.review.properties[k]?.type === "array"),
  "post_review is a mutating action that takes a review with the three tier lists");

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
  check(rb.version === 8 && rv.tier2.every((x) => x.blocks !== true) && rb.tier2.some((x) => x.wrong === "Mara" && x.right === "Marina" && x.blocks === true && /^Story bible/.test(x.source)),
    "review_episode reads the stored bible: Mara against Marina is flagged (it was not before a bible was stored)", JSON.stringify(rb.tier2).slice(0, 300));

  // post_review: the co-writer's review, stored for the studio to show.
  const before = (await call("get_series")).structuredContent;
  const honest = {
    tier1: [{ id: "cw-hold-1", label: "The letter opens the scene", why: "The first line puts a concrete object on the page, so the listener is in the scene at once." }],
    tier2: [{ id: "cw-name-1", span: "Mara", wrong: "Mara", right: "Marina", why: "The bible spells her Marina; the draft says Mara.", source: "Story bible: Marina Quinn", blocks: true }],
    tier3: [{ id: "cw-open-1", line: "I knew it was coming, Theo said.", why: "Whether Theo could know this depends on events outside this episode that I can't confirm.", source: "Needs your co-writer" }],
    words: 77,
  };
  r = await call("post_review", { review: honest });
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
  r = await call("post_review", { review: sneaky });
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
    const q = await call("post_review", { review: { tier2: [item] } });
    refusals.push(q.isError === true && /source/.test(q.content[0].text));
  }
  const beside = await call("post_review", { review: { tier2: [{ ...bare, source: "Standard spelling" }, { id: "bad", why: "No source." }] } });
  refusals.push(beside.isError === true && /tier2\[1\]/.test(beside.content[0].text));
  check(refusals.every(Boolean), "post_review refuses a tier-2 item with no source (missing, blank or not text), even beside a good one", JSON.stringify(refusals));

  const malformed = [{}, { review: null }, { review: "a review" }, { review: [] }, { review: {} }, { review: { words: 5 } }, { review: { tier2: "nope" } }, { review: { tier1: [], tier3: {} } }, { review: { tier3: [null] } }, { review: { tier1: ["text"] } }];
  const clear = [];
  for (const a of malformed) {
    const q = await call("post_review", a);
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
  const legacy = JSON.parse(readFileSync(join(data, "series.json"), "utf8"));
  delete legacy.bible; delete legacy.aiReview;
  writeFileSync(join(data, "series.json"), JSON.stringify({ ...legacy, bible: null, aiReview: null }));
  h = await getLink();
  r = await call("review_episode");
  const nullReads = h.status === 200 && isDeepStrictEqual(h.body.bible, []) && h.body.aiReview === null && !r.isError && Array.isArray(r.structuredContent.tier2);
  writeFileSync(join(data, "series.json"), JSON.stringify(legacy));
  h = await getLink();
  r = await call("review_episode");
  const missingReads = h.status === 200 && isDeepStrictEqual(h.body.bible, []) && h.body.aiReview === null && !r.isError && Array.isArray(r.structuredContent.tier2);
  r = await call("set_episode_title", { title: "The Letter", expected_version: 10 });
  const migrated = JSON.parse(readFileSync(join(data, "series.json"), "utf8"));
  check(nullReads && missingReads && !r.isError && Array.isArray(migrated.bible) && migrated.aiReview === null,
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
  writeFileSync(seriesFile, JSON.stringify({ ...JSON.parse(onDisk), bible: null, aiReview: null }));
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
  r = await call("post_review", { review: { ...full, reviewedLen: 1, reviewedHash: 1 } });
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
  const post = async () => (await call("post_review", { review: full })).structuredContent.aiReview;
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
    const q = await call("post_review", { review: withoutField(tier, field) });
    named.push(q.isError === true && q.content[0].text.includes(`${tier}[0].${field}`));
  }
  for (const [tier, field, value] of [["tier2", "id", 5], ["tier1", "id", ""], ["tier3", "id", "   "], ["tier1", "label", 7], ["tier3", "line", null], ["tier2", "why", ""]]) {
    const q = await call("post_review", { review: withField(tier, field, value) });
    named.push(q.isError === true && q.content[0].text.includes(`${tier}[0].${field}`));
  }
  check(named.every(Boolean), "post_review refuses an item with no id, a tier-1 item with no label or why, a tier-2 item with no why, a tier-3 item with no line or why (or one blank or not text), naming the tier and field", JSON.stringify(named));

  // Refusals store nothing, and a fully formed review still goes through (tier-1 items too, stored open).
  const afterRefusals = (await getLink()).body;
  r = await call("post_review", { review: full });
  h = await getLink();
  check(afterRefusals.version === beforeRefusals.version && isDeepStrictEqual(afterRefusals.aiReview, beforeRefusals.aiReview)
    && !r.isError && r.structuredContent.version === beforeRefusals.version + 1 && h.body.aiReview.tier1[0].id === "g1" && h.body.aiReview.tier1[0].status === "open" && h.body.aiReview.tier3[0].line === full.tier3[0].line,
  "refused items store nothing (same version, same review), and a fully formed review still stores", JSON.stringify(r).slice(0, 200));

  // The refusal lists every problem at once, so the review can be fixed in one pass.
  r = await call("post_review", { review: { tier1: [{ id: "a", why: "A reason." }], tier2: [{ id: "b", why: "A reason." }], tier3: [{ why: "A reason." }] } });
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
    const q = await call("post_review", { review });
    refusedTier3.push(q.isError === true && q.content[0].text.includes("tier3[0].source"));
  }
  const afterTier3 = (await getLink()).body;
  check(refusedTier3.every(Boolean) && afterTier3.version === beforeTier3.version && isDeepStrictEqual(afterTier3.aiReview, beforeTier3.aiReview),
    "post_review refuses a tier-3 item with no source (missing, blank or not text), naming tier3 and source, and stores nothing", JSON.stringify(refusedTier3));
  r = await call("post_review", { review: tier3Item({ source: "Episode 3, which I can't see" }) });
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
    const q = await call("post_review", { review: { [tier]: [make("dup"), make("other"), make("dup")] } });
    dupes.push(q.isError === true && q.content[0].text.includes(`${tier}[2].id "dup" repeats ${tier}[0]`));
  }
  const alongside = await call("post_review", { review: { tier2: [tier2Item("d"), { id: "d", why: "A reason." }] } });
  const alongsideText = alongside.isError ? alongside.content[0].text : "";
  const afterDupes = (await getLink()).body;
  check(dupes.every(Boolean) && alongsideText.includes('tier2[1].id "d" repeats tier2[0]') && alongsideText.includes("tier2[1].source")
    && afterDupes.version === beforeDupes.version && isDeepStrictEqual(afterDupes.aiReview, beforeDupes.aiReview),
  "post_review refuses a repeated id within a tier (tier 1, 2 and 3), naming the tier and id, in the same refusal as any other problem, and stores nothing", JSON.stringify({ dupes, alongsideText }));
  r = await call("post_review", { review: { tier1: [tier1Item("x")], tier2: [tier2Item("x")], tier3: [tier3Made("x")] } });
  h = await getLink();
  check(!r.isError && ["tier1", "tier2", "tier3"].every((t) => h.body.aiReview[t][0].id === "x") && h.body.version === beforeDupes.version + 1,
    "the same id in different tiers is allowed, and a clean review still stores", JSON.stringify(r).slice(0, 200));

  // ---- Drafting: the plan and the draft request ----
  // A series file saved before these existed has neither field: get_series and the link read both as null.
  const beforePlanFile = JSON.parse(readFileSync(seriesFile, "utf8"));
  delete beforePlanFile.plan; delete beforePlanFile.draftRequest;
  writeFileSync(seriesFile, JSON.stringify(beforePlanFile));
  const gsOld = (await call("get_series")).structuredContent;
  h = await getLink();
  const vOld = await currentVersion();
  r = await call("set_episode_title", { title: "The Letter", expected_version: vOld });
  const savedOld = JSON.parse(readFileSync(seriesFile, "utf8"));
  check(gsOld.plan === null && gsOld.draftRequest === null && h.status === 200 && h.body.plan === null && h.body.draftRequest === null
    && !r.isError && "plan" in savedOld && savedOld.plan === null && "draftRequest" in savedOld && savedOld.draftRequest === null,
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
  check(putOk && h.body.plan?.idea.title === "A Door Left Open" && isDeepStrictEqual(h.body.draftRequest, { ...request1, minWords: 1000 })
    && isDeepStrictEqual(gsReq.draftRequest, h.body.draftRequest) && isDeepStrictEqual(gsReq.plan, h.body.plan) && gsReq.changed_by === "writer",
  "a PUT carrying plan and draftRequest is accepted, both are served back, and minWords is raised to 1,000", JSON.stringify(h.body.draftRequest));

  // A malformed plan or request on the link is a 400 and saves nothing (not even the text sent beside it).
  vNow = await currentVersion();
  const badPut1 = await putLink({ base_version: vNow, text: "Should not land.", plan: { idea: {}, scenes: "nope" } });
  const badPut2 = await putLink({ base_version: vNow, draftRequest: { id: "x", mode: "everything", scenes: [0] } });
  const afterBadPut = (await getLink()).body;
  check(badPut1.status === 400 && /plan\.idea\.title/.test(badPut1.body?.error || "") && badPut2.status === 400 && /draftRequest\.mode/.test(badPut2.body?.error || "") && /draftRequest\.scenes/.test(badPut2.body?.error || "")
    && afterBadPut.version === vNow && !afterBadPut.text.includes("Should not land.") && isDeepStrictEqual(afterBadPut.draftRequest, { ...request1, minWords: 1000 }),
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
    const readSeries = () => JSON.parse(readFileSync(seriesFile, "utf8"));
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
    const entry = readSeries().history[0];
    check(["bible", "plan", "aiReview", "text", "title", "board"].every((k) => k in entry) && Array.isArray(entry.bible),
      "each history entry carries the bible, the plan and the review besides the text, title and board", JSON.stringify(Object.keys(entry)));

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
    const edited = { ...readSeries(), text: "Edited by hand, same version." };
    writeFileSync(seriesFile, JSON.stringify(edited));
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

    // Writing the new copy fails (series.json.tmp is a folder): 500, logged, and series.json is left as it was.
    // A failure of the final rename alone is not simulated: on Windows a rename onto a file fails only while another
    // program holds it open without sharing, and on Linux and macOS only through permissions, so no setup here would
    // make just that step fail on every system.
    const tmpDir = seriesFile + ".tmp";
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
  check(answerPing?.id === idPing && !!answerPing.result && !answerPing.error && answerList?.id === idList && Array.isArray(answerList.result?.tools) && answerList.result.tools.length === 10,
    "a batch of well-formed requests still gets one answer for each", JSON.stringify({ answerPing, tools: answerList?.result?.tools?.length }));
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  child.stdin.end();
  child.kill();
  rmSync(data, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
