// The review in this preview is worked out from the draft itself (length, sentences,
// dialogue, paragraphs, names, repeated words and a short list of common misspellings).
// No AI reads it, so every item says what it counted and nothing invents a correction
// it cannot stand behind. What the count cannot judge (specific factual claims) it does
// not answer; it hands to tier 3 for a human.

import { castFrom } from "./cast.mjs";
import { continuityItems } from "./continuity.mjs";
import { blueBoxLines, countWords, HOOK_MAX, recapOpening } from "./serial.mjs";

const STOP = new Set(("the and that with from this have what were when they them their there then than into your about would could should " +
  "which while where after before because still only just like been being over under again other these those every never always " +
  "said says something nothing someone anyone everything moment through though thought around without").split(" "));

export const MISSPELLINGS = {
  teh: "the", recieve: "receive", recieved: "received", seperate: "separate", definately: "definitely", occured: "occurred",
  untill: "until", wierd: "weird", beleive: "believe", accomodate: "accommodate", goverment: "government", alot: "a lot",
  tommorow: "tomorrow", tommorrow: "tomorrow", freind: "friend", thier: "their", becuase: "because", wich: "which",
  arguement: "argument", embarass: "embarrass", enviroment: "environment", publically: "publicly", neccessary: "necessary",
  occassion: "occasion", existance: "existence", persue: "pursue", begining: "beginning", finaly: "finally", truely: "truly",
  suprise: "surprise", noone: "no one", acheive: "achieve", wether: "whether", foward: "forward", calender: "calendar",
};

// Strong markers of a specific, checkable factual claim: money, a percentage, a statute
// or form citation, an attribution. These rarely appear in ordinary narrative prose, so
// in fiction tier 3 stays empty; in fact-heavy writing it fills. The count detects the
// claim; it never decides whether the claim is true.
const FACT = /\$\s?\d[\d,]*(?:\.\d+)?|\b\d+(?:\.\d+)?\s?(?:%|percent)\b|§\s?\d|\bSection\s+\d|\bForm\s+[A-Z0-9-]*\d|\bIRS\b|\bI\.R\.S\.?\b|\baccording to\b/i;

