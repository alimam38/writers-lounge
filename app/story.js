// The scripted chat for this preview: no AI is called. Each answer the writer
// gives fills one part of the storyboard, in their own words.

import { KEYS, read, write } from "./store.js";
import { planArchive } from "./lib/store-core.mjs";

const CHATS_KEY = KEYS.recentChats;

export const QUESTIONS = [
  { key: "characters", ask: "Who is at the centre of it? Tell me about your main character: their name, what they want, and what stands in their way." },
  { key: "cast", ask: "Who else matters? Name a few people around them, one per line or separated by semicolons, with a word on each (for example: Mara, her rival; Old Tom, the caretaker)." },
  { key: "world", ask: "Where and when does it take place? Paint the world for me." },
  { key: "tone", ask: "What should listeners feel from episode to episode: tense, romantic, funny, epic?" },
  { key: "themes", ask: "Last one: what big question does your story ask? That becomes your theme." },
];

const STOP = new Set("a an the of from to in on at by for with and or but who that this my his her their its is was are about story".split(" "));

export function titleFrom(idea) {
  const words = (idea || "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/\s+/).filter(Boolean);
  const keep = words.filter((w) => !STOP.has(w.toLowerCase())).slice(0, 3);
  const pick = keep.length ? keep : ["Untitled", "Story"];
  return pick.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}

const TAG_WORDS = [
  [/ghost|haunt|curse|spirit/i, "SUPERNATURAL"],
  [/murder|detective|crime|mystery|secret|hidden/i, "MYSTERY"],
  [/love|romance|marriage|wedding|heart/i, "ROMANCE"],
  [/dragon|magic|kingdom|witch|wizard|fae/i, "FANTASY"],
  [/space|planet|signal|robot|future|alien/i, "SCIENCE FICTION"],
  [/power|system|level|hero|abilit/i, "SYSTEM AND SUPERPOWERS"],
  [/family|father|mother|son|daughter|brother|sister/i, "FAMILY DRAMA"],
  [/student|school|college|young|coming/i, "COMING-OF-AGE"],
  [/revenge|betray|war|fight/i, "ACTION"],
];

export function tagsFrom(text) {
  const tags = TAG_WORDS.filter(([re]) => re.test(text || "")).map(([, t]) => t);
  return (tags.length ? tags : ["ORIGINAL STORY"]).slice(0, 3);
}

export function recentChats() {
  try { return JSON.parse(localStorage.getItem(CHATS_KEY) || "[]"); } catch { return []; }
}

export function rememberChat(idea) {
  const title = titleFrom(idea);
  const list = recentChats().filter((c) => c.idea !== idea);
  list.unshift({ id: Date.now(), idea, title });
  return write(CHATS_KEY, list.slice(0, 6));
}

import { castFrom } from "./lib/cast.mjs";

export { castFrom };

const BOARD_KEY = KEYS.storyboard;

// Returns true when the browser kept it (see write in store.js).
export function saveBoard(board) {
  return write(BOARD_KEY, board);
}
// The storyboard a new chat or the assistant's board replaced, kept so it is never simply gone (it travels in backups).
// A kept copy with more answers than this board is never written over (planArchive in lib/store-core.mjs): the call
// then returns true, because the fuller board is the one kept. false only when the browser refused to store it.
// out.reason, when out is given, says which: "kept", "better-kept", "empty" or "refused".
export function archiveBoard(board, out = {}) {
  const decision = planArchive(read(KEYS.storyboardPrev, null), board);
  if (!decision.write) { out.reason = decision.reason; return true; }
  const ok = write(KEYS.storyboardPrev, { ...board, archivedAt: new Date().toISOString() });
  out.reason = ok ? "kept" : "refused";
  return ok;
}
export function loadBoard() {
  try { return JSON.parse(localStorage.getItem(BOARD_KEY) || "null"); } catch { return null; }
}

const EP_STATUS_KEY = KEYS.episodeStatus;

export function loadEpisodeStatus() {
  try {
    const raw = localStorage.getItem(EP_STATUS_KEY);
    if (!raw) return { status: "draft", publishedAt: null };
    let v;
    try { v = JSON.parse(raw); } catch { v = { status: raw }; }
    if (typeof v === "string") v = { status: v };
    return { status: v.status || "draft", publishedAt: v.publishedAt || null };
  } catch { return { status: "draft", publishedAt: null }; }
}
export function saveEpisodeStatus(s) {
  return write(EP_STATUS_KEY, s);
}

const BIBLE_KEY = KEYS.bible;

export function saveBible(entries) {
  return write(BIBLE_KEY, entries);
}
export function loadBible() {
  try { const v = JSON.parse(localStorage.getItem(BIBLE_KEY) || "null"); return Array.isArray(v) ? v : null; } catch { return null; }
}
// Seed the bible from the storyboard cast: one entry per named character, so the continuity
// check has canon to compare against before the writer edits it.
export function bibleFromAnswers(answers) {
  return castFrom(answers || {}).filter((c) => c.name && c.name.trim()).map((c, i) => ({
    id: "b-" + i + "-" + (c.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase().replace(/^-|-$/g, "") || "x"),
    name: c.name.trim(),
    aka: "",
    note: c.about || "",
  }));
}

// Fits the writer's words mid-sentence: a trailing full stop goes, and a leading article, pronoun or
// other word that is never a name is lowercased ("The harbour" -> "the harbour"). Anything else keeps
// its capital, so a proper noun ("Calder Point") stays as the writer wrote it.
const LEADING = /^(The|A|An|He|She|They|It|Its|His|Her|Their|Our|My|This|That|These|Those|In|On|At)\b/;
export const lower = (t) => {
  if (!t) return "";
  const s = t.replace(/[.?!]$/, "");
  return LEADING.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
};
// Tone and themes are descriptive phrases ("Quiet and tense", "What do we owe the past?"), not names, so
// their first letter is always lowered to sit mid-sentence.
export const phrase = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1).replace(/[.?!]$/, "") : "");
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : "");

