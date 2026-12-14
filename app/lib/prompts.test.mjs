// Checks the prompt filler (app/lib/prompts.mjs) and the prompt files in prompts/: every variable substitutes from a
// brief, {{prizes}} is refused, an unknown variable is named, and prompts/premise.md fills with nothing left over and
// no prize in it. Run: npm run test:prompts
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fillPrompt, promptValues, templateVariables, PROMPT_VARIABLES, REFUSED_VARIABLES } from "./prompts.mjs";
import { createBrief } from "./contest.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);
const thrown = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };

const here = dirname(fileURLToPath(import.meta.url));
const PREMISE = readFileSync(join(here, "..", "..", "prompts", "premise.md"), "utf8");

// The reference contest (as in contest.test.mjs), trimmed.
const BRIEF = createBrief({
  name: "The Billionaire Next Door",
  genre: "Drama",
  requiredElements: ["the Secret Billionaire trope", "dramatic status reversals", "a modern setting with no magic"],
  forbiddenElements: ["magic", "supernatural powers"],
  disqualifiers: ["every episode titled"],
  contentRating: "explicit_forbidden",
  judging: ["theme fit", "retention", "steady publishing", "series length"],
  rubric: { layout: "chapter1_chapter5_hour5", items: [{ section: "chapter1", text: "A personal humiliation" }, { section: "hour5", text: "A bigger second-half goal" }] },
  premises: ["scholarship-student heir", "waiter turned caterer"],
  prizes: ["1st $2,000", "2nd $1,200", "3rd $800"],
  dates: { opens: "2026-10-29", joinBy: "2026-12-29", wordsBy: "2027-01-29", results: "2027-03-02" },
});

try {
  // ---------- every variable substitutes ----------
  const all = PROMPT_VARIABLES.map((v) => `${v}=[{{${v}}}]`).join("\n");
  const filled = fillPrompt(all, BRIEF);
  const want = {
    name: "The Billionaire Next Door",
    genre: "Drama",
    requiredElements: "the Secret Billionaire trope, dramatic status reversals and a modern setting with no magic",
    forbiddenElements: "magic and supernatural powers",
    disqualifiers: "every episode titled",
    contentRating: "Explicit sexual content is not allowed.",
    wordTarget: "100,000",
    episodeWords: "1,500 to 1,800 words advised; 1,000 to 5,000 allowed",
    judging: "theme fit, retention, steady publishing and series length",
    rubric: "Chapter 1: A personal humiliation and Hour 5: A bigger second-half goal",
    premises: "scholarship-student heir and waiter turned caterer",
  };
  for (const v of PROMPT_VARIABLES) check(filled.includes(`${v}=[${want[v]}]`), `{{${v}}} substitutes from the brief`, filled.split("\n").find((l) => l.startsWith(`${v}=`)));
  check(!filled.includes("{{") && !filled.includes("}}"), "nothing is left unfilled", filled);
  check(fillPrompt("{{ name }} / {{genre}}", BRIEF) === "The Billionaire Next Door / Drama", "spaces inside the braces are allowed");

  const empty = promptValues(createBrief({ name: "X", genre: "Y" }));
  check(empty.requiredElements === "none listed" && empty.premises === "none listed" && empty.rubric === "no rubric checklist" && empty.contentRating === "The contest page does not state a content rating.",
    "an empty list reads none listed, no checklist reads as such, an unstated rating reads plainly", show(empty));
  check(promptValues(null).name === "this contest" && promptValues(null).wordTarget === "100,000", "no brief fills from the defaults", show(promptValues(null)));

  // ---------- prizes refused ----------
  for (const t of ["Prizes: {{prizes}}", "{{ prizes }}", "{{Prizes}}", "{{name}} {{PRIZES}}"]) {
    const m = thrown(() => fillPrompt(t, BRIEF));
    check(typeof m === "string" && /prizes are for the writer's decision only and never go into a prompt/.test(m), `a template naming ${t.match(/\{\{[^}]*\}\}/g).pop()} is refused`, show(m));
  }
  check(REFUSED_VARIABLES.includes("prizes") && !PROMPT_VARIABLES.includes("prizes"), "prizes is a refused variable, never a filled one");
  check(!fillPrompt(all, BRIEF).includes("$") && !/2,000|1,200/.test(fillPrompt(all, BRIEF)), "no prize figure reaches a filled prompt, though the brief holds prizes");

  // ---------- unknown variables reported ----------
  const unk = thrown(() => fillPrompt("{{name}} {{dates}} {{wordsPerDay}} {{dates}}", BRIEF));
  check(unk === "The template names variables the brief does not fill: {{dates}}, {{wordsPerDay}}.", "unknown variables are named, each once, and nothing is filled", show(unk));
  check(thrown(() => fillPrompt("{{nme}}", BRIEF)) === "The template names a variable the brief does not fill: {{nme}}.", "a misspelt variable is named");
  const both = thrown(() => fillPrompt("{{prizes}} {{foo}}", BRIEF));
  check(/never go into a prompt\. The template names a variable the brief does not fill: \{\{foo\}\}\./.test(both || ""), "prizes and an unknown variable are both reported", show(both));
  check(/needs the template as text/.test(thrown(() => fillPrompt(null, BRIEF)) || ""), "a template that is not text is refused");
  check(fillPrompt("{{name}}", { ...BRIEF, name: "{{prizes}}" }) === "{{prizes}}", "a value is substituted once, never read again as a variable");

  // ---------- prompts/premise.md ----------
  const used = templateVariables(PREMISE);
  check(used.length === PROMPT_VARIABLES.length && PROMPT_VARIABLES.every((v) => used.includes(v)), "prompts/premise.md uses every brief variable and nothing else", show(used));
  const premise = fillPrompt(PREMISE, BRIEF);
  check(!premise.includes("{{") && !/prize|\$/i.test(premise), "prompts/premise.md fills with nothing left over and no prize", premise.slice(0, 200));
  check(/exactly three premise variants/.test(PREMISE) && /rationale/i.test(PREMISE) && /judging notes/.test(PREMISE), "it asks for exactly three variants, each with a rationale against the judging notes");
  check(/wait for their answer before you write anything else\.\s*$/.test(PREMISE), "it ends by waiting for the writer's choice");
  check(!PREMISE.includes("\u2014") && !premise.includes("\u2014"), "no em dash in the prompt");
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
