// Serves the built studio (the `out/` folder): on this computer only, or publicly when a host sets PORT.
// No downloads needed: uses only Node's own modules. Run with `npm run serve` or `npm start`.
import http from "node:http";
import fs from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "out");

if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
  console.error("Run npm run build first");
  process.exit(1);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function statOf(file) {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

// Turn a URL path into a file path inside out/, or null if it would escape out/.
function resolveInside(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const target = path.resolve(root, "." + path.posix.normalize("/" + decoded.replace(/\\/g, "/")));
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

function send(res, req, status, type, body, extra = {}) {
  res.writeHead(status, { "Content-Type": type, "Content-Length": body.length, "Cache-Control": "no-cache", ...extra });
  res.end(req.method === "HEAD" ? undefined : body);
}

function notFound(res, req) {
  const page = path.join(root, "404.html");
  if (statOf(page)?.isFile()) return send(res, req, 404, TYPES[".html"], fs.readFileSync(page));
  send(res, req, 404, "text/plain; charset=utf-8", Buffer.from("404 Not found\n"));
}

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return send(res, req, 405, "text/plain; charset=utf-8", Buffer.from("Method not allowed\n"), { Allow: "GET, HEAD" });
  }
  const url = new URL(req.url, "http://127.0.0.1");
  let file = resolveInside(url.pathname);
  if (!file) return notFound(res, req);

  let info = statOf(file);
  if (info?.isDirectory()) {
    if (!url.pathname.endsWith("/")) {
      return send(res, req, 301, "text/plain; charset=utf-8", Buffer.alloc(0), { Location: url.pathname + "/" + url.search });
    }
    file = path.join(file, "index.html");
    info = statOf(file);
  }
  if (!info?.isFile()) return notFound(res, req);

  const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
  send(res, req, 200, type, fs.readFileSync(file));
});

// A host (such as GoDaddy Node.js Hosting) sets PORT: use exactly that port, bind publicly,
// and never open a browser. Without PORT, behave as before: local only, 3000 then 3001, 3002.
const hosted = Boolean(process.env.PORT);
const host = hosted ? "0.0.0.0" : "127.0.0.1";
const first = Number.parseInt(process.env.PORT, 10) || 3000;
const ports = hosted ? [first] : [first, first + 1, first + 2];

server.once("listening", () => {
  server.removeAllListeners("error");
  const port = server.address().port;
  if (hosted) {
    console.log(`Studio is listening on ${host}:${port}`);
    return;
  }
  console.log(`Studio is at http://${host}:${port}/create/dashboard/  (listening on ${host}:${port}; press Ctrl+C to stop)`);
  if (process.argv.includes("--open")) {
    // The URL is passed as an argument, never interpolated into a shell string.
    const url = `http://127.0.0.1:${port}/create/dashboard/`;
    const [cmd, args] =
      process.platform === "win32" ? ["cmd", ["/c", "start", "", url]]
      : process.platform === "darwin" ? ["open", [url]]
      : ["xdg-open", [url]];
    const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
    child.on("error", () => console.log("Could not open the browser; open the address above yourself."));
    child.unref();
  }
});

function listen(i) {
  server.once("error", (err) => {
    if (err.code === "EADDRINUSE" && i + 1 < ports.length) return listen(i + 1);
    console.error(err.code === "EADDRINUSE" ? "No free port found (tried " + ports.join(", ") + ")" : String(err));
    process.exit(1);
  });
  server.listen(ports[i], host);
}
listen(0);
