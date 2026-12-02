// Checks the Export for Sherpa pack builder (app/lib/sherpa-pack.mjs): heading order, the 25-character title rule, the
// synopsis length, the folded cliffhanger, the warnings, the 5 MB guard (in UTF-8 bytes, not characters), the file name,
// the series title against the episode title, point of view and tense, the characters, later episodes, and a round trip of a sample shaped like the studio's saved series. Run: npm run test:pack
import { readFileSync } from "node:fs";
import { buildSherpaPack, shortTitle, slugOf, formatBytes, styleOf, buildSynopsis, episodesForPack, MAX_BYTES, TITLE_MAX, SYNOPSIS_MIN, SYNOPSIS_MAX } from "./sherpa-pack.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const headings = (md) => md.split("\n").filter((l) => /^## /.test(l)).map((l) => l.slice(3));
const section = (md, name) => { const m = md.split(/^## /m).find((s) => s.startsWith(name + "\n")); return m ? m.slice(name.length + 1).replace(/\n+$/, "") : null; };
const codes = (r) => r.warnings.map((w) => w.code);
const EM = String.fromCharCode(0x2014);

// A sample with the same fields as the saved series (board.answers, title, text, bible, plan), with invented content.
const EPISODE = [
  "The lamp had been dark for eleven years when Mara climbed the stairs and found it burning.",
  "She stood in the doorway of the lantern room. Salt wind pushed at the glass, and she did not move.",
  "\"You should not be here,\" said the keeper's radio, in her brother's voice.",
  "Mara put her hand on the cold rail. She had come to sell the place. She sat down instead.",
].join("\n\n");
const SAMPLE = {
  title: "The Lamp at Calder Point",
  storyboard: {
    name: "Writer",
    answers: {
      idea: "Mara returns to her late brother's lighthouse to sell it and finds the lamp burning. Someone has been using it to send a signal, and the signal is meant for her. She has one night to decide whether to answer it.",
      characters: "Mara Quill, a salvage surveyor who left the coast years ago and never forgave it",
      cast: "Tomas Quill, her brother, missing since the storm; Old Hesk, the harbour caretaker who knows more than he says",
      world: "A cold northern coast, the present day, a lighthouse above a fishing village that is slowly emptying",
      tone: "Quiet, tense and wistful, with dry humour. Third person, past tense.",
      themes: "What do we owe the people we leave behind?",
    },
  },
  bible: [
    { id: "b-0-mara-quill", name: "Mara Quill", aka: "", note: "A salvage surveyor, sharp and guarded, who left the coast at nineteen." },
    { id: "b-1-tomas-quill", name: "Tomas Quill", aka: "Tom", note: "Her older brother, the last lighthouse keeper, missing since the storm." },
    { id: "b-2-old-hesk", name: "Old Hesk", aka: "", note: "The harbour caretaker. He keeps the village's secrets and a spare key." },
  ],
  plan: {
    idea: {
      title: "The Lamp at Calder Point",
      setup: "Mara reaches the lighthouse at dusk, expecting a dead building, and finds the lamp lit.",
      stakes: "She can leave on the evening bus or stay and learn who lit it, but Old Hesk has already noticed she is back.",
      cliff: "A choice appears that only Mara can make, and both paths lead somewhere she has never been told about.",
    },
    scenes: [
      { n: 1, place: "the harbour road", beats: ["Mara arrives on the last bus.", "Old Hesk hands her the keys without being asked."] },
      { n: 2, place: "the lantern room", beats: ["The lamp is burning and the radio speaks.", "Mara has to choose: run, or stay and listen."] },
      { n: 3, place: "the village, later", beats: ["Word that Mara is back starts to travel.", "Old Hesk watches the lamp from the harbour wall and tells no one what he sees."] },
      { n: 4, place: "the cliff path", beats: ["Mara finds fresh boot prints leading up to the lantern room door.", "The radio crackles again, and this time it says her name twice."] },
    ],
    range: "1,800-2,000 words",
    chosenAt: "2026-11-20T10:00:00.000Z",
  },
  episodes: [{ n: 1, title: "Light in the Glass", text: EPISODE }],
  genre: ["MYSTERY", "SUPERNATURAL"],
};
const pack = (over = {}) => buildSherpaPack({ ...SAMPLE, ...over });
// A longer episode (three paragraphs of dated sentences), for the checks that top a thin synopsis up from its opening.
const LONG_EPISODE = [0, 1, 2].map((p) => Array.from({ length: 8 }, (_, i) => `Mara counted the stairs again, and the count came to ${30 + p * 8 + i}.`).join(" ")).join("\n\n");

try {
  // ---------- headings, in order ----------
  const full = pack();
  const ORDER = ["Title", "Logline", "Genre", "Themes", "Tone and style", "Synopsis", "Characters", "World and setting", "Series arc and cliffhanger plan", "Episode 1 full text"];
  check(show(headings(full.markdown)) === show(ORDER), "the sections come in the required order", show(headings(full.markdown)));
  check(full.markdown.startsWith("# The Lamp at Calder Point: story pack for Sherpa\n"), "the pack opens with a single heading naming the story");
  check(full.warnings.length === 0, "a complete story gives no warnings", show(codes(full)));

  // ---------- the title rule ----------
  check(section(full.markdown, "Title") === "The Lamp at Calder Point\n\nEpisode title: Light in the Glass" && "The Lamp at Calder Point".length <= TITLE_MAX, "a title of 25 characters or fewer is kept as it is, with the episode title on its own line", show(section(full.markdown, "Title")));
  check(section(full.markdown, "Title").split("\n")[0] === "The Lamp at Calder Point" && full.title === "The Lamp at Calder Point" && full.markdown.startsWith("# The Lamp at Calder Point:") && !full.markdown.split("\n")[0].includes("Light in the Glass"), "the Title section and the heading use the series title, not the episode title");
  check(!section(pack({ episodes: [{ n: 1, title: "The Lamp at Calder Point", text: EPISODE }] }).markdown, "Title").includes("Episode title:") && !section(pack({ episodes: [{ n: 1, title: "Untitled episode", text: EPISODE }] }).markdown, "Title").includes("Episode title:"), "an episode title equal to the series title, or the untitled placeholder, adds no line");
  const longT = pack({ title: "The Lamp at Calder Point and the Long Night Shift" });
  const titleBody = section(longT.markdown, "Title");
  check(titleBody.split("\n")[0].length <= TITLE_MAX && titleBody.split("\n")[0] === "The Lamp at Calder Point", "a long title is shortened in the Title section", show(titleBody));
  check(titleBody.includes("Full title: The Lamp at Calder Point and the Long Night Shift"), "the full title stays in the body");
  const tw = longT.warnings.find((w) => w.code === "title-long");
  check(!!tw && tw.message.includes("The Lamp at Calder Point") && tw.message.includes("49 characters"), "a long title warns, with the suggested short form", show(tw));
  check(shortTitle("Starfall Creation: Intergalactic Entry") === "Starfall Creation", "shortTitle cuts at a colon when the first part fits");
  check(shortTitle("The Quick Brown Fox of the North") === "The Quick Brown Fox", "shortTitle never ends on a joining word", shortTitle("The Quick Brown Fox of the North"));
  check(shortTitle("Supercalifragilisticexpialidocious Adventure").length <= TITLE_MAX && shortTitle("x".repeat(60)).length === TITLE_MAX, "shortTitle always fits, even one long word");

  // ---------- the synopsis ----------
  const synWords = words(section(full.markdown, "Synopsis"));
  check(synWords >= SYNOPSIS_MIN && synWords <= SYNOPSIS_MAX && synWords === full.synopsisWords, `the synopsis is ${SYNOPSIS_MIN} to ${SYNOPSIS_MAX} words`, String(synWords));
  const longIdea = "Mara returns to the lighthouse and finds the lamp lit. ".repeat(60);
  const synLong = buildSynopsis({ storyboard: { idea: longIdea }, plan: SAMPLE.plan, episodeText: EPISODE });
  check(synLong.words <= SYNOPSIS_MAX && synLong.synopsis.includes("Episode 1 ends on"), "a very long idea is cut to fit and still ends on the cliffhanger", String(synLong.words));
  const syn = section(full.markdown, "Synopsis");
  check(syn.includes("Episode 1 ends on this turn: a choice appears that only Mara can make, and both paths lead somewhere she has never been told about."), "the cliffhanger is folded into the synopsis as a sentence");
  check(!/^\s*[-*\d]/m.test(syn) && !/cliffhanger:/i.test(syn), "the synopsis is prose: no bullets and no label");
  const scripted = buildSynopsis({ storyboard: { idea: "A student finds a door." }, plan: { idea: { cliff: "End on the moment Mara can't go back, so the question becomes personal." } } });
  check(scripted.synopsis.endsWith("Episode 1 ends on the moment Mara can't go back, so the question becomes personal."), "an instruction-style cliffhanger (End on...) becomes a sentence", scripted.synopsis);
  const thin = pack({ plan: null, episodes: [{ n: 1, title: "x", text: LONG_EPISODE }], storyboard: { answers: { idea: "A keeper's sister comes home." } } });
  check(codes(thin).includes("synopsis-padded") && thin.synopsisWords >= SYNOPSIS_MIN, "thin material is topped up with the opening of Episode 1, and says so", show(codes(thin)));
  const sparse = pack({ plan: null, episodes: [], storyboard: { answers: { idea: "A keeper's sister comes home." } } });
  check(codes(sparse).includes("synopsis-short"), "a synopsis that cannot reach the minimum warns instead of inventing", show(codes(sparse)));

  const hugeCliff = Array.from({ length: 300 }, (_, i) => `w${i + 1}`).join(" ");
  const synHuge = buildSynopsis({ storyboard: { idea: "A student finds a door." }, plan: { idea: { cliff: hugeCliff } } });
  check(synHuge.long && synHuge.words === SYNOPSIS_MAX && synHuge.synopsis.startsWith("Episode 1 ends on this turn: w1 ") && synHuge.synopsis.includes("w244") && !synHuge.synopsis.includes("w245") && synHuge.synopsis.endsWith("."), "a cliffhanger over the budget cuts the synopsis to its first 250 words, from the start", show([synHuge.words, synHuge.long, synHuge.synopsis.slice(-20)]));
  const packHuge = pack({ plan: { ...SAMPLE.plan, idea: { ...SAMPLE.plan.idea, cliff: hugeCliff } } });
  const lw = packHuge.warnings.find((w) => w.code === "synopsis-long");
  check(!!lw && lw.level === "warn" && !codes(packHuge).includes("synopsis-short") && packHuge.synopsisWords === SYNOPSIS_MAX, "a synopsis cut for length warns (warn level)", show(codes(packHuge)));
  check(!codes(full).includes("synopsis-long") && !buildSynopsis({ storyboard: { idea: longIdea }, plan: SAMPLE.plan, episodeText: EPISODE }).long, "a synopsis that fits is never flagged as long");

  // ---------- no scripted arc boilerplate ----------
  check(!full.markdown.includes("Current arc") && !/survive the first test|cannot be undone/.test(full.markdown), "the studio's arc boilerplate (conflict, end point) is not fed into the pack");
  check(pack({ extraWarnings: [{ code: "genre-inferred", level: "note", message: "Genre tags were inferred." }] }).warnings.some((w) => w.code === "genre-inferred" && w.level === "note"), "warnings passed in by the studio page are kept, with their level");

  // ---------- warnings for what is missing ----------
  const empty = buildSherpaPack({});
  const want = ["missing-logline", "missing-genre", "missing-themes", "missing-tone", "missing-synopsis", "missing-characters", "missing-world", "missing-arc", "no-episode-text"];
  check(want.every((c) => codes(empty).includes(c)), "an empty studio warns about every missing section", show(codes(empty)));
  check(show(headings(empty.markdown)) === show(ORDER) && empty.fileName === "untitled-story-sherpa-pack.md" && !empty.refused, "an empty studio still gives a pack with every heading");
  const noText = pack({ episodes: [] });
  check(codes(noText).includes("no-episode-text") && section(noText.markdown, "Episode 1 full text") === "No episode text yet.", "no episode text warns and leaves the section marked");

  // ---------- the size guard ----------
  const big = pack({ episodes: [{ n: 1, title: "x", text: "word ".repeat(1100000) }] });
  const tooBig = big.warnings.find((w) => w.code === "too-big");
  check(big.refused && big.markdown === "" && big.bytes > MAX_BYTES && tooBig && tooBig.level === "error", "a pack over 5 MB is refused with an error", show([big.refused, big.bytes, codes(big)]));
  const nearly = pack({ episodes: [{ n: 1, title: "x", text: "w".repeat(MAX_BYTES - 6000) }] });
  check(!nearly.refused && nearly.bytes <= MAX_BYTES && nearly.bytes > MAX_BYTES - 6000, "a pack just under 5 MB is built", show([nearly.refused, nearly.bytes]));
  check(formatBytes(900) === "900 bytes" && formatBytes(12288) === "12.0 KB" && formatBytes(MAX_BYTES) === "5.00 MB", "sizes are shown in plain units");
  check(full.bytes === new TextEncoder().encode(full.markdown).length, "bytes is the UTF-8 size of the Markdown");
  // the limit is in bytes: 2.7 million characters of e-acute are 5.4 MB in UTF-8, though the character count is under the limit
  const wide = pack({ episodes: [{ n: 1, title: "x", text: "é".repeat(2_700_000) }] });
  const wideWarn = wide.warnings.find((w) => w.code === "too-big");
  check(2_700_000 < MAX_BYTES && wide.refused && wide.markdown === "" && wide.bytes > MAX_BYTES && !!wideWarn && wideWarn.level === "error" && /accepts 5\.00 MB/.test(wideWarn.message), "a pack of 2.7 million two-byte characters (about 5.4 MB in UTF-8) is refused with the too-big warning", show([wide.refused, wide.bytes, codes(wide)]));
  const curly = pack({ episodes: [{ n: 1, title: "x", text: "“You should not be here,” she said. It was Mara’s lamp, and Tomas’s before it." }] });
  check(curly.bytes > curly.markdown.length && curly.bytes === new TextEncoder().encode(curly.markdown).length, "a pack with curly quotes counts more bytes than characters", show([curly.bytes, curly.markdown.length]));

  // ---------- the file name ----------
  check(full.fileName === "the-lamp-at-calder-point-sherpa-pack.md", "the file name is a slug of the title", full.fileName);
  check(slugOf("  Caf\u00e9: l'\u00e9t\u00e9 -- 2!  ") === "cafe-l-ete-2" && slugOf("???") === "story" && slugOf("a".repeat(80)).length === 40, "the slug drops accents and punctuation, has a fallback, and is capped", show([slugOf("  Caf\u00e9: l'\u00e9t\u00e9 -- 2!  "), slugOf("???")]));
  check(pack({ title: "The Lamp at Calder Point and the Long Night Shift" }).fileName.startsWith("the-lamp-at-calder-point-and-the-long"), "the slug is built from the full title, not the short form");

  // ---------- point of view and tense ----------
  const sbTone = styleOf({ tone: "Quiet. Third person, past tense, close to Mara." }, "I walk. I am here.");
  check(sbTone.pov === "third" && sbTone.tense === "past" && !sbTone.inferred, "point of view and tense stated in the storyboard win, and are not inferred");
  const inferred = styleOf({}, EPISODE);
  check(inferred.pov === "third" && inferred.tense === "past" && inferred.inferred, "otherwise they are read from the episode text, ignoring dialogue", show(inferred));
  const first = styleOf({}, "I walk to the harbour. I am cold, and my hands shake. She is gone, I think. \"He was here,\" she says.");
  check(first.pov === "first" && first.tense === "present", "first person and present tense are recognised", show(first));
  check(codes(full).includes("pov-inferred") === false && codes(pack({ storyboard: { answers: { ...SAMPLE.storyboard.answers, tone: "Quiet and tense" } } })).includes("pov-inferred") && section(full.markdown, "Tone and style").includes("Point of view and tense: third person, past tense."), "an inferred point of view is flagged once, and written into Tone and style");

  // ---------- characters ----------
  const chars = section(full.markdown, "Characters").split("\n");
  check(chars.length === 3 && chars.every((l) => /^- \*\*[^*]+\*\* \([^)]+\): .+/.test(l)), "one line per character, each with a role", show(chars));
  check(chars[0].includes("(protagonist)") && chars[1].includes("(her brother)") && chars[1].includes("Also called Tom.") && chars[2].startsWith("- **Old Hesk** (supporting character):"), "the protagonist is named, and an alias is kept", show(chars));
  const fromCast = section(pack({ bible: [] }).markdown, "Characters").split("\n");
  check(fromCast.length === 3 && fromCast[0].includes("(protagonist)") && /\(her brother\)/.test(fromCast[1]), "with no bible, the characters come from the storyboard cast", show(fromCast));

  // ---------- later episodes ----------
  const multi = pack({ episodes: [{ n: 2, title: "Second", text: "The second night began." }, { n: 1, title: "The Lamp at Calder Point", text: EPISODE }, { n: 3, title: "Third", beat: "Hesk tells the truth" }] });
  check(show(headings(multi.markdown).slice(-2)) === show(["Episode 1 full text", "Episode 2 full text"]) && multi.markdown.indexOf("The second night began.") > multi.markdown.indexOf("## Episode 2 full text"), "finished later episodes follow Episode 1, in order", show(headings(multi.markdown)));
  check(section(multi.markdown, "Series arc and cliffhanger plan").includes("- Episode 3, Third: Hesk tells the truth"), "a planned episode with no text is listed in the arc section");

  // ---------- the episode numbers in the synopsis ----------
  const later = buildSynopsis({ storyboard: { idea: "A student finds a door." }, plan: { idea: { cliff: "End on the moment Mara can't go back." } }, episodeText: EPISODE, episodeN: 3 });
  check(later.synopsis.includes("Episode 3 opens like this:") && later.synopsis.endsWith("Episode 3 ends on the moment Mara can't go back.") && !later.synopsis.includes("Episode 1"), "the synopsis names the first written episode's number, not always Episode 1", later.synopsis.slice(-80));
  const split = buildSynopsis({ storyboard: { idea: "A student finds a door." }, plan: { idea: { cliff: "End on the moment Mara can't go back." } }, episodeText: EPISODE, episodeN: 2, planN: 4 });
  check(split.synopsis.includes("Episode 2 opens like this:") && split.synopsis.endsWith("Episode 4 ends on the moment Mara can't go back."), "the cliffhanger is numbered for the episode its plan belongs to", split.synopsis.slice(-60));
  const fromTwo = pack({ episodes: [{ n: 1, title: "One", draft: true, beat: "Mara arrives" }, { n: 2, title: "Two", text: EPISODE }], plan: { idea: { cliff: "End on the radio." } }, planN: 2, storyboard: { answers: { idea: "A student finds a door." } } });
  check(section(fromTwo.markdown, "Synopsis").includes("Episode 2 opens like this:") && section(fromTwo.markdown, "Synopsis").endsWith("Episode 2 ends on the radio."), "a pack whose first written episode is 2 says Episode 2 in the synopsis", section(fromTwo.markdown, "Synopsis").slice(-80));
  check(section(fromTwo.markdown, "Series arc and cliffhanger plan").includes("- Episode 1, One: drafted, not finished, so not in this pack. Mara arrives.") && !headings(fromTwo.markdown).includes("Episode 1 full text"), "a draft left out is named in the arc and has no full text section", section(fromTwo.markdown, "Series arc and cliffhanger plan"));
  const prose = Array.from({ length: 12 }, (_, i) => `Mara walked the long cold road past the harbour wall for the ${i + 1} time that night.`).join(" ");
  const padTwo = pack({ episodes: [{ n: 1, title: "One", draft: true }, { n: 2, title: "Two", text: prose }], plan: null, storyboard: { answers: { idea: "A student finds a door." } } });
  const padNote = padTwo.warnings.find((w) => w.code === "synopsis-padded");
  check(Boolean(padNote) && padNote.message.includes("Episode 2") && !padNote.message.includes("Episode 1"), "the padded-synopsis note names the episode it quoted", show(padTwo.warnings.map((w) => w.code)));

  // ---------- which episodes go into the pack ----------
  const LONG = Array.from({ length: 1600 }, (_, i) => "w" + i).join(" ");
  const ep = (id, text, status = "draft", extra = {}) => ({ id, title: id.toUpperCase(), text, status: { status, publishedAt: status === "published" ? "2026-12-01T00:00:00.000Z" : null }, plan: null, createdAt: "x", updatedAt: "x", ...extra });
  const doc = { schema: 2, currentEpisodeId: "c", episodes: [ep("a", LONG, "published"), ep("b", "a short draft"), ep("c", LONG), ep("d", "", "planned", { beat: "the end" })] };
  const sel = episodesForPack(doc);
  check(show(sel.episodes.filter((e) => e.text).map((e) => e.n)) === show([1, 3]) && !sel.warnings.length, "published and complete episodes go in, in order; a short draft does not", show(sel.episodes.map((e) => [e.n, Boolean(e.text), e.draft])));
  check(sel.episodes[1].draft === true && sel.episodes[3].draft === false && sel.episodes[3].beat === "the end", "a left-out draft is marked draft, a planned episode is not");
  const drafts = { schema: 2, currentEpisodeId: "y", episodes: [ep("x", "first draft words"), ep("y", "second draft words"), ep("z", "")] };
  const dsel = episodesForPack(drafts);
  check(show(dsel.episodes.filter((e) => e.text).map((e) => e.n)) === show([2]) && dsel.warnings.length === 1 && dsel.warnings[0].code === "draft-included" && dsel.warnings[0].message.includes("Episode 2"), "with nothing finished, the current draft goes in with a warning", show(dsel.warnings));
  const noCur = episodesForPack({ ...drafts, currentEpisodeId: "z" });
  check(show(noCur.episodes.filter((e) => e.text).map((e) => e.n)) === show([1]), "if the current episode has no text, the first one with text goes in");
  const blankSel = episodesForPack({ schema: 2, currentEpisodeId: "z", episodes: [ep("z", "")] });
  check(!blankSel.episodes.some((e) => e.text) && !blankSel.warnings.length && blankSel.plan === null, "no text anywhere: nothing goes in and no draft warning");
  check(episodesForPack(null).episodes.length === 0, "no document gives no episodes");
  const P1 = { idea: { title: "one" } };
  const P3 = { idea: { title: "three" } };
  const plans = { ...doc, episodes: [ep("a", LONG, "published"), ep("b", "a short draft", "draft", { plan: P1 }), ep("c", LONG, "draft", { plan: P3 })] };
  const psel = episodesForPack(plans);
  check(psel.plan === P3 && psel.planN === 3, "the plan comes from the first included episode that has one", show([psel.planN]));
  const onlyDraftPlan = episodesForPack({ ...doc, episodes: [ep("a", LONG, "published"), ep("b", "a short draft", "draft", { plan: P1 })] });
  check(onlyDraftPlan.plan === P1 && onlyDraftPlan.planN === 2, "else from any episode that has one");

  // ---------- determinism and a round trip ----------
  const before = JSON.stringify(SAMPLE);
  const a = pack();
  const b = pack();
  check(a.markdown === b.markdown && show(a.warnings) === show(b.warnings) && JSON.stringify(SAMPLE) === before, "the same input gives the same pack, and the input is not changed");
  check(a.markdown.includes(EPISODE) && a.markdown.endsWith(EPISODE + "\n"), "round trip: Episode 1 is in the pack word for word");
  check(["Mara Quill", "Tomas Quill", "Old Hesk"].every((n) => a.markdown.includes(n)) && a.markdown.includes("A cold northern coast") && a.markdown.includes("Mystery, Supernatural") && a.markdown.includes("What do we owe the people we leave behind?"), "round trip: characters, world, genre and themes come through");
  check(section(a.markdown, "Series arc and cliffhanger plan").includes("- Scene 2, the lantern room: The lamp is burning and the radio speaks. Mara has to choose: run, or stay and listen.") && section(a.markdown, "Series arc and cliffhanger plan").includes("- Cliffhanger: A choice appears"), "round trip: the arc and cliffhanger plan is kept as a list too");
  check(!a.markdown.includes(EM) && !readFileSync(new URL("./sherpa-pack.mjs", import.meta.url), "utf8").includes(EM) && !readFileSync(new URL("../sherpa-export.jsx", import.meta.url), "utf8").includes(EM), "no em dashes in the pack or in the source");
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
