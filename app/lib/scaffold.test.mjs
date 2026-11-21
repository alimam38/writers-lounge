// Checks the studio's scripted scaffold (app/story.js): beats are bracketed notes on their own paragraphs,
// not prose sentences, the fixed lines stay, and the writer's proper nouns keep their capitals. story.js is a
// client module, but these functions touch no browser API, so Node can import it (Node 22.7 or newer, which reads
// a .js file with import syntax as a module). Run: npm run test:scaffold
import { lower, phrase, beatNote, episodeIdeas, outlineFor, draftScenes } from "../story.js";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);

try {
  // ---------- lower(): only a leading article or pronoun loses its capital ----------
  check(lower("Calder Point, a fishing town.") === "Calder Point, a fishing town", "lower keeps a proper noun's capital and drops the full stop", show(lower("Calder Point, a fishing town.")));
  check(lower("The harbour at dawn") === "the harbour at dawn" && lower("A storm is coming!") === "a storm is coming" && lower("An old map") === "an old map",
    "lower lowercases a leading The, A or An");
  check(["He", "She", "They", "It"].every((w) => lower(`${w} waits.`) === `${w.toLowerCase()} waits`) && lower("It's late") === "it's late",
    "lower lowercases a leading He, She, They or It");
  check(lower("Alice wants answers") === "Alice wants answers" && lower("Theo, her brother") === "Theo, her brother" && lower("Anna") === "Anna" && lower("Ithaca") === "Ithaca",
    "lower leaves names that merely start with those letters alone (Alice, Theo, Anna, Ithaca)");
  check(lower("") === "" && lower(undefined) === "" && lower(null) === "", "lower of nothing is empty text");
  check(phrase("Quiet and tense.") === "quiet and tense" && phrase("What do we owe the past?") === "what do we owe the past" && phrase("") === "",
    "phrase (tone and themes) always lowers the first letter, since those are descriptions, not names");

  // ---------- the scaffold ----------
  const answers = {
    idea: "A lighthouse keeper finds letters from the future",
    characters: "Mara Quinn, an archivist who wants answers",
    cast: "Theo, her brother; Ines, the clerk",
    world: "Calder Point, a grey coastal town in 1952",
    tone: "Quiet and tense",
    themes: "What do we owe the past?",
  };
  const idea = episodeIdeas(answers)[0];
  const outline = outlineFor(idea, answers);
  const scenes = draftScenes(outline, answers);
  const paras = scenes.flat();
  const beats = outline.scenes.flatMap((s) => s.beats);
  const notes = paras.filter((p) => p.startsWith("[Beat: "));

  check(scenes.length === outline.scenes.length, "one scaffold block per outline scene", show(scenes.length));
  check(notes.length === beats.length && beats.every((b) => notes.includes(beatNote(b))),
    "every beat appears once, as a bracketed [Beat: ...] note", show({ notes: notes.length, beats: beats.length }));
  check(notes.every((n) => /^\[Beat: [^\n]+\]$/.test(n) && !/[.?!]\]$/.test(n)), "each beat note is one paragraph, bracketed, without a trailing full stop", show(notes[0]));
  check(beats.every((b) => !paras.includes(b)), "no beat is rendered as a prose sentence");
  check(paras[0].startsWith("The day started like any other in Calder Point") && paras.some((p) => p.startsWith("So Mara Quinn went looking for a quiet corner"))
    && paras[paras.length - 1].startsWith("Then the quiet broke."),
  "the fixed prose lines stay: the opening, the quiet corner and the closing line", show([paras[0], paras[paras.length - 1]]));
  check(!/calder Point/.test(paras.join("\n")) && /Calder Point/.test(paras.join("\n")), "the proper noun keeps its capital everywhere (no \"calder Point\")");
  check(paras.some((p) => p.includes("different here, quiet and tense,")) && !/Quiet and tense/.test(paras.join("\n")), "the tone sits mid-sentence in lower case");
  check(scenes.every((ps) => ps.every((p) => p.trim() && !p.includes("\n"))), "every paragraph is non-empty and single-line, so blocks join with blank lines");
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
