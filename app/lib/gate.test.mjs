// Checks the pure rules behind the publish gate (app/lib/gate.mjs) against the real continuity check and the real
// connector: which draft a co-writer's review is current for, the studio's own name check that keeps gating beside
// that review, and what holds publishing under the hard gate and the soft one. Run: npm run test:gate
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { continuityItems } from "./continuity.mjs";
import { fingerprint, forReview, sanctionOf, staleFor, slipKey, withFloor, wordRe, openBlockersOf } from "./gate.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const same = isDeepStrictEqual;
const show = (v) => JSON.stringify(v);

const scratch = mkdtempSync(join(tmpdir(), "storyline-gate-test-"));
try {
  // ---------- the fingerprint: the same FNV-1a the connector stamps on a review ----------
  check(fingerprint("") === 0x811c9dc5, "fingerprint: an empty draft is 0x811c9dc5, the FNV-1a offset basis", show(fingerprint("")));
  check(fingerprint("foobar") === 0xbf9cf968, "fingerprint: 'foobar' is 0xbf9cf968, the published FNV-1a vector the connector's stamp is tested against", show(fingerprint("foobar")));
  const fpX = fingerprint("x");
  check(Number.isInteger(fpX) && fpX >= 0 && fpX <= 0xffffffff, "fingerprint is an unsigned 32-bit integer", show(fpX));

  // The page's fingerprint against the connector's own stamp, on real reviews of the same text. The connector is
  // loaded after STORYLINE_DATA points at a scratch folder, so it never touches ~/.storyline.
  process.env.STORYLINE_DATA = scratch;
  const { callTool } = await import("../../mcp/storyline-mcp.mjs");
  const texts = [
    ["plain ASCII", "plain ascii text."],
    ["curly quotes, an en dash, an ellipsis and accents", "“Curly quotes,” an en dash – and an ellipsis… plus café, naïve, Zoë."],
    ["surrogate pairs (an emoji and a plane-1 letter)", "Emoji pair 😀 and a rare plane-1 char 𝒜, then more text."],
    ["blank lines and trailing spaces", "Line one.\n\nLine two with trailing spaces   \n\nLine three."],
    ["25,000 characters and a non-ASCII end", "x".repeat(25000) + "é"],
  ];
  for (const [label, text] of texts) {
    callTool("write_episode", { mode: "replace", text, expected_version: callTool("get_series", {}).version });
    const stored = callTool("get_series", {}).episode.text; // what the connector hashes (it trims and normalises line ends)
    const posted = callTool("post_review", { review: { tier1: [{ id: "a", label: "l", why: "w" }] }, base_version: callTool("get_series", {}).version }).aiReview;
    check(posted.reviewedHash === fingerprint(stored) && posted.reviewedLen === stored.length,
      `fingerprint and length equal the connector's own stamp on a review of: ${label}`, show({ connector: [posted.reviewedHash, posted.reviewedLen], page: [fingerprint(stored), stored.length] }));
  }

  // ---------- which draft a review is current for (the sanctioned draft) ----------
  const T0 = "Marra walked the corridor. She counted doors.";
  const T1 = "Marina walked the corridor. She counted doors."; // the co-writer's suggested fix applied: one letter longer
  const review = { reviewedHash: fingerprint(T0), reviewedLen: T0.length, at: 1000, tier1: [], tier2: [], tier3: [] };
  const own = (r) => ({ hash: r.reviewedHash, len: r.reviewedLen });

  check(same(sanctionOf(review, null), own(review)), "no stored entry: the sanctioned draft is the review's own stamp, so nothing changes until a fix is applied", show(sanctionOf(review, null)));
  check(staleFor(T0, sanctionOf(review, null)) === false, "the draft the review was run on is current");
  check(staleFor(T1, sanctionOf(review, null)) === true, "an applied fix with no sanction recorded makes the review stale");

  const stored = { forHash: review.reviewedHash, forAt: 1000, hash: fingerprint(T1), len: T1.length };
  check(staleFor(T1, sanctionOf(review, stored)) === false, "after a sanctioned fix the fixed draft is current");
  check(staleFor(T0, sanctionOf(review, stored)) === true, "...and the draft from before the fix no longer is: the sanction moves, it does not widen");
  check(staleFor(T1 + " And one more thing.", sanctionOf(review, stored)) === true, "any other edit after a sanctioned fix makes the review stale");
  const sameLength = T1.replace("walked", "talked");
  check(sameLength.length === T1.length && staleFor(sameLength, sanctionOf(review, stored)) === true, "a same-length edit that is not the fix is stale: the hash catches what the length cannot");
  check(staleFor(T1, { hash: fingerprint(T1), len: T1.length }) === false && staleFor(T1, { hash: fingerprint(T1), len: T1.length + 1 }) === true,
    "the length is a second guard: a draft with the sanctioned hash but not the sanctioned length is stale");

  const reviewNext = { ...review, at: 2000, reviewedHash: fingerprint(T1), reviewedLen: T1.length };
  check(same(sanctionOf(reviewNext, stored), own(reviewNext)), "a new review (another stamp) starts over: the sanctioned draft is its own stamp", show(sanctionOf(reviewNext, stored)));
  const reviewSameText = { ...review, at: 3000 }; // re-reviewed after the writer undid the fix: the same reviewedHash, a later post
  check(same(sanctionOf(reviewSameText, stored), own(reviewSameText)), "a re-review of identical text (same reviewedHash, later `at`) also starts over", show(sanctionOf(reviewSameText, stored)));
  check(staleFor(T0, sanctionOf(reviewSameText, stored)) === false, "...so the re-reviewed draft is current, not falsely stale");

  const malformed = [null, undefined, {}, [], "x", 5,
    { forHash: review.reviewedHash, forAt: 1000, hash: "abc", len: 3 },
    { forHash: review.reviewedHash, forAt: 1000, hash: 1.5, len: 3 },
    { forHash: review.reviewedHash, forAt: 1000, hash: 5 },
    { forHash: review.reviewedHash, forAt: 999, hash: 5, len: 3 },
    { forHash: review.reviewedHash + 1, forAt: 1000, hash: 5, len: 3 }];
  const notIgnored = malformed.filter((m) => !same(sanctionOf(review, m), own(review)));
  check(notIgnored.length === 0, `a missing, malformed, or other review's stored entry is ignored, so it can only make a review look older (${malformed.length} cases)`, show(notIgnored));

  const noAt = { reviewedHash: 7, reviewedLen: 3 }; // a review with no `at` (for example a seeded one)
  const storedNoAt = JSON.parse(JSON.stringify({ forHash: 7, forAt: noAt.at ?? null, hash: 9, len: 4 }));
  check(same(sanctionOf(noAt, storedNoAt), { hash: 9, len: 4 }), "a review with no `at` still matches its stored entry after a JSON round trip", show(sanctionOf(noAt, storedNoAt)));

  // The page keeps the entry in localStorage, so it travels as JSON: a reload must not turn a current review stale.
  const reloaded = JSON.parse(JSON.stringify(stored));
  check(forReview(reloaded, review) === true && staleFor(T1, sanctionOf(review, reloaded)) === false, "a stored entry survives a JSON round trip, so a reload does not make a current review look stale");
  check(staleFor(T0, sanctionOf(review, reloaded)) === true && staleFor(T1 + "!", sanctionOf(review, reloaded)) === true, "...and after the reload any other draft is still stale");

  check(forReview(stored, review) === true && forReview(null, review) === false && forReview(undefined, review) === false, "forReview: an entry made for this review matches, no entry does not");
  check(forReview({ ...stored, forAt: 1001 }, review) === false && forReview({ ...stored, forHash: stored.forHash + 1 }, review) === false, "forReview: another post time or another stamp does not match");
  check(forReview({ ...stored, hash: 1.5 }, review) === false && forReview({ ...stored, len: "4" }, review) === false, "forReview: a hash or length that is not an integer does not match");

  // ---------- the studio's name check keeps gating beside the co-writer's review ----------
  const bible = [{ id: "b1", name: "Marina", aka: "", note: "" }];
  const draft = "Marra walked the corridor. Marra counted doors. Marra kept going.";
  const slips = continuityItems(draft, bible);
  check(slips.length === 1 && slips[0].wrong === "Marra" && slips[0].right === "Marina" && slips[0].blocks === true && slips[0].status === "open",
    "the real name check flags Marra -> Marina as an open, blocking slip", show(slips));

  const coItem = (o) => ({ id: "c1", wrong: "Marra", right: "Marina", why: "Bible spells it Marina", source: "Story bible: Marina", blocks: true, status: "open", span: "Marra", ...o });
  const mk = (...tier2) => ({ tier1: [], tier2, tier3: [], reviewedHash: 1, reviewedLen: 1, at: 5 });

  {
    const r = mk();
    const before = show(r);
    const out = withFloor(r, slips);
    const f = out.tier2[0];
    check(out.tier2.length === 1 && f.floor === true && f.blocks === true && f.status === "open" && f.id === "floor:" + slips[0].id && f.wrong === "Marra" && f.right === "Marina",
      "with no co-writer item the slip appears: floor, blocking, open, its id namespaced so it can't collide with the co-writer's", show(out.tier2));
    check(show(r) === before, "withFloor builds a new review: the co-writer's own is not changed");
    check(out.reviewedHash === 1 && out.at === 5 && same(out.tier1, []) && same(out.tier3, []), "everything else on the review is carried through");
  }
  {
    const out = withFloor(mk(coItem({ id: "other", wrong: "teh", right: "the", blocks: false })), slips);
    check(out.tier2.length === 2 && out.tier2[0].floor === true && out.tier2[1].id === "other", "slips go above the co-writer's corrections", show(out.tier2.map((x) => x.id)));
  }
  {
    const out = withFloor(mk(coItem()), slips);
    check(out.tier2.length === 1 && out.tier2[0].id === "c1" && !out.tier2[0].floor, "the same wrong -> right already shown as an open blocker by the co-writer is not shown twice", show(out.tier2.map((x) => x.id)));
  }
  for (const [label, o] of [
    ["a non-blocking duplicate", { blocks: false }],
    ["a duplicate the writer kept", { status: "keep" }],
    ["a duplicate the writer fixed (other occurrences may remain)", { status: "fixed" }],
    ["a duplicate routed to the co-writer", { status: "routed" }],
    ["a different suggested right", { right: "Marinas" }],
    ["a different wrong", { wrong: "Marr" }],
  ]) {
    const out = withFloor(mk(coItem(o)), slips);
    check(out.tier2.filter((x) => x.floor).length === 1, `the slip stays beside ${label}: it can't be dismissed through the co-writer's item`, show(out.tier2.map((x) => x.id)));
  }
  check(withFloor(mk(coItem({ wrong: null, right: null })), slips).tier2.filter((x) => x.floor).length === 1, "a co-writer item with no wrong/right (a craft note) never stands in for a slip");
  check(slipKey({ wrong: "a", right: "b" }) === "a|b" && slipKey({}) === "|" && slipKey({ wrong: "a" }) !== slipKey({ right: "a" }), "slipKey joins wrong and right, and a missing one is empty", show([slipKey({ wrong: "a", right: "b" }), slipKey({})]));

  {
    const aliased = continuityItems(draft, [{ id: "b1", name: "Marina", aka: "Marra", note: "" }]);
    check(aliased.length === 0 && withFloor(mk(), aliased).tier2.length === 0, "adding the draft's spelling as an alias in the bible makes the slip go", show(aliased));
    check(continuityItems(draft.replace(/Marra/g, "Marina"), bible).length === 0, "a draft with the drift removed has no slip: it goes on its own");
  }
  {
    const all = draft.replace(wordRe("Marra", "g"), "Marina");
    check((draft.match(wordRe("Marra", "g")) || []).length === 3 && all === "Marina walked the corridor. Marina counted doors. Marina kept going." && continuityItems(all, bible).length === 0,
      "a global whole-word replace (a Fix on a slip) changes every occurrence, after which the slip is gone", all);
    check(continuityItems(draft.replace(wordRe("Marra", ""), "Marina"), bible).length === 1, "(contrast) replacing only the first occurrence leaves the slip standing");
    check(wordRe("Marc").test("Marcus") === false && wordRe("arc").test("Marc") === false && wordRe("Marc").test("Marc and Marina") === true && wordRe("Marc").test("Hi, Marc.") === true,
      "wordRe matches whole words only: not the start of a longer word, not the end of one");
    check(wordRe("a.b").test("axb") === false && wordRe("a.b").test("a.b") === true && wordRe("a(b)c").test("abc") === false && wordRe("a(b)c").test("a(b)c") === true, "wordRe escapes regex characters inside the span");
    check(wordRe("Marra", "g").flags === "g" && wordRe("Marra").flags === "", "wordRe passes its flags through");
  }

  // ---------- what holds publishing ----------
  const T3 = (...statuses) => statuses.map((status, i) => ({ id: "t" + i, line: "l", why: "w", source: "s", status }));
  const T2 = (blocks, ...statuses) => statuses.map((status, i) => ({ id: "c" + i, wrong: "a", right: "b", why: "w", source: "s", blocks, status }));
  const rv = (tier2, tier3) => ({ tier1: [], tier2, tier3 });

  check(openBlockersOf(rv([], T3("open", "routed", "reviewed")), true) === 2, "hard gate, tier 3: open and routed hold, reviewed clears");
  check(openBlockersOf(rv([], T3("open", "routed", "reviewed")), false) === 1, "soft gate, tier 3: only open counts, routing clears as it always has");
  check(openBlockersOf(rv(T2(true, "open", "routed", "fixed", "keep"), []), true) === 2, "hard gate, blocking tier 2: open and routed hold, fixed and kept clear");
  check(openBlockersOf(rv(T2(true, "open", "routed", "fixed", "keep"), []), false) === 1, "soft gate, blocking tier 2: only open counts");
  check(openBlockersOf(rv(T2(false, "open", "routed", "fixed", "keep"), []), true) === 0 && openBlockersOf(rv(T2(false, "open", "routed"), []), false) === 0, "a tier-2 item that doesn't block never counts, under either gate");
  check(openBlockersOf(rv(T2(true, "weird", undefined), T3("weird", undefined)), true) === 4, "hard gate fails closed: an unknown or missing status still holds");
  check(openBlockersOf(rv(T2(true, "weird", undefined), T3("weird", undefined)), false) === 0, "soft gate keeps the old rule for an unknown status: not counted");
  check(openBlockersOf(rv(T2(true, "open", "routed"), T3("open", "routed")), undefined) === openBlockersOf(rv(T2(true, "open", "routed"), T3("open", "routed")), false), "no hard flag behaves as the soft gate");
  check(openBlockersOf(null, true) === 0 && openBlockersOf(null, false) === 0 && openBlockersOf(undefined, true) === 0, "no review on the rail: nothing holds (the 'not reviewed' reason covers that case)");
  check(openBlockersOf(rv([], []), true) === 0, "a review with nothing in it holds nothing");

  // The rule, row by row: what clears an item under the hard gate, and that the soft gate counts only an open one.
  const STATUSES = ["open", "routed", "reviewed", "fixed", "keep", undefined, "weird"];
  const CLEARS = { tier3: ["reviewed"], tier2: ["fixed", "keep"] };
  const held = (tier, hard, status) => (hard ? !CLEARS[tier].includes(status) : status === "open");
  for (const hard of [true, false]) {
    const gate = hard ? "hard" : "soft";
    const bad3 = STATUSES.filter((s) => openBlockersOf(rv([], T3(s)), hard) !== (held("tier3", hard, s) ? 1 : 0));
    check(bad3.length === 0, `${gate} gate, every tier-3 status holds or clears as the rule says`, show(bad3));
    const bad2 = STATUSES.filter((s) => openBlockersOf(rv(T2(true, s), []), hard) !== (held("tier2", hard, s) ? 1 : 0));
    check(bad2.length === 0, `${gate} gate, every blocking tier-2 status holds or clears as the rule says`, show(bad2));
  }

  {
    const withSlip = withFloor(mk(coItem({ status: "keep" })), slips);
    check(openBlockersOf(withSlip, true) === 1 && openBlockersOf(withSlip, false) === 1, "a name slip holds publishing under both gates, and the co-writer's duplicate being kept does not clear it", show([openBlockersOf(withSlip, true), openBlockersOf(withSlip, false)]));
    check(openBlockersOf({ ...withSlip, tier2: withSlip.tier2.filter((x) => !x.floor) }, true) === 0, "(contrast) without the slip, the kept item clears the hard gate");
    const both = withFloor(mk(coItem(), coItem({ id: "c9", wrong: "teh", right: "the" })), slips);
    check(openBlockersOf(both, true) === 2 && both.tier2.filter((x) => x.floor).length === 0, "a slip the co-writer shows as an open blocker is counted once, not twice", show(openBlockersOf(both, true)));
  }
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  rmSync(scratch, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
