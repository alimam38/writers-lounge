"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Close } from "./icons";
import { loadBoard, loadBible, bibleFromAnswers, loadEpisodeStatus, titleFrom, tagsFrom } from "./story";
import { buildSherpaPack, formatBytes, MAX_BYTES } from "./lib/sherpa-pack.mjs";
import { buildEpisodes } from "./lib/seriesmap.mjs";

const read = (key) => { try { return localStorage.getItem(key) || ""; } catch { return ""; } };
const readJson = (key) => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } };

// The studio's saved series, as the pack builder takes it. The keys are the ones the editor writes:
// storyline-storyboard (answers), -bible, -plan (the chosen outline), -episode-1 (+ -title, -status), -episodes (planned 2+).
// The series title is the plan's idea title, else the first words of the idea; the episode title only labels Episode 1.
// If the saved story cannot be read, the pack is built from nothing and says so, so the dashboard still renders.
export function readSeriesForSherpa() {
  try {
    const board = loadBoard();
    const answers = board && board.answers ? board.answers : {};
    const plan = readJson("storyline-plan");
    const epTitle = read("storyline-episode-1-title");
    const planned = readJson("storyline-episodes");
    const text = read("storyline-episode-1");
    const title = (plan && plan.idea && plan.idea.title) || (answers.idea ? titleFrom(answers.idea) : "");
    // Genre is read from the idea, the cast and the world only (tone and themes name moods, not genres).
    const genre = answers.idea ? tagsFrom([answers.idea, answers.characters, answers.world].filter(Boolean).join(" ")).filter((t) => t !== "ORIGINAL STORY") : [];
    return {
      title,
      storyboard: answers,
      bible: loadBible() || bibleFromAnswers(answers),
      plan: plan && typeof plan === "object" && !Array.isArray(plan) ? plan : null,
      // Episode 1 is the written one; episodes 2 and up are the writer's plan (title and beat, no text), numbered as the series map numbers them.
      episodes: buildEpisodes({ legacy: { text, title: epTitle, status: loadEpisodeStatus().status }, planned }).map((e) => ({ n: e.n, title: e.title, beat: e.beat, text: e.n === 1 ? text : "" })),
      genre,
      extraWarnings: genre.length ? [{ code: "genre-inferred", level: "note", message: "Genre tags were inferred from your idea, cast and world; edit them in Sherpa if they are off." }] : [],
    };
  } catch (e) {
    const why = e && e.message ? e.message : String(e);
    return { title: "", storyboard: {}, bible: [], plan: null, episodes: [], genre: [], extraWarnings: [{ code: "read-failed", level: "warn", message: `Your saved story could not be read (${why}), so the pack is empty.` }] };
  }
}

const STEPS = [
  "In Sherpa, choose New series, then Upload your story.",
  "Add this file. Sherpa takes up to 3 files, 5 MB each, and .md is accepted.",
  "Press Let's start. Sherpa builds the Story guide and Characters from the pack.",
  "Its Arc fills only from episodes written in its own editor. Paste your episodes there at 1,500 to 1,800 words each, three drafts at a time, in order.",
  "The pack is context for Sherpa's chat, not an import. Your episodes do not move across.",
];

/* The Export for Sherpa panel: what the pack holds, what is missing from it, how to take it to Sherpa. */
export function SherpaExportDialog({ onClose, onNotice }) {
  const pack = useMemo(() => buildSherpaPack(readSeriesForSherpa()), []);
  const [canCopy, setCanCopy] = useState(() => typeof navigator !== "undefined" && !!navigator.clipboard && typeof navigator.clipboard.writeText === "function");
  const [copied, setCopied] = useState(false);
  const [selected, setSelected] = useState(false);
  const previewRef = useRef(null);
  const copyTimer = useRef(null);
  // The dashboard passes a new onClose every render; the ref keeps Escape subscribed once, so a re-render never resets the panel.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const k = (e) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const download = () => {
    const url = URL.createObjectURL(new Blob([pack.markdown], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = pack.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (onNotice) onNotice("Pack downloaded.");
  };
  const flashCopied = () => {
    setCopied(true);
    setSelected(false);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2000);
  };
  // Fallback when the clipboard API is missing or refused: select the preview, try the old copy command, else say how to copy.
  const selectPack = () => {
    const el = previewRef.current;
    if (!el) return;
    el.focus();
    el.select();
    el.setSelectionRange(0, el.value.length);
    let ok = false;
    try { ok = !!(document.execCommand && document.execCommand("copy")); } catch { ok = false; }
    if (ok) flashCopied(); else setSelected(true);
  };
  const copyPack = async () => {
    if (canCopy) {
      try {
        await navigator.clipboard.writeText(pack.markdown);
        flashCopied();
        return;
      } catch { setCanCopy(false); }
    }
    selectPack();
  };

  return (
    <div className="overlay dim" onClick={onClose}>
      <div className="settings sherpa" role="dialog" aria-modal="true" aria-labelledby="sherpa-title" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="sherpa-title">Export for Sherpa</h2>
          <button type="button" className="x" aria-label="Close" onClick={onClose}><Close /></button>
        </div>
        <div className="settings-body">
          <p className="sherpa-note">One Markdown file assembled from your storyboard and plan: your title, story details, characters, plan and Episode 1, for Sherpa&apos;s &quot;Upload your story&quot; step.</p>
          <p className="sherpa-size" role="status"><b>{pack.fileName}</b> <span>{formatBytes(pack.bytes)} of {formatBytes(MAX_BYTES)}</span></p>
          <h3>Check before you take it</h3>
          {pack.warnings.length === 0
            ? <p className="sherpa-note">Nothing is missing.</p>
            : <ul className="sherpa-warns">{pack.warnings.map((w) => <li key={w.code} className={w.level}>{w.message}</li>)}</ul>}
          <div className="sherpa-actions">
            <button type="button" className="ep-btn on" disabled={pack.refused} onClick={download}>Download pack (.md)</button>
            <button type="button" className="ep-btn on" disabled={pack.refused} onClick={copyPack}>{copied ? "Copied" : canCopy ? "Copy pack" : "Select and copy"}</button>
          </div>
          {selected && !copied && <p className="sherpa-note" role="status">Selected. Press Ctrl+C (Cmd+C on Mac) to copy.</p>}
          {!pack.refused && <textarea ref={previewRef} className="sherpa-preview" readOnly aria-label="Pack text" value={pack.markdown} rows={7} />}
          <h3>Then, in Sherpa</h3>
          <ol className="sherpa-steps">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
        </div>
      </div>
    </div>
  );
}
