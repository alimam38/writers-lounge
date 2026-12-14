// Prompt files with variables filled from the Contest Brief. Pure: no file access, no network and no model calls, so
// the Node tests import it (npm run test:prompts). The templates live in prompts/ at the repo root (prompts/premise.md
// first); the co-writer's own client fills one with a brief. Decision record:
// docs/decisions/0004-contest-brief-through-the-connector.md.
//
// A variable is written {{name}}. fillPrompt substitutes each from the brief and refuses a template that names a
// variable it does not fill. {{prizes}} is refused by name: prizes are on the brief for the writer's decision only and
// never go into a prompt (docs/concepts/contest-brief.md).

import { createBrief, groupDigits, joinList, RATING_SENTENCE, RUBRIC_LAYOUTS, SECTION_WORDS } from "./contest.mjs";

export const PROMPT_VARIABLES = Object.freeze(["name", "genre", "requiredElements", "forbiddenElements", "disqualifiers", "contentRating", "wordTarget", "episodeWords", "judging", "rubric", "premises"]);
export const REFUSED_VARIABLES = Object.freeze(["prizes"]);

// Any {{...}}, so a misspelt or spaced name is reported rather than left in the text.
const VARIABLE = /\{\{([^{}]*)\}\}/g;
const NONE = "none listed";

const texts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim() !== "") : []);
const listOf = (v) => (texts(v).length ? joinList(texts(v)) : NONE);
const count = (n) => (typeof n === "number" && Number.isFinite(n) ? groupDigits(n) : String(n));

// The text each variable stands for, from a brief (missing fields take createBrief's defaults).
export function promptValues(brief) {
  const b = createBrief(brief && typeof brief === "object" && !Array.isArray(brief) ? brief : {});
  const w = b.episodeWords;
  const r = b.rubric && typeof b.rubric === "object" ? b.rubric : { layout: "none", items: [] };
  const items = RUBRIC_LAYOUTS[r.layout] && Array.isArray(r.items)
    ? r.items.filter((it) => it && typeof it.text === "string" && it.text !== "").map((it) => `${SECTION_WORDS[it.section] || it.section}: ${it.text}`)
    : [];
  return {
    name: b.name || "this contest",
    genre: b.genre || "no genre given",
    requiredElements: listOf(b.requiredElements),
    forbiddenElements: listOf(b.forbiddenElements),
    disqualifiers: listOf(b.disqualifiers),
    contentRating: RATING_SENTENCE[b.contentRating] || RATING_SENTENCE.unstated,
    wordTarget: count(b.wordTarget),
    episodeWords: `${count(w.min)} to ${count(w.max)} words advised; ${count(w.hardMin)} to ${count(w.hardMax)} allowed`,
    judging: listOf(b.judging),
    rubric: items.length ? joinList(items) : "no rubric checklist",
    premises: listOf(b.premises),
  };
}

// The variables a template names, in order of first use, each once.
export const templateVariables = (template) => [...new Set([...String(template).matchAll(VARIABLE)].map((m) => m[1].trim()))];

// The template with every variable filled from the brief. Throws, naming every problem, when the template names
// {{prizes}} or a variable the brief does not fill; nothing is filled then.
export function fillPrompt(template, brief) {
  if (typeof template !== "string") throw new TypeError("fillPrompt needs the template as text.");
  const names = templateVariables(template);
  const problems = [];
  if (names.some((n) => REFUSED_VARIABLES.includes(n.toLowerCase()))) problems.push("The template names {{prizes}}: prizes are for the writer's decision only and never go into a prompt.");
  const unknown = names.filter((n) => !PROMPT_VARIABLES.includes(n) && !REFUSED_VARIABLES.includes(n.toLowerCase()));
  if (unknown.length) problems.push(`The template names ${unknown.length === 1 ? "a variable" : "variables"} the brief does not fill: ${unknown.map((n) => `{{${n}}}`).join(", ")}.`);
  if (problems.length) throw new Error(problems.join(" "));
  const values = promptValues(brief);
  return template.replace(VARIABLE, (_, n) => values[n.trim()]);
}
