// The pure rules behind the publish gate, kept apart from the editor page so they can be tested on their own
// (npm run test:gate). Each is a plain function of its inputs: no React, no browser storage, no clock. The page
// (app/create/episode/page.jsx) keeps the state, the storage and the handlers, and calls these.

// A small fingerprint of the draft: FNV-1a (32-bit) over its UTF-16 code units, as an unsigned integer. It
// must match the connector's (mcp/storyline-mcp.mjs) exactly: post_review stamps the same on its review, so a
// difference with the current draft says the draft has changed since the review was run.
export function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/* Which draft the co-writer's review is current for. post_review stamps the draft it was run on (reviewedHash,
   reviewedLen). The review stays current for that draft, and for the draft after each correction the writer applies
   exactly as the co-writer suggested; any other edit makes it stale. The second part is the "sanctioned" draft: it
   starts as the review's own stamp and moves only when the page applies a co-writer correction (fixItem). The page
   keeps it in this browser as { forHash, forAt, hash, len }, with the review it belongs to (the stamp and the time the
   review was posted, so a re-review of the very same text starts over too), so a reload does not make a current
   review look stale. An entry that is for another review, or malformed, is ignored. */
export const forReview = (s, r) => Boolean(s) && s.forHash === r.reviewedHash && s.forAt === (r.at ?? null) && Number.isInteger(s.hash) && Number.isInteger(s.len);
export const sanctionOf = (review, stored) => (forReview(stored, review) ? { hash: stored.hash, len: stored.len } : { hash: review.reviewedHash, len: review.reviewedLen });
export const staleFor = (text, s) => fingerprint(text) !== s.hash || text.length !== s.len;

/* The studio's own name check keeps gating when the co-writer's review is on the rail. Its slips (the draft spells a
   name differently from the story bible) are worked out from the draft as it is now and put at the top of the
   co-writer's corrections, tagged floor: they have Fix only, and they go on their own once the drift is gone (the
   draft changed, or the writer added the draft's spelling to the bible). A slip is not shown twice when the co-writer
   already shows the same wrong -> right as an open blocker. A co-writer item that blocks nothing, or that the writer
   has already resolved, does not stand in for it: the draft still drifts, so the slip stays. */
export const slipKey = (x) => (x.wrong || "") + "|" + (x.right || "");
export function withFloor(review, slips) {
  const covered = new Set(review.tier2.filter((x) => x.blocks && x.status === "open" && x.wrong && x.right).map(slipKey));
  const floor = slips.filter((f) => !covered.has(slipKey(f))).map((f) => ({ ...f, id: "floor:" + f.id, floor: true }));
  return { ...review, tier2: [...floor, ...review.tier2] };
}
/* A whole-word match for a span the draft is meant to contain (whole words, so "Marc" doesn't match inside "Marcus").
   The span is matched exactly (regex characters escaped). Where it begins or ends with a letter, digit or mark, the
   draft must not have another one right beside it there; where it begins or ends with anything else (a curly quote, a
   period), that edge needs nothing, since punctuation can't be the middle of a word. Letters are Unicode letters, so
   "café" and "Zoë" are whole words and "caf" does not match inside "café". (\b, which this replaced, knows only A to Z:
   a span starting or ending with punctuation or an accented letter never matched.) The u flag is always added. */
const WORD_CHAR = "[\\p{L}\\p{M}\\p{N}_]";
const isWordChar = (c) => new RegExp(WORD_CHAR, "u").test(c);
export function wordRe(w, flags = "") {
  const s = String(w);
  const chars = [...s]; // code points, so an emoji or a plane-1 letter at an edge is one character
  const head = chars.length && isWordChar(chars[0]) ? `(?<!${WORD_CHAR})` : "";
  const tail = chars.length && isWordChar(chars[chars.length - 1]) ? `(?!${WORD_CHAR})` : "";
  return new RegExp(head + s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + tail, flags.includes("u") ? flags : flags + "u");
}

/* A Fix on a correction: the span replaced by the right text, at its first whole-word place, or at every one (all, for
   a studio name slip). { ok: false, text, count: 0 } when the span isn't in the draft as a whole word: nothing changes,
   and the page says so instead of marking the item fixed. The right text goes in as it is ("$&" stays "$&"). */
export function applyFix(text, wrong, right, all) {
  const t = typeof text === "string" ? text : "";
  if (typeof wrong !== "string" || !wrong || typeof right !== "string") return { ok: false, text: t, count: 0 };
  const re = wordRe(wrong, all ? "g" : "");
  const count = all ? (t.match(re) || []).length : re.test(t) ? 1 : 0;
  if (!count) return { ok: false, text: t, count: 0 };
  return { ok: true, text: t.replace(re, () => right), count };
}

/* What Publish shows once it has tried to store the published status. Only a save the browser kept (saved === true)
   shows the new status and goes on to the voice step; a refused one leaves the status as it was, opens nothing and says
   so. reason is what the save reported (app/store.js updateSeriesDoc, or "missing" for an episode with no id): when the
   stored story itself could not take the change ("damaged", "missing", "rejected") the page must not blame the browser,
   so story is true then; for a write the browser refused (quota full, storage blocked) it is false. */
const STORY_REASONS = ["damaged", "missing", "rejected"];
export function publishOutcome({ saved, before, next, reason }) {
  return saved === true
    ? { status: next, voice: true, refused: false, story: false }
    : { status: before, voice: false, refused: true, story: STORY_REASONS.includes(reason) };
}

/* How many items hold publishing on the review shown (0 when none is). Blocking items hold the gate: tier-3 claims
   plus tier-2 corrections marked blocks:true (the studio's name slips, or any the co-writer marks). Under the hard
   gate only a person clears one: Mark reviewed (tier 3), Fix or Keep (tier 2). Routing it to the co-writer does not,
   so a routed item still holds, and so does any status that isn't one of those. Under the soft gate (a warning only)
   routing clears it, as it always has, and only an open item counts. */
export function openBlockersOf(activeReview, hard) {
  const holds3 = (t) => (hard ? t.status !== "reviewed" : t.status === "open");
  const holds2 = (t) => t.blocks && (hard ? t.status !== "fixed" && t.status !== "keep" : t.status === "open");
  return activeReview ? activeReview.tier3.filter(holds3).length + activeReview.tier2.filter(holds2).length : 0;
}
