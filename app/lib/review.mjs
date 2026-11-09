// The review in this preview is worked out from the draft itself (length, sentences,
// dialogue, paragraphs, names, repeated words and a short list of common misspellings).
// No AI reads it, so every note says what it counted.

import { castFrom } from "./cast.mjs";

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

const split = (text) => ({
  paras: text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
  sentences: text.split(/(?<=[.!?]["”]?)\s+/).map((s) => s.trim()).filter(Boolean),
});
const wc = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);

export function rangeOf(label) {
  const nums = (label.match(/[\d,]+/g) || []).map((n) => Number(n.replace(/,/g, "")));
  return { lo: nums[0] || 0, hi: nums[1] || nums[0] || 0 };
}

export function reviewFor(text, answers, rangeLabel, minWords) {
  const words = wc(text);
  const { paras, sentences } = split(text);
  const avg = Math.round(words / (sentences.length || 1));
  const long = sentences.filter((s) => wc(s) > 30).length;
  const dialogue = paras.filter((p) => /^["“]/.test(p) || /["“][^"”]{3,}["”]/.test(p)).length;
  const { lo, hi } = rangeOf(rangeLabel);
  const cast = castFrom(answers || {});
  const count = (name) => (name ? (text.match(new RegExp(`\\b${name.split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g")) || []).length : 0);

  const strengths = [];
  const improvements = [];
  const add = (list, title, detail) => list.push({ title, detail });

  if (paras[0] && wc(paras[0]) <= 60) add(strengths, "Quick, clean opening", `The first paragraph is ${wc(paras[0])} words, so the listener is in the scene within seconds.`);
  if (avg <= 20) add(strengths, "Sentences sized for listening", `Sentences average ${avg} words, an easy length to follow by ear.`);
  if (dialogue >= 3) add(strengths, "Scenes carried by dialogue", `${dialogue} paragraphs hold spoken lines, which gives the narrator voices to perform.`);
  if (paras.length >= 8) add(strengths, "Beats split into clear paragraphs", `${paras.length} paragraphs, so each beat has its own space.`);
  if (cast[0] && count(cast[0].name) >= 3) add(strengths, `Keeps ${cast[0].name} at the centre`, `${cast[0].name} is named ${count(cast[0].name)} times, so the listener always knows whose story it is.`);
  cast.slice(1).forEach((c) => { if (count(c.name) >= 1) add(strengths, `${c.name} enters the story`, `${c.name} appears ${count(c.name)} time${count(c.name) === 1 ? "" : "s"}, widening the cast beyond the lead.`); });
  const last = paras[paras.length - 1];
  if (last && wc(last) <= 50) add(strengths, "Closing line lands short", `The last paragraph is ${wc(last)} words, a tight place to stop an episode.`);
  if (words >= lo && words <= hi) add(strengths, "Length on target", `${words} words, inside the ${rangeLabel} set in Story settings.`);

  if (words < minWords) add(improvements, `Write ${minWords - words} more words to publish`, `The episode has ${words} words; publishing opens at ${minWords}.`);
  else if (words < lo) add(improvements, "Reach your target length", `${words} words so far against the ${rangeLabel} set in Story settings.`);
  if (words > hi && hi) add(improvements, "Trim toward your target length", `${words} words is above the ${rangeLabel} set in Story settings.`);
  if (dialogue < 3) add(improvements, "Add a scene in conversation", `Only ${dialogue} paragraph${dialogue === 1 ? "" : "s"} hold spoken lines. Audio dramas lean on voices.`);
  if (long) add(improvements, "Shorten the longest sentences", `${long} sentence${long === 1 ? " runs" : "s run"} past 30 words, which is hard to follow by ear.`);
  if (paras.length < 4) add(improvements, "Break the text into more paragraphs", `${paras.length} paragraph${paras.length === 1 ? "" : "s"} so far; give each beat its own.`);
  const freq = {};
  (text.toLowerCase().match(/[a-z']{5,}/g) || []).forEach((w) => { if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1; });
  const lead = (cast[0]?.name || "").toLowerCase().split(/\s+/);
  const rep = Object.entries(freq).filter(([w, n]) => n >= 6 && !lead.includes(w)).sort((a, b) => b[1] - a[1])[0];
  if (rep) add(improvements, `Vary the word “${rep[0]}”`, `“${rep[0]}” appears ${rep[1]} times. A few alternatives would keep the prose fresh.`);

  const spelling = [];
  const seen = new Set();
  (text.match(/[A-Za-z]+/g) || []).forEach((w) => {
    const fix = MISSPELLINGS[w.toLowerCase()];
    if (fix && !seen.has(w.toLowerCase())) { seen.add(w.toLowerCase()); spelling.push({ word: w, fix }); }
  });
  const twice = text.match(/\b(\w+)\s+\1\b/i);
  if (twice && !/^(had|that)$/i.test(twice[1])) spelling.push({ word: twice[0], fix: twice[1] });

  return { strengths, improvements, spelling, words };
}
