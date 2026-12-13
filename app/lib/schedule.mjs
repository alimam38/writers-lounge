// The 100K scheduler: from a Contest Brief (app/lib/contest.mjs) and today's date, how many episodes are left, the pace
// for joining today and for joining on the last day, where the milestones fall by episode and date, and whether the
// writer is ahead of, on or behind a steady line. Pure and deterministic: no clock (today is always an argument), no
// storage, no network. Dates are ISO calendar dates ("2027-01-29"); day arithmetic is done in UTC days, so a time zone
// or a summer-time change can never move a count. Run the checks: npm run test:schedule.
// Concept page: docs/concepts/contest-brief.md.

import { validateBrief, isIsoDate, readableDate, groupDigits, RUBRIC_LAYOUTS } from "./contest.mjs";

// The contest page calls a 100,000-word entry a "10-hour proof" (about 58 to 60 episodes per ten hours), so an hour of
// audio is reckoned as 10,000 words when the Hour 1 and Hour 5 rubric checkpoints are placed.
export const WORDS_PER_AUDIO_HOUR = 10000;
// Platform milestones: the content review near 25,000 published words, Gold applications from 50,000.
export const REVIEW_WORDS = 25000;
export const GOLD_WORDS = 50000;
// Academy: a new listener decides inside the first 130 words of Episode 1.
export const HOOK_WORDS = 130;

export const PACE = Object.freeze({ ahead: "ahead", onPace: "on_pace", behind: "behind" });

const DAY_MS = 86400000;
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const isCount = (n) => typeof n === "number" && Number.isInteger(n) && n > 0;
const isWhole = (n) => typeof n === "number" && Number.isInteger(n) && n >= 0;
const dayNumber = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / DAY_MS; };

// Days from one ISO date to another (the same day is 0; 4 Dec 2026 to 29 Jan 2027 is 56).
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
// The ISO date n days after (or before, for a negative n) the one given.
export const addDays = (iso, n) => new Date((dayNumber(iso) + n) * DAY_MS).toISOString().slice(0, 10);

const oneDecimal = (x) => Math.round(x * 10) / 10;
const ceilDiv = (a, b) => Math.floor((a + b - 1) / b); // whole numbers only, no floating rounding
const midpoint = (band) => Math.round((band.min + band.max) / 2);

// The checks both functions share. Returns problems as plain sentences.
function argProblems({ brief, today, publishedWords }) {
  const problems = [...validateBrief(brief).problems];
  if (!isIsoDate(today)) problems.push(`Today's date "${today}" is not a date; give it as YYYY-MM-DD.`);
  if (!isWhole(publishedWords)) problems.push(`Published words must be a whole number, 0 or more (it is ${JSON.stringify(publishedWords)}).`);
  return problems;
}

function episodeLength(brief, wordsPerEpisode, problems, warnings) {
  const band = brief.episodeWords;
  const wpe = wordsPerEpisode === undefined || wordsPerEpisode === null ? midpoint(band) : wordsPerEpisode;
  if (!isCount(wpe)) problems.push(`Words per episode must be a positive whole number (it is ${JSON.stringify(wpe)}).`);
  else if (wpe < band.hardMin || wpe > band.hardMax) {
    problems.push(`${groupDigits(wpe)} words per episode is outside the allowed ${groupDigits(band.hardMin)} to ${groupDigits(band.hardMax)}.`);
  } else if (warnings && (wpe < band.min || wpe > band.max)) {
    warnings.push(`${groupDigits(wpe)} words per episode is outside the advised ${groupDigits(band.min)} to ${groupDigits(band.max)}; it is allowed, but the platform advises the band.`);
  }
  return wpe;
}

// ---------- planSchedule ----------

