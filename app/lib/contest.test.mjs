// Checks the Contest Brief (app/lib/contest.mjs): the defaults createBrief fills in, the tidying it does and the values
// it refuses to repair, every problem validateBrief can report, and the sentences briefSummary writes for a card.
// Figures come from the contest-to-100K roadmap notes (The Billionaire Next Door, read in full; An Academy Of Rivals
// and the adult-content contest from the full read of all 50) or are computed examples. Run: npm run test:contest
import { isDeepStrictEqual } from "node:util";
import {
  createBrief, validateBrief, briefSummary, briefForCoWriter, isIsoDate, readableDate, groupDigits, joinList,
  COWRITER_FIELDS, CONTENT_RATINGS, RUBRIC_LAYOUTS, DEFAULT_WORD_TARGET, DEFAULT_EPISODE_WORDS,
} from "./contest.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const same = isDeepStrictEqual;
const show = (v) => JSON.stringify(v);

// The reference contest, as the roadmap and its contest notes record it.
const BILLIONAIRE = {
  name: "The Billionaire Next Door",
  genre: "Drama",
  requiredElements: ["the Secret Billionaire trope", "dramatic status reversals", "a modern setting with no magic"],
  forbiddenElements: ["magic", "supernatural powers", "cultivation", "fantasy systems", "mystical artifacts"],
  judging: ["theme fit", "retention against platform benchmarks", "steady publishing", "series length"],
  rubric: {
    layout: "chapter1_chapter5_hour5",
    items: [
      { section: "chapter1", text: "A specific, personal, hierarchy-tied humiliation in Chapter 1" },
      { section: "chapter5", text: "By Episode 5 the new resource already affects decisions" },
      { section: "hour5", text: "A new, bigger second-half goal" },
    ],
  },
  premises: ["scholarship-student heir", "delivery rider inheriting a supermarket chain", "accountant as secret investor", "waste-management founder", "undercover warehouse founder", "coder denied credit", "repair-shop youngest son", "waiter turned caterer"],
  prizes: ["1st $2,000", "2nd $1,200", "3rd $800"],
  dates: { opens: "2026-10-29", joinBy: "2026-12-29", wordsBy: "2027-01-29", results: "2027-03-02" },
  sourceUrl: "https://sherpa.pocketfm.com/contest-details/1841e073e599bb61ce263777cbe41a07",
  readOn: "2026-12-04",
};
const DATES = BILLIONAIRE.dates;
const valid = (over = {}) => createBrief({ ...BILLIONAIRE, ...over });
const problemsOf = (over) => validateBrief(valid(over)).problems;
const has = (problems, re) => problems.some((p) => re.test(p));

