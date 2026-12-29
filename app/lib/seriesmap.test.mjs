// Checks the pure rules behind the Series map (app/lib/seriesmap.mjs): word counting, episode 1 status, renumbering,
// published-word totals, the milestone scale, the draft queue, sequence warnings, card layout, and the rows and moves
// from the episodes document. Run: npm run test:map
import { isDeepStrictEqual } from "node:util";
import { countWords, buildEpisodes, episodesFromDoc, moveIds, cumulativePublished, scaleMax, milestoneFractions, draftQueue, sequenceWarnings, layoutCards, summarize, refusalMessage } from "./seriesmap.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const same = isDeepStrictEqual;
const show = (v) => JSON.stringify(v);
const words = (n) => Array.from({ length: n }, () => "w").join(" ");
const MS = [10000, 30000, 50000, 70000, 90000, 110000];

try {
  // ---------- word counting ----------
  check(countWords("") === 0, "countWords: empty text is 0");
  check(countWords("  \n\t ") === 0 && countWords(undefined) === 0 && countWords(null) === 0, "countWords: whitespace, undefined and null are 0");
  check(countWords("  one two\nthree\t four  ") === 4, "countWords: splits on any whitespace and ignores the edges");

  // ---------- episode 1 status ----------
  const ep1 = (text, status) => buildEpisodes({ legacy: { text, title: "Pilot", status }, planned: [] })[0];
  check(ep1("", "draft").status === "planned" && ep1("", "draft").words === 0, "episode 1 with 0 words is planned");
  check(ep1(words(400), "draft").status === "drafting" && ep1(words(400), "draft").words === 400, "episode 1 with 400 words is drafting");
  check(ep1(words(1500), "draft").status === "complete", "episode 1 with 1500 words is complete");
  check(ep1(words(1000), "draft").status === "complete" && ep1(words(999), "draft").status === "drafting", "the complete line is 1000 words");
  check(ep1(words(1500), "published").status === "published" && ep1(words(1500), "published").words === 1500, "episode 1 published stays published and keeps its words");
  check(ep1("", "published").status === "published", "published wins even at 0 words");
  check(ep1("x", "draft").n === 1 && ep1("x", "draft").arc === 0 && ep1("x", "draft").id === "episode-1", "episode 1 is n 1, arc 0");

  // ---------- planned entries: kept, sorted, renumbered from 2 ----------
  const planned = [
    { id: "c", n: 9, title: "Third", beat: "b3", arc: 2, status: "planned" },
    { id: "a", n: 4, title: "First planned", beat: "b1", arc: 0, status: "drafting" },
    { id: "b", n: 4, title: "Tie keeps order", beat: "b2", arc: 1, status: "planned" },
  ];
  const eps = buildEpisodes({ legacy: { text: "", title: "", status: "draft" }, planned });
  check(same(eps.map((e) => e.id), ["episode-1", "a", "b", "c"]), "planned entries sort by n, ties keep their order", show(eps.map((e) => e.id)));
  check(same(eps.map((e) => e.n), [1, 2, 3, 4]), "planned entries renumber consecutively from 2", show(eps.map((e) => e.n)));
  check(eps.slice(1).every((e) => e.words === 0) && eps[1].title === "First planned" && eps[1].beat === "b1" && eps[3].arc === 2 && eps[1].status === "drafting", "planned entries keep their fields and have 0 words");
  check(buildEpisodes({ legacy: {}, planned: undefined }).length === 1, "no planned list gives just episode 1");

  // ---------- cumulative published words ----------
  const mix = [
    { n: 1, status: "published", words: 1620 },
    { n: 2, status: "complete", words: 0 },
    { n: 3, status: "published", words: 900 },
    { n: 4, status: "drafting", words: 500 },
  ];
  const cum = cumulativePublished(mix);
  check(same(cum.running, [1620, 1620, 2520, 2520]) && cum.total === 2520, "cumulative totals count published episodes only", show(cum));
  check(cumulativePublished([]).total === 0, "cumulative total of no episodes is 0");

  // ---------- the milestone scale ----------
  check(scaleMax(0, MS) === 10000, "scaleMax(0) is the first milestone");
  check(scaleMax(1600, MS) === 10000, "scaleMax(1600) is 10000");
  check(scaleMax(10000, MS) === 30000, "scaleMax(10000) moves up: strictly above the total");
  check(scaleMax(50001, MS) === 70000, "scaleMax(50001) is 70000");
  check(scaleMax(200000, MS) === 110000, "scaleMax(200000) stays at the last milestone");
  check(scaleMax(-5, MS) === 10000, "scaleMax is never below the first milestone");

  // ---------- milestone fractions ----------
  const fr = milestoneFractions(MS, 30000);
  check(same(fr.map((f) => f.label), ["10K", "30K", "50K", "70K", "90K", "110K"]), "milestone labels read 10K, 30K and so on", show(fr.map((f) => f.label)));
  check(Math.abs(fr[0].fraction - 1 / 3) < 1e-9 && fr[1].fraction === 1, "fraction is value over max");
  check(fr.slice(2).every((f) => f.fraction === 1), "fractions clamp to 1 past the axis");

  // ---------- draft queue ----------
  const st = (...s) => s.map((status, i) => ({ n: i + 1, status, words: 0 }));
  check(same(draftQueue(st("published", "drafting", "planned")), { inFlight: 1, limit: 3, over: false }), "draft queue counts drafting only here");
  check(same(draftQueue(st("drafting", "complete", "drafting")), { inFlight: 3, limit: 3, over: false }), "three in flight is at the limit, not over");
  check(same(draftQueue(st("drafting", "complete", "drafting", "complete", "published")), { inFlight: 4, limit: 3, over: true }), "four in flight is over the limit");

  // ---------- sequence warnings ----------
  check(same(sequenceWarnings(st("published", "published", "drafting")), []), "in-order publishing has no warnings");
  check(same(sequenceWarnings(st("published", "planned", "published")), ["Episode 3 is published before Episode 2"]), "a published episode after an unpublished one warns", show(sequenceWarnings(st("published", "planned", "published"))));
  check(sequenceWarnings(st("planned", "published", "published")).length === 2, "each out-of-order published episode gets its own warning");

  // ---------- layout ----------
  // Natural width runs from minCard (0 words) to maxCard (most words); too wide a row shrinks every card by one factor.
  const lay = (list, width = 960, opts = {}) => layoutCards(list, { width, ...opts });
  const right = (cards) => { const c = cards[cards.length - 1]; return c.x + c.w; };
  const ws = (cards) => cards.map((c) => c.w);
  check(same(lay([]), []), "no episodes lay out to nothing");
  const lone = lay([{ n: 1, words: 1600 }]);
  check(lone[0].w === 260 && lone[0].x === 0, "a lone card with 1600 words is 260 wide at x 0", show(ws(lone)));
  const planned1 = lay([{ n: 1, words: 0 }]);
  check(planned1[0].w === 120, "a lone planned card is 120 wide", show(ws(planned1)));
  const two = lay([{ n: 1, words: 1600 }, { n: 2, words: 0 }]);
  check(same(ws(two), [260, 120]) && same(two.map((c) => c.x), [0, 268]), "cards of 1600 and 0 words are 260 and 120 wide at x 0 and 268", show(two.map((c) => [c.x, c.w])));
  const three = lay([{ n: 1, words: 3000 }, { n: 2, words: 1500 }, { n: 3, words: 0 }]);
  check(same(ws(three), [260, 190, 120]), "cards of 3000, 1500 and 0 words are 260, 190 and 120 wide", show(ws(three)));
  check(three.every((c, i) => i === 0 || c.x === three[i - 1].x + three[i - 1].w + 8), "cards keep the 8px gap", show(three.map((c) => [c.x, c.w])));
  check(same(lay([{ n: 1, words: 400, status: "drafting" }])[0].status, "drafting"), "laid-out cards keep their episode fields");
  const thirty = lay(Array.from({ length: 30 }, (_, i) => ({ n: i + 1, words: 0 })));
  check(thirty.every((c) => c.w === thirty[0].w) && thirty[0].w < 120, "thirty planned cards shrink to one equal width", show(ws(thirty)));
  check(right(thirty) <= 960, "thirty planned cards plus gaps fit inside 960", show(right(thirty)));
  const mixed = lay(Array.from({ length: 12 }, (_, i) => ({ n: i + 1, words: i === 0 ? 1600 : 0 })));
  check(right(mixed) <= 960 && mixed[0].w > mixed[1].w && mixed[1].w === mixed[2].w, "a crowded row shrinks all cards by the same factor and still fits", show(ws(mixed)));
  check(Math.abs(mixed[0].w / mixed[1].w - 260 / 120) < 0.02, "shrinking keeps the 260 to 120 ratio", show(ws(mixed)));
  check(lay([{ n: 1, words: 5 }, { n: 2, words: 0 }], 200).every((c) => c.w > 0) && right(lay([{ n: 1, words: 5 }, { n: 2, words: 0 }], 200)) <= 200, "a narrow width shrinks the cards to fit it");
  check(lay([{ n: 1, words: 0 }, { n: 2, words: 0 }], 960, { minCard: 100 }).every((c) => c.w === 100), "minCard is an option");
  check(same(ws(lay([{ n: 1, words: 800 }, { n: 2, words: 0 }], 960, { maxCard: 300 })), [300, 120]), "maxCard is an option", show(ws(lay([{ n: 1, words: 800 }, { n: 2, words: 0 }], 960, { maxCard: 300 }))));
  check(same(ws(lay([{ n: 1, words: 800 }, { n: 2, words: 400 }, { n: 3, words: 0 }], 960, { minCard: 100, maxCard: 200 })), [200, 150, 100]), "minCard and maxCard together set the range", show(ws(lay([{ n: 1, words: 800 }, { n: 2, words: 400 }, { n: 3, words: 0 }], 960, { minCard: 100, maxCard: 200 }))));

  // ---------- summary ----------
  check(same(summarize(mix), { count: 4, published: 2, drafting: 1, planned: 0, totalWords: 3020, publishedWords: 2520 }), "summarize counts statuses and words", show(summarize(mix)));

  // ---------- rows from the episodes document ----------
  const t0 = "2026-12-02T00:00:00.000Z";
  const ep = (id, text, status = "draft", extra = {}) => ({ id, title: id.toUpperCase(), text, status: { status, publishedAt: status === "published" ? 1 : null }, plan: null, beat: "", arc: 0, createdAt: t0, updatedAt: t0, ...extra });
  const doc = { schema: 2, episodes: [ep("a", words(1200), "published"), ep("b", words(40)), ep("c", "", "complete", { beat: "the storm", arc: 2 }), ep("d", "")], currentEpisodeId: "a", migratedAt: null };
  const rows = episodesFromDoc(doc);
  check(same(rows.map((r) => [r.id, r.n, r.status, r.words, r.hasText]), [["a", 1, "published", 1200, true], ["b", 2, "drafting", 40, true], ["c", 3, "complete", 0, false], ["d", 4, "planned", 0, false]]),
    "rows follow the document's order: numbers by position, status from the words (or the one set on an empty episode)", show(rows));
  check(rows[2].beat === "the storm" && rows[2].arc === 2 && rows[0].title === "A" && same(episodesFromDoc(null), []), "rows carry title, beat and arc; no document gives no rows");
  check(cumulativePublished(rows).total === 1200 && summarize(rows).published === 1, "the totals read the rows like any episode list");
  const ids = ["a", "b", "c", "d"];
  check(same(moveIds(ids, "c", -1), ["a", "c", "b", "d"]) && same(moveIds(ids, "b", 1), ["a", "c", "b", "d"]), "moveIds moves an episode up or down one place");
  check(moveIds(ids, "a", -1) === null && moveIds(ids, "d", 1) === null && moveIds(ids, "x", 1) === null, "moveIds refuses a move off either end or an unknown id");
  check(moveIds(ids, "b", -1, { pinned: 1 }) === null && moveIds(ids, "a", 1, { pinned: 1 }) === null && same(moveIds(ids, "c", -1, { pinned: 1 }), ["a", "c", "b", "d"]),
    "with the first episode pinned, nothing moves into or out of first place");
  const shown = { schema: 2, episodes: [{ id: "a", text: "" }, { id: "b", text: "" }] };
  const changed = { schema: 2, episodes: [{ id: "a", text: "" }, { id: "b", text: "Typed in another tab." }] };
  check(refusalMessage("that episode has text; removing it needs force", shown, changed) === "That episode changed; the map was refreshed.", "a refusal after another tab changed the episodes says the map was refreshed");
  check(refusalMessage("that episode has text; removing it needs force", shown, shown) === "That episode has text; removing it needs force." && refusalMessage("This browser refused to save your episodes.", shown, shown) === "This browser refused to save your episodes.",
    "otherwise the refusal's own reason is shown as a sentence, not a generic message");
  check(refusalMessage("", shown, null) === "This browser refused to save the series map." && refusalMessage("the stored document can't be read", shown, null) === "The stored document can't be read.", "with no readable stored document the reason (or the generic one) is shown");
  // ---------- published words as of Publish (owner decision E2) ----------
  {
    const E = (id, text, status) => ({ id, title: id, text, status, plan: null, beat: "", arc: 0 });
    const rows = episodesFromDoc({ episodes: [E("a", words(200), { status: "published", publishedAt: 1, publishedWords: 1650 }), E("b", words(300), { status: "published", publishedAt: 2 }), E("c", words(50), { status: "draft", publishedAt: null, publishedWords: 999 })] });
    check(rows[0].words === 200 && rows[0].publishedWords === 1650 && rows[1].publishedWords === 300 && rows[2].publishedWords === 0,
      "rows carry the words now and the published words (stamped at Publish, else the words now; 0 when not published)", show(rows.map((r) => [r.words, r.publishedWords])));
    check(same(cumulativePublished(rows), { running: [1650, 1950, 1950], total: 1950 }) && summarize(rows).publishedWords === 1950 && summarize(rows).totalWords === 550,
      "the map's published totals use the publish-time count", show(cumulativePublished(rows)));
  }
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
