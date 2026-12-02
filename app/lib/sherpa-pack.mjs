// Builds the "Export for Sherpa" pack: one Markdown file the writer uploads to Sherpa's "Upload your story" step,
// so Sherpa builds its Story guide and Characters from the studio's story instead of from a blank chat.
// Pure and deterministic: no DOM, no storage, no clock. The studio page (app/sherpa-export.jsx) reads the browser's
// keys and passes them in; the checks are in app/lib/sherpa-pack.test.mjs (npm run test:pack).
//
// What Sherpa does with the pack, and the limits it enforces, are in docs/operations/running.md ("Export for Sherpa").
// In short: it reads the file as chat context (it does not import the episode), maps the sections onto its storyboard,
// and ignores bullet lists of beats, so the plan's beats and the cliffhanger are also folded into the synopsis as prose.
// Everything in the pack is assembled from your storyboard and plan; the studio's scripted arc boilerplate is not used.

import { castFrom } from "./cast.mjs";
import { effectiveStatus } from "./series-doc.mjs";

export const TITLE_MAX = 25; // Sherpa's title field
export const MAX_BYTES = 5 * 1024 * 1024; // Sherpa's per-file upload limit (5,120 KB)
export const SYNOPSIS_MIN = 150;
export const SYNOPSIS_MAX = 250;
const LOGLINE_MAX = 45; // words
const EMPTY = "Not set in the studio yet.";
const STOPWORDS = new Set("a an the of from to in on at by for with and or but".split(" "));

