// Serves the built studio (the `out/` folder): on this computer only, or publicly when a host sets PORT.
// No downloads needed: uses only Node's own modules (and the pure rules in serve-core.mjs). Run with `npm run serve`
// or `npm start`. The browser harness (scripts/harness.mjs) imports studioHandler to serve out/ the same way.
import http from "node:http";
import fs from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TYPES, typeFor, responseHeaders, parseRequestUrl, directoryRedirect, resolveInside, relInside, isMainModule } from "./serve-core.mjs";

export const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "out");
const TEXT = "text/plain; charset=utf-8";

function statOf(file) {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

// Headers come from responseHeaders (scripts/serve-core.mjs): nosniff and Referrer-Policy on every response, the
// hashed files under _next/static/ cached for good, everything else (HTML, page data, artwork) always revalidated,
// redirects and errors never cached.
function send(res, req, status, type, body, { rel = "", extra = {} } = {}) {
  res.writeHead(status, { ...responseHeaders({ status, type, length: body.length, rel }), ...extra });
  res.end(req.method === "HEAD" ? undefined : body);
}

// The request handler for a built studio folder.
export function studioHandler(root = OUT) {
  const notFound = (res, req) => {
    const page = path.join(root, "404.html");
    if (statOf(page)?.isFile()) return send(res, req, 404, TYPES[".html"], fs.readFileSync(page));
    send(res, req, 404, TEXT, Buffer.from("404 Not found\n"));
  };
  return (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return send(res, req, 405, TEXT, Buffer.from("Method not allowed\n"), { extra: { Allow: "GET, HEAD" } });
    }
    const url = parseRequestUrl(req.url);
    if (!url) return send(res, req, 400, TEXT, Buffer.from("Bad request\n"));
    let file = resolveInside(root, url.pathname);
    if (!file) return notFound(res, req);

    let info = statOf(file);
    if (info?.isDirectory()) {
      if (!url.pathname.endsWith("/")) {
        return send(res, req, 301, TEXT, Buffer.alloc(0), { extra: { Location: directoryRedirect(url.pathname, url.search) } });
      }
      file = path.join(file, "index.html");
      info = statOf(file);
    }
    if (!info?.isFile()) return notFound(res, req);

    send(res, req, 200, typeFor(file), fs.readFileSync(file), { rel: relInside(root, file) });
  };
}

// Run as a program (not when the harness imports studioHandler).
const isMain = isMainModule(process.argv[1], fileURLToPath(import.meta.url), fs.realpathSync.native);
if (isMain) {
  if (!fs.existsSync(OUT) || !fs.statSync(OUT).isDirectory()) {
    console.error("Run npm run build first");
    process.exit(1);
  }
  const server = http.createServer(studioHandler(OUT));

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

  const listen = (i) => {
    server.once("error", (err) => {
      if (err.code === "EADDRINUSE" && i + 1 < ports.length) return listen(i + 1);
      console.error(err.code === "EADDRINUSE" ? "No free port found (tried " + ports.join(", ") + ")" : String(err));
      process.exit(1);
    });
    server.listen(ports[i], host);
  };
  listen(0);
}
