// Checks the 100K scheduler (app/lib/schedule.mjs): the worked example from the contest-to-100K roadmap (section 3:
// 100,000 words at 1,650 an episode is 61 episodes; joining 4 Dec 2026 with words due 29 Jan 2027 gives 56 days and
// about 1.1 episodes a day; joining 29 Dec leaves 31 days and about 2 a day; section 7: joining on the first day gives
// about 92 days and about 0.7 a day), milestones computed from words and placed by episode and date, the pace line,
// leap days and same-day edges, and that nothing reads the clock. Other figures are computed examples.
// Run: npm run test:schedule
import { isDeepStrictEqual } from "node:util";
import { createBrief } from "./contest.mjs";
import { planSchedule, paceStatus, daysBetween, addDays, WORDS_PER_AUDIO_HOUR, REVIEW_WORDS, GOLD_WORDS, HOOK_WORDS, PACE } from "./schedule.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const same = isDeepStrictEqual;
const show = (v) => JSON.stringify(v);

const DATES = { opens: "2026-10-29", joinBy: "2026-12-29", wordsBy: "2027-01-29", results: "2027-03-02" };
const brief = (over = {}) => createBrief({ name: "The Billionaire Next Door", genre: "Drama", dates: DATES, rubric: { layout: "chapter1_chapter5_hour5", items: [] }, ...over });
const B = brief();
const ids = (plan) => plan.milestones.map((m) => m.id);
const ms = (plan, id) => plan.milestones.find((m) => m.id === id);