const text = (v) => (typeof v === "string" ? v.trim() : "");
const oneLine = (v) => text(v).replace(/\s+/g, " ");
const wordsOf = (s) => (s.trim() ? s.trim().split(/\s+/) : []);
const countWords = (s) => wordsOf(s).length;
const sentencesOf = (s) => oneLine(s).split(/(?<=[.!?])\s+(?=[A-Z"\u201c'(])/).map((x) => x.trim()).filter(Boolean);
const endStop = (s) => (/[.!?]["\u201d]?$/.test(s) ? s : s + ".");
const stripStop = (s) => s.replace(/[.!?]+$/, "");
// Lowers a leading article, pronoun or other word that is never a name, so a sentence fits mid-line; a proper noun keeps its capital.
const LEADING = /^(The|A|An|He|She|They|It|Its|His|Her|Their|This|That|Someone|Nothing|Everything|Both|No|In|On|At)\b/;
const lead = (s) => (LEADING.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

// ---------- the title ----------

// A short form for a title over TITLE_MAX characters: the part before a colon, dash or comma when it fits, else as many
// leading words as fit, never ending on a joining word.
export function shortTitle(full) {
  const t = oneLine(full);
  if (t.length <= TITLE_MAX) return t;
  const head = t.split(/\s*[:,\u2013\u2014]\s*|\s+-\s+/)[0].trim();
  if (head && head.length <= TITLE_MAX) return head;
  const out = [];
  for (const w of wordsOf(t)) {
    if ((out.concat(w)).join(" ").length > TITLE_MAX) break;
    out.push(w);
  }
  while (out.length > 1 && STOPWORDS.has(out[out.length - 1].toLowerCase())) out.pop();
  const s = out.join(" ");
  return s || t.slice(0, TITLE_MAX).trim();
}

export function slugOf(title) {
  const s = oneLine(title).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
  return s || "story";
}

export function formatBytes(n) {
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

// ---------- point of view and tense ----------

const FIRST = /\b(I|me|my|mine|myself|we|us|our)\b/g;
const THIRD = /\b(he|she|they|him|her|his|hers|their|them)\b/gi;
const PAST = /\b(was|were|had|did|said|went|came|looked|turned|took|felt|saw|knew|thought|asked|began|walked|stood|sat|found|got|made|told)\b/gi;
const PRESENT = /\b(is|am|are|has|does|says|goes|comes|looks|turns|takes|feels|sees|knows|thinks|asks|begins|walks|stands|sits|finds|gets|makes|tells)\b/gi;
const hits = (s, re) => (s.match(re) || []).length;

// What the storyboard says outright (explicit pov / tense fields, or the tone text), else what the episode text shows.
// Dialogue is left out of the count, since people in a scene speak in any person and tense.
export function styleOf(storyboard, episodeText) {
  const sb = storyboard || {};
  const said = `${text(sb.pov)} ${text(sb.tense)} ${text(sb.tone)}`;
  const person = (said.match(/\b(first|second|third)[- ]person\b/i) || [])[1];
  const tense = (said.match(/\b(past|present)[- ]tense\b/i) || [])[1];
  let pov = person ? person.toLowerCase() : "";
  let tns = tense ? tense.toLowerCase() : "";
  let inferred = false;
  const body = text(episodeText).replace(/"[^"]*"|\u201c[^\u201d]*\u201d/g, " ");
  if (body && !pov) {
    const f = hits(body, FIRST);
    const t = hits(body, THIRD);
    const y = hits(body, /\byou\b/gi);
    if (f + t + y > 0) { pov = y > f + t ? "second" : f > t ? "first" : "third"; inferred = true; }
  }
  if (body && !tns) {
    const p = hits(body, PAST);
    const n = hits(body, PRESENT);
    if (p + n > 0) { tns = n > p ? "present" : "past"; inferred = true; }
  }
  return { pov, tense: tns, inferred };
}

// ---------- the synopsis ----------

// The cliffhanger as a sentence of the story, not a label. "End on the moment..." (an instruction in the studio's
// scripted ideas) becomes "Episode 1 ends on the moment...", numbered for the episode the plan belongs to.
function foldCliff(cliff, n = 1) {
  const c = stripStop(oneLine(cliff));
  if (!c) return "";
  const m = c.match(/^ends? on\s+(.+)$/i);
  return m ? `Episode ${n} ends on ${m[1]}.` : `Episode ${n} ends on this turn: ${lead(c)}.`;
}

// A sentence the synopsis already holds, or that repeats one it holds (the studio's scripted setup embeds the writer's own
// idea), is not said twice: text already used is cut out of it, and what is left is kept only if it still says something.
function fresh(sentence, used) {
  let t = sentence;
  for (const prev of used) {
    const p = stripStop(prev).toLowerCase();
    const i = p.length >= 20 ? t.toLowerCase().indexOf(p) : -1;
    if (i >= 0) t = t.slice(0, i) + t.slice(i + p.length);
  }
  t = t.replace(/\s*[:;,]\s*\.?\s*$/, ".").replace(/\s{2,}/g, " ").replace(/^[\s:;,.]+/, "").trim();
  return countWords(t) >= 3 ? endStop(t) : "";
}

// Up to 250 words of prose assembled from your storyboard and plan, in this order: the storyboard idea, the plan's
// setup and stakes, the plan's scene beats, then the cliffhanger as the last sentence. Sentences are added whole while
// they fit. If the material is thin, the opening of the first written episode (the writer's own words) is quoted. If the
// cliffhanger alone overflows the budget, the synopsis is cut to its first 250 words and `long` is set.
// episodeN is the number of the episode episodeText comes from, planN the number of the episode the plan belongs to
// (both 1 when not given).
export function buildSynopsis({ storyboard, plan, episodeText, episodeN = 1, planN = episodeN }) {
  const idea = (plan && plan.idea) || {};
  const cliff = foldCliff(idea.cliff, planN);
  const budget = Math.max(0, SYNOPSIS_MAX - countWords(cliff));
  const used = [];
  const groups = [[], [], []]; // story, scenes, ending
  const tiers = [
    [0, sentencesOf(text(storyboard && storyboard.idea))],
    [0, sentencesOf(text(idea.setup))],
    [0, sentencesOf(text(idea.stakes))],
    ...((plan && Array.isArray(plan.scenes) ? plan.scenes : []).flatMap((sc) => (Array.isArray(sc.beats) ? sc.beats : []).map((b) => [1, [endStop(oneLine(b))]]))),
  ];
  let total = 0;
  const place = (g, s) => {
    const t = fresh(s, used);
    if (!t) return;
    const n = countWords(t);
    if (total + n > budget) return;
    groups[g].push(t);
    used.push(t);
    total += n;
  };
  for (const [g, list] of tiers) for (const s of list) { if (s) place(g, s); }
  if (total === 0) {
    // not one whole sentence fits (a single run-on idea): keep its first words so the synopsis is never empty
    const first = tiers.flatMap(([, list]) => list).find(Boolean);
    if (first && budget > 0) { groups[0].push(wordsOf(first).slice(0, budget).join(" ").replace(/[,;:]$/, "") + "."); total = Math.min(budget, countWords(first)); }
  }
  let padded = false;
  if (total + countWords(cliff) < SYNOPSIS_MIN && text(episodeText)) {
    for (const s of sentencesOf(text(episodeText).split(/\n\s*\n/).slice(0, 3).join(" ")).slice(0, 12)) {
      if (total + countWords(cliff) >= SYNOPSIS_MIN) break;
      if (s.length > 600) continue; // a run-on or unbroken text is not quoted: it would be in the pack twice
      const q = `Episode ${episodeN} opens like this: \u201c${stripStop(s).replace(/"/g, "'")}.\u201d`;
      if (total + countWords(q) > budget) break;
      groups[1].push(q);
      total += countWords(q);
      padded = true;
    }
  }
  if (cliff) groups[2].push(cliff);
  let synopsis = groups.map((g) => g.join(" ")).filter(Boolean).join("\n\n");
  const long = countWords(synopsis) > SYNOPSIS_MAX;
  if (long) {
    // over the limit even before padding (a very long cliffhanger): keep the first 250 words, the start and not the end
    const end = [...synopsis.matchAll(/\S+/g)][SYNOPSIS_MAX - 1];
    synopsis = endStop(synopsis.slice(0, end.index + end[0].length).replace(/[,;:]$/, ""));
  }
  return { synopsis, words: countWords(synopsis), padded, long };
}

// ---------- characters ----------

const norm = (s) => oneLine(s).toLowerCase();
const sameName = (a, b) => {
  const x = norm(a);
  const y = norm(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x) || x.split(" ")[0] === y.split(" ")[0]);
};

// One line each, with a role. The bible (the writer's canon) comes first; the role is read from the storyboard's cast
// when the same person is named there ("PROTAGONIST", or the writer's own word for them); anyone in the cast the bible
// does not name is added after.
export function charactersOf(bible, storyboard) {
  const cast = castFrom(storyboard || {});
  const out = [];
  for (const e of Array.isArray(bible) ? bible : []) {
    if (!e || !text(e.name)) continue;
    const c = cast.find((x) => sameName(x.name, e.name));
    out.push({ name: oneLine(e.name), aka: oneLine(e.aka), note: oneLine(e.note) || (c ? oneLine(c.about) : ""), role: c ? c.role.toLowerCase() : "supporting character" });
  }
  for (const c of cast) {
    if (!text(c.name) || out.some((x) => sameName(x.name, c.name))) continue;
    out.push({ name: oneLine(c.name), aka: "", note: oneLine(c.about), role: c.role.toLowerCase() });
  }
  return out;
}

// ---------- the pack ----------

const W = (code, message, level = "warn") => ({ code, level, message });

// episodes: [{ n, title, text, beat, draft }]. An episode with text is written into the pack; one without is a line of
// the arc (draft: true says it was drafted and left out, else it is planned). planN: the episode the plan belongs to.
export function buildSherpaPack({ title, bible, plan, episodes, storyboard, genre, extraWarnings, planN } = {}) {
  const sb = storyboard && typeof storyboard === "object" ? (storyboard.answers && typeof storyboard.answers === "object" ? storyboard.answers : storyboard) : {};
  const p = plan && typeof plan === "object" ? plan : null;
  const idea = (p && p.idea) || {};
  const warnings = [];
  const fullTitle = oneLine(title) || oneLine(idea.title) || "Untitled story";
  const short = shortTitle(fullTitle);
  const eps = (Array.isArray(episodes) ? episodes : []).filter((e) => e && typeof e === "object").map((e, i) => ({ n: Number.isInteger(e.n) && e.n >= 1 ? e.n : i + 1, title: oneLine(e.title), text: text(e.text), beat: oneLine(e.beat), draft: e.draft === true })).sort((a, b) => a.n - b.n);
  const written = eps.filter((e) => e.text);
  const firstText = (written[0] && written[0].text) || "";
  const firstN = written[0] ? written[0].n : 1;

  if (fullTitle.length > TITLE_MAX) warnings.push(W("title-long", `The title is ${fullTitle.length} characters and Sherpa allows ${TITLE_MAX}. The pack uses "${short}"; change the title in Sherpa if you prefer another short form.`));

  const sect = (name, body, code) => {
    if (body) return body;
    warnings.push(W(`missing-${code}`, `${name} is not set in the studio, so that section is empty.`));
    return EMPTY;
  };

  // logline: the studio keeps none, so it is the opening of the writer's idea (else the plan's setup)
  const loglineSrc = sentencesOf(text(sb.idea) || text(idea.setup));
  let logline = "";
  for (const s of loglineSrc) { if (logline && countWords(logline + " " + s) > LOGLINE_MAX) break; logline = logline ? logline + " " + s : s; }
  if (countWords(logline) > LOGLINE_MAX) logline = wordsOf(logline).slice(0, LOGLINE_MAX).join(" ").replace(/[,;:]$/, "") + ".";

  const genres = (Array.isArray(genre) ? genre : text(genre) ? [genre] : []).map((g) => titleCase(oneLine(g))).filter(Boolean);
  const style = styleOf(sb, firstText);
  const toneText = oneLine(sb.tone);
  const styleLine = style.pov && style.tense ? `${style.pov} person, ${style.tense} tense` : style.pov ? `${style.pov} person` : style.tense ? `${style.tense} tense` : "";
  if (style.inferred) warnings.push(W("pov-inferred", `Point of view and tense were not in the storyboard, so they were read from the episode text (${styleLine || "unclear"}). Check the Tone and style line.`, "note"));
  else if (!styleLine) warnings.push(W("missing-pov", "Point of view and tense are not in the storyboard and there is no episode text to read them from.", "note"));
  const tone = [toneText && `- Tone: ${toneText}`, styleLine && `- Point of view and tense: ${styleLine}.`].filter(Boolean).join("\n");
  if (!toneText) warnings.push(W("missing-tone", "The storyboard has no tone notes, so Tone and style carries only what could be read about point of view and tense."));

  const syn = buildSynopsis({ storyboard: sb, plan: p, episodeText: firstText, episodeN: firstN, planN: Number.isInteger(planN) && planN >= 1 ? planN : firstN });
  if (!syn.synopsis) warnings.push(W("missing-synopsis", "Synopsis is not set: the storyboard has no idea and no plan was chosen."));
  else if (syn.long) warnings.push(W("synopsis-long", `The synopsis was longer than ${SYNOPSIS_MAX} words, so it was cut to the first ${SYNOPSIS_MAX}. Shorten the plan's cliffhanger in the studio if you want it whole.`));
  else if (syn.words < SYNOPSIS_MIN) warnings.push(W("synopsis-short", `The synopsis is ${syn.words} words; Sherpa works best with ${SYNOPSIS_MIN} to ${SYNOPSIS_MAX}. Add more to the storyboard idea or choose an episode plan.`));
  else if (syn.padded) warnings.push(W("synopsis-padded", `The storyboard and plan gave little to build the synopsis from, so the opening lines of Episode ${firstN} were added.`, "note"));

  const chars = charactersOf(bible, sb);
  const charLines = chars.map((c) => `- **${c.name}** (${c.role}): ${[c.note, c.aka && `Also called ${c.aka}.`].filter(Boolean).join(" ") || "No note yet."}`).join("\n");

  const planned = eps.filter((e) => !e.text && (e.title || e.beat || e.draft));
  const arcLines = [
    text(idea.setup) && `- Premise (plan setup): ${oneLine(idea.setup)}`,
    text(idea.stakes) && `- Stakes: ${oneLine(idea.stakes)}`,
    text(idea.cliff) && `- Cliffhanger: ${oneLine(idea.cliff)}`,
    p && text(p.range) && `- Planned length per episode: ${oneLine(p.range)}`,
    ...((p && Array.isArray(p.scenes) ? p.scenes : []).map((sc, i) => `- Scene ${Number.isInteger(sc.n) ? sc.n : i + 1}, ${oneLine(sc.place)}: ${(Array.isArray(sc.beats) ? sc.beats : []).map((b) => endStop(oneLine(b))).join(" ")}`.trim())),
    ...planned.map((e) => `- Episode ${e.n}${e.title ? `, ${e.title}` : ""}: ${e.draft ? `drafted, not finished, so not in this pack${e.beat ? `. ${endStop(e.beat)}` : ""}` : e.beat || "planned, not written yet"}`),
  ].filter(Boolean).join("\n");

  const episodeOne = eps.find((e) => e.n === 1);
  const episodeTitle = episodeOne && episodeOne.title && !/^untitled episode$/i.test(episodeOne.title) && norm(episodeOne.title) !== norm(fullTitle) ? episodeOne.title : "";

  const parts = [
    `# ${fullTitle}: story pack for Sherpa`,
    "## Title\n" + short + (short !== fullTitle ? `\n\nFull title: ${fullTitle}` : "") + (episodeTitle ? `\n\nEpisode title: ${episodeTitle}` : ""),
    "## Logline\n" + sect("Logline", logline, "logline"),
    "## Genre\n" + sect("Genre", genres.join(", "), "genre"),
    "## Themes\n" + sect("Themes", oneLine(sb.themes), "themes"),
    "## Tone and style\n" + (tone || EMPTY),
    "## Synopsis\n" + (syn.synopsis || EMPTY),
    "## Characters\n" + sect("Characters", charLines, "characters"),
    "## World and setting\n" + sect("World and setting", oneLine(sb.world), "world"),
    "## Series arc and cliffhanger plan\n" + sect("The series arc and cliffhanger plan", arcLines, "arc"),
  ];
  if (!written.length) {
    warnings.push(W("no-episode-text", "There is no episode text yet. Sherpa builds from the story details alone; write an episode first for a closer match."));
    parts.push("## Episode 1 full text\nNo episode text yet.");
  } else {
    for (const e of written) parts.push(`## Episode ${e.n} full text\n` + (e.title && !/^untitled episode$/i.test(e.title) ? `Episode title: ${e.title}\n\n` : "") + e.text);
  }

  if (Array.isArray(extraWarnings)) for (const w of extraWarnings) if (w && w.code && w.message) warnings.push(W(w.code, w.message, w.level || "warn"));

  const markdown = parts.join("\n\n") + "\n";
  const bytes = new TextEncoder().encode(markdown).length;
  const fileName = `${slugOf(fullTitle)}-sherpa-pack.md`;
  const result = { fileName, markdown, bytes, warnings, title: short, synopsisWords: syn.words, refused: false };
  if (bytes > MAX_BYTES) {
    warnings.unshift(W("too-big", `The pack is ${formatBytes(bytes)} and Sherpa accepts ${formatBytes(MAX_BYTES)} per file, so it was not built. Shorten the episode text.`, "error"));
    return { ...result, markdown: "", refused: true };
  }
  return result;
}

// ---------- which episodes go into the pack ----------

// From the episodes document (lib/series-doc.mjs): the finished episodes (complete or published, with text) go in, in
// series order. Drafts stay out and are named in the arc. If none is finished, the current episode (else the first with
// text) goes in as a draft, with a warning. The plan is the first included episode's that has one, else any episode's.
// Returns { episodes, plan, planN, warnings } for buildSherpaPack.
export function episodesForPack(doc) {
  const list = doc && Array.isArray(doc.episodes) ? doc.episodes : [];
  const rows = list.map((e, i) => ({ id: e.id, n: i + 1, ep: e, status: effectiveStatus(e), hasText: text(e.text) !== "" }));
  let inc = rows.filter((r) => r.hasText && (r.status === "complete" || r.status === "published"));
  const warnings = [];
  if (!inc.length) {
    const cur = rows.find((r) => r.hasText && r.id === doc.currentEpisodeId) || rows.find((r) => r.hasText);
    if (cur) {
      inc = [cur];
      warnings.push({ code: "draft-included", level: "warn", message: `No episode is finished yet, so Episode ${cur.n}, a draft, is in the pack. Mark episodes complete or published to send those instead.` });
    }
  }
  const ids = new Set(inc.map((r) => r.id));
  const episodes = rows.map((r) => ({
    n: r.n,
    title: typeof r.ep.title === "string" ? r.ep.title : "",
    beat: typeof r.ep.beat === "string" ? r.ep.beat : "",
    text: ids.has(r.id) ? r.ep.text : "",
    draft: !ids.has(r.id) && r.hasText,
  }));
  const isPlan = (v) => v && typeof v === "object" && !Array.isArray(v);
  const from = inc.find((r) => isPlan(r.ep.plan)) || rows.find((r) => isPlan(r.ep.plan));
  return { episodes, plan: from ? from.ep.plan : null, planN: from ? from.n : undefined, warnings };
}
