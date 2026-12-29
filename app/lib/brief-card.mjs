// The dashboard's Contest brief card as plain strings, and the contest page's form as text. Pure: no browser API, no
// storage and no clock (today is always an argument), so the Node tests import it (npm run test:briefcard). The React
// card only renders what briefCard returns. The brief is the saved storyline-contest record (app/lib/contest.mjs
// createBrief); the series is the browser's episodes document (schema 2, app/lib/series-doc.mjs).
// Concept page: docs/concepts/contest-brief.md. Plan: docs/plans/2026-12-13-contest-brief-card/plan.md.

import { validateBrief, briefSummary, readableDate, groupDigits, RUBRIC_LAYOUTS, DEFAULT_EPISODE_WORDS, isIsoDate } from "./contest.mjs";
import { planSchedule, paceStatus, daysBetween } from "./schedule.mjs";
import { publishedWordsOf } from "./series-doc.mjs";

const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const pad = (n) => String(n).padStart(2, "0");
const days = (n) => `${n} ${n === 1 ? "day" : "days"}`;
const episodes = (n) => `${n} ${n === 1 ? "episode" : "episodes"}`;

export const TITLE = "Contest brief";
export const NO_BRIEF = "No contest brief yet.";
export const BAD_BRIEF = "The saved brief has problems. Open it to fix them.";
export const NOTHING_PUBLISHED = "Nothing published yet. Pace shows after the first published episode.";
export const NO_WORDS_YET = "Your published episodes hold no words yet. Pace shows after the first published words.";
export const NO_START = "Pace shows once the brief has an opening date or a published episode carries its publish date.";