try {
  // ---------- createBrief: defaults ----------
  const empty = createBrief({});
  check(empty.wordTarget === 100000 && DEFAULT_WORD_TARGET === 100000, "the word target defaults to 100,000", show(empty.wordTarget));
  check(same(empty.episodeWords, { min: 1500, max: 1800, hardMin: 1000, hardMax: 5000 }) && same(DEFAULT_EPISODE_WORDS, empty.episodeWords),
    "episode words default to 1,500 to 1,800 advised and 1,000 to 5,000 allowed", show(empty.episodeWords));
  check(empty.contentRating === "unstated", "the content rating defaults to unstated", show(empty.contentRating));
  check(same(empty.rubric, { layout: "none", items: [] }), "the rubric defaults to layout none with no items", show(empty.rubric));
  check(["requiredElements", "forbiddenElements", "disqualifiers", "judging", "premises", "prizes"].every((k) => same(empty[k], [])), "every list defaults to empty");
  check(same(empty.dates, { opens: null, joinBy: null, wordsBy: null, results: null }) && empty.readOn === null && empty.sourceUrl === "" && empty.name === "" && empty.genre === "",
    "dates default to null and text to empty", show(empty));
  check(same(createBrief(), empty) && same(createBrief(null), empty) && same(createBrief("nonsense"), empty), "no input, null or a non-object all give the empty brief");
  check(same(createBrief({ episodeWords: { min: 1600 } }).episodeWords, { min: 1600, max: 1800, hardMin: 1000, hardMax: 5000 }), "a partly filled band keeps the defaults for the rest");

  // ---------- createBrief: tidying, and what it will not repair ----------
  const messy = createBrief({ name: "  The Billionaire Next Door ", genre: " Drama", requiredElements: [" the Secret Billionaire trope ", "", "   "], dates: { joinBy: " 2026-12-29 ", wordsBy: "" }, rubric: { layout: "hour1_hour5", items: [{ section: " hour1 ", text: " a hook " }, { section: "", text: "" }] } });
  check(messy.name === "The Billionaire Next Door" && messy.genre === "Drama", "names and genres are trimmed", show([messy.name, messy.genre]));
  check(same(messy.requiredElements, ["the Secret Billionaire trope"]), "list entries are trimmed and blank ones dropped", show(messy.requiredElements));
  check(messy.dates.joinBy === "2026-12-29" && messy.dates.wordsBy === null, "dates are trimmed and a blank date is null", show(messy.dates));
  check(same(messy.rubric.items, [{ section: "hour1", text: "a hook" }]), "rubric items are trimmed and an empty one dropped", show(messy.rubric.items));
  check(createBrief({ wordTarget: "100,000" }).wordTarget === 100000, "a word target typed as 100,000 becomes the number 100000");
  check(createBrief({ wordTarget: "lots" }).wordTarget === "lots" && createBrief({ contentRating: "spicy" }).contentRating === "spicy",
    "a value of the wrong kind is kept as given, for the validator to name");
  const input = JSON.parse(JSON.stringify(BILLIONAIRE));
  const before = JSON.stringify(input);
  const made = createBrief(input);
  check(JSON.stringify(input) === before && made.requiredElements !== input.requiredElements, "createBrief leaves its input alone");
  check(same(made.prizes, ["1st $2,000", "2nd $1,200", "3rd $800"]) && made.premises.length === 8, "prizes and the eight premises are kept on the brief", show(made.prizes));

  // ---------- validateBrief: a good brief ----------
  check(same(validateBrief(valid()), { ok: true, problems: [] }), "the Billionaire brief is valid", show(validateBrief(valid())));
  const academy = createBrief({
    name: "An Academy Of Rivals", genre: "Fantasy", contentRating: "explicit_forbidden",
    requiredElements: ["a supernatural academy that shapes the plot"],
    disqualifiers: ["English character names", "every episode titled", "1,500 to 1,800 words each", "no explicit sexual content or graphic gore", "structure adherence"],
    dates: DATES,
  });
  check(validateBrief(academy).ok && academy.disqualifiers.length === 5 && academy.requiredElements.length === 1,
    "disqualifiers live apart from the required elements (one contest makes its checklist an eligibility test)", show(validateBrief(academy)));
  check(CONTENT_RATINGS.every((r) => validateBrief(valid({ contentRating: r })).ok), "each of the three content ratings is accepted", show(CONTENT_RATINGS));
  check(validateBrief(valid({ dates: { ...DATES, joinBy: "2027-01-29" } })).ok, "joining on the due date itself is not out of order");
  check(validateBrief(valid({ dates: { joinBy: DATES.joinBy, wordsBy: DATES.wordsBy } })).ok, "the opening and results dates may be left out");

  // ---------- validateBrief: every problem ----------
  const blank = validateBrief(createBrief({}));
  check(!blank.ok && has(blank.problems, /needs a name/) && has(blank.problems, /needs a genre/) && has(blank.problems, /join-by date/) && has(blank.problems, /date the words are due/),
    "an empty brief asks for a name, a genre, the join-by date and the due date", show(blank.problems));
  check(same(problemsOf({ name: "  " }), ["The contest needs a name."]), "a missing name is named", show(problemsOf({ name: "  " })));
  check(same(problemsOf({ dates: { ...DATES, joinBy: "2027-02-01" } }), ["The join-by date (1 Feb 2027) is after the date the words are due (29 Jan 2027)."]),
    "a join-by date after the due date says so in plain words", show(problemsOf({ dates: { ...DATES, joinBy: "2027-02-01" } })));
  check(same(problemsOf({ dates: { ...DATES, opens: "2026-12-30" } }), ["The dates are out of order: the opening date (30 Dec 2026) comes after the join-by date (29 Dec 2026)."]),
    "an opening date after the join-by date is out of order", show(problemsOf({ dates: { ...DATES, opens: "2026-12-30" } })));
  check(same(problemsOf({ dates: { ...DATES, results: "2027-01-28" } }), ["The dates are out of order: the date the words are due (29 Jan 2027) comes after the results date (28 Jan 2027)."]),
    "results before the due date are out of order");
  check(has(problemsOf({ dates: { ...DATES, wordsBy: "2027-02-29" } }), /date the words are due "2027-02-29" is not a date/), "29 Feb 2027 is not a date (2027 is not a leap year)");
  check(validateBrief(valid({ dates: { opens: "2027-12-01", joinBy: "2028-02-01", wordsBy: "2028-02-29" } })).ok, "29 Feb 2028 is a date (2028 is a leap year)");
  check(has(problemsOf({ dates: { ...DATES, joinBy: "29/12/2026" } }), /join-by date "29\/12\/2026" is not a date; write it as YYYY-MM-DD/), "a date in another format is refused with the format to use");
  check(same(problemsOf({ episodeWords: { min: 900, max: 1800, hardMin: 1000, hardMax: 5000 } }), ["The advised minimum of 900 words is below the allowed minimum of 1,000."]), "an advised minimum below the hard minimum is named");
  check(same(problemsOf({ episodeWords: { min: 1500, max: 5200, hardMin: 1000, hardMax: 5000 } }), ["The advised maximum of 5,200 words is above the allowed maximum of 5,000."]), "an advised maximum above the hard maximum is named");
  check(has(problemsOf({ episodeWords: { min: 1800, max: 1500 } }), /advised episode length runs backwards: 1,800 is more than 1,500/), "an advised band that runs backwards is named");
  check(has(problemsOf({ episodeWords: { hardMin: 5000, hardMax: 1000, min: 1500, max: 1800 } }), /allowed episode length runs backwards/), "hard limits that run backwards are named");
  check(has(problemsOf({ episodeWords: { min: 1500.5 } }), /advised minimum words per episode must be a positive whole number/), "a band value that is not a whole number is named");
  for (const bad of [0, -100000, 1.5, "lots"]) {
    check(has(problemsOf({ wordTarget: bad }), /word target must be a positive whole number/), `a word target of ${show(bad)} is refused`, show(problemsOf({ wordTarget: bad })));
  }
  check(same(problemsOf({ contentRating: "spicy" }), ['The content rating "spicy" is not one the studio knows; use explicit_forbidden, adult_permitted or unstated.']), "an unknown content rating is named with the three it can be");
  check(has(problemsOf({ rubric: { layout: "hour10", items: [] } }), /rubric layout "hour10" is not one the studio knows/), "an unknown rubric layout is named");
  check(has(problemsOf({ rubric: { layout: "none", items: [{ section: "hour1", text: "x" }] } }), /layout is none/), "checklist items under layout none are named");
  check(has(problemsOf({ rubric: { layout: "hour1_hour5", items: [{ section: "chapter5", text: "Stakes by Episode 5" }] } }), /Rubric item 1 \("Stakes by Episode 5"\) belongs to no checkpoint of this layout; use hour1 or hour5/),
    "a checklist item under a checkpoint its layout lacks is named");
  check(same(problemsOf({ rubric: { layout: "hour1_hour5", items: [{ section: "hour5", text: "ok" }, { section: "hour1", text: "   " }] } }), ["Rubric item 2 needs its text."]),
    "a checklist item with no text is named by its number");
  check(has(problemsOf({ requiredElements: "the Secret Billionaire trope" }), /Required elements must be a list of text/), "a list given as one piece of text is named, not split or dropped");
  check(has(problemsOf({ forbiddenElements: ["Dramatic Status Reversals"] }), /"dramatic status reversals" is listed as both required and forbidden/), "an element both required and forbidden is named (any letter case)");
  check(has(problemsOf({ sourceUrl: "sherpa.pocketfm.com/contest-details" }), /should start with http/), "a contest page address without http is named");
  check(has(problemsOf({ readOn: "4 Dec 2026" }), /page was read "4 Dec 2026" is not a date/), "a read-on date in another format is named");
  check(same(validateBrief(null), { ok: false, problems: ["The brief is empty: fill in the contest's name, genre and dates."] }), "no brief at all is one plain problem");

  // ---------- briefSummary ----------
  const lines = briefSummary(valid());
  check(Array.isArray(lines) && lines.every((l) => typeof l === "string" && /[.]$/.test(l)), "the summary is a list of sentences", show(lines));
  check(lines[0] === "The Billionaire Next Door is a Drama contest.", "the first sentence names the contest and its genre", lines[0]);
  check(lines[1] === "Join by 29 Dec 2026; publish 100,000 words by 29 Jan 2027; results 2 Mar 2027.", "the dates sentence reads in date order", lines[1]);
  check(lines.includes("Episodes of 1,500 to 1,800 words are advised; 1,000 to 5,000 are allowed."), "the length band is one sentence");
  check(lines.includes("Required: the Secret Billionaire trope, dramatic status reversals and a modern setting with no magic."), "required elements read as one list");
  check(lines.includes("Rubric checkpoints: Chapter 1, Chapter 5 and Hour 5 (3 checklist items)."), "the rubric sentence names the checkpoints and counts the items");
  check(!lines.some((l) => /\$|prize/i.test(l)), "prizes never appear in the summary", show(lines));
  const aLines = briefSummary(academy);
  check(aLines.includes("Breaking any of these removes the entry: English character names, every episode titled, 1,500 to 1,800 words each, no explicit sexual content or graphic gore and structure adherence.")
    && aLines.includes("Explicit sexual content is not allowed."), "disqualifiers and a forbidding rating each get their own sentence", show(aLines));
  check(briefSummary(valid({ contentRating: "adult_permitted" })).includes("Adult content is permitted within the contest's own rules.")
    && lines.includes("The contest page does not state a content rating."), "the other two ratings read plainly");
  check(briefSummary(createBrief({ name: "Untitled" })).includes("The contest has no rubric checklist.") && briefSummary(createBrief({}))[0] === "This contest has no genre yet.",
    "a brief with no rubric and no genre still reads plainly", show(briefSummary(createBrief({}))));

  // ---------- helpers ----------
  check(isIsoDate("2028-02-29") && !isIsoDate("2027-02-29") && !isIsoDate("2026-13-01") && !isIsoDate("2026-12-4") && !isIsoDate(20261204), "isIsoDate takes real YYYY-MM-DD dates only");
  check(readableDate("2027-03-02") === "2 Mar 2027" && readableDate("soon") === "soon", "readableDate writes 2 Mar 2027 and leaves non-dates alone");
  check(groupDigits(100000) === "100,000" && groupDigits(1650) === "1,650" && groupDigits(800) === "800", "groupDigits puts in thousands separators without the machine's locale");
  check(joinList(["a"]) === "a" && joinList(["a", "b"]) === "a and b" && joinList(["a", "b", "c"]) === "a, b and c", "lists read a, b and c");
  check(Object.isFrozen(RUBRIC_LAYOUTS) && same(Object.keys(RUBRIC_LAYOUTS), ["hour1_hour5", "chapter1_chapter5_hour5", "none"]), "the three rubric layouts are fixed");

  // ---------- the brief as the co-writer reads it (get_contest_brief, decision 0004) ----------
  const forCo = briefForCoWriter(valid());
  check(!Object.prototype.hasOwnProperty.call(forCo, "prizes") && !/\$|1st|2nd|3rd/.test(show(forCo)), "briefForCoWriter has no prizes key and no prize text", show(Object.keys(forCo)));
  check(same(Object.keys(createBrief({})).filter((k) => k !== "prizes").sort(), [...COWRITER_FIELDS].sort()) && Object.isFrozen(COWRITER_FIELDS),
    "the co-writer's fields are every createBrief field except prizes (a new field must be added to the list on purpose)", show(COWRITER_FIELDS));
  check(same(briefForCoWriter({ ...valid(), prizeNotes: "$9,000", secret: 1 }), forCo) && forCo.premises.length === 8 && forCo.dates.wordsBy === "2027-01-29",
    "fields outside the list (a prizeNotes, anything else) are left out; the rest are kept as they are", show(forCo.dates));
  check(briefForCoWriter(null) === null && briefForCoWriter([1]) === null && same(briefForCoWriter({}), {}), "no brief reads as null; an empty object as an empty brief");

  // ---------- house rule: no em dash in anything the writer reads ----------
  const allText = [
    ...lines, ...aLines, ...blank.problems,
    ...problemsOf({ dates: { ...DATES, joinBy: "2027-02-01" }, contentRating: "x", wordTarget: 0, episodeWords: { min: 900, max: 6000 }, rubric: { layout: "q" } }),
  ].join("\n");
  check(!allText.includes("\u2014"), "no em dash in any summary sentence or problem");
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
