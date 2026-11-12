// Scores a captured model run against the golden set and prints the scorecard. This is the entry point for a real
// model's output: ask the model for a post_review on each fixture's draft and bible, save what it posts, run this.
//   node app/lib/eval/run.mjs <captured.json>
// captured.json is an array of { fixtureId, review }, where `review` is the object the model posted with post_review
// ({ tier1, tier2, tier3 }). The scorer judges the review JSON only, so output from any model scores the same way.
// Exit code: 0 = PASS on the full golden set. 1 = CONCERN, an unknown fixtureId, a bad entry, or fixtures with no entry.
// 2 = bad usage or an unreadable file.
import { readFileSync } from "node:fs";
import { FIXTURES, fixtureById } from "./fixtures.mjs";
import { scoreReview, scorecard, formatScorecard } from "./score.mjs";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node app/lib/eval/run.mjs <captured.json>\n  captured.json: an array of { fixtureId, review }, one per fixture you ran");
  process.exit(2);
}

let captured;
try {
  captured = JSON.parse(readFileSync(file, "utf8"));
} catch (e) {
  console.error(`Could not read ${file} as JSON: ${e.message}`);
  process.exit(2);
}
if (!Array.isArray(captured)) {
  console.error(`${file} must hold an array of { fixtureId, review }.`);
  process.exit(2);
}

let problems = 0;
const warn = (msg) => { problems++; console.error(msg); };
const results = [];
const seen = new Set();
captured.forEach((entry, i) => {
  const id = entry && typeof entry.fixtureId === "string" ? entry.fixtureId : null;
  if (!id) return warn(`Entry ${i + 1} has no fixtureId: skipped.`);
  const fixture = fixtureById(id);
  if (!fixture) return warn(`Unknown fixtureId "${id}" (entry ${i + 1}): skipped. Known: ${FIXTURES.map((f) => f.id).join(", ")}.`);
  if (seen.has(id)) return warn(`Duplicate fixtureId "${id}" (entry ${i + 1}): skipped, the first one is scored.`);
  if (!entry.review || typeof entry.review !== "object") return warn(`Entry ${i + 1} ("${id}") has no review object: skipped.`);
  seen.add(id);
  results.push({ fixtureId: id, scores: scoreReview(fixture, entry.review) });
});

const absent = FIXTURES.filter((f) => !seen.has(f.id)).map((f) => f.id);
if (absent.length) warn(`Not scored (no usable entry): ${absent.join(", ")}. A PASS needs the full golden set.`);

const card = scorecard(results);
console.log(formatScorecard(card));
process.exitCode = problems || card.headline !== "PASS" ? 1 : 0;
