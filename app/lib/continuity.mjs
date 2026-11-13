// Deterministic continuity check against the story bible. It compares the proper names in
// the draft with the canonical names the writer recorded, and flags a capitalized word that
// is a near-variant of a bible name but not an accepted spelling. The bible name is the fix
// and the cited source. It judges spelling of names, nothing about meaning: a name slip is
// all it claims. Narrative continuity (a contradicted fact, a timeline break) is the real-AI
// part and is not invented here.

// Levenshtein distance, bounded: returns max + 1 as soon as it is certain the distance is
// over max, so near-miss checks stay cheap.
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export function continuityItems(text, bible) {
  if (!bible || !bible.length || !text) return [];
  // Each entry contributes its canonical spellings: the name and any accepted alternates.
  const entries = bible.map((e) => ({
    e,
    tokens: (((e && e.name) || "") + " " + ((e && e.aka) || "")).match(/[A-Za-z]{4,}/g) || [],
  })).filter((x) => x.tokens.length);
  if (!entries.length) return [];
  const accepted = new Set(entries.flatMap((x) => x.tokens.map((t) => t.toLowerCase())));
  const draftTokens = [...new Set(text.match(/\b[A-Z][a-z]{3,}\b/g) || [])];

  const items = [];
  for (const tok of draftTokens) {
    const low = tok.toLowerCase();
    if (accepted.has(low)) continue; // exactly a canonical spelling: fine
    let best = null, bestD = 99, bestEntry = null;
    for (const { e, tokens } of entries) {
      for (const ct of tokens) {
        // Guard against false positives: only compare names that share the first two
        // letters, and only accept a near miss (distance 1, or 2 for longer names).
        if (ct.slice(0, 2).toLowerCase() !== low.slice(0, 2)) continue;
        const maxD = ct.length >= 6 ? 2 : 1;
        const d = lev(low, ct.toLowerCase(), maxD);
        if (d >= 1 && d <= maxD && d < bestD) { best = ct; bestD = d; bestEntry = e; }
      }
    }
    if (best) {
      items.push({
        id: "cont-" + best.toLowerCase() + "-" + low,
        span: tok, wrong: tok, right: best,
        why: `Your story bible spells this “${best}”; the draft has “${tok}”.`,
        source: "Story bible: " + ((bestEntry && bestEntry.name) || best),
        status: "open",
        blocks: true,
      });
      if (items.length >= 8) break;
    }
  }
  return items;
}
