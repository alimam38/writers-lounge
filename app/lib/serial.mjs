// Countable serial-audio checks. These mirror the Vale rules the browser cannot run
// (styles/StorylineAudio/RecapOpening.yml and the pipe-table half of NoBlueBox.yml).
// A model is not asked whether a scene felt like a recap or a stat sheet.

// House draft target, locked 2026-12-13. The platform floor stays 1,000 words.
// The en dash matches the editor's range menu.
export const HOUSE_RANGE = "1,500–1,800 words";
export const HOUSE_LO = 1500;
export const HOUSE_HI = 1800;
// The architecture's hook is the final ~50 words. Flag a last paragraph past this.
export const HOOK_MAX = 80;

const RECAP = /^(Previously|Earlier|As he remembered|As she remembered|Last time|In the previous|When we last|It had been|It was only|The events of)\b/i;

export function countWords(t) {
  const s = String(t || "").trim();
  return s ? s.split(/\s+/).length : 0;
}

// The matched opening word or phrase, or "" when the first paragraph is a cold open.
export function recapOpening(paragraph) {
  const m = String(paragraph || "").trim().match(RECAP);
  return m ? m[1] : "";
}

// Lines that are pipe tables (at least four cells). Four or more is a stat dump.
export function blueBoxLines(text) {
  return String(text || "").split(/\n/).filter((line) => (line.match(/\|/g) || []).length >= 3).length;
}

// Diagnostics for the eval. They describe the draft. They do not change passes().
export function serialFlags(draft, { fullEpisode = false } = {}) {
  const flags = [];
  const opener = recapOpening(String(draft || "").split(/\n\s*\n/).map((p) => p.trim()).find(Boolean) || "");
  if (opener) flags.push({ id: "recap-opening", level: "block", span: opener });
  const lines = blueBoxLines(draft);
  if (lines >= 4) flags.push({ id: "blue-box", level: "warn", lines });
  if (fullEpisode) {
    const words = countWords(draft);
    if (words < HOUSE_LO || words > HOUSE_HI) flags.push({ id: "word-bounds", level: "block", words, lo: HOUSE_LO, hi: HOUSE_HI });
  }
  return flags;
}
