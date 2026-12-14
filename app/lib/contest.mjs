// A Contest Brief: one writing contest as a small record the studio can check. Pure: no browser API, no storage, no
// network and no model calls, so the Node tests import it (npm run test:contest). The writer fills it in by hand from
// the contest page (no scraping); app/lib/schedule.mjs reads it to plan the 100,000 words. Concept page:
// docs/concepts/contest-brief.md. Plan: docs/plans/2026-12-13-contest-brief-and-schedule/plan.md.
//
// The brief:
//   { name, genre, requiredElements[], forbiddenElements[], disqualifiers[], contentRating, wordTarget,
//     episodeWords: { min, max, hardMin, hardMax }, dates: { opens, joinBy, wordsBy, results }, judging[],
//     rubric: { layout, items: [{ section, text }] }, premises[], prizes[], sourceUrl, readOn }
// Dates are ISO calendar dates ("2027-01-29"), never times. Lists hold plain text.
//
// createBrief fills what is missing with the defaults below and tidies text (trimmed, blank list entries dropped). It
// never repairs a value of the wrong kind: a wordTarget of "lots" or a rating it does not know is kept as given, so
// validateBrief can say what is wrong instead of a default hiding it.

export const CONTENT_RATINGS = Object.freeze(["explicit_forbidden", "adult_permitted", "unstated"]);

// The rubric layouts seen on the contest pages, and the checkpoints each one has.
export const RUBRIC_LAYOUTS = Object.freeze({
  hour1_hour5: Object.freeze(["hour1", "hour5"]),
  chapter1_chapter5_hour5: Object.freeze(["chapter1", "chapter5", "hour5"]),
  none: Object.freeze([]),
});

// Platform figures every contest read carries: 100,000 published words; 1,500 to 1,800 words an episode advised,
// 1,000 to 5,000 allowed (the advice is the platform's; only the hard limits are enforced by it).
export const DEFAULT_WORD_TARGET = 100000;
export const DEFAULT_EPISODE_WORDS = Object.freeze({ min: 1500, max: 1800, hardMin: 1000, hardMax: 5000 });

const LIST_FIELDS = ["requiredElements", "forbiddenElements", "disqualifiers", "judging", "premises", "prizes"];
const DATE_FIELDS = ["opens", "joinBy", "wordsBy", "results"];
const DATE_WORDS = { opens: "the opening date", joinBy: "the join-by date", wordsBy: "the date the words are due", results: "the results date" };
const BAND_WORDS = { min: "advised minimum", max: "advised maximum", hardMin: "allowed minimum", hardMax: "allowed maximum" };
export const SECTION_WORDS = Object.freeze({ hour1: "Hour 1", hour5: "Hour 5", chapter1: "Chapter 1", chapter5: "Chapter 5" });
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const own = (o, k) => isObject(o) && Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined && o[k] !== null;
const tidy = (v) => (typeof v === "string" ? v.trim() : v);

// ---------- dates ----------

// True for a real calendar date written YYYY-MM-DD (2028-02-29 yes, 2027-02-29 no).
export function isIsoDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

// "2027-01-29" -> "29 Jan 2027". Not a date: returned as it is.
export function readableDate(s) {
  if (!isIsoDate(s)) return String(s);
  const [y, m, d] = s.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

// 100000 -> "100,000". Fixed separators so the text never depends on the machine's locale.
export function groupDigits(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return String(n);
  const sign = n < 0 ? "-" : "";
  const [whole, frac] = String(Math.abs(n)).split(".");
  return sign + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? "." + frac : "");
}

// ---------- createBrief ----------

function tidyList(v) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) return v; // kept, and reported by validateBrief
  return v.map(tidy).filter((x) => !(typeof x === "string" && x === ""));
}

// A word count as given: numbers stay, "100,000" becomes 100000, anything else is kept for the validator.
function tidyCount(v) {
  if (typeof v === "string" && /^\s*\d[\d,]*\s*$/.test(v)) return Number(v.replace(/[\s,]/g, ""));
  return v;
}

function tidyDate(v) {
  const t = tidy(v);
  return t === undefined || t === null || t === "" ? null : t;
}