// The local calendar date of a Date as YYYY-MM-DD (not toISOString, which is UTC: a writer at 11 pm would see
// tomorrow). The page builds today with it; publishedAt times are read with it too.
export function localDate(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return undefined;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// What the series has published: words (each published episode's publishedWordsOf, the words it had when it was
// published: the same count the dashboard uses, series-doc summarize), episodes, and the local date of the earliest
// publishedAt, or undefined when no published episode carries a time. An episode published before the contest opened
// does not start the line before the opening: startedOn is never earlier than brief.dates.opens (with no opens, or no
// brief, the earliest date stands).
export function publishedFrom(series, brief) {
  const p = publishProgress(isObject(series) ? series.episodes : null);
  let startedOn = p.startedOn || undefined;
  const opens = isObject(brief) && isObject(brief.dates) ? brief.dates.opens : null;
  if (startedOn && typeof opens === "string" && opens && startedOn < opens) startedOn = opens;
  return { publishedWords: p.publishedWords, publishedEpisodes: p.publishedEpisodes, startedOn };
}

// The pace lines: what is left, the rate for joining today and for joining on the last join day (the roadmap's card
// shows both), or that the contest has closed. Before the contest opens, the first line is the rate from the opening
// day, not from today: nobody can start writing for the contest earlier.
function planLines(plan, brief, today) {
  const { opens, joinBy, wordsBy } = brief.dates;
  if (plan.closed) return [`The words were due on ${readableDate(wordsBy)}; this contest has closed.`];
  if (plan.remainingWords === 0) return [`The ${groupDigits(plan.wordTarget)}-word target is met.`];
  // Words a day round up and episodes a day show one decimal with a floor of 0.1, so words left never read as
  // "0 words a day" or "about 0 episodes".
  const from = (date) => {
    const n = daysBetween(date, wordsBy);
    const span = Math.max(n, 1);
    return { date, days: n, episodesPerDay: Math.max(0.1, Math.round((plan.episodesNeeded / span) * 10) / 10), wordsPerDay: Math.ceil(plan.remainingWords / span) };
  };
  const rate = (p) => `about ${p.episodesPerDay} ${p.episodesPerDay === 1 ? "episode" : "episodes"} and ${groupDigits(p.wordsPerDay)} ${p.wordsPerDay === 1 ? "word" : "words"} a day`;
  const left = (p) => (p.days === 0 ? "the words are due today" : `${days(p.days)} left`);
  const out = [`${groupDigits(plan.remainingWords)} ${plan.remainingWords === 1 ? "word" : "words"} to go: about ${episodes(plan.episodesNeeded)} of ${groupDigits(plan.wordsPerEpisode)} words.`];
  const t = from(today);
  const early = typeof opens === "string" && opens !== "" && today < opens && opens <= wordsBy;
  if (plan.joinToday.open && early) {
    const o = from(opens);
    out.push(`Joining on opening day (${readableDate(o.date)}): ${left(o)}, ${rate(o)}.`);
  } else if (plan.joinToday.open) out.push(`Joining today (${readableDate(t.date)}): ${left(t)}, ${rate(t)}.`);
  else out.push(`Joining closed on ${readableDate(joinBy)}. To finish by ${readableDate(wordsBy)}: ${left(t)}, ${rate(t)}.`);
  if (plan.joinOnJoinBy) {
    const j = from(plan.joinOnJoinBy.date);
    out.push(`Joining on the last day (${readableDate(j.date)}): ${left(j)}, ${rate(j)}.`);
  }
  return out;
}

// The card. { brief, series, today } -> { state: "none" | "invalid" | "ok", title, lines, pace, problems }.
// lines are plain sentences (the brief's summary, then the plan); pace is { status, message } (status "ahead",
// "on_pace" or "behind", the message saying which) or null when the contest has closed, the target is met or nothing is
// published yet (no verdict before the first published episode or the first published words; a line says so). Never
// throws: a missing brief is "none", anything that fails validateBrief (or breaks while being read) is "invalid".
// Prizes never appear: briefSummary leaves them out and nothing here reads them.
export function briefCard({ brief, series, today } = {}) {
  const base = { title: TITLE, lines: [], pace: null, problems: [] };
  if (brief === undefined || brief === null) return { ...base, state: "none", lines: [NO_BRIEF] };
  try {
    const v = validateBrief(brief);
    if (!v.ok) return { ...base, state: "invalid", lines: [BAD_BRIEF], problems: v.problems };
    const { publishedWords, publishedEpisodes, startedOn } = publishedFrom(series, brief);
    const lines = [...briefSummary(brief)];
    const plan = planSchedule({ brief, today, publishedWords, publishedEpisodes });
    if (!plan.ok) return { ...base, state: "ok", lines: [...lines, `The pace could not be worked out: ${plan.problems[0]}`] };
    lines.push(...planLines(plan, brief, today));
    let pace = null;
    if (!plan.closed && plan.remainingWords > 0 && publishedEpisodes === 0) lines.push(NOTHING_PUBLISHED);
    else if (!plan.closed && plan.remainingWords > 0 && publishedWords === 0) lines.push(NO_WORDS_YET);
    else if (!plan.closed && plan.remainingWords > 0) {
      const p = paceStatus({ brief, today, publishedWords, startedOn });
      if (p.ok) pace = { status: p.status, message: p.message };
      else if (!startedOn && !brief.dates.opens) lines.push(NO_START);
      else lines.push(`Pace could not be worked out: ${p.problems[0]}`);
    }
    return { ...base, state: "ok", lines, pace };
  } catch {
    return { ...base, state: "invalid", lines: [BAD_BRIEF] };
  }
}

const paceWarning = (rate) => rate.episodesPerDay > 2
  ? `That needs about ${rate.episodesPerDay} episodes and ${groupDigits(rate.wordsPerDay)} words a day: quality and steady publishing may suffer. Check the dates before committing.`
  : null;

// Advice that must not stop a save. These are gaps and unrealistic plans, not the malformed data validateBrief
// refuses. The form reads the clock only at submit time and passes it here, so this stays testable in Node.
export function briefWarnings(brief, today) {
  const warnings = [];
  if (!isObject(brief)) return warnings;
  const d = isObject(brief.dates) ? brief.dates : {};
  const planDay = isIsoDate(d.opens) && isIsoDate(today) && today < d.opens ? d.opens : today;
  if (isIsoDate(today) && isIsoDate(d.joinBy) && today > d.joinBy) {
    warnings.push(`The join-by date (${readableDate(d.joinBy)}) has passed. Check that you can still enter this contest.`);
  }
  if (isIsoDate(today) && isIsoDate(d.wordsBy) && today > d.wordsBy) {
    warnings.push(`The word deadline (${readableDate(d.wordsBy)}) has passed. Check the dates before relying on this plan.`);
  }
  if (isIsoDate(brief.readOn) && isIsoDate(today) && daysBetween(brief.readOn, today) > 30) {
    warnings.push(`The contest page was last checked on ${readableDate(brief.readOn)}. Check it again for changed rules or dates.`);
  }
  if (isObject(brief.rubric) && RUBRIC_LAYOUTS[brief.rubric.layout]?.length > 0 && (!Array.isArray(brief.rubric.items) || brief.rubric.items.length === 0)) {
    warnings.push("The rubric layout has checkpoints but no checklist items. Add the contest's judging criteria so they can guide the story.");
  }
  if (isIsoDate(planDay) && isIsoDate(d.wordsBy)) {
    const plan = planSchedule({ brief, today: planDay });
    if (plan.ok && plan.remainingWords > 0) {
      const warning = paceWarning(plan.joinToday);
      if (warning) warnings.push(warning);
      if (plan.joinOnJoinBy) {
        const lateWarning = paceWarning(plan.joinOnJoinBy);
        if (lateWarning && lateWarning !== warning) warnings.push(`Joining on the last day: ${lateWarning}`);
      }
    }
  }
  return warnings;
}

// What the studio tells the connector about publication (publishProgress over the link; the connector checks it with
// cleanPublishProgress, app/lib/packet.mjs). Only this aggregate crosses, never an episode's status: the co-writer
// cannot publish. publishedWords is publishedWordsOf summed, so editing a published episode leaves it alone;
// startedOn is the local calendar day of the earliest publishedAt (not moved to the brief's opening: the connector
// has the brief and the card does that), or null. Every count is a whole number, 0 or more.
export function publishProgress(episodes) {
  const list = Array.isArray(episodes) ? episodes : [];
  const published = list.filter((e) => isObject(e) && isObject(e.status) && e.status.status === "published");
  // Only times that make a real YYYY-MM-DD day (a backup edited by hand can hold any finite number), so startedOn
  // always passes the connector's check. The words are not capped: two hand-edited publishedWords stamps can sum past
  // the largest safe integer, and then the connector refuses the aggregate; the link's refusal path (progressRefusal)
  // reports it once and holds that aggregate back until it changes, and the rest of the PUT still goes.
  const days = published.map((e) => e.status.publishedAt).filter((t) => typeof t === "number" && Number.isFinite(t))
    .map((t) => localDate(new Date(t))).filter(isIsoDate).sort();
  return {
    publishedWords: published.reduce((n, e) => n + publishedWordsOf(e), 0),
    publishedEpisodes: published.length,
    startedOn: days[0] || null,
  };
}

// ---------- the contest page's form ----------

const LIST_FIELDS = ["requiredElements", "forbiddenElements", "disqualifiers", "judging", "premises", "prizes"];
const DATE_FIELDS = ["opens", "joinBy", "wordsBy", "results"];
const text = (v) => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));
const lines = (v) => (Array.isArray(v) ? v.map(text).join("\n") : text(v));

