// Pure rules behind the Series map (app/seriesmap.jsx): episode status, published-word totals, the milestone scale,
// the draft queue, sequence warnings and card layout. No DOM and no storage; the route page reads storage and passes it in.

export const DRAFT_LIMIT = 3;
const MIN_COMPLETE_WORDS = 1000;

export function countWords(text) {
  return String(text ?? "").split(/\s+/).filter(Boolean).length;
}

// Episode 1 comes from the editor's own keys (text, title, status); episodes 2+ are the writer's plan.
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

// Running total of published words after each episode (unpublished episodes add nothing), and the overall total.
export function cumulativePublished(episodes) {
  let sum = 0;
  const running = episodes.map((e) => { if (e.status === "published") sum += e.words || 0; return sum; });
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
    publishedWords: sum(episodes.filter((e) => e.status === "published")),
  };
}