function tidyRubric(r) {
  if (r === undefined || r === null) return { layout: "none", items: [] };
  if (!isObject(r)) return r;
  const items = r.items === undefined || r.items === null ? [] : Array.isArray(r.items)
    ? r.items
      .map((it) => (isObject(it) ? { section: tidy(it.section) ?? "", text: tidy(it.text) ?? "" } : it))
      .filter((it) => !(isObject(it) && it.section === "" && it.text === ""))
    : r.items;
  return { layout: own(r, "layout") ? tidy(r.layout) : "none", items };
}

// A normalised brief from what the writer typed. Missing fields take the defaults; the input is not changed.
export function createBrief(input = {}) {
  const src = isObject(input) ? input : {};
  const band = isObject(src.episodeWords) ? src.episodeWords : {};
  const dates = isObject(src.dates) ? src.dates : {};
  const brief = {
    name: typeof src.name === "string" ? src.name.trim() : "",
    genre: typeof src.genre === "string" ? src.genre.trim() : "",
    contentRating: own(src, "contentRating") && tidy(src.contentRating) !== "" ? tidy(src.contentRating) : "unstated",
    wordTarget: own(src, "wordTarget") ? tidyCount(src.wordTarget) : DEFAULT_WORD_TARGET,
    episodeWords: {
      min: own(band, "min") ? tidyCount(band.min) : DEFAULT_EPISODE_WORDS.min,
      max: own(band, "max") ? tidyCount(band.max) : DEFAULT_EPISODE_WORDS.max,
      hardMin: own(band, "hardMin") ? tidyCount(band.hardMin) : DEFAULT_EPISODE_WORDS.hardMin,
      hardMax: own(band, "hardMax") ? tidyCount(band.hardMax) : DEFAULT_EPISODE_WORDS.hardMax,
    },
    dates: Object.fromEntries(DATE_FIELDS.map((k) => [k, tidyDate(dates[k])])),
    rubric: tidyRubric(src.rubric),
    sourceUrl: typeof src.sourceUrl === "string" ? src.sourceUrl.trim() : "",
    readOn: tidyDate(src.readOn),
  };
  for (const k of LIST_FIELDS) brief[k] = tidyList(src[k]);
  // prizes: kept so the writer can weigh whether a contest is worth the pace. They are for the writer's decision only
  // and must never be passed into a model prompt (briefSummary leaves them out for the same reason).
  return brief;
}

// ---------- validateBrief ----------

const isCount = (n) => typeof n === "number" && Number.isInteger(n) && n > 0;