// The plan for the words still to publish.
// { brief, today, wordsPerEpisode (default: the middle of the advised band), publishedWords = 0, publishedEpisodes = 0 }
// Returns { ok: false, problems, warnings } when an input is unusable, else:
// { ok: true, problems: [], warnings, wordTarget, wordsPerEpisode, publishedWords, publishedEpisodes, remainingWords,
//   episodesNeeded, totalEpisodes, daysLeft, closed, episodesPerDay, wordsPerDay, joinToday, joinOnJoinBy, milestones }
// joinToday and joinOnJoinBy are { date, days, episodesPerDay, wordsPerDay, open }; joinOnJoinBy is null once the
// join-by date has passed. episodesPerDay and wordsPerDay at the top are the joinToday pair.
export function planSchedule({ brief, today, wordsPerEpisode, publishedWords = 0, publishedEpisodes = 0 } = {}) {
  const warnings = [];
  const problems = argProblems({ brief, today, publishedWords });
  if (!isWhole(publishedEpisodes)) problems.push(`Published episodes must be a whole number, 0 or more (it is ${JSON.stringify(publishedEpisodes)}).`);
  else if (isWhole(publishedWords) && publishedWords > 0 && publishedEpisodes === 0) {
    problems.push("Published words need at least one published episode to sit in.");
  }
  if (problems.length && !validateBrief(brief).ok) return { ok: false, problems, warnings };
  const wpe = episodeLength(brief, wordsPerEpisode, problems, warnings);
  if (problems.length) return { ok: false, problems, warnings };

  const target = brief.wordTarget;
  const { joinBy, wordsBy } = brief.dates;
  const remainingWords = Math.max(0, target - publishedWords);
  const episodesNeeded = ceilDiv(remainingWords, wpe);
  const daysLeft = daysBetween(today, wordsBy);
  const closed = daysLeft < 0;

  // The pace for starting on a given day. On the due day itself, whatever is left falls on that one day.
  const paceFrom = (date, open) => {
    const days = daysBetween(date, wordsBy);
    if (days < 0) return { date, days, episodesPerDay: null, wordsPerDay: null, open };
    const writingDays = Math.max(days, 1);
    return { date, days, episodesPerDay: oneDecimal(episodesNeeded / writingDays), wordsPerDay: ceilDiv(remainingWords, writingDays), open };
  };
  const joinToday = paceFrom(today, today <= joinBy);
  const joinOnJoinBy = today <= joinBy ? paceFrom(joinBy, true) : null;

  // The date episode n is due on a steady rhythm from today: the k-th episode still to write falls on day
  // ceil(k x daysLeft / episodesNeeded), so the last one lands on the due date.
  const dueDate = (n) => {
    const k = n - publishedEpisodes;
    if (k <= 0 || closed || k > episodesNeeded) return null;
    return addDays(today, ceilDiv(k * daysLeft, episodesNeeded));
  };
  const lastEpisode = publishedEpisodes + episodesNeeded;

  const sections = RUBRIC_LAYOUTS[brief.rubric.layout];
  const defs = [
    { id: "hook", episode: 1, source: "academy", label: `Episode 1: hook a new listener inside the first ${HOOK_WORDS} words.` },
  ];
  if (sections.includes("chapter1")) defs.push({ id: "chapter1_rubric", episode: 1, source: "platform", label: "Chapter 1 rubric checkpoint (the contest's checklist)." });
  defs.push({ id: "episode2", episode: 2, source: "academy", label: "Episode 2 opens with a problem already moving: the biggest listener drop is from Episode 1 to Episode 2." });
  if (sections.includes("chapter5")) defs.push({ id: "chapter5_rubric", episode: 5, source: "platform", label: "Chapter 5 rubric checkpoint (the contest's checklist)." });
  if (sections.includes("hour1")) defs.push({ id: "hour1_rubric", wordMark: WORDS_PER_AUDIO_HOUR, source: "platform", label: `Hour 1 rubric checkpoint (about ${groupDigits(WORDS_PER_AUDIO_HOUR)} words of audio).` });
  defs.push({ id: "review_25k", wordMark: REVIEW_WORDS, source: "platform", label: `Content review near ${groupDigits(REVIEW_WORDS)} published words: rule problems surface here.` });
  if (sections.includes("hour5")) defs.push({ id: "hour5_rubric", wordMark: 5 * WORDS_PER_AUDIO_HOUR, source: "platform", label: "Hour 5 rubric checkpoint, near the end of the free stretch (about five hours of audio)." });
  defs.push({ id: "gold_50k", wordMark: GOLD_WORDS, source: "platform", label: `Gold contract applications open from ${groupDigits(GOLD_WORDS)} published words (the application is in the writer's own words).` });
  defs.push({ id: "target", wordMark: target, source: "platform", label: `Word target: ${groupDigits(target)} published words by ${readableDate(wordsBy)}.` });

  const milestones = [];
  for (const def of defs) {
    let episode;
    let reached;
    if (def.wordMark !== undefined) {
      if (def.wordMark > target) continue; // past the target: outside this plan
      reached = publishedWords >= def.wordMark;
      episode = reached ? null : publishedEpisodes + ceilDiv(def.wordMark - publishedWords, wpe);
    } else {
      reached = def.episode <= publishedEpisodes;
      episode = def.episode;
      if (!reached && episode > lastEpisode) continue;
    }
    milestones.push({
      id: def.id,
      label: def.label,
      source: def.source,
      episode,
      wordMark: def.wordMark ?? null,
      atWords: reached ? null : publishedWords + (episode - publishedEpisodes) * wpe,
      date: reached ? null : dueDate(episode),
      reached,
    });
  }
  // By episode (reached word marks, whose episode is not known, first); ties keep the order above.
  milestones.sort((a, b) => (a.episode ?? 0) - (b.episode ?? 0));

  return {
    ok: true,
    problems: [],
    warnings,
    wordTarget: target,
    wordsPerEpisode: wpe,
    publishedWords,
    publishedEpisodes,
    remainingWords,
    episodesNeeded,
    totalEpisodes: lastEpisode,
    daysLeft,
    closed,
    episodesPerDay: joinToday.episodesPerDay,
    wordsPerDay: joinToday.wordsPerDay,
    joinToday,
    joinOnJoinBy,
    milestones,
  };
}

