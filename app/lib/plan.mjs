// Turns a written episode into a plan for vertical (9:16) short-drama clips.
// Everything is worked out from the text: one shot per paragraph, screen time estimated
// at speaking pace, shots grouped into clips of about a minute. No video is generated.

import { castFrom } from "./cast.mjs";

const WORDS_PER_SEC = 2.6; // about 156 words a minute, an even speaking pace
const CLIP_TARGET = 60; // seconds; a clip closes once it reaches this
const CLIP_MAX = 90;

export const wc = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const clip = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "..." : s);
export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

const PLACE = /\b(street|room|house|cottage|town|city|sea|bay|coast|cliff|road|station|platform|train|bus|archive|basement|forest|field|beach|shore|hall|office|kitchen|stairs|door|window|sky|lighthouse|village)\b/i;

export function shotsFrom(text, answers) {
  const cast = castFrom(answers || {}).map((c) => c.name.split(/\s+/)[0]).filter(Boolean);
  const paras = text.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean);
  return paras.map((p, i) => {
    const quote = p.match(/["“]([^"”]{2,})["”]/);
    const dialogue = !!quote;
    const speaker = cast.find((n) => new RegExp(`\\b${n}\\b`).test(p)) || null;
    const words = wc(p);
    const seconds = Math.max(3, Math.min(20, Math.round(words / WORDS_PER_SEC)));
    const framing = dialogue ? "Close-up" : PLACE.test(p) ? "Wide" : "Medium";
    const line = dialogue ? quote[1].trim().replace(/[,;:]$/, "") : (p.split(/(?<=[.!?])\s+/)[0] || p);
    return { n: i + 1, kind: dialogue ? "Dialogue" : "Action", framing, speaker, seconds, line: clip(line, 110), text: p };
  });
}

function endingOf(shot) {
  const t = shot.text.trim();
  if (/\?["”]?$/.test(t)) return { ok: true, note: "Ends on a question" };
  if (/(\.\.\.|…|—|-)["”]?$/.test(t)) return { ok: true, note: "Ends mid-line" };
  if (shot.kind === "Dialogue") return { ok: true, note: "Ends on a spoken line" };
  return { ok: false, note: "Ends on description; a question or reveal here would pull viewers into the next clip" };
}

export function clipsFrom(shots) {
  const clips = [];
  let cur = [];
  let secs = 0;
  shots.forEach((s) => {
    if (cur.length && secs + s.seconds > CLIP_MAX) { clips.push(cur); cur = []; secs = 0; }
    cur.push(s); secs += s.seconds;
    if (secs >= CLIP_TARGET) { clips.push(cur); cur = []; secs = 0; }
  });
  if (cur.length) clips.push(cur);
  return clips.map((list, i) => {
    const seconds = list.reduce((a, s) => a + s.seconds, 0);
    return { n: i + 1, shots: list, seconds, hook: list[0], ending: endingOf(list[list.length - 1]) };
  });
}

export function scriptText(title, clips) {
  const out = [`${title} - vertical cut (9:16)`, `${clips.length} clips, about ${mmss(clips.reduce((a, c) => a + c.seconds, 0))} in total. Timings estimated at speaking pace.`, ""];
  clips.forEach((c) => {
    out.push(`CLIP ${c.n} (${mmss(c.seconds)})`);
    c.shots.forEach((s) => out.push(`  ${s.n}. [${s.framing}, ${s.seconds}s] ${s.kind}${s.speaker ? ` - ${s.speaker}` : ""}: ${s.text}`));
    out.push(`  Ending: ${c.ending.note}.`, "");
  });
  return out.join("\n");
}