// The words every scripted piece below is built from: only what the writer said.
function parts(answers) {
  const cast = castFrom(answers);
  const world = lower(answers.world) || "their everyday world";
  return {
    lead: cast[0]?.name || "your lead",
    about: cast[0] ? lower(cast[0].about) : "",
    other: cast[1]?.name,
    third: cast[2]?.name,
    world,
    place: (answers.world || "Their everyday world").split(/[,.;]/)[0].trim(),
    idea: lower(answers.idea) || "the story's big change",
    tone: phrase(answers.tone) || "true to your story",
    theme: phrase(answers.themes),
  };
}

// Three scripted directions for Episode 1.
export function episodeIdeas(answers) {
  const p = parts(answers);
  return [
    {
      title: "The First Crack",
      setup: `Open in ${p.world}. Show ${p.lead} in their ordinary routine, moments before the first sign of ${p.idea}.`,
      stakes: `Make the cost clear early: what does ${p.lead} lose by ignoring it${p.other ? `, and how does ${p.other} react` : ""}? Keep the feel ${p.tone}.`,
      cliff: `End on the moment ${p.lead} can't go back, so the question at the heart of your story${p.theme ? ` (${p.theme})` : ""} becomes personal.`,
    },
    {
      title: "A Door Left Open",
      setup: `${cap(p.lead)} is hiding from the day somewhere in ${p.world} when the story finds them first: ${p.idea}.`,
      stakes: `${cap(p.lead)} can walk away or stay and learn more${p.other ? `, but ${p.other} has already noticed something is wrong` : ""}.`,
      cliff: `A choice appears that only ${p.lead} can make, and both paths lead somewhere they've never been told about.`,
    },
    {
      title: "The Point of No Return",
      setup: `${cap(p.lead)} stumbles into the one corner of ${p.world} nobody uses, and that is where ${p.idea} begins.`,
      stakes: `It's the first real proof that ${p.lead}'s story is bigger than they knew, but accepting it means trusting something they don't understand${p.third ? `, while ${p.third} watches from a distance` : ""}.`,
      cliff: `${p.other ? cap(p.other) : "Someone"} is already on the way, and ${p.lead} hasn't noticed the clock running.`,
    },
  ];
}

// Kept for older callers: the first idea.
export function episodeIdea(answers) {
  const first = episodeIdeas(answers)[0];
  return { ...first, title: titleFrom(answers.idea) + ": " + first.title };
}

// A three-scene outline for the chosen idea.
export function outlineFor(idea, answers) {
  const p = parts(answers);
  return {
    scenes: [
      {
        place: `${p.lead}'s everyday life, ${p.place}`,
        beats: [
          `We meet ${p.lead}${p.about ? `, ${p.about}` : ""}, on what should be an ordinary day.`,
          `A small pressure from daily life pushes ${p.lead} to look for somewhere quiet to think.`,
          idea.setup,
        ],
      },
      {
        place: `Somewhere nobody goes, ${p.place}`,
        beats: [
          `The first sign of the story's big change appears, and it seems to know ${p.lead}.`,
          idea.stakes,
          `${cap(p.lead)} has to decide in the moment: run, or stay and listen.`,
        ],
      },
      {
        place: p.other ? `${p.other}, elsewhere` : `${p.place}, later`,
        beats: [
          p.other ? `${cap(p.other)} learns what just happened and starts to move.` : `Word of what happened starts to travel.`,
          `${cap(p.lead)} goes deeper, still unaware of what's coming.`,
        ],
      },
    ],
    cliff: idea.cliff,
    plan: [idea.setup, idea.stakes],
  };
}

