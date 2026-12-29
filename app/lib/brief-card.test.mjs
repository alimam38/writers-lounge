// Checks the dashboard's Contest brief card (app/lib/brief-card.mjs): no brief, a brief that fails validateBrief or
// cannot be read, a good brief with nothing published, ahead, on pace and behind, a closed contest, a met target, both
// join lines (today and the last join day), that prizes never reach a line, the published words and start date taken
// from the episodes document, and the contest page's form text both ways. Figures use the worked example on
// docs/concepts/contest-brief.md (The Billionaire Next Door, 1,650 words an episode). Run: npm run test:briefcard
import { isDeepStrictEqual } from "node:util";
import { createBrief, validateBrief } from "./contest.mjs";
import { validateDoc, setStatus, patchEpisode } from "./series-doc.mjs";
import { cleanPublishProgress } from "./packet.mjs";
import { briefCard, publishedFrom, publishProgress, localDate, formFromBrief, briefInputFromForm, rubricItem, briefWarnings, TITLE, NO_BRIEF, BAD_BRIEF, NOTHING_PUBLISHED, NO_WORDS_YET, NO_START } from "./brief-card.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const same = isDeepStrictEqual;
const show = (v) => JSON.stringify(v);

const DATES = { opens: "2026-10-29", joinBy: "2026-12-29", wordsBy: "2027-01-29", results: "2027-03-02" };
const PRIZES = ["1st $2,000", "2nd $1,200", "3rd $800"];
const brief = (over = {}) => createBrief({
  name: "The Billionaire Next Door", genre: "Drama", dates: DATES, prizes: PRIZES,
  requiredElements: ["the Secret Billionaire trope"], rubric: { layout: "chapter1_chapter5_hour5", items: [{ section: "chapter1", text: "A humiliation in Chapter 1" }] },
  ...over,
});
const B = brief();
// Noon UTC, so the local date is the same day in every time zone from UTC-11 to UTC+11.
const noon = (iso) => Date.parse(`${iso}T12:00:00Z`);
const words = (n) => Array.from({ length: n }, () => "word").join(" ");
const ep = (id, n, status = "draft", publishedAt = null) => ({ id, title: "", text: words(n), status: { status, publishedAt }, plan: null, beat: "", arc: 0, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z" });
const doc = (...episodes) => ({ schema: 2, episodes, currentEpisodeId: episodes[0].id, migratedAt: null });
const card = (series, today = "2026-12-04", b = B) => briefCard({ brief: b, series, today });
const noOpensBrief = () => brief({ dates: { joinBy: DATES.joinBy, wordsBy: DATES.wordsBy } });
const text = (c) => c.lines.join(" ") + " " + (c.pace ? c.pace.message : "") + " " + c.problems.join(" ");

try {
  check(validateDoc(doc(ep("e1", 3, "published", noon("2026-11-01")), ep("e2", 0))).length === 0, "the test series is a sound episodes document (validateDoc)", show(validateDoc(doc(ep("e1", 3)))));

  // ---------- no brief ----------
  for (const none of [undefined, null]) {
    const c = briefCard({ brief: none, series: null, today: "2026-12-04" });
    check(c.state === "none" && c.title === TITLE && same(c.lines, [NO_BRIEF]) && c.pace === null && same(c.problems, []), `no brief (${none}) reads "No contest brief yet."`, show(c));
  }
  check(briefCard().state === "none" && TITLE === "Contest brief" && NO_BRIEF === "No contest brief yet.", "called with nothing at all, the card is the empty one");

  // ---------- a brief that fails, or cannot be read ----------
  const noDates = brief({ dates: { opens: "2026-10-29" } });
  const bad = card(null, "2026-12-04", noDates);
  check(bad.state === "invalid" && same(bad.lines, [BAD_BRIEF]) && bad.pace === null && same(bad.problems, validateBrief(noDates).problems) && bad.problems.length === 2,
    "a brief with no join-by or due date is invalid, says to open it, and carries validateBrief's problems", show(bad));
  check(BAD_BRIEF === "The saved brief has problems. Open it to fix them.", "the invalid line is the agreed sentence");
  for (const [what, value] of [["a string (unreadable JSON)", "unreadable"], ["a list", []], ["a number", 7], ["an old brief with no rubric or band", { name: "Old", genre: "Drama", dates: DATES }], ["an empty object", {}]]) {
    let c;
    let threw = false;
    try { c = card(null, "2026-12-04", value); } catch { threw = true; }
    check(!threw && c.state === "invalid" && same(c.lines, [BAD_BRIEF]), `${what} gives the invalid card and never throws`, show(c));
  }
  const trap = { ...B };
  Object.defineProperty(trap, "name", { get() { throw new Error("boom"); }, enumerable: true });
  let trapped;
  let trapThrew = false;
  try { trapped = card(null, "2026-12-04", trap); } catch { trapThrew = true; }
  check(!trapThrew && trapped.state === "invalid", "a brief that throws while being read still gives the invalid card", show(trapped));

  // ---------- a good brief, nothing published ----------
  const zero = card(doc(ep("e1", 0)));
  check(zero.state === "ok" && same(zero.problems, []), "a valid brief with nothing published is ok", show(zero));
  check(zero.lines[0] === "The Billionaire Next Door is a Drama contest." && zero.lines.includes("Join by 29 Dec 2026; publish 100,000 words by 29 Jan 2027; results 2 Mar 2027."),
    "the card opens with the brief's summary sentences", show(zero.lines));
  check(zero.lines.includes("100,000 words to go: about 61 episodes of 1,650 words."), "it says the words and episodes still to go", show(zero.lines));
  check(zero.lines.includes("Joining today (4 Dec 2026): 56 days left, about 1.1 episodes and 1,786 words a day."), "it shows the rate for joining today (the roadmap's 56 days, 1.1 episodes, 1,786 words)", show(zero.lines));
  check(zero.lines.includes("Joining on the last day (29 Dec 2026): 31 days left, about 2 episodes and 3,226 words a day."), "it shows the rate for joining on the last join day (31 days, 2 episodes, 3,226 words)", show(zero.lines));
  check(zero.pace === null && zero.lines.includes("Nothing published yet. Pace shows after the first published episode.") && NOTHING_PUBLISHED === "Nothing published yet. Pace shows after the first published episode." && !/behind|ahead|on pace/i.test(text(zero)),
    "with nothing published there is no pace verdict (pace is null) and one line says pace shows after the first published episode", show(zero));
  check(same(card(null), zero) && same(card(undefined), zero) && same(card({ episodes: "x" }), zero), "no series, or a series that is not a document, counts as nothing published");

  // ---------- ahead, on pace, behind (start = the first publishedAt) ----------
  // From 1 Nov 2026 to 29 Jan 2027 is 89 days; on 4 Dec 2026 (33 days in) the steady line is 37,079 words.
  const started = (n) => doc(ep("e1", n, "published", noon("2026-11-01")), ep("e2", 0));
  const onPace = card(started(37000));
  check(onPace.pace && onPace.pace.status === "on_pace" && /^On pace: within one episode/.test(onPace.pace.message), "37,000 published words against a 37,079-word line is on pace", show(onPace.pace));
  const ahead = card(started(40000));
  check(ahead.pace && ahead.pace.status === "ahead" && ahead.pace.message === "Ahead by 2,921 words against a steady line to 29 Jan 2027.", "40,000 words is ahead by 2,921", show(ahead.pace));
  const behind = card(started(30000));
  check(behind.pace && behind.pace.status === "behind" && behind.pace.message === "Behind by 7,079 words (5 episodes) against a steady line to 29 Jan 2027.", "30,000 words is behind by 7,079 (5 episodes)", show(behind.pace));
  check(behind.lines.includes("70,000 words to go: about 43 episodes of 1,650 words."), "the words to go count only what is still unpublished", show(behind.lines));
  const drafts = card(doc(ep("e1", 30000, "published", noon("2026-11-01")), ep("e2", 5000, "draft")));
  check(same(drafts.pace, behind.pace), "words in an unpublished episode do not count toward pace", show(drafts.pace));

  // ---------- both join lines, and the join day passing ----------
  const both = card(started(30000));
  const todayLine = both.lines.find((l) => l.startsWith("Joining today ("));
  const lastLine = both.lines.find((l) => l.startsWith("Joining on the last day ("));
  check(!!todayLine && !!lastLine && /words a day\.$/.test(todayLine) && /words a day\.$/.test(lastLine), "an open contest shows both the join-today and the join-on-the-last-day rates", show(both.lines));
  const onJoinBy = card(started(30000), "2026-12-29");
  check(onJoinBy.lines.some((l) => l.startsWith("Joining today (29 Dec 2026): 31 days left")) && onJoinBy.lines.some((l) => l.startsWith("Joining on the last day (29 Dec 2026): 31 days left")),
    "on the join-by day itself both lines are shown and agree", show(onJoinBy.lines));
  const late = card(started(30000), "2027-01-10");
  check(late.lines.some((l) => l.startsWith("Joining closed on 29 Dec 2026. To finish by 29 Jan 2027: 19 days left,")) && !late.lines.some((l) => l.startsWith("Joining on the last day")),
    "once the join-by day has passed the card says joining closed, gives the rate to finish, and drops the last-day line", show(late.lines));
  const dueDay = card(started(30000), "2027-01-29");
  check(dueDay.lines.some((l) => /: the words are due today, about \d+ episodes and 70,000 words a day\.$/.test(l)), "on the due day the rate says the words are due today", show(dueDay.lines));
  const one = card(doc(ep("e1", 98350, "published", noon("2026-11-01"))), "2027-01-28");
  check(one.lines.some((l) => l.includes("1 day left, about 1 episode and 1,650 words a day.")), "one day and one episode read in the singular", show(one.lines));

  // ---------- before the contest opens ----------
  // 1 Oct 2026, opening 29 Oct: the first line is the rate from the opening day (92 days to 29 Jan), not from today.
  const preOpen = card(doc(ep("e1", 0)), "2026-10-01");
  check(preOpen.lines.includes("Joining on opening day (29 Oct 2026): 92 days left, about 0.7 episodes and 1,087 words a day.") && !preOpen.lines.some((l) => l.startsWith("Joining today")),
    "before the contest opens the first join line is the opening day's rate, labelled as such, not 'Joining today'", show(preOpen.lines));
  check(preOpen.lines.some((l) => l.startsWith("Joining on the last day (29 Dec 2026): 31 days left")), "before the opening the last-day line is still shown", show(preOpen.lines));
  const onOpen = card(doc(ep("e1", 0)), "2026-10-29");
  check(onOpen.lines.some((l) => l.startsWith("Joining today (29 Oct 2026): 92 days left")) && !onOpen.lines.some((l) => l.startsWith("Joining on opening day")),
    "on the opening day itself the line is 'Joining today'", show(onOpen.lines));
  check(card(doc(ep("e1", 0)), "2026-10-01", noOpensBrief()).lines.some((l) => l.startsWith("Joining today (1 Oct 2026)")), "a brief with no opening date keeps 'Joining today'");

  // ---------- rounding: words a day round up, episodes a day never read 0 ----------
  const nearly = card(doc(ep("e1", 99900, "published", noon("2026-11-01"))));
  check(nearly.lines.includes("100 words to go: about 1 episode of 1,650 words.")
    && nearly.lines.includes("Joining today (4 Dec 2026): 56 days left, about 0.1 episodes and 2 words a day.")
    && nearly.lines.includes("Joining on the last day (29 Dec 2026): 31 days left, about 0.1 episodes and 4 words a day."),
    "with 100 words left the rates are 'about 0.1 episodes' and the words a day round up (2 and 4), never 0", show(nearly.lines));
  check(!/about 0 episodes|\b0 words a day/.test(nearly.lines.join(" ")), "no join line says 'about 0 episodes' or '0 words a day' while words remain");
  const fewer = card(doc(ep("e1", 99999, "published", noon("2026-11-01"))));
  check(fewer.lines.includes("1 word to go: about 1 episode of 1,650 words.") && fewer.lines.some((l) => /^Joining today .*about 0\.1 episodes and 1 word a day\.$/.test(l)),
    "one word left still shows a rate of at least 0.1 episodes and 1 word a day, in the singular", show(fewer.lines));

  // ---------- closed, and met ----------
  const closed = card(started(30000), "2027-02-01");
  check(closed.state === "ok" && closed.pace === null && closed.lines[closed.lines.length - 1] === "The words were due on 29 Jan 2027; this contest has closed."
    && !closed.lines.some((l) => l.startsWith("Joining")), "after the due date the card says the contest has closed, with no rates and no pace", show(closed.lines));
  const met = card(started(100000));
  check(met.pace === null && met.lines[met.lines.length - 1] === "The 100,000-word target is met." && !met.lines.some((l) => l.startsWith("Joining")),
    "a met target says so once, with no rates and no pace", show(met.lines));

  // ---------- pace with no start ----------
  const noOpens = brief({ dates: { joinBy: DATES.joinBy, wordsBy: DATES.wordsBy } });
  const noStart = card(doc(ep("e1", 0)), "2026-12-04", noOpens);
  check(noStart.state === "ok" && noStart.pace === null && noStart.lines.includes(NOTHING_PUBLISHED),
    "with no opening date and nothing published, the card says pace shows after the first published episode", show(noStart.lines));
  const legacyPublished = card(doc(ep("e1", 2000, "published", null)), "2026-12-04", noOpens);
  check(legacyPublished.pace === null && legacyPublished.lines.includes("Pace shows once the brief has an opening date or a published episode carries its publish date.") && NO_START === "Pace shows once the brief has an opening date or a published episode carries its publish date.",
    "a published episode with no publish date (migrated) and no opening date gives no start either, and says what is missing", show(legacyPublished.lines));
  check(!legacyPublished.lines.includes(NOTHING_PUBLISHED), "an episode that is published is never called nothing published", show(legacyPublished.lines));
  // Published episodes that hold no words: not "nothing published", and no pace.
  const hollow = card(doc(ep("e1", 0, "published", noon("2026-11-01"))));
  check(hollow.pace === null && hollow.lines.includes("Your published episodes hold no words yet. Pace shows after the first published words.") && NO_WORDS_YET === "Your published episodes hold no words yet. Pace shows after the first published words." && !hollow.lines.includes(NOTHING_PUBLISHED),
    "a published episode with no words says the published episodes hold no words, not that nothing is published, and gives no pace", show(hollow.lines));
  const fromFirst = card(started(30000), "2026-12-04", noOpens);
  check(fromFirst.pace && fromFirst.pace.status === "behind", "with no opening date, the first published episode starts the line", show(fromFirst.pace));
  const badToday = card(started(30000), "4 Dec");
  check(badToday.state === "ok" && badToday.pace === null && /^The pace could not be worked out: Today's date "4 Dec" is not a date/.test(badToday.lines[badToday.lines.length - 1]),
    "a today that is not a date leaves the summary and says the pace could not be worked out", show(badToday.lines));

  // ---------- prizes never appear ----------
  const all = [zero, onPace, ahead, behind, late, closed, met, noStart, fromFirst, card(started(30000), "2026-12-04", brief({ prizes: ["$5,000 grand prize"] }))];
  check(all.every((c) => !/\$|prize|1st|2nd|3rd/i.test(text(c))), "no line, pace message or problem names a prize", show(all.map(text).filter((t) => /\$|prize/i.test(t))));
  const badWithPrizes = card(null, "2026-12-04", brief({ prizes: ["$9,999"], dates: {} }));
  check(badWithPrizes.state === "invalid" && !/\$9,999/.test(text(badWithPrizes)), "an invalid brief's problems do not name its prizes either");

  // ---------- publishedFrom and localDate ----------
  const pf = publishedFrom(doc(ep("e1", 100, "published", noon("2026-11-20")), ep("e2", 50, "published", noon("2026-11-03")), ep("e3", 70, "review", noon("2026-10-01")), ep("e4", 10, "draft", noon("2026-09-01"))));
  check(same(pf, { publishedWords: 150, publishedEpisodes: 2, startedOn: "2026-11-03" }), "published words and episodes come from published episodes only; the start is the earliest publishedAt", show(pf));
  check(same(publishedFrom(null), { publishedWords: 0, publishedEpisodes: 0, startedOn: undefined }), "no series: nothing published and no start");
  // An episode published before the contest opened starts the line at the opening date, not before it.
  const early = doc(ep("e1", 100, "published", noon("2026-10-01")), ep("e2", 50, "published", noon("2026-11-03")));
  check(publishedFrom(early, B).startedOn === "2026-10-29" && publishedFrom(early).startedOn === "2026-10-01" && publishedFrom(early, noOpens).startedOn === "2026-10-01",
    "an episode published before the opening date gives startedOn === opens; with no opens (or no brief) the earliest date stands", show([publishedFrom(early, B).startedOn, publishedFrom(early).startedOn, publishedFrom(early, noOpens).startedOn]));
  check(publishedFrom(doc(ep("e1", 100, "published", noon("2026-11-03"))), B).startedOn === "2026-11-03" && publishedFrom(doc(ep("e1", 100, "published", noon("2026-10-29"))), B).startedOn === "2026-10-29",
    "an episode published after the opening date, or on it, keeps its own date");
  const earlyCard = card(doc(ep("e1", 30000, "published", noon("2026-10-01"))));
  check(earlyCard.pace && earlyCard.pace.status === "behind" && earlyCard.pace.message === "Behind by 9,130 words (6 episodes) against a steady line to 29 Jan 2027.",
    "the card's pace for an episode published before the opening runs from the opening date (36 of 92 days in on 4 Dec: a 39,130-word line)", show(earlyCard.pace));
  check(localDate(new Date(2027, 0, 5, 23, 30)) === "2027-01-05" && localDate(new Date(2027, 0, 5, 0, 5)) === "2027-01-05", "localDate gives the local calendar day, late evening and just after midnight alike");
  check(localDate(new Date(2028, 1, 29)) === "2028-02-29" && localDate(new Date("nonsense")) === undefined && localDate("2027-01-05") === undefined, "localDate handles a leap day and refuses what is not a Date");

  // ---------- publish progress and the publish-time count (owner decision E2) ----------
  const stamp = (e, publishedWords) => ({ ...e, status: { ...e.status, publishedWords } });
  const pp = publishProgress([ep("e1", 100, "published", noon("2026-11-20")), ep("e2", 50, "published", noon("2026-11-03")), ep("e3", 70, "review", noon("2026-10-01")), ep("e4", 10, "draft")]);
  check(same(pp, { publishedWords: 150, publishedEpisodes: 2, startedOn: "2026-11-03" }) && cleanPublishProgress(pp).ok,
    "publishProgress: published episodes only, the earliest local publish day, and the connector's check passes it", show(pp));
  check(same(publishProgress(null), { publishedWords: 0, publishedEpisodes: 0, startedOn: null }) && same(publishProgress([ep("e1", 100, "published")]), { publishedWords: 100, publishedEpisodes: 1, startedOn: null })
    && cleanPublishProgress(publishProgress(null)).ok && cleanPublishProgress(publishProgress([ep("e1", 100, "published")])).ok,
    "publishProgress: nothing published is 0, 0, null; a published episode with no publish time gives startedOn null; both pass the connector's check");
  const earlyP = publishProgress(early.episodes);
  check(earlyP.startedOn === "2026-10-01" && publishedFrom(early, B).startedOn === "2026-10-29",
    "publishProgress keeps the real first day (the connector has the brief); the card moves it to the opening date", show(earlyP));
  // Published at 1,650 words, then cut to 200: the card and the progress keep 1,650.
  const atPublish = stamp(ep("e1", 200, "published", noon("2026-11-03")), 1650);
  check(publishProgress([atPublish]).publishedWords === 1650 && publishedFrom(doc(atPublish), B).publishedWords === 1650 && validateDoc(doc(atPublish)).length === 0,
    "an episode cut after Publish keeps the words it had when published, in the progress and on the card", show(publishProgress([atPublish])));
  const pubDoc = setStatus(doc(ep("e1", 30000)), "e1", { status: "published", publishedAt: noon("2026-10-01") }).doc;
  const cut = patchEpisode(pubDoc, "e1", { text: words(10) }).doc;
  const cutCard = card(cut);
  check(cutCard.pace && cutCard.pace.message === earlyCard.pace.message && publishProgress(cut.episodes).publishedWords === 30000,
    "the card's pace after the text is cut to 10 words is the pace for the 30,000 words published (setStatus stamped them)", show(cutCard.pace));
  check(publishProgress([stamp(ep("e1", 200, "draft"), 1650)]).publishedWords === 0 && publishProgress([stamp(ep("e1", 200, "published"), -1)]).publishedWords === 200,
    "a stamp on an episode that is no longer published counts nothing; a broken stamp falls back to the words now");
  const oddTimes = publishProgress([ep("e1", 10, "published", 1e15), ep("e2", 10, "published", -1e14), ep("e3", 10, "published", noon("2026-11-05"))]);
  check(oddTimes.startedOn === "2026-11-05" && cleanPublishProgress(oddTimes).ok && publishProgress([ep("e1", 10, "published", 1e15)]).startedOn === null,
    "a publish time that makes no four-digit year (a hand-edited backup) is skipped for the start day, so the aggregate still passes the connector's check", show(oddTimes));

  // ---------- the contest page's form ----------
  const full = brief({ judging: ["theme fit", "steady publishing"], premises: ["coder denied credit"], disqualifiers: ["English character names"], forbiddenElements: ["magic"],
    contentRating: "explicit_forbidden", sourceUrl: "https://example.com/c", readOn: "2026-12-04", episodeWords: { min: 1600, max: 1800, hardMin: 1200, hardMax: 4000 },
    rubric: { layout: "chapter1_chapter5_hour5", items: [{ section: "chapter1", text: "A humiliation" }, { section: "hour5", text: "A bigger goal" }] } });
  const form = formFromBrief(full);
  check(form.prizes === PRIZES.join("\n") && form.judging === "theme fit\nsteady publishing" && form.rubric === "chapter1: A humiliation\nhour5: A bigger goal" && form.min === "1600" && form.wordTarget === "100000",
    "a saved brief becomes form text: one item per line, rubric items as section: text", show(form));
  check(same(createBrief(briefInputFromForm(form, full)), full), "form text saved again gives back the same brief (the allowed band kept from the saved one)", show(createBrief(briefInputFromForm(form, full))));
  const blank = formFromBrief(null);
  check(blank.name === "" && blank.min === "1500" && blank.max === "1800" && blank.contentRating === "unstated" && blank.layout === "none" && blank.wordTarget === "", "no saved brief gives a blank form with the advised band filled in", show(blank));
  const typed = createBrief(briefInputFromForm({ ...blank, name: " Rivals ", genre: "Fantasy", joinBy: "2026-12-29", wordsBy: "2027-01-29", wordTarget: "100,000",
    requiredElements: "a supernatural academy\n\n  \nrivals\r\n", layout: "hour1_hour5", rubric: "Hour 1: a hook\n\nHOUR 5 : a twist" }));
  check(validateBrief(typed).ok && typed.name === "Rivals" && typed.wordTarget === 100000 && same(typed.requiredElements, ["a supernatural academy", "rivals"])
    && same(typed.rubric.items, [{ section: "hour1", text: "a hook" }, { section: "hour5", text: "a twist" }]) && typed.episodeWords.hardMin === 1000,
    "typed text becomes a valid brief: blank lines dropped, 100,000 read as a number, Hour 1 read as hour1, the default allowed band", show(typed));
  const blanks = createBrief(briefInputFromForm({ ...blank, wordTarget: "  ", min: "" }));
  check(blanks.wordTarget === 100000 && blanks.episodeWords.min === 1500, "a blank word target or band falls back to the default");
  const wrong = validateBrief(createBrief(briefInputFromForm({ ...blank, name: "X", genre: "Y", joinBy: "2026-12-29", wordsBy: "2027-01-29", wordTarget: "lots", layout: "hour1_hour5", rubric: "no colon here" })));
  check(!wrong.ok && wrong.problems.some((p) => /word target must be a positive whole number of words \(it is "lots"\)/.test(p)) && wrong.problems.some((p) => /Rubric item 1 \("no colon here"\) belongs to no checkpoint/.test(p)),
    "a word target of lots and a rubric line with no section are named by the validator, not repaired", show(wrong.problems));
  check(same(rubricItem("Chapter 5: by Episode 5: the resource"), { section: "chapter5", text: " by Episode 5: the resource" }) && same(rubricItem("plain"), { section: "", text: "plain" }),
    "a rubric line splits at its first colon only");

  // ---------- save-time warnings ----------
  check(same(briefWarnings(B, "2026-12-04"), []), "the standard brief on 4 Dec has no save warnings", show(briefWarnings(B, "2026-12-04")));
  check(same(briefWarnings(null, "2026-12-04"), []), "a missing brief gives no warnings and never throws");
  const lateJoin = briefWarnings(B, "2026-12-30");
  check(lateJoin.some((warning) => warning === "The join-by date (29 Dec 2026) has passed. Check that you can still enter this contest.")
    && !lateJoin.some((warning) => /word deadline/.test(warning)), "after join-by but before the deadline, only entry is warned about", show(lateJoin));
  const closedBrief = briefWarnings(B, "2027-02-01");
  check(closedBrief.some((warning) => /join-by date .* has passed/.test(warning)) && closedBrief.some((warning) => warning === "The word deadline (29 Jan 2027) has passed. Check the dates before relying on this plan.")
    && !closedBrief.some((warning) => /episodes and/.test(warning)), "a closed contest warns about both dates without offering an impossible pace", show(closedBrief));
  check(briefWarnings(brief({ dates: { ...DATES, joinBy: "2026-12-04" } }), "2026-12-04").every((warning) => !/join-by date/.test(warning)), "joining on the join-by day itself is not warned as closed");
  const stale = briefWarnings(brief({ readOn: "2026-10-01" }), "2026-12-04");
  check(stale.some((warning) => warning === "The contest page was last checked on 1 Oct 2026. Check it again for changed rules or dates."), "a contest page read more than 30 days ago is flagged for another look", show(stale));
  check(briefWarnings(brief({ readOn: "2026-11-04" }), "2026-12-04").every((warning) => !/last checked/.test(warning)), "a page read exactly 30 days ago is not yet stale");
  const emptyRubric = briefWarnings(brief({ rubric: { layout: "hour1_hour5", items: [] } }), "2026-12-04");
  check(emptyRubric.includes("The rubric layout has checkpoints but no checklist items. Add the contest's judging criteria so they can guide the story."), "a chosen rubric with no items explains what to add", show(emptyRubric));
  check(briefWarnings(brief({ rubric: { layout: "none", items: [] } }), "2026-12-04").every((warning) => !/rubric/.test(warning)), "no checklist is a valid choice and is not warned about");
  const hardPace = briefWarnings(B, "2026-12-29");
  check(hardPace.length === 0, "the roadmap's expected last-day pace of two episodes a day is not treated as a defect", show(hardPace));
  const severePace = briefWarnings(brief({ dates: { opens: "2026-12-01", joinBy: "2027-01-20", wordsBy: "2027-01-29" } }), "2027-01-20");
  check(severePace.some((warning) => /quality and steady publishing may suffer/.test(warning)), "more than two episodes a day carries a quality and steady-publishing warning", show(severePace));
  const beforeOpen = briefWarnings(brief({ dates: { opens: "2027-01-01", joinBy: "2027-01-05", wordsBy: "2027-01-10" } }), "2026-12-04");
  check(beforeOpen.some((warning) => /about 6\.8 episodes and 11,112 words a day/.test(warning)) && !beforeOpen.some((warning) => /about 11\.2 episodes/.test(warning)), "before opening, pace is measured from the opening day rather than exaggerating today's rate", show(beforeOpen));
  const noOpening = briefWarnings(brief({ dates: { joinBy: "2026-12-29", wordsBy: "2027-01-29" } }), "2026-12-04");
  check(noOpening.length === 0 && validateBrief(brief({ dates: { joinBy: "2026-12-29", wordsBy: "2027-01-29" } })).ok, "a valid brief without an opening date still gets a plan and no false warnings", show(noOpening));
  check(briefWarnings(brief({ readOn: "2026-10-01" }), "not-a-date").length === 0 && briefWarnings(B, undefined).length === 0,
    "an absent or invalid clock gives no fabricated date warnings");
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