try {
  // ---------- the worked example (roadmap section 3) ----------
  const ex = planSchedule({ brief: B, today: "2026-12-04", wordsPerEpisode: 1650 });
  check(ex.ok && ex.episodesNeeded === 61 && ex.totalEpisodes === 61 && ex.remainingWords === 100000, "100,000 words at 1,650 words an episode is 61 episodes", show(ex.episodesNeeded));
  check(ex.daysLeft === 56 && ex.joinToday.days === 56, "joining on 4 Dec 2026 with words due 29 Jan 2027 leaves 56 days", show(ex.daysLeft));
  check(ex.episodesPerDay === 1.1 && ex.joinToday.episodesPerDay === 1.1, "joining today is about 1.1 episodes a day", show(ex.episodesPerDay));
  check(ex.wordsPerDay === 1786, "joining today is 1,786 words a day (100,000 over 56 days, rounded up)", show(ex.wordsPerDay));
  check(ex.joinOnJoinBy && ex.joinOnJoinBy.date === "2026-12-29" && ex.joinOnJoinBy.days === 31, "joining on the last day (29 Dec) leaves 31 days", show(ex.joinOnJoinBy));
  check(ex.joinOnJoinBy.episodesPerDay === 2 && ex.joinOnJoinBy.wordsPerDay === 3226, "joining on the last day is about 2 episodes a day (61 over 31) and 3,226 words a day", show(ex.joinOnJoinBy));
  check(ex.joinToday.open === true && ex.joinOnJoinBy.open === true && ex.closed === false && same(ex.warnings, []), "both cases are open on 4 Dec and nothing is warned");
  const first = planSchedule({ brief: B, today: DATES.opens, wordsPerEpisode: 1650 });
  check(first.daysLeft === 92 && first.episodesPerDay === 0.7, "joining on the first day (29 Oct) gives 92 days and about 0.7 episodes a day (roadmap section 7)", show([first.daysLeft, first.episodesPerDay]));
  check(planSchedule({ brief: B, today: "2026-12-04" }).wordsPerEpisode === 1650, "words per episode default to the middle of the advised band, 1,650");

  // ---------- milestones: which, where and in what order ----------
  check(same(ids(ex), ["hook", "chapter1_rubric", "episode2", "chapter5_rubric", "review_25k", "hour5_rubric", "gold_50k", "target"]), "the Billionaire plan carries every milestone in order", show(ids(ex)));
  check(ex.milestones.every((m, i, a) => i === 0 || a[i - 1].episode <= m.episode) && ex.milestones[ex.milestones.length - 1].id === "target", "milestones run in episode order and end on the word target");
  check(ex.milestones.every((m, i, a) => i === 0 || a[i - 1].date <= m.date), "milestone dates never run backwards", show(ex.milestones.map((m) => m.date)));
  check(ms(ex, "hook").episode === 1 && ms(ex, "episode2").episode === 2 && ms(ex, "chapter5_rubric").episode === 5, "the hook is Episode 1, the opening of Episode 2 is Episode 2 and the Chapter 5 rubric is Episode 5");
  check(ms(ex, "review_25k").episode === 16 && ms(ex, "review_25k").atWords === 26400, "the 25,000-word review falls in Episode 16 at 1,650 words (15 episodes make 24,750)", show(ms(ex, "review_25k")));
  check(ms(ex, "hour5_rubric").episode === 31 && ms(ex, "gold_50k").episode === 31 && ms(ex, "hour5_rubric").wordMark === 5 * WORDS_PER_AUDIO_HOUR, "the Hour 5 rubric and the Gold point both fall in Episode 31 (50,000 words)", show([ms(ex, "hour5_rubric"), ms(ex, "gold_50k")]));
  check(ms(ex, "target").episode === 61 && ms(ex, "target").date === "2027-01-29", "the word target is Episode 61, due on 29 Jan 2027");
  check(ms(ex, "hook").date === "2026-12-05" && ms(ex, "review_25k").date === "2026-12-19" && ms(ex, "gold_50k").date === "2027-01-02", "dates follow a steady daily rhythm from today", show(ex.milestones.map((m) => [m.id, m.date])));
  check(ms(ex, "hook").source === "academy" && ms(ex, "episode2").source === "academy" && ex.milestones.filter((m) => m.source === "platform").length === 6, "the hook and Episode 2 come from the academy; the rest are platform", show(ex.milestones.map((m) => [m.id, m.source])));
  check(ms(ex, "hook").label.includes(`first ${HOOK_WORDS} words`) && REVIEW_WORDS === 25000 && GOLD_WORDS === 50000, "the hook label names the first 130 words; the platform marks are 25,000 and 50,000");
  // Episode numbers come from the words: other episode lengths move them.
  const long = planSchedule({ brief: B, today: "2026-12-04", wordsPerEpisode: 1800 });
  check(long.episodesNeeded === 56 && ms(long, "review_25k").episode === 14 && ms(long, "gold_50k").episode === 28, "at 1,800 words: 56 episodes, the review in Episode 14, Gold in Episode 28", show(long.milestones.map((m) => [m.id, m.episode])));
  const short = planSchedule({ brief: B, today: "2026-12-04", wordsPerEpisode: 1500 });
  check(short.episodesNeeded === 67 && ms(short, "review_25k").episode === 17 && ms(short, "hour5_rubric").episode === 34, "at 1,500 words: 67 episodes, the review in Episode 17, Hour 5 in Episode 34", show(short.milestones.map((m) => [m.id, m.episode])));
  const hours = planSchedule({ brief: brief({ rubric: { layout: "hour1_hour5", items: [] } }), today: "2026-12-04", wordsPerEpisode: 1650 });
  check(same(ids(hours), ["hook", "episode2", "hour1_rubric", "review_25k", "hour5_rubric", "gold_50k", "target"]) && ms(hours, "hour1_rubric").episode === 7,
    "an Hour 1 and Hour 5 contest places Hour 1 at 10,000 words (Episode 7) and has no chapter checkpoints", show(ids(hours)));
  const none = planSchedule({ brief: brief({ rubric: { layout: "none", items: [] } }), today: "2026-12-04", wordsPerEpisode: 1650 });
  check(same(ids(none), ["hook", "episode2", "review_25k", "gold_50k", "target"]), "a contest with no rubric has no rubric milestones", show(ids(none)));

  // ---------- words already published ----------
  const mid = planSchedule({ brief: B, today: "2026-12-04", wordsPerEpisode: 1650, publishedWords: 26000, publishedEpisodes: 15 });
  check(mid.remainingWords === 74000 && mid.episodesNeeded === 45 && mid.totalEpisodes === 60, "with 26,000 words in 15 episodes, 74,000 words are 45 more episodes (60 in all)", show([mid.remainingWords, mid.episodesNeeded]));
  check(ms(mid, "hook").reached && ms(mid, "chapter5_rubric").reached && ms(mid, "review_25k").reached && ms(mid, "review_25k").episode === null && ms(mid, "review_25k").date === null,
    "milestones already passed are marked reached and carry no date");
  check(ms(mid, "gold_50k").episode === 30 && !ms(mid, "gold_50k").reached && mid.milestones[0].reached, "the Gold point moves to Episode 30 from where the writer is; reached ones come first", show(ms(mid, "gold_50k")));
  const done = planSchedule({ brief: B, today: "2026-12-04", wordsPerEpisode: 1650, publishedWords: 100500, publishedEpisodes: 60 });
  check(done.episodesNeeded === 0 && done.episodesPerDay === 0 && done.wordsPerDay === 0 && done.milestones.every((m) => m.reached), "with the target met nothing is left and every milestone is reached", show(done));

  // ---------- same-day, closed and leap-day edges ----------
  const lastDay = planSchedule({ brief: B, today: DATES.wordsBy, wordsPerEpisode: 1650, publishedWords: 96700, publishedEpisodes: 58 });
  check(lastDay.daysLeft === 0 && lastDay.episodesNeeded === 2 && lastDay.episodesPerDay === 2 && lastDay.wordsPerDay === 3300, "on the due day itself, what is left falls on that day", show(lastDay));
  check(ms(lastDay, "target").date === DATES.wordsBy && lastDay.joinOnJoinBy === null && lastDay.joinToday.open === false, "on the due day the target is dated today and joining is closed");
  const onJoin = planSchedule({ brief: B, today: DATES.joinBy, wordsPerEpisode: 1650 });
  check(same(onJoin.joinToday, onJoin.joinOnJoinBy) && onJoin.joinToday.open, "on the join-by day both cases are the same and still open", show(onJoin.joinToday));
  const late = planSchedule({ brief: B, today: "2027-01-02", wordsPerEpisode: 1650, publishedWords: 51150, publishedEpisodes: 31 });
  check(late.joinOnJoinBy === null && late.joinToday.open === false && late.daysLeft === 27 && late.episodesNeeded === 30, "after the join-by date the last-day case is gone and today's pace remains", show(late.joinToday));
  const after = planSchedule({ brief: B, today: "2027-02-01", wordsPerEpisode: 1650, publishedWords: 90000, publishedEpisodes: 55 });
  check(after.ok && after.closed && after.daysLeft === -3 && after.episodesPerDay === null && after.milestones.every((m) => m.date === null), "after the due date the plan is closed, with no pace and no dates", show(after));
  check(daysBetween("2028-02-28", "2028-03-01") === 2 && daysBetween("2027-02-28", "2027-03-01") === 1, "28 Feb to 1 Mar is 2 days in 2028 and 1 day in 2027");
  check(addDays("2028-02-28", 1) === "2028-02-29" && addDays("2027-02-28", 1) === "2027-03-01" && addDays("2026-12-31", 1) === "2027-01-01" && addDays("2027-01-29", -56) === "2026-12-04",
    "adding days crosses leap days, months and years");
  const leap = planSchedule({ brief: brief({ dates: { opens: "2027-12-01", joinBy: "2028-02-01", wordsBy: "2028-03-02" } }), today: "2027-12-01", wordsPerEpisode: 1650 });
  check(leap.daysLeft === 92 && ms(leap, "target").date === "2028-03-02", "a 1 Dec 2027 to 2 Mar 2028 window counts 29 Feb: 92 days", show(leap.daysLeft));
  check(leap.milestones.filter((m) => m.date).every((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.date)), "every milestone date is an ISO date");

  // ---------- refusals and warnings ----------
  const badBrief = planSchedule({ brief: createBrief({ name: "x" }), today: "2026-12-04" });
  check(!badBrief.ok && badBrief.problems.some((p) => /date the words are due/.test(p)), "an invalid brief is refused with the brief's own problems", show(badBrief.problems));
  check(planSchedule({ brief: B, today: "4 Dec 2026" }).problems.some((p) => /Today's date "4 Dec 2026" is not a date/.test(p)), "today in another format is refused");
  check(planSchedule({ brief: B, today: "2026-12-04", wordsPerEpisode: 900 }).problems.some((p) => /900 words per episode is outside the allowed 1,000 to 5,000/.test(p))
    && !planSchedule({ brief: B, today: "2026-12-04", wordsPerEpisode: 6000 }).ok, "an episode length outside the hard limits is refused");
  const warm = planSchedule({ brief: B, today: "2026-12-04", wordsPerEpisode: 1900 });
  check(warm.ok && warm.warnings.length === 1 && /outside the advised 1,500 to 1,800/.test(warm.warnings[0]), "an episode length outside the advised band is allowed with a warning", show(warm.warnings));
  check(!planSchedule({ brief: B, today: "2026-12-04", publishedWords: -1 }).ok && !planSchedule({ brief: B, today: "2026-12-04", publishedWords: 3000, publishedEpisodes: 0 }).ok
    && !planSchedule({ brief: B, today: "2026-12-04", publishedEpisodes: 1.5 }).ok, "negative words, words with no episode and part episodes are refused");
  check(!planSchedule().ok && !paceStatus().ok, "called with nothing, both refuse instead of throwing");

  // ---------- paceStatus (computed examples on a 92-day line, 29 Oct 2026 to 29 Jan 2027) ----------
  const on = paceStatus({ brief: B, today: "2026-12-13", publishedWords: 48913 });
  check(on.ok && on.expectedWords === 48913 && on.status === PACE.onPace && on.deficitWords === 0 && on.start === DATES.opens, "45 of 92 days in, the line is at 48,913 words and that is on pace", show(on));
  const edge = paceStatus({ brief: B, today: "2026-12-13", publishedWords: 48913 - 1650 });
  check(edge.status === "behind" && edge.deficitWords === 1650 && edge.deficitEpisodes === 1, "exactly one episode under the line is behind by 1,650 words, one episode", show(edge));
  check(paceStatus({ brief: B, today: "2026-12-13", publishedWords: 48913 - 1649 }).status === "on_pace", "a word less than one episode under the line is still on pace");
  const ahead = paceStatus({ brief: B, today: "2026-12-13", publishedWords: 48913 + 1650 });
  check(ahead.status === "ahead" && ahead.differenceWords === 1650 && ahead.deficitEpisodes === 0, "one episode over the line is ahead", show(ahead));
  const behind = paceStatus({ brief: B, today: "2026-12-13", publishedWords: 40000 });
  check(behind.status === "behind" && behind.deficitWords === 8913 && behind.deficitEpisodes === 6 && behind.message === "Behind by 8,913 words (6 episodes) against a steady line to 29 Jan 2027.", "40,000 words is 8,913 behind: 6 episodes to catch up", show(behind));
  const joined = paceStatus({ brief: B, today: "2026-12-29", publishedWords: 0, startedOn: "2026-12-29" });
  check(joined.ok && joined.expectedWords === 0 && joined.status === "on_pace", "a writer who joined today is measured from the day they joined", show(joined));
  check(paceStatus({ brief: B, today: "2026-10-01", publishedWords: 0 }).expectedWords === 0, "before the start the line is at 0");
  const over = paceStatus({ brief: B, today: "2027-02-01", publishedWords: 90000 });
  check(over.status === "behind" && over.closed && over.expectedWords === 100000 && over.deficitWords === 10000, "after the due date, short of the target, the writer is behind by what is missing", show(over));
  const met = paceStatus({ brief: B, today: "2027-01-20", publishedWords: 100000 });
  check(met.complete && met.message === "The 100,000-word target is met.", "a met target says so", show(met));
  check(!paceStatus({ brief: brief({ dates: { joinBy: DATES.joinBy, wordsBy: DATES.wordsBy } }), today: "2026-12-13", publishedWords: 0 }).ok, "with no opening date and no start given, pace is refused");
  check(paceStatus({ brief: B, today: "2026-12-13", startedOn: "2027-02-01" }).problems.some((p) => /after the date the words are due/.test(p)), "a start after the due date is refused");
  const sameDay = paceStatus({ brief: B, today: DATES.wordsBy, publishedWords: 100000, startedOn: DATES.wordsBy });
  check(sameDay.ok && sameDay.expectedWords === 100000 && sameDay.status === "on_pace", "a line that starts on the due date expects the whole target that day");
  const leapPace = paceStatus({ brief: brief({ dates: { opens: "2028-02-28", joinBy: "2028-02-28", wordsBy: "2028-03-01" } }), today: "2028-02-29", publishedWords: 50000 });
  check(leapPace.expectedWords === 50000 && leapPace.status === "on_pace", "on 29 Feb 2028, halfway through a two-day line, 50,000 words is on pace", show(leapPace));

  // ---------- pure and deterministic: no clock is read ----------
  const RealDate = globalThis.Date;
  class NoClock extends RealDate {
    constructor(...a) { if (!a.length) throw new Error("the clock was read"); super(...a); }
    static now() { throw new Error("the clock was read"); }
  }
  globalThis.Date = NoClock;
  let clockFree = true;
  let again;
  try {
    again = planSchedule({ brief: B, today: "2026-12-04", wordsPerEpisode: 1650 });
    paceStatus({ brief: B, today: "2026-12-13", publishedWords: 40000 });
  } catch { clockFree = false; } finally { globalThis.Date = RealDate; }
  check(clockFree, "neither function reads the clock (today is always an argument)");
  check(same(again, ex), "the same inputs give the same plan");
  const allText = [...ex.milestones.map((m) => m.label), ...warm.warnings, behind.message, on.message, ahead.message, met.message, ...badBrief.problems].join("\n");
  check(!allText.includes("\u2014"), "no em dash in any label, warning or message");
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
