// Browser smoke for the built studio, run by scripts/harness.mjs (npm run test:harness), which sets HARNESS_BASE (the
// studio) and HARNESS_LINK (a connector on a spare port with a temporary data folder). It checks the server's headers
// and redirect, then opens /, /create/dashboard/, /create/contest/ and /create/episode/?n=1 in headless Chrome:
// no page errors, no failed same-origin requests, the Contest brief card (empty, then with a saved brief), the
// contest form, the STATE tab, and the editor's link reaching the connector.
// Browser: HARNESS_CHROME (a path), else installed Google Chrome (channel "chrome"), else Playwright's Chromium
// (npx playwright-core install chromium). None found: SKIP and exit 0 on this computer, FAIL under CI.
import http from "node:http";
import { chromium } from "playwright-core";
import { createBrief } from "../app/lib/contest.mjs";
import { briefCard, localDate, TITLE } from "../app/lib/brief-card.mjs";
import { KEYS } from "../app/lib/store-core.mjs";

const BASE = process.env.HARNESS_BASE;
const LINK = process.env.HARNESS_LINK;
const CI = Boolean(process.env.CI);
if (!BASE || !LINK) {
  console.log("FAIL  run this through npm run test:harness (HARNESS_BASE and HARNESS_LINK are not set)");
  process.exit(1);
}

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A raw request, so the path goes out exactly as written (fetch would normalise "/./").
const raw = (path) => new Promise((resolve, reject) => {
  const u = new URL(BASE);
  http.get({ host: u.hostname, port: u.port, path }, (res) => { res.resume(); res.on("end", () => resolve({ status: res.statusCode, headers: res.headers })); }).on("error", reject);
});

// The seeded story: two episodes, a storyboard and (later) the reference Contest Brief from brief-card.test.mjs.
const now = new Date().toISOString();
const ep = (id, title, text) => ({ id, title, text, status: { status: "draft", publishedAt: null }, plan: null, beat: "", arc: 0, createdAt: now, updatedAt: now });
const EP1 = "Mara counted the boats twice before the tide turned.";
const DOC = { schema: 2, episodes: [ep("ep-harness-1", "One", EP1), ep("ep-harness-2", "Two", "The second episode.")], currentEpisodeId: "ep-harness-1", migratedAt: null };
const BOARD = { name: "The Pier", answers: { idea: "A swimmer hides a fortune.", characters: "Mara, a lifeguard.", cast: "Mara; Theo.", world: "A seaside town.", tone: "Warm, tense.", themes: "Trust." } };
const BRIEF = createBrief({
  name: "The Billionaire Next Door", genre: "Drama",
  dates: { opens: "2026-10-29", joinBy: "2026-12-29", wordsBy: "2027-01-29", results: "2027-03-02" },
  prizes: ["1st $2,000", "2nd $1,200", "3rd $800"],
  requiredElements: ["the Secret Billionaire trope"],
  rubric: { layout: "chapter1_chapter5_hour5", items: [{ section: "chapter1", text: "A humiliation in Chapter 1" }] },
});

