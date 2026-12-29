// Pure rules behind the Series map (app/seriesmap.jsx): episode status, published-word totals, the milestone scale,
// the draft queue, sequence warnings and card layout. No DOM and no storage; the route page reads storage and passes it in.
import { effectiveStatus, publishedWordsOf } from "./series-doc.mjs";

export const DRAFT_LIMIT = 3;
const MIN_COMPLETE_WORDS = 1000;

export function countWords(text) {
  return String(text ?? "").split(/\s+/).filter(Boolean).length;
}

// The map's rows from the episodes document (lib/series-doc.mjs), in its order: the number is the position, the status
// the one the map shows (effectiveStatus), hasText says whether the episode has any words (its status then follows them),
// publishedWords the words it had when published (series-doc publishedWordsOf; 0 when not published).
// The map's Contest brief card is briefCard (lib/brief-card.mjs) with this same document, so its published totals and
// pace match the dashboard's; the page reads the saved brief and passes the local calendar day.
export function episodesFromDoc(doc) {
  const eps = doc && Array.isArray(doc.episodes) ? doc.episodes : [];
  return eps.map((e, i) => {
    const words = countWords(e.text);
    return { id: e.id, n: i + 1, title: e.title || "", beat: e.beat || "", arc: Number.isInteger(e.arc) ? e.arc : 0, status: effectiveStatus(e), words, publishedWords: publishedWordsOf(e), hasText: words > 0 };
  });
}

// What the map says when a change to the episodes was refused (app/store.js updateSeriesDoc gave { ok: false, error }).
// shown is the document the page showed when the writer acted; stored is the document as stored now (null when it can't
// be read). When the stored document differs from what was shown (another tab changed an episode, so a removal was
// refused because the episode now has text, say), the page shows the stored one and says so. Otherwise the refusal's
// own reason, as a sentence.
export function refusalMessage(error, shown, stored) {
  if (stored && shown && JSON.stringify(stored) !== JSON.stringify(shown)) return "That episode changed; the map was refreshed.";
  const why = typeof error === "string" && error.trim() ? error.trim() : "This browser refused to save the series map";
  const sentence = why.charAt(0).toUpperCase() + why.slice(1);
  return /[.!?]$/.test(sentence) ? sentence : sentence + ".";
}

// The ids in a new order with one episode moved by delta places (-1 up, 1 down), or null when it can't move there.
// pinned keeps the first that many places fixed (0 by default; the series map pins none since the link matches episodes
// by id).
export function moveIds(ids, id, delta, { pinned = 0 } = {}) {
  const i = ids.indexOf(id);
  const j = i + delta;
  if (i < pinned || j < pinned || j >= ids.length || i < 0) return null;
  const next = [...ids];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

// Episode 1 from the older keys (text, title, status), episodes 2+ from a plan: the shape the storyboard panel still
// reads for the open episode.
export function buildEpisodes({ legacy, planned } = {}) {
  const l = legacy || {};
  const words = countWords(l.text);
  const status = l.status === "published" ? "published" : words >= MIN_COMPLETE_WORDS ? "complete" : words > 0 ? "drafting" : "planned";
  const first = { id: "episode-1", n: 1, title: l.title || "", beat: "", arc: 0, status, words };
  const rest = (Array.isArray(planned) ? planned : [])
    .map((p, i) => ({ p, i }))
    .sort((a, b) => (Number(a.p.n) || 0) - (Number(b.p.n) || 0) || a.i - b.i)
    .map(({ p }, i) => ({ id: p.id, n: i + 2, title: p.title ?? "", beat: p.beat ?? "", arc: p.arc ?? 0, status: p.status ?? "planned", words: 0 }));
  return [first, ...rest];
}

// A published row's words for the totals: its publish-time count when the row has one (episodesFromDoc), else its words.
const pubWords = (e) => (Number.isSafeInteger(e.publishedWords) ? e.publishedWords : e.words || 0);
// Running total of published words after each episode (unpublished episodes add nothing), and the overall total.
export function cumulativePublished(episodes) {
  let sum = 0;
  const running = episodes.map((e) => { if (e.status === "published") sum += pubWords(e); return sum; });
  return { running, total: sum };
}

// The axis runs to the first milestone not yet reached, never below the first, never past the last.
export function scaleMax(total, milestones) {
  const next = milestones.find((m) => m > total);
  return next ?? milestones[milestones.length - 1];
}

export const milestoneLabel = (n) => (n % 1000 === 0 ? n / 1000 + "K" : n.toLocaleString());

export function milestoneFractions(milestones, max) {
  return milestones.map((value) => ({ value, label: milestoneLabel(value), fraction: Math.min(1, value / max) }));
}

export function draftQueue(episodes) {
  const inFlight = episodes.filter((e) => e.status === "drafting" || e.status === "complete").length;
  return { inFlight, limit: DRAFT_LIMIT, over: inFlight > DRAFT_LIMIT };
}

// One message per published episode that follows an unpublished one, naming the first unpublished episode before it.
export function sequenceWarnings(episodes) {
  const out = [];
  episodes.forEach((e, i) => {
    if (e.status !== "published") return;
    const gap = episodes.slice(0, i).find((x) => x.status !== "published");
    if (gap) out.push(`Episode ${e.n} is published before Episode ${gap.n}`);
  });
  return out;
}

// Card widths: each card's natural width runs from `minCard` (no words) to `maxCard` (the episode with the most words)
// in proportion to its words, so the longest episode is always `maxCard` wide and a planned one always `minCard`.
// When the natural widths plus gaps exceed `width`, every card shrinks by the same factor to fit; there is no growth
// step, so spare room is left on the right. Widths are floored to 0.01 so rounding can never push past `width`.
export function layoutCards(episodes, { width, gap = 8, minCard = 120, maxCard = 260 }) {
  const n = episodes.length;
  if (!n) return [];
  const floor2 = (v) => Math.floor(v * 100 + 1e-6) / 100;
  const maxWords = episodes.reduce((m, e) => Math.max(m, e.words || 0), 0);
  let ws = episodes.map((e) => (maxWords && e.words ? minCard + (maxCard - minCard) * (e.words / maxWords) : minCard));
  const avail = Math.max(0, width - gap * (n - 1));
  const sum = ws.reduce((s, w) => s + w, 0);
  if (sum > avail) {
    const k = avail / sum;
    ws = ws.map((w) => w * k);
  }
  let x = 0;
  return episodes.map((e, i) => {
    const w = floor2(ws[i]);
    const card = { ...e, x: floor2(x), w };
    x += w + gap;
    return card;
  });
}

export function summarize(episodes) {
  const count = (s) => episodes.filter((e) => e.status === s).length;
  const sum = (list) => list.reduce((t, e) => t + (e.words || 0), 0);
  return {
    count: episodes.length,
    published: count("published"),
    drafting: count("drafting"),
    planned: count("planned"),
    totalWords: sum(episodes),
    publishedWords: episodes.filter((e) => e.status === "published").reduce((t, e) => t + pubWords(e), 0),
  };
}