const split = (text) => ({
  paras: text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
  sentences: text.split(/(?<=[.!?]["”]?)\s+/).map((s) => s.trim()).filter(Boolean),
});
const wc = countWords;

export function rangeOf(label) {
  const nums = (label.match(/[\d,]+/g) || []).map((n) => Number(n.replace(/,/g, "")));
  return { lo: nums[0] || 0, hi: nums[1] || nums[0] || 0 };
}

export function reviewFor(text, answers, rangeLabel, minWords, bible) {
  const words = wc(text);
  const { paras, sentences } = split(text);
  const avg = Math.round(words / (sentences.length || 1));
  const long = sentences.filter((s) => wc(s) > 30).length;
  const dialogue = paras.filter((p) => /^["“]/.test(p) || /["“][^"”]{3,}["”]/.test(p)).length;
  const { lo, hi } = rangeOf(rangeLabel);
  const cast = castFrom(answers || {});
  const count = (name) => (name ? (text.match(new RegExp(`\\b${name.split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g")) || []).length : 0);

  // Tier 1 - What holds up. Honest observations the draft earns; each carries its why.
  const tier1 = [];
  const hold = (id, label, why) => tier1.push({ id, label, why });
  if (paras[0] && wc(paras[0]) <= 60) hold("s-open", "Quick, clean opening", `The first paragraph is ${wc(paras[0])} words, so the listener is in the scene within seconds.`);
  if (avg <= 20) hold("s-avg", "Sentences sized for listening", `Sentences average ${avg} words, an easy length to follow by ear.`);
  if (dialogue >= 3) hold("s-dialogue", "Scenes carried by dialogue", `${dialogue} paragraphs hold spoken lines, which gives the narrator voices to perform.`);
  if (paras.length >= 8) hold("s-paras", "Beats split into clear paragraphs", `${paras.length} paragraphs, so each beat has its own space.`);
  if (cast[0] && count(cast[0].name) >= 3) hold("s-lead", `Keeps ${cast[0].name} at the centre`, `${cast[0].name} is named ${count(cast[0].name)} times, so the listener always knows whose story it is.`);
  cast.slice(1).forEach((c) => { if (count(c.name) >= 1) hold("s-" + c.name.replace(/\s+/g, "-").toLowerCase(), `${c.name} enters the story`, `${c.name} appears ${count(c.name)} time${count(c.name) === 1 ? "" : "s"}, widening the cast beyond the lead.`); });
  const last = paras[paras.length - 1];
  if (last && wc(last) <= 50) hold("s-close", "Closing line lands short", `The last paragraph is ${wc(last)} words, a tight place to stop an episode.`);
  if (words >= lo && words <= hi) hold("s-length", "Length on target", `${words} words, inside the ${rangeLabel} set in Story settings.`);

  // Tier 2 - Corrections. Span items carry a real wrong -> right from the count. Craft
  // notes have no single span to rewrite, so they carry a why and a source but no fix.
  const tier2 = [];
  const correct = (o) => tier2.push({ span: null, wrong: null, right: null, status: "open", ...o });

  const spellSeen = new Set();
  (text.match(/[A-Za-z]+/g) || []).forEach((w) => {
    const fix = MISSPELLINGS[w.toLowerCase()];
    if (fix && !spellSeen.has(w.toLowerCase())) {
      spellSeen.add(w.toLowerCase());
      correct({ id: "sp-" + w.toLowerCase(), span: w, wrong: w, right: fix, why: `This looks like a misspelling of “${fix}”.`, source: "Standard spelling" });
    }
  });
  const twice = text.match(/\b(\w+)\s+\1\b/i);
  if (twice && !/^(had|that)$/i.test(twice[1])) correct({ id: "dup", span: twice[0], wrong: twice[0], right: twice[1], why: `“${twice[1]}” is written twice in a row.`, source: "Your draft" });

  if (words < minWords) correct({ id: "i-floor", blocks: true, why: `The episode has ${words} words; publishing opens at ${minWords}. Write ${minWords - words} more.`, source: "Your publish floor" });
  else if (words < lo) correct({ id: "i-short", blocks: true, why: `${words} words so far, below the ${rangeLabel} set in Story settings.`, source: "Your target range" });
  if (words > hi && hi) correct({ id: "i-long-len", blocks: true, why: `${words} words is above the ${rangeLabel} set in Story settings. Trim toward it.`, source: "Your target range" });
  const opener = recapOpening(paras[0]);
  if (opener) correct({
    id: "i-recap", blocks: true, // a craft note: no wrong or right, so the rail offers no Fix that would write into the draft
    why: `The episode opens with “${opener}”, a recap of an earlier episode. Listeners are already in the binge; start inside this scene.`,
    source: "Zero-recap rule",
  });
  const pipes = blueBoxLines(text);
  if (pipes >= 4) correct({
    id: "i-bluebox", blocks: false,
    why: `This draft has ${pipes} pipe-delimited stat lines. A system notice is one to three spoken lines, not a table.`,
    source: "No stat-sheet dumps",
  });
  if (hi && words >= lo && words <= hi && wc(last) > HOOK_MAX) correct({
    id: "i-hook", blocks: true,
    why: `The last paragraph is ${wc(last)} words. Cut the episode on a hook of about fifty words.`,
    source: "Engineered hook",
  });
  if (dialogue < 3) correct({ id: "i-dialogue", why: `Only ${dialogue} paragraph${dialogue === 1 ? "" : "s"} hold spoken lines. Audio dramas lean on voices, so try a scene in conversation.`, source: "Audio-drama craft" });
  if (long) correct({ id: "i-sentences", why: `${long} sentence${long === 1 ? " runs" : "s run"} past 30 words, which is hard to follow by ear. Shorten the longest.`, source: "Audio-drama craft" });
  if (paras.length < 4) correct({ id: "i-paras", why: `${paras.length} paragraph${paras.length === 1 ? "" : "s"} so far. Break the text so each beat has its own.`, source: "Audio-drama craft" });
  const freq = {};
  (text.toLowerCase().match(/[a-z']{5,}/g) || []).forEach((w) => { if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1; });
  const lead = (cast[0]?.name || "").toLowerCase().split(/\s+/);
  const rep = Object.entries(freq).filter(([w, n]) => n >= 6 && !lead.includes(w)).sort((a, b) => b[1] - a[1])[0];
  if (rep) correct({ id: "rep", why: `“${rep[0]}” appears ${rep[1]} times. A few alternatives would keep the prose fresh. There is no single right word, so this one is yours to vary.`, source: "Your draft" });

  // Tier 2 continuity (A4): names in the draft that contradict the story bible. Prepended so
  // the canon slips sit at the top of Corrections. These carry blocks:true, so they hold the
  // hard gate until cleared or routed, the same as a tier-3 item.
  tier2.unshift(...continuityItems(text, bible || []));

  // Tier 3 - Open for a human. Specific factual claims the count can detect but cannot
  // verify. No correction is invented; the item routes to a person and holds the hard gate.
  const tier3 = [];
  for (const s of sentences) {
    if (FACT.test(s)) {
      tier3.push({ id: "fact-" + tier3.length, line: s.length > 150 ? s.slice(0, 147).trimEnd() + "…" : s, why: "This line states a specific figure or claim. A person needs to verify it before this publishes; the review cannot check it.", source: "Needs your co-writer", status: "open" });
      if (tier3.length >= 6) break;
    }
  }

  return { tier1, tier2, tier3, words };
}