// ---------- paceStatus ----------

// Ahead of, on or behind a steady line from the start (the contest's opening date, or startedOn when given) to the
// words-due date. "On pace" means within one episode of the line, either way.
// { brief, today, publishedWords = 0, startedOn?, wordsPerEpisode? (default: the middle of the advised band) }
// Returns { ok: false, problems } or { ok: true, status: "ahead" | "on_pace" | "behind", expectedWords, publishedWords,
//   differenceWords (published minus expected), deficitWords, deficitEpisodes (0 unless behind), daysLeft, closed,
//   complete, start, message }.
export function paceStatus({ brief, today, publishedWords = 0, startedOn, wordsPerEpisode } = {}) {
  const problems = argProblems({ brief, today, publishedWords });
  if (problems.length && !validateBrief(brief).ok) return { ok: false, problems };
  const wpe = episodeLength(brief, wordsPerEpisode, problems, null);
  const start = startedOn === undefined || startedOn === null ? brief.dates.opens : startedOn;
  const { wordsBy } = brief.dates;
  if (start === undefined || start === null || start === "") {
    problems.push("Pace needs a start: the brief has no opening date, so give the day you joined (startedOn).");
  } else if (!isIsoDate(start)) problems.push(`The start date "${start}" is not a date; give it as YYYY-MM-DD.`);
  else if (start > wordsBy) problems.push(`The start (${readableDate(start)}) is after the date the words are due (${readableDate(wordsBy)}).`);
  if (problems.length) return { ok: false, problems };

  const target = brief.wordTarget;
  const window = daysBetween(start, wordsBy);
  const elapsed = Math.min(Math.max(daysBetween(start, today), 0), window);
  const expectedWords = window === 0 ? (today >= start ? target : 0) : Math.round((target * elapsed) / window);
  const differenceWords = publishedWords - expectedWords;
  const status = differenceWords >= wpe ? PACE.ahead : differenceWords <= -wpe ? PACE.behind : PACE.onPace;
  const deficitWords = status === PACE.behind ? -differenceWords : 0;
  const deficitEpisodes = status === PACE.behind ? ceilDiv(deficitWords, wpe) : 0;
  const daysLeft = daysBetween(today, wordsBy);
  const complete = publishedWords >= target;

  let message;
  if (complete) message = `The ${groupDigits(target)}-word target is met.`;
  else if (status === PACE.behind) {
    message = `Behind by ${groupDigits(deficitWords)} words (${deficitEpisodes} ${deficitEpisodes === 1 ? "episode" : "episodes"}) against a steady line to ${readableDate(wordsBy)}.`;
  } else if (status === PACE.ahead) message = `Ahead by ${groupDigits(differenceWords)} words against a steady line to ${readableDate(wordsBy)}.`;
  else message = `On pace: within one episode of a steady line to ${readableDate(wordsBy)}.`;

  return { ok: true, status, expectedWords, publishedWords, differenceWords, deficitWords, deficitEpisodes, daysLeft, closed: daysLeft < 0, complete, start, message };
}
