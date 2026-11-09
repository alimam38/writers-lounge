// Starts the connector as an assistant would, calls every action, and checks the editor link's
// rules (this computer only, local pages only, versioned edits). Run: npm run test:mcp
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, request } from "node:http";
import { networkInterfaces, tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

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

// JSON-RPC over the child's stdin/stdout.
const waiting = new Map();
let buf = "";
child.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    waiting.get(msg.id)?.(msg); waiting.delete(msg.id);
  }
});
let nextId = 1;
const rpc = (method, params) => new Promise((res, rej) => {
  const id = nextId++;
  const t = setTimeout(() => rej(new Error(`timeout on ${method}`)), 5000);
  waiting.set(id, (m) => { clearTimeout(t); res(m); });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
});
const call = async (name, args = {}) => (await rpc("tools/call", { name, arguments: args })).result;

// HTTP to the editor link.
const http = (method, path, { headers = {}, body } = {}) => new Promise((res, rej) => {
  const req = request({ host: "127.0.0.1", port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (r) => {
    let s = ""; r.on("data", (c) => { s += c; }); r.on("end", () => res({ status: r.statusCode, headers: r.headers, body: s ? JSON.parse(s) : null }));
  });
  req.on("error", rej);
  if (body !== undefined) req.write(JSON.stringify(body));
  req.end();
});
const H = { "x-storyline": "1", origin: "http://127.0.0.1:5555" };

try {
  // Wait for the link to open.
  for (let i = 0; i < 50 && !stderr.includes("Editor link on"); i++) await new Promise((r) => setTimeout(r, 100));
  check(stderr.includes(`http://127.0.0.1:${port}/series`), "editor link opened on 127.0.0.1", stderr);

  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  check(init.result?.serverInfo?.name === "storyline" && init.result.protocolVersion === "2025-06-18" && init.result.capabilities?.tools, "initialize answers with name, protocol and tools capability");
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

  const list = await rpc("tools/list", {});
  const names = list.result.tools.map((t) => t.name).sort();
  check(JSON.stringify(names) === JSON.stringify(["get_series", "plan_vertical_cut", "replace_passage", "review_episode", "set_episode_title", "update_storyboard", "write_episode"]), "seven actions listed", names.join(","));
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
  check(Array.isArray(rv.strengths) && Array.isArray(rv.improvements) && rv.spelling.some((x) => x.word === "recieve" && x.fix === "receive"), "review_episode returns strengths, improvements and the misspelling", JSON.stringify(rv).slice(0, 300));
  check(rv.improvements.some((x) => /more words to publish/.test(x.title)), "review_episode says how many words are left before publishing");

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
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  child.stdin.end();
  child.kill();
  rmSync(data, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
