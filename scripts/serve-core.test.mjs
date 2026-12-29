// Checks the static server's pure rules (scripts/serve-core.mjs): cache headers, the security headers, the directory
// redirect (never a protocol-relative Location), the request parse, the path check and the main-module check. Run: npm run test:serve
import path from "node:path";
import {
  TYPES, OCTET, SECURITY_HEADERS, IMMUTABLE, NO_CACHE,
  typeFor, cacheControlFor, responseHeaders, parseRequestUrl, directoryRedirect, resolveInside, relInside, isMainModule,
} from "./serve-core.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);

try {
  // Content types
  check(typeFor("index.html") === TYPES[".html"], "html is text/html");
  check(typeFor("A.JS") === TYPES[".js"], "the extension is matched without regard to case");
  check(typeFor("file.unknown") === OCTET, "an unknown extension is application/octet-stream");

  // Cache-Control for a 200 file
  check(cacheControlFor("_next/static/chunks/app-1a2b3c.js") === IMMUTABLE, "a hashed file under _next/static/ is immutable");
  check(cacheControlFor("_next/static/css/x.css") === IMMUTABLE, "hashed css is immutable");
  check(IMMUTABLE.includes("immutable") && IMMUTABLE.includes("max-age=31536000"), "immutable means a year and immutable", IMMUTABLE);
  check(cacheControlFor("index.html") === NO_CACHE, "the home page is no-cache");
  check(cacheControlFor("create/dashboard/index.html") === NO_CACHE, "a nested page is no-cache");
  check(cacheControlFor("404.html") === NO_CACHE, "the 404 page is no-cache");
  check(cacheControlFor("art/hero.png") === NO_CACHE, "unhashed artwork is no-cache");
  check(cacheControlFor("create/dashboard/index.txt") === NO_CACHE, "a Next page-data file (.txt) is no-cache");
  check(cacheControlFor("index.txt") === NO_CACHE, "the top page-data file is no-cache");
  check(cacheControlFor("_next/data/build/index.txt") === NO_CACHE, "page data outside _next/static/ is no-cache");
  check(cacheControlFor("_next/static") === NO_CACHE, "the folder name alone is not a hashed file");
  check(cacheControlFor("_next/data/x.json") === NO_CACHE, "only _next/static/ is immutable, not all of _next/");
  check(cacheControlFor("x/_next/static/y.js") === NO_CACHE, "_next/static/ must be at the top of out/");
  check(cacheControlFor("_next/static/page.html") === IMMUTABLE, "anything under _next/static/ is hashed, even html");

  // Every response
  const ok = responseHeaders({ status: 200, type: TYPES[".js"], length: 10, rel: "_next/static/a.js" });
  check(ok["X-Content-Type-Options"] === "nosniff", "nosniff on a 200");
  check(ok["Referrer-Policy"] === SECURITY_HEADERS["Referrer-Policy"], "Referrer-Policy on a 200");
  check(SECURITY_HEADERS["Referrer-Policy"] === "strict-origin-when-cross-origin", "the referrer policy never blanks Origin", SECURITY_HEADERS["Referrer-Policy"]);
  check(ok["Cache-Control"] === IMMUTABLE && ok["Content-Length"] === 10 && ok["Content-Type"] === TYPES[".js"], "a 200 carries type, length and its cache rule", show(ok));
  const png = responseHeaders({ status: 200, type: TYPES[".png"], length: 1, rel: "art/a.png" });
  check(png["Cache-Control"] === NO_CACHE, "unhashed artwork 200 is no-cache", show(png));
  const data = responseHeaders({ status: 200, type: TYPES[".txt"], length: 1, rel: "create/dashboard/index.txt" });
  check(data["Cache-Control"] === NO_CACHE, "a page-data .txt 200 is no-cache", show(data));
  const html = responseHeaders({ status: 200, type: TYPES[".html"], length: 1, rel: "index.html" });
  check(html["Cache-Control"] === NO_CACHE, "html 200 is no-cache");
  for (const status of [301, 400, 404, 405]) {
    const h = responseHeaders({ status, type: "text/plain; charset=utf-8", length: 0, rel: "_next/static/a.js" });
    check(h["Cache-Control"] === NO_CACHE && h["X-Content-Type-Options"] === "nosniff", `a ${status} is no-cache with nosniff`, show(h));
  }

  // The directory redirect
  check(directoryRedirect("/create", "") === "/create/", "adds the trailing slash");
  check(directoryRedirect("/create/dashboard", "?x=1") === "/create/dashboard/?x=1", "keeps the query");
  const odd = parseRequestUrl("/.//create");
  check(odd && odd.pathname === "//create", "/.//create parses to //create (the case being fixed)", show(odd));
  check(directoryRedirect(odd.pathname, odd.search) === "/create/", "/.//create redirects to /create/, not //create/");
  check(directoryRedirect("///create", "") === "/create/", "three slashes collapse to one");
  check(directoryRedirect("/\\create", "") === "/create/", "a leading backslash collapses too");
  check(directoryRedirect("/\\/\\create", "?q") === "/create/?q", "mixed slashes and backslashes collapse");
  const traversal = parseRequestUrl("/create/..//create");
  check(directoryRedirect(traversal.pathname, traversal.search) === "/create/", "/create/..//create redirects to /create/");
  for (const p of ["//create", "///a", "//evil.example", "/\\evil.example", "\\\\evil.example", "/", "//", ""]) {
    const loc = directoryRedirect(p, "");
    check(loc.startsWith("/") && !loc.startsWith("//") && !loc.startsWith("/\\"), `Location for ${show(p)} is a path on this server`, loc);
  }
  check(directoryRedirect("//evil.example", "") === "/evil.example/", "//evil.example becomes a local path");
  check(directoryRedirect("/a//b", "") === "/a//b/", "only leading slashes collapse; the rest of the path is as asked");

  // The request parse
  check(show(parseRequestUrl("/create/episode/?n=2")) === show({ pathname: "/create/episode/", search: "?n=2" }), "path and query");
  check(parseRequestUrl("http://[") === null, "an unreadable target is null (answered 400, not thrown)");
  check(parseRequestUrl("*") === null, "the asterisk target is null");
  check(parseRequestUrl("//create")?.pathname === "//create", "//create is a path here, not a host called create", show(parseRequestUrl("//create")));
  check(parseRequestUrl("//evil.example/x")?.pathname === "//evil.example/x", "//evil.example/x stays a path", show(parseRequestUrl("//evil.example/x")));
  check(parseRequestUrl("/\\create")?.pathname === "//create", "a backslash reads as a slash", show(parseRequestUrl("/\\create")));
  check(parseRequestUrl("http://example.test/create?a=1")?.pathname === "/create", "an absolute-form target gives its path", show(parseRequestUrl("http://example.test/create?a=1")));
  check(parseRequestUrl("/a/../b")?.pathname === "/b", "dot segments are resolved", show(parseRequestUrl("/a/../b")));

  // The path check
  const root = path.resolve("/srv/out");
  check(resolveInside(root, "/index.html") === path.join(root, "index.html"), "a file inside out/");
  check(resolveInside(root, "/") === root, "the root itself");
  check(resolveInside(root, "/../secret") === path.join(root, "secret"), "../ cannot climb above out/ (normalised inside)");
  check(resolveInside(root, "/%2e%2e/%2e%2e/etc/passwd") === path.join(root, "etc", "passwd"), "encoded ../ stays inside out/");
  check(resolveInside(root, "/a%00b") === null, "a NUL byte is refused");
  check(resolveInside(root, "/%E0%A4%A") === null, "a broken escape is refused");
  check(resolveInside(root, "/..\\..\\x") === path.join(root, "x"), "backslashes are treated as slashes");
  check(relInside(root, path.join(root, "_next", "static", "a.js")) === "_next/static/a.js", "relInside uses forward slashes");

  // Is this module the program being run (also through a link)
  const script = path.resolve("/srv/app/scripts/serve.mjs");
  const link = path.resolve("/srv/link/scripts/serve.mjs");
  const real = (p) => (p === link ? script : p);
  const broken = () => { throw new Error("ENOENT"); };
  check(isMainModule(script, script, real) === true, "the same path is the main module");
  check(isMainModule(link, script, real) === true, "a link to the script is the main module (the realpaths match)");
  check(isMainModule(path.resolve("/srv/app/scripts/other.mjs"), script, real) === false, "another script is not the main module");
  check(isMainModule(undefined, script, real) === false, "no argv[1] (node -e, a REPL) is not the main module");
  check(isMainModule(link, script, broken) === false, "a path that cannot be resolved is compared as given (the link differs)");
  check(isMainModule(script, script, broken) === true, "an unresolvable path equal to the script still matches");
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