let browser = null;
try {
  // 1. The server, without a browser.
  const home = await fetch(BASE + "/");
  const html = await home.text();
  check(home.status === 200, "GET / is 200", home.status);
  check(home.headers.get("cache-control") === "no-cache", "the home page is no-cache", home.headers.get("cache-control"));
  check(home.headers.get("x-content-type-options") === "nosniff", "nosniff on the home page");
  check(home.headers.get("referrer-policy") === "strict-origin-when-cross-origin", "Referrer-Policy on the home page", home.headers.get("referrer-policy"));
  const asset = html.match(/\/_next\/static\/[^"'\s)]+\.js/);
  check(!!asset, "the home page names a script under /_next/static/");
  if (asset) {
    const a = await fetch(BASE + asset[0]);
    await a.arrayBuffer();
    check(a.status === 200 && /immutable/.test(a.headers.get("cache-control") || ""), "a /_next/static/ script is cached as immutable", `${a.status} ${a.headers.get("cache-control")}`);
  }
  for (const p of ["/.//create", "//create", "/create"]) {
    const r = await raw(p);
    check(r.status === 301 && r.headers.location === "/create/", `${p} redirects to /create/`, `${r.status} ${r.headers.location}`);
  }

  // 2. The browser.
  const tries = [
    ...(process.env.HARNESS_CHROME ? [["HARNESS_CHROME", { executablePath: process.env.HARNESS_CHROME }]] : []),
    ["Google Chrome", { channel: "chrome" }],
    ["Playwright Chromium", {}],
  ];
  const why = [];
  for (const [name, opts] of tries) {
    try { browser = await chromium.launch({ headless: true, ...opts }); console.log(`smoke: browser ${name} ${browser.version()}`); break; } catch (e) { why.push(`${name}: ${String(e.message).split("\n")[0]}`); }
  }
  if (!browser) {
    const message = "no browser for the smoke (install Google Chrome, or run npx playwright-core install chromium); " + why.join("; ");
    if (CI) { check(false, message); throw new Error("no browser"); }
    console.log(`SKIP  ${message}`);
    console.log(`\n${passed} passed, ${failed} failed, browser checks skipped`);
    process.exit(failed ? 1 : 0);
  }

  const ctx = await browser.newContext();
  const errors = [];
  const badResponses = [];
  ctx.on("page", (p) => {
    p.on("pageerror", (e) => errors.push(`${new URL(p.url()).pathname}: ${e.message}`));
    p.on("response", (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) badResponses.push(`${r.status()} ${r.url().slice(BASE.length)}`); });
  });
  const page = await ctx.newPage();
  const open = async (path) => { const r = await page.goto(BASE + path, { waitUntil: "load" }); await page.waitForLoadState("networkidle").catch(() => {}); return r; };

  // Home
  let r = await open("/");
  check(r.status() === 200, "/ opens", r.status());
  check(await page.locator("h1.hero-title").count() === 1, "/ shows the hero title");

  // Dashboard, no brief yet
  await page.evaluate(() => localStorage.clear());
  r = await open("/create/dashboard/");
  check(r.status() === 200, "/create/dashboard/ opens", r.status());
  const card = page.locator(".dash-contest").first();
  await card.waitFor({ timeout: 15000 }).catch(() => {});
  check(await card.isVisible(), "the Contest brief card renders");
  check(/\bnone\b/.test(await card.getAttribute("class") || ""), "with no brief the card is in its empty state", await card.getAttribute("class"));
  check((await card.locator(".dash-title").textContent())?.trim() === TITLE, "the card's title", await card.locator(".dash-title").textContent());
  check((await card.locator(".dash-go").textContent())?.trim() === "Set up brief", "the card offers Set up brief", await card.locator(".dash-go").textContent());

  // Seed the story, the brief and the link to the harness connector, then the dashboard again
  await page.evaluate(({ K, DOC, BOARD, BRIEF, LINK }) => {
    localStorage.setItem(K.series, JSON.stringify(DOC));
    localStorage.setItem(K.storyboard, JSON.stringify(BOARD));
    localStorage.setItem(K.contest, JSON.stringify(BRIEF));
    localStorage.setItem(K.laserSeen, "1");
    localStorage.setItem(K.tipSeen, "1");
    localStorage.setItem(K.assistantLink, "1");
    localStorage.setItem(K.linkUrl, LINK);
  }, { K: KEYS, DOC, BOARD, BRIEF, LINK });
  const expected = briefCard({ brief: BRIEF, series: DOC, today: localDate(new Date()) });
  await open("/create/dashboard/");
  await page.locator(".dash-contest").first().waitFor({ timeout: 15000 }).catch(() => {});
  const cls = (await page.locator(".dash-contest").first().getAttribute("class")) || "";
  check(new RegExp(`\\b${expected.state}\\b`).test(cls), `with the saved brief the card is "${expected.state}"`, cls);
  const lines = await page.locator(".dash-contest .contest-lines li").allTextContents();
  check(lines.length > 0 && lines[0] === expected.lines[0], "the card's first line matches briefCard", show({ page: lines[0], expected: expected.lines[0] }));
  check(!lines.join(" ").includes("$2,000"), "no prize on the card");

  // Contest page
  r = await open("/create/contest/");
  check(r.status() === 200, "/create/contest/ opens", r.status());
  check((await page.locator("h1").first().textContent())?.trim() === "Contest brief", "the contest page heading");
  await page.locator("#cb-name").waitFor({ timeout: 15000 }).catch(() => {});
  check(await page.locator("#cb-name").inputValue().catch(() => null) === BRIEF.name, "the contest form shows the saved brief's name", await page.locator("#cb-name").inputValue().catch((e) => e.message));

  // Episode editor: the STATE tab, and the link sending the episode to the connector
  r = await open("/create/episode/?n=1");
  check(r.status() === 200, "/create/episode/?n=1 opens", r.status());
  await page.locator("#ep-text").waitFor({ timeout: 15000 }).catch(() => {});
  check(await page.locator("#ep-text").inputValue().catch(() => null) === EP1, "the editor shows Episode 1's text");
  const stateTab = page.getByRole("tab", { name: /STATE/ });
  check(await stateTab.count() === 1, "the STATE tab is there");
  if (await stateTab.count()) await stateTab.click();
  const heads = await page.locator(".ledger-h").allTextContents();
  check(heads.includes("Character and power state") && heads.includes("Open threads"), "the STATE tab renders its two sections", show(heads));
  let got = null;
  for (let i = 0; i < 60 && got !== EP1; i++) {
    const s = await fetch(LINK, { headers: { "x-storyline": "1" } }).then((x) => x.json()).catch(() => null);
    got = s?.episodes?.find((e) => e.id === "ep-harness-1")?.text ?? null;
    if (got !== EP1) await sleep(250);
  }
  check(got === EP1, "the editor's link sent Episode 1 to the harness connector", show(got));

  check(errors.length === 0, "no page errors on any page", errors.join(" | "));
  check(badResponses.length === 0, "no failed same-origin requests", badResponses.join(" | "));
} catch (e) {
  if (e.message !== "no browser") check(false, "smoke ran to the end", e.stack);
} finally {
  if (browser) await browser.close().catch(() => {});
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
