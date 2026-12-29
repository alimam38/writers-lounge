// Pure rules for scripts/serve.mjs: content types, response headers, the directory redirect and the path check.
// No file or network access here, so `npm run test:serve` (scripts/serve-core.test.mjs) can check every rule.
import path from "node:path";

export const TYPES = Object.freeze({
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
});

export const OCTET = "application/octet-stream";

// Sent on every response. nosniff: a browser must not guess a script or a page out of a file served as something
// else. Referrer-Policy: the browser default, stated, so a page never sends its full address to another site.
// (Not "no-referrer" or "same-origin": those can send Origin: null on some cross-origin requests.)
export const SECURITY_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
});

export const IMMUTABLE = "public, max-age=31536000, immutable";
export const NO_CACHE = "no-cache";

export function typeFor(file) {
  return TYPES[path.extname(file).toLowerCase()] || OCTET;
}

// Cache-Control for a file served with 200. `rel` is the file's path inside out/, with forward slashes.
// Next names everything under _next/static/ by its content, so a changed file gets a new name: cache it for good.
// HTML is the entry point that names those files: always ask the server again. Anything else (the artwork in
// public/, whose names are not hashed) gets no Cache-Control header.
export function cacheControlFor(rel) {
  const parts = String(rel).split("/").filter(Boolean);
  if (parts[0] === "_next" && parts[1] === "static" && parts.length > 2) return IMMUTABLE;
  if (typeFor(rel) === TYPES[".html"]) return NO_CACHE;
  return null;
}

// Headers for one response. A redirect or an error page (404 and 405) keeps no-cache, so a browser never holds on to
// one; a 200 file follows cacheControlFor.
export function responseHeaders({ status, type, length, rel = "" }) {
  const headers = { "Content-Type": type, "Content-Length": length, ...SECURITY_HEADERS };
  const cache = status === 200 ? cacheControlFor(rel) : NO_CACHE;
  if (cache) headers["Cache-Control"] = cache;
  return headers;
}

// The request's path and query. `null` when the request target cannot be read (the caller answers 400 instead of
// throwing inside the request handler). A target that starts with a slash is a path on this server, so it is put
// after an origin: read as a relative URL, `//create` would be a host called "create" with the path `/`.
export function parseRequestUrl(reqUrl) {
  try {
    const target = String(reqUrl);
    const url = target.startsWith("/") ? new URL("http://127.0.0.1" + target) : new URL(target);
    return { pathname: url.pathname, search: url.search };
  } catch {
    return null;
  }
}

// Location for a directory asked for without its trailing slash. A path can reach here starting with two slashes
// (`/.//create` parses to `//create`); a Location of `//create/` is a protocol-relative address, which a browser
// follows to another site called "create". Leading slashes and backslashes collapse to one, so Location is always a
// path on this server.
export function directoryRedirect(pathname, search = "") {
  const rest = String(pathname).replace(/^[/\\]+/, "");
  return "/" + (rest ? rest + "/" : "") + (search || "");
}

// Turn a URL path into a file path inside `root`, or null if it would escape `root`.
export function resolveInside(root, pathname) {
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

// The file's path inside `root`, with forward slashes, for cacheControlFor.
export function relInside(root, file) {
  return path.relative(root, file).split(path.sep).join("/");
}