// The season plan shown in the full storyboard: the current arc in detail, then the arcs after it.
// Like everything here, it is assembled from the writer's own answers, never invented facts.
export function arcsFrom(answers) {
  const p = parts(answers);
  const rival = p.other || "someone close to them";
  return [
    {
      title: "The First Crack",
      eps: "EP 01–25",
      conflict: `Everything changes for ${p.lead} in ${p.world}: ${p.idea}. ${cap(p.lead)} has to survive the first test before understanding what it wants from them.`,
      progression: [
        { label: "Turning point", text: `${cap(p.lead)} stops treating it as a fluke and starts treating it as something that will not go away.` },
        { label: "Revelation", text: `${cap(rival)} knows more about what is happening than they have let on.` },
        { label: "Fatal flaw", text: p.about ? `${cap(p.about)}, and it keeps getting in the way.` : `${cap(p.lead)} trusts the wrong instinct when it matters most.` },
        { label: "End point", text: `${cap(p.lead)} makes a choice that cannot be undone${p.theme ? `, and the question of ${p.theme.replace(/\?$/, "")} becomes theirs to answer` : ""}.` },
      ],
      sequences: [
        { eps: "EP 1–7", conflict: `${cap(p.lead)}'s ordinary life in ${p.world} gives way to the first sign that something is wrong: ${p.idea}.`, end: `${cap(p.lead)} accepts that it is real and that it has chosen them.` },
        { eps: "EP 8–14", conflict: `${cap(p.lead)} tries to keep it secret while ${rival} starts asking questions.`, end: `The secret slips, and ${rival} sees enough to change sides or close in.` },
        { eps: "EP 15–20", conflict: `The stakes rise: what ${p.lead} stands to lose is now someone else, not only themselves.`, end: `${cap(p.lead)} fails a test in public and has to rebuild from it.` },
        { eps: "EP 21–25", conflict: `${cap(p.lead)} faces the arc's final hurdle with everything they have learned so far.`, end: `The first chapter closes on a win that costs more than it gives, and a bigger threat comes into view.` },
      ],
    },
    { title: "Allies and Debts", eps: "EP 26–55" },
    { title: "The Hidden Cost", eps: "EP 56–80" },
    { title: "Earned, Not Given", eps: "EP 81–100" },
  ];
}

// A scripted scaffold, scene by scene, laid out from the outline's beats. Each beat is a bracketed
// note on its own paragraph ("[Beat: ...]") for the writer to write, set among a few fixed lines of
// prose; it is not a written episode. The real draft is the co-writer's, written through the link.
export const beatNote = (b) => `[Beat: ${String(b).trim().replace(/[.?!]$/, "")}]`;
export function draftScenes(outline, answers) {
  const p = parts(answers);
  const feel = p.tone;
  return outline.scenes.map((s, i) => {
    const paras = [];
    if (i === 0) paras.push(`The day started like any other in ${p.world}. ${cap(p.lead)} had stopped expecting anything else.`);
    s.beats.forEach((b, j) => {
      paras.push(beatNote(b));
      if (j === 0 && i === 0) paras.push(`Nothing about the morning felt important. That was the problem: nothing had felt important for a long time, and ${p.lead} was tired of pretending otherwise.`);
      if (j === 0 && i === 1) paras.push(`For a moment, ${p.lead} didn't move. The air felt different here, ${feel}, as if the place had been waiting for someone and had finally decided who.`);
      if (j === 1 && i === 1) paras.push(`"This isn't happening," ${p.lead} said quietly, to nobody. The silence that answered was worse than any reply.`);
    });
    if (i === 0) paras.push(`So ${p.lead} went looking for a quiet corner, the kind of place nobody else bothered with. It was the last ordinary decision of the day.`);
    if (i === outline.scenes.length - 1) paras.push(`Then the quiet broke. ${cap(p.lead)} looked up a moment too late to pretend nothing had changed${p.theme ? `, and the question that had followed them all day (${p.theme}) suddenly had a face` : ""}.`);
    return paras;
  });
}
