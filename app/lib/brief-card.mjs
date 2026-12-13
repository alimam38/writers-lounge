// The dashboard's Contest brief card as plain strings, and the contest page's form as text. Pure: no browser API, no
// storage and no clock (today is always an argument), so the Node tests import it (npm run test:briefcard). The React
// card only renders what briefCard returns. The brief is the saved storyline-contest record (app/lib/contest.mjs
// createBrief); the series is the browser's episodes document (schema 2, app/lib/series-doc.mjs).
// Concept page: docs/concepts/contest-brief.md. Plan: docs/plans/2026-12-13-contest-brief-card/plan.md.

import { validateBrief, briefSummary, readableDate, groupDigits, RUBRIC_LAYOUTS, DEFAULT_EPISODE_WORDS } from "./contest.mjs";
import { planSchedule, paceStatus, daysBetween } from "./schedule.mjs";
import { summarize } from "./series-doc.mjs";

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

// What the series has published: words and episodes (the same count the dashboard uses, series-doc summarize) and the
// local date of the earliest publishedAt, or undefined when no published episode carries a time. An episode published
// before the contest opened does not start the line before the opening: startedOn is never earlier than brief.dates.opens
// (with no opens, or no brief, the earliest date stands).
export function publishedFrom(series, brief) {
  const s = summarize(series);
  const eps = isObject(series) && Array.isArray(series.episodes) ? series.episodes : [];
  const times = eps
    .filter((e) => isObject(e) && isObject(e.status) && e.status.status === "published")
    .map((e) => e.status.publishedAt)
    .filter((t) => typeof t === "number" && Number.isFinite(t));
  let startedOn = times.length ? localDate(new Date(Math.min(...times))) : undefined;
  const opens = isObject(brief) && isObject(brief.dates) ? brief.dates.opens : null;
  if (startedOn && typeof opens === "string" && opens && startedOn < opens) startedOn = opens;
  return { publishedWords: s.publishedWords, publishedEpisodes: s.published, startedOn };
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
