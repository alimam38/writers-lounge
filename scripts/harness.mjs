// Browser harness: serves the built studio (out/) on a spare loopback port with the real server's handler
// (scripts/serve.mjs), starts the connector (mcp/storyline-mcp.mjs) on another spare loopback port with a temporary
// STORYLINE_DATA, then runs the browser smoke (scripts/harness.smoke.mjs) against both. Run: npm run test:harness
// (after npm run build). It never touches ~/.storyline or port 4723, and removes its temporary data folder at the end.
// Without out/ or a browser it prints SKIP and exits 0 on this computer; under CI (CI set) either one is a failure.
import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { studioHandler, OUT } from "./serve.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CI = Boolean(process.env.CI);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SMOKE_LIMIT_MS = 10 * 60 * 1000;

function skipOrFail(message) {
  if (CI) {
    console.log(`FAIL  ${message}`);
    process.exit(1);
  }
  console.log(`SKIP  ${message}`);
  process.exit(0);
}

if (!fs.existsSync(path.join(OUT, "index.html"))) skipOrFail("no built studio in out/: run npm run build first, then npm run test:harness");
console.log(`harness: serving out/ built ${fs.statSync(path.join(OUT, "index.html")).mtime.toISOString()}`);

// A port the system says is free on 127.0.0.1 (freed again at once, so the connector can take it).
const sparePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once("error", reject);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

const web = http.createServer(studioHandler(OUT));
await new Promise((r) => web.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${web.address().port}`;

const linkPort = await sparePort();
const link = `http://127.0.0.1:${linkPort}/series`;
const data = fs.mkdtempSync(path.join(os.tmpdir(), "storyline-harness-"));
// stdin stays an open pipe: the connector exits when its stdio closes, which is how it is stopped at the end.
const connector = spawn(process.execPath, [path.join(ROOT, "mcp", "storyline-mcp.mjs")], {
  cwd: ROOT,
  env: { ...process.env, STORYLINE_DATA: data, STORYLINE_PORT: String(linkPort) },
  stdio: ["pipe", "ignore", "pipe"],
});
// Ctrl+C: stop the children and remove the temporary folder before leaving (the finally block below does not run).
process.once("SIGINT", () => {
  connector.kill();
  smokeRun?.kill();
  fs.rmSync(data, { recursive: true, force: true });
  process.exit(130);
});
let smokeRun = null;
let connectorErr = "";
connector.stderr.on("data", (d) => { connectorErr += d; });

let code = 1;
try {
  // Wait for the link to answer (up to 10 s). The wait is the same whether the link refuses the connection or
  // answers with something other than 200.
  let up = false;
  for (let i = 0; i < 50 && !up && connector.exitCode === null; i++) {
    try { up = (await fetch(link, { headers: { "x-storyline": "1" } })).status === 200; } catch { /* not listening yet */ }
    if (!up) await sleep(200);
  }
  if (!up) throw new Error(`the connector did not answer on ${link}${connectorErr ? `: ${connectorErr.trim()}` : ""}`);
  console.log(`harness: studio ${base}, connector ${link}, data ${data}`);

  const smoke = smokeRun = spawn(process.execPath, [path.join(ROOT, "scripts", "harness.smoke.mjs")], {
    cwd: ROOT,
    env: { ...process.env, HARNESS_BASE: base, HARNESS_LINK: link },
    stdio: "inherit",
  });
  // A smoke run that hangs is killed and counted as a failure after ten minutes.
  let timer;
  const finished = new Promise((r) => smoke.on("exit", (c) => r(c ?? 1)));
  const limit = new Promise((r) => {
    timer = setTimeout(() => {
      console.log(`FAIL  harness: the smoke run took longer than ${SMOKE_LIMIT_MS / 60000} minutes and was stopped`);
      smoke.kill();
      r(1);
    }, SMOKE_LIMIT_MS);
  });
  code = await Promise.race([finished, limit]);
  clearTimeout(timer);
} catch (e) {
  console.log(`FAIL  harness: ${e.message}`);
  code = 1;
} finally {
  connector.stdin.end();
  const gone = connector.exitCode !== null
    || await Promise.race([new Promise((r) => connector.once("exit", () => r(true))), sleep(3000).then(() => false)]);
  if (!gone) connector.kill();
  web.closeAllConnections();
  await new Promise((r) => web.close(r));
  // Only the folder this run made; mkdtemp names it, so nothing else can be matched.
  fs.rmSync(data, { recursive: true, force: true });
}
process.exit(code);