// { ok, problems }: every problem is a plain sentence the writer can act on. ok is true when there are none.
export function validateBrief(brief) {
  const problems = [];
  if (!isObject(brief)) return { ok: false, problems: ["The brief is empty: fill in the contest's name, genre and dates."] };
  const b = brief;

  if (typeof b.name !== "string" || b.name.trim() === "") problems.push("The contest needs a name.");
  if (typeof b.genre !== "string" || b.genre.trim() === "") problems.push("The contest needs a genre (a genre change removes a series from a contest).");

  if (!CONTENT_RATINGS.includes(b.contentRating)) {
    problems.push(`The content rating "${b.contentRating}" is not one the studio knows; use explicit_forbidden, adult_permitted or unstated.`);
  }

  if (!isCount(b.wordTarget)) problems.push(`The word target must be a positive whole number of words (it is ${JSON.stringify(b.wordTarget)}).`);

  // The episode length band: the advice must sit inside the platform's hard limits.
  const w = isObject(b.episodeWords) ? b.episodeWords : null;
  if (!w) problems.push("The episode length band is missing.");
  else {
    let counts = true;
    for (const k of ["min", "max", "hardMin", "hardMax"]) {
      if (!isCount(w[k])) { counts = false; problems.push(`The ${BAND_WORDS[k]} words per episode must be a positive whole number (it is ${JSON.stringify(w[k])}).`); }
    }
    if (counts) {
      if (w.hardMin > w.hardMax) problems.push(`The allowed episode length runs backwards: ${groupDigits(w.hardMin)} is more than ${groupDigits(w.hardMax)}.`);
      if (w.min > w.max) problems.push(`The advised episode length runs backwards: ${groupDigits(w.min)} is more than ${groupDigits(w.max)}.`);
      if (w.min < w.hardMin) problems.push(`The advised minimum of ${groupDigits(w.min)} words is below the allowed minimum of ${groupDigits(w.hardMin)}.`);
      if (w.max > w.hardMax) problems.push(`The advised maximum of ${groupDigits(w.max)} words is above the allowed maximum of ${groupDigits(w.hardMax)}.`);
    }
  }

  // Dates: each a real date; join-by and words-due are needed to plan; the four in order.
  const d = isObject(b.dates) ? b.dates : {};
  const good = {};
  for (const k of DATE_FIELDS) {
    const v = d[k];
    if (v === null || v === undefined || v === "") continue;
    if (isIsoDate(v)) good[k] = v;
    else problems.push(`${cap(DATE_WORDS[k])} "${v}" is not a date; write it as YYYY-MM-DD.`);
  }
  if (!d.joinBy) problems.push("The contest needs its join-by date (the last day to enter).");
  if (!d.wordsBy) problems.push("The contest needs the date the words are due.");
  // The dates given, in the order they must fall (opens, joinBy, wordsBy, results); each step back is named once.
  // The same day twice is allowed. ISO dates compare correctly as text.
  const given = DATE_FIELDS.filter((k) => good[k]);
  for (let i = 1; i < given.length; i++) {
    const a = given[i - 1];
    const z = given[i];
    if (good[a] <= good[z]) continue;
    if (a === "joinBy" && z === "wordsBy") {
      problems.push(`The join-by date (${readableDate(good.joinBy)}) is after the date the words are due (${readableDate(good.wordsBy)}).`);
    } else {
      problems.push(`The dates are out of order: ${DATE_WORDS[a]} (${readableDate(good[a])}) comes after ${DATE_WORDS[z]} (${readableDate(good[z])}).`);
    }
  }
  if (b.readOn !== null && b.readOn !== undefined && b.readOn !== "" && !isIsoDate(b.readOn)) {
    problems.push(`The date the contest page was read "${b.readOn}" is not a date; write it as YYYY-MM-DD.`);
  }

  // Lists of text.
  const LIST_WORDS = { requiredElements: "Required elements", forbiddenElements: "Forbidden elements", disqualifiers: "Disqualifiers", judging: "Judging notes", premises: "Premises", prizes: "Prizes" };
  for (const k of LIST_FIELDS) {
    const v = b[k];
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) problems.push(`${LIST_WORDS[k]} must be a list of text.`);
  }
  if (Array.isArray(b.requiredElements) && Array.isArray(b.forbiddenElements)) {
    const forbidden = new Set(b.forbiddenElements.filter((x) => typeof x === "string").map((x) => x.toLowerCase()));
    for (const r of b.requiredElements) {
      if (typeof r === "string" && forbidden.has(r.toLowerCase())) problems.push(`"${r}" is listed as both required and forbidden.`);
    }
  }

  // The rubric: a known layout, and every checklist item under one of its checkpoints.
  const r = b.rubric;
  if (!isObject(r)) problems.push("The rubric is missing (use layout none when the contest has no checklist).");
  else if (!Object.prototype.hasOwnProperty.call(RUBRIC_LAYOUTS, r.layout)) {
    problems.push(`The rubric layout "${r.layout}" is not one the studio knows; use hour1_hour5, chapter1_chapter5_hour5 or none.`);
  } else if (!Array.isArray(r.items)) problems.push("The rubric items must be a list.");
  else {
    const sections = RUBRIC_LAYOUTS[r.layout];
    if (r.layout === "none" && r.items.length) problems.push("The rubric has checklist items but its layout is none; pick the layout the contest uses.");
    else {
      r.items.forEach((it, i) => {
        if (!isObject(it) || typeof it.text !== "string" || it.text.trim() === "") problems.push(`Rubric item ${i + 1} needs its text.`);
        else if (!sections.includes(it.section)) {
          problems.push(`Rubric item ${i + 1} ("${it.text}") belongs to no checkpoint of this layout; use ${sections.join(" or ")}.`);
        }
      });
    }
  }

  if (typeof b.sourceUrl !== "string") problems.push("The contest page address must be text.");
  else if (b.sourceUrl !== "" && !/^https?:\/\//i.test(b.sourceUrl)) problems.push("The contest page address should start with http:// or https://.");

  return { ok: problems.length === 0, problems };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// "a", "a and b", "a, b and c".
export function joinList(items) {
  const xs = items.filter((x) => typeof x === "string" && x !== "");
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

// ---------- briefSummary ----------

export const RATING_SENTENCE = Object.freeze({
  explicit_forbidden: "Explicit sexual content is not allowed.",
  adult_permitted: "Adult content is permitted within the contest's own rules.",
  unstated: "The contest page does not state a content rating.",
});

// A few plain sentences for a card, as an array (one sentence each). Prizes are left out on purpose: the brief keeps
// them for the writer's decision, and this text may one day travel to the co-writer.
export function briefSummary(brief) {
  const b = isObject(brief) ? brief : createBrief({});
  const out = [];
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim() : "This contest";
  out.push(typeof b.genre === "string" && b.genre.trim() ? `${name} is a ${b.genre.trim()} contest.` : `${name} has no genre yet.`);

  const d = isObject(b.dates) ? b.dates : {};
  const target = isCount(b.wordTarget) ? `${groupDigits(b.wordTarget)} words` : "the word target";
  const parts = [];
  if (isIsoDate(d.joinBy)) parts.push(`join by ${readableDate(d.joinBy)}`);
  parts.push(isIsoDate(d.wordsBy) ? `publish ${target} by ${readableDate(d.wordsBy)}` : `publish ${target} (no due date yet)`);
  if (isIsoDate(d.results)) parts.push(`results ${readableDate(d.results)}`);
  out.push(cap(parts.join("; ")) + ".");

  const w = isObject(b.episodeWords) ? b.episodeWords : null;
  if (w && [w.min, w.max, w.hardMin, w.hardMax].every(isCount)) {
    out.push(`Episodes of ${groupDigits(w.min)} to ${groupDigits(w.max)} words are advised; ${groupDigits(w.hardMin)} to ${groupDigits(w.hardMax)} are allowed.`);
  }
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x !== "") : []);
  if (list(b.requiredElements).length) out.push(`Required: ${joinList(list(b.requiredElements))}.`);
  if (list(b.forbiddenElements).length) out.push(`Not allowed: ${joinList(list(b.forbiddenElements))}.`);
  if (list(b.disqualifiers).length) out.push(`Breaking any of these removes the entry: ${joinList(list(b.disqualifiers))}.`);
  out.push(RATING_SENTENCE[b.contentRating] || RATING_SENTENCE.unstated);

  const r = isObject(b.rubric) ? b.rubric : { layout: "none", items: [] };
  const sections = RUBRIC_LAYOUTS[r.layout];
  if (sections && sections.length) {
    const n = Array.isArray(r.items) ? r.items.length : 0;
    out.push(`Rubric checkpoints: ${joinList(sections.map((s) => SECTION_WORDS[s]))} (${n} checklist ${n === 1 ? "item" : "items"}).`);
  } else out.push("The contest has no rubric checklist.");
  return out;
}

// ---------- the brief as the co-writer reads it ----------

// Every field of the brief except prizes, which are for the writer's decision only. The connector's get_contest_brief
// builds its brief from this list (docs/decisions/0004-contest-brief-through-the-connector.md), so a field added to
// the brief later stays away from the co-writer until someone adds it here on purpose.
export const COWRITER_FIELDS = Object.freeze(["name", "genre", "requiredElements", "forbiddenElements", "disqualifiers", "contentRating", "wordTarget", "episodeWords", "dates", "judging", "rubric", "premises", "sourceUrl", "readOn"]);

export function briefForCoWriter(brief) {
  if (!isObject(brief)) return null;
  const out = {};
  for (const k of COWRITER_FIELDS) if (Object.prototype.hasOwnProperty.call(brief, k)) out[k] = brief[k];
  return out;
}