// The form's fields as text, from a saved brief (or blank, with the default band, for none).
export function formFromBrief(brief) {
  const b = isObject(brief) ? brief : {};
  const d = isObject(b.dates) ? b.dates : {};
  const w = isObject(b.episodeWords) ? b.episodeWords : DEFAULT_EPISODE_WORDS;
  const r = isObject(b.rubric) ? b.rubric : {};
  const form = {
    name: text(b.name), genre: text(b.genre), sourceUrl: text(b.sourceUrl), readOn: text(b.readOn),
    wordTarget: b.wordTarget === undefined || b.wordTarget === null ? "" : text(b.wordTarget),
    min: text(w.min), max: text(w.max),
    contentRating: typeof b.contentRating === "string" && b.contentRating ? b.contentRating : "unstated",
    layout: typeof r.layout === "string" && Object.prototype.hasOwnProperty.call(RUBRIC_LAYOUTS, r.layout) ? r.layout : "none",
    rubric: Array.isArray(r.items) ? r.items.map((it) => (isObject(it) ? `${text(it.section)}: ${text(it.text)}` : text(it))).join("\n") : "",
  };
  for (const k of DATE_FIELDS) form[k] = text(d[k]);
  for (const k of LIST_FIELDS) form[k] = lines(b[k]);
  return form;
}

// "Hour 1: a hook" -> { section: "hour1", text: "a hook" }. A line with no colon keeps its text with no section, so
// validateBrief names it.
export function rubricItem(line) {
  const i = line.indexOf(":");
  if (i < 0) return { section: "", text: line };
  return { section: line.slice(0, i).toLowerCase().replace(/\s+/g, ""), text: line.slice(i + 1) };
}

// What createBrief is given from the form. A blank number is left out so the default applies; the allowed band
// (hardMin, hardMax) has no field and is kept from the saved brief.
export function briefInputFromForm(form, saved) {
  const f = isObject(form) ? form : {};
  const keep = isObject(saved) && isObject(saved.episodeWords) ? saved.episodeWords : {};
  const num = (v) => (text(v).trim() === "" ? undefined : text(v));
  const split = (v) => text(v).split(/\r?\n/);
  const input = {
    name: text(f.name), genre: text(f.genre), sourceUrl: text(f.sourceUrl), readOn: text(f.readOn),
    contentRating: text(f.contentRating),
    wordTarget: num(f.wordTarget),
    episodeWords: { min: num(f.min), max: num(f.max), hardMin: keep.hardMin, hardMax: keep.hardMax },
    dates: Object.fromEntries(DATE_FIELDS.map((k) => [k, text(f[k])])),
    rubric: { layout: text(f.layout) || "none", items: split(f.rubric).filter((l) => l.trim() !== "").map(rubricItem) },
  };
  for (const k of LIST_FIELDS) input[k] = split(f[k]);
  return input;
}
