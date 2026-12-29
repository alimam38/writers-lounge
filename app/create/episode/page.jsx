"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, ChevronLeft, ChevronRight, ChevronDown, ArrowUp, Stop, Close, Copy, ThumbUp } from "../../icons";
import { Pencil, Doc, Undo, Redo, Sliders, Clock, PanelRight, PanelLeft, ChatPlus, Kebab, Board, NoteIcon, Feedback, ChevronsLeft, Sparkle, Pin, LinkIcon, ArrowDown, Target } from "../../icons2";
import { loadBoard, saveBoard, archiveBoard, episodeIdeas, outlineFor, draftScenes, loadBible, saveBible, bibleFromAnswers, loadLedger, saveLedger, emptyLedger } from "../../story";
import { useAssistantLink, getLinkBeat, LINK_KEY, cleanBible, sameBible } from "../../assistant-link";
import { KEYS, write, subscribe, ensureSeriesDoc, updateSeriesDoc, readSeriesDoc, readRawStrict, saveNotes, appendToNotes } from "../../store";
import { mergeEpisodePatch, copyBeforeWrite, appendNote, mergeNotes, pendingSave, takeTitle } from "../../lib/doc-merge.mjs";
import { openFromAddress, patchEpisode, updateEpisode, addEpisode, removeEpisode, setCurrent, beforeLeave, crossTabChange, upsertEpisode, reorder } from "../../lib/series-doc.mjs";
import { isDefaultTitle } from "../../lib/link-merge.mjs";
import { planProblems } from "../../lib/shapes.mjs";
import { boardKey, hasAnswers } from "../../lib/store-core.mjs";
import { AssistantDialog, linkLabel } from "../../assistant";
import { Storyboard, FullStoryboard } from "../../storyboard";
import { reviewFor, FeedbackRail } from "../../feedback";
import { continuityItems } from "../../lib/continuity.mjs";
import { fingerprint, withFloor, sanctionOf, staleFor, applyFix, publishOutcome, openBlockersOf } from "../../lib/gate.mjs";
import { StoryBible } from "../../bible";
import { EpisodeLedger } from "../../ledger";
import { mergeLedgerIn } from "../../lib/packet.mjs";
import { AddVoiceIntro, SelectVoice, VOICE_KEY } from "../../voice";
import { VerticalCut } from "../../verticut";
import { copyText } from "../../clipboard";
import { CopyDialog } from "../../copy-dialog";

const MIN_WORDS = 1000;
const STEPS = [
  { Icon: Pencil, text: "Developing pilot episode concepts" },
  { Icon: Pencil, text: "Loading your episode plan..." },
  { Icon: Doc, text: "Reading how Episode {n} opens..." },
  { Icon: null, text: "Writing episode ideas..." },
];
const NOTES_KEY = KEYS.notes;
const SETTINGS_KEY = KEYS.settings;
const LASER_KEY = KEYS.laserSeen;
const WORD_RANGES = ["800–1,000 words", "1,000–1,200 words", "1,200–1,500 words", "1,500–1,800 words", "1,800–2,000 words", "2,000–3,000 words"];
const DEFAULT_SETTINGS = { range: "1,500–1,800 words", scenes: 3, autoFeedback: true, hardGate: false };
const REQUEST_KEY = KEYS.draftRequest; // the writer's open ask for a co-writer draft
const OWNERSHIP_KEY = KEYS.ownership;
const DEFAULT_OWNERSHIP = { license: "reserved", note: "" };
const BookIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z" /><path d="M8 7h7M8 10h5" /></svg>
);
const NUM_WORDS = ["no", "one", "two", "three"];
const pad = (n) => String(n).padStart(2, "0");
const countWords = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const Pixels = () => <span className="mini-pixels" aria-hidden="true"><i /><i /><i /><i /></span>;

function feedbackFor(text) {
  const words = countWords(text);
  if (words < 150) return null;
  const sentences = text.split(/[.!?]+\s/).filter((s) => s.trim()).length || 1;
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim()).length;
  const quotes = (text.match(/["“”]/g) || []).length / 2;
  const avg = Math.round(words / sentences);
  return [
    `${words} words so far; ${Math.max(0, MIN_WORDS - words)} more to publish.`,
    avg > 24 ? `Sentences average ${avg} words. Shorter ones read better aloud.` : `Sentences average ${avg} words, a comfortable length for listening.`,
    quotes < 2 ? "Very little dialogue yet. Audio dramas lean on voices, so try a scene in conversation." : `About ${Math.round(quotes)} lines of dialogue, which gives the narrators something to perform.`,
    paragraphs < 3 ? "Break the text into more paragraphs so each beat has room." : `${paragraphs} paragraphs: the beats are easy to follow.`,
  ];
}

/* The co-writer's review as the rail needs it. The connector checks each item's id and the text the
   rail shows, but not a correction's span, wrong, right or blocks. So all three lists are present,
   and those four are text (or null) and true/false, which keeps a stray value from breaking the page.
   Items are otherwise left as they came. */
const textOrNull = (v) => (typeof v === "string" && v ? v : null);
function shapeReview(r) {
  const list = (v) => (Array.isArray(v) ? v : []);
  return {
    ...r,
    tier1: list(r.tier1),
    tier2: list(r.tier2).map((x) => {
      const wrong = textOrNull(x.wrong);
      return { ...x, wrong, span: wrong && (textOrNull(x.span) || wrong), right: textOrNull(x.right), blocks: x.blocks === true };
    }),
    tier3: list(r.tier3),
  };
}

/* The writer's decisions on the co-writer's items. The connector sends every item open (only the writer
   clears one), so the page keeps the decisions itself, in this browser, as { "<tier>:<id>": { status, sig } }.
   An id is only unique within its tier, hence the tier in the key. sig is the item's identifying content when
   it was resolved: an item the co-writer later changes comes back open, an unchanged one stays resolved.
   Only resolved items are kept, and entries are not pruned: a dropped item's decision is still there if it returns. */
const AI_STATUSES = { tier2: ["fixed", "keep", "routed"], tier3: ["routed", "reviewed"] }; // what the handlers can set
const itemSig = (tier, it) => (tier === "tier2" ? [it.wrong, it.right, it.why] : [it.line, it.why]).map((v) => (v == null ? "" : String(v))).join("|");
// The map (and the sanction stamp below) belongs to one episode: its aiReview in the episodes document
// (lib/series-doc.mjs). That holds only these decisions and the stamp, never the co-writer's review itself.
const isPlainObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function episodeNow(id) {
  const r = readSeriesDoc();
  return r.ok && r.doc ? r.doc.episodes.find((e) => e.id === id) || null : null;
}
const decisionsIn = (ep) => (ep && ep.aiReview && isPlainObject(ep.aiReview.decisions) ? ep.aiReview.decisions : {});
const sanctionIn = (ep) => (ep && ep.aiReview && isPlainObject(ep.aiReview.sanction) ? ep.aiReview.sanction : null);
function loadAiStatus(id) { return { ...decisionsIn(episodeNow(id)) }; }
// Changes one episode's aiReview and nothing else; every other field and episode stays as stored.
function changeReview(id, fn) {
  if (!id) return false;
  return updateSeriesDoc((d) => updateEpisode(d, id, (ep) => {
    ep.aiReview = fn({ decisions: { ...decisionsIn(ep) }, sanction: sanctionIn(ep) });
    return ep;
  })).ok;
}
function rememberAiStatus(id, tier, it, status) {
  return changeReview(id, (r) => {
    if (status && status !== "open") r.decisions[tier + ":" + it.id] = { status, sig: itemSig(tier, it) };
    else delete r.decisions[tier + ":" + it.id];
    return r;
  });
}
// Every incoming item is open, whatever status it carries. One comes back resolved only if the writer
// resolved it and its content (sig) is unchanged. A stored status the handlers couldn't have set is ignored.
function applyAiStatus(review, map) {
  const back = (tier) => review[tier].map((it) => {
    const m = map[tier + ":" + it.id];
    const kept = m && m.sig === itemSig(tier, it) && AI_STATUSES[tier].includes(m.status);
    return { ...it, status: kept ? m.status : "open" };
  });
  return { ...review, tier2: back("tier2"), tier3: back("tier3") };
}

/* The sanctioned-draft entry for the co-writer's review, { forHash, forAt, hash, len }, is kept in this browser with the
   episode and review it belongs to, so a reload does not make a current review look stale. It is written when the writer applies
   one of the co-writer's own corrections (fixItem). What it means, and when it counts, is sanctionOf in lib/gate.mjs,
   with the other pure rules of the gate (fingerprint, withFloor, staleFor, openBlockersOf); only the storage is here. */
function saveSanction(id, v) {
  return changeReview(id, (r) => ({ ...r, sanction: v || null }));
}

/* The open episode's fields (text, title, status, plan) are saved into the episodes document one at a time: each save
   reads the stored document again and replaces only this episode's field (app/store.js updateSeriesDoc with
   lib/doc-merge.mjs mergeEpisodePatch), so another tab working on another episode, or on another field, keeps its
   work. When another tab saved the same field of this episode since this tab last stored or took it in, this tab's
   save wins and that tab's text or title is copied into Notes first (saveField, in the page; decision record 0006).
   The editor shows draft, review or published; a status the series map set on an episode with no text yet (planned,
   drafting, complete) reads as Draft and is kept until a publish or a clear. */
// saveEpisodeResult says why a save failed (reason: "missing" for no episode id, else what updateSeriesDoc reported:
// "damaged", "rejected" or "refused").
function saveEpisodeResult(id, patch) {
  if (!id) return { ok: false, reason: "missing" };
  const r = updateSeriesDoc((d) => patchEpisode(d, id, patch));
  return { ok: r.ok, reason: r.ok ? null : r.reason || null };
}
const clock = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const EDITOR_STATUSES = ["draft", "review", "published"];
// publishedWords (the words at Publish, lib/series-doc.mjs publishedWordsOf) is kept when the stored status has it.
const editorStatusOf = (s) => ({
  status: s && EDITOR_STATUSES.includes(s.status) ? s.status : "draft", publishedAt: s && typeof s.publishedAt === "number" ? s.publishedAt : null,
  ...(s && s.status === "published" && Number.isSafeInteger(s.publishedWords) && s.publishedWords >= 0 ? { publishedWords: s.publishedWords } : {}),
});
const navOf = (doc) => doc.episodes.map((e, i) => ({ n: i + 1, id: e.id, title: e.title }));
// The episodes as the link reads them (app/assistant-link.js): the stored document's, or null when it can't be read
// (then only the open episode is synced).
function storedEpisodes() {
  const r = readSeriesDoc();
  return r.ok && r.doc ? r.doc.episodes : null;
}
// A span in curly quotes for a notice, unless it already starts and ends with a quote of its own (“Hello”).
const quoted = (s) => (/^[“"‘']/.test(s) && /[”"’']$/.test(s) ? s : `“${s}”`);
// Said when leaving this episode (Back, Previous, Next, the episode menu, New episode) would leave text or a title this
// tab has not stored (a refused write, a draft streaming in, the episode removed in another tab): the page stays.
const UNSAVED_LEAVE = "This episode has unsaved text; copy it first";
const UNSAVED_TITLE_LEAVE = "This episode's title is not saved; copy it first";
// Said when Publish could not store the status because the stored story is damaged or the episode is not in it (not the
// browser's refusal, which REFUSED_SAVE says).
const STORY_UNSAVABLE = "Not published. This episode could not be saved (the stored story is damaged or missing). Download a backup from the dashboard.";
// Said by the NOT SAVED badge, and by Publish when the browser refused to store the published status.
const REFUSED_SAVE = "This browser refused to save. Copy your text, or download a backup from the dashboard, before closing this page.";

/* The draft request is kept in this browser as an object, or not at all. */
function loadObject(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch { return null; }
}
function saveObject(key, v) {
  return write(key, v || null);
}

/* The open draft request as a status card: what is asked, the exact prompt the co-writer has to be given, and
   whether the connector is answering. It ticks on its own timer; the link's poll is not touched. */
const REQUEST_PROMPT = "Write the requested episode.";
const HINT_AFTER_MS = 45000; // pending this long with no change on the connector: say how to unstick it
const DEAF_AFTER_MS = 5000; // no answer from the connector for this long: say so
const clockTime = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
function requestTitle(r) {
  const s = r && Array.isArray(r.scenes) ? r.scenes : [];
  if (!r || r.mode !== "scene" || !s.length) return "full episode";
  return s.length === 1 ? `Scene ${s[0]}` : `Scenes ${s[0]} to ${s[s.length - 1]}`;
}
function RequestCard({ request, linkOn, linkStatus, onCancel }) {
  const [, tick] = useState(0);
  const [copied, setCopied] = useState(false);
  const [canCopy, setCanCopy] = useState(true);
  const codeRef = useRef(null);
  const copyTimer = useRef(null);
  const shownAt = useRef(Date.now());
  useEffect(() => {
    setCanCopy(typeof navigator !== "undefined" && !!navigator.clipboard && typeof navigator.clipboard.writeText === "function");
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => { clearInterval(t); clearTimeout(copyTimer.current); };
  }, []);
  const selectPrompt = () => {
    const el = codeRef.current;
    if (!el || typeof window === "undefined" || !window.getSelection) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  };
  const copyPrompt = async () => {
    if (canCopy) {
      try {
        await navigator.clipboard.writeText(REQUEST_PROMPT);
        setCopied(true);
        clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopied(false), 2000);
        return;
      } catch { setCanCopy(false); }
    }
    selectPrompt();
  };
  const now = Date.now();
  const b = getLinkBeat();
  let beatText;
  let deaf = false;
  if (!linkOn) beatText = "Connector: the assistant link is off";
  else if (b.lastOkAt == null) { deaf = linkStatus === "waiting"; beatText = deaf ? "Connector: not answering" : "Connector: checking"; }
  else if (now - b.lastOkAt > DEAF_AFTER_MS) { deaf = true; beatText = `Connector: not answering since ${clockTime(b.lastOkAt)}`; }
  else beatText = `Connector: version ${b.lastVersion ?? "unknown"}, checked ${Math.max(0, Math.round((now - b.lastOkAt) / 1000))}s ago`;
  const askedAt = Date.parse(request.requestedAt);
  const since = Math.max(Number.isFinite(askedAt) ? askedAt : shownAt.current, b.versionAt || 0);
  const hint = now - since > HINT_AFTER_MS;
  return (
    <div className="req-card" role="group" aria-label="Co-writer draft request">
      <div className="req-head">
        <span className="request-dot" aria-hidden="true" />
        <p className="req-title" role="status">Waiting for your co-writer: {requestTitle(request)}</p>
        <button type="button" className="request-cancel" onClick={onCancel}>Cancel</button>
      </div>
      <p className="req-line">
        <span>In the Claude window that runs the connector, send:</span>
        <code className="req-code" ref={codeRef}>{REQUEST_PROMPT}</code>
        <button type="button" className="req-copy" onClick={copyPrompt}>{copied ? "Copied" : canCopy ? "Copy prompt" : "Select and copy"}</button>
      </p>
      <p className={"req-line req-beat" + (deaf ? " bad" : "")}>{beatText}</p>
      {hint && <p className="req-line req-hint">Claude only writes when asked. If you already asked, check that the Claude window with the connector is the one you typed in.</p>}
    </div>
  );
}

/* One idea card. While `typing`, its three parts appear letter by letter, then onDone fires. */
function IdeaCard({ idea, num, typing, open, onToggle, onDone, busy, onOutline, onCopy, onRefine, onEdit }) {
  const parts = [["Setup", idea.setup], ["Stakes & Consequences", idea.stakes], ["Cliffhanger", idea.cliff]];
  const total = parts.reduce((n, [, t]) => n + t.length, 0);
  const [n, setN] = useState(typing ? 0 : total);
  useEffect(() => {
    if (!typing) { setN(total); return; }
    if (n >= total) { onDone(); return; }
    const t = setTimeout(() => setN((v) => Math.min(total, v + 4)), 16);
    return () => clearTimeout(t);
  }, [typing, n, total, onDone]);
  let left = n;
  return (
    <article className={"idea-card" + (open ? " open" : "")}>
      <button type="button" className="idea-head" aria-expanded={open} onClick={onToggle}>
        <span className="idea-tag">IDEA {pad(num)}</span><span className="idea-title">{idea.title}</span>
        <span className="idea-chev"><ChevronDown /></span>
      </button>
      {open && (
        <>
          {parts.map(([label, t]) => {
            if (left <= 0 && typing) return null;
            const shown = t.slice(0, Math.max(0, left));
            const still = typing && left < t.length;
            left -= t.length;
            return (
              <div key={label}>
                <p className="idea-label">{label}</p>
                <p className="idea-text">{shown}{still && <span className="caret small" />}</p>
              </div>
            );
          })}
          <div className="card-tools">
            <button type="button" className="round-tool" aria-label={`Copy idea ${num}`} onClick={onCopy}><Copy size={14} /></button>
            <button type="button" className="round-tool" aria-label={`Refine idea ${num}`} onClick={onRefine}><Sparkle /></button>
            {!typing && <button type="button" className="round-tool" aria-label={`Edit idea ${num}`} onClick={onEdit}><Pencil /></button>}
            <span className="grow" />
            <button type="button" className="card-go" disabled={typing || busy} onClick={onOutline}>Generate outline</button>
          </div>
        </>
      )}
    </article>
  );
}

/* The outline card: scenes with a place tag and beats, revealed one line at a time. */
function OutlineCard({ outline, ideaNum, open, onToggle, busy, onWrite, onCopy, onRefine, onEdit, onRevealed }) {
  const lines = outline.scenes.reduce((n, s) => n + 1 + s.beats.length, 0) + 1;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown >= lines) { onRevealed(); return; }
    const t = setTimeout(() => setShown((v) => v + 1), 220);
    return () => clearTimeout(t);
  }, [shown, lines, onRevealed]);
  let k = 0;
  const vis = () => k++ < shown;
  return (
    <article className={"idea-card outline" + (open ? " open" : "")}>
      <div className="idea-head as-row">
        <span className="idea-tag">OUTLINE {pad(1)}</span>
        <span className="grow" />
        <span className="idea-link"><LinkIcon /> IDEA {pad(ideaNum)}</span>
        <button type="button" className="idea-chev" aria-label={open ? "Collapse outline" : "Expand outline"} aria-expanded={open} onClick={onToggle}><ChevronDown /></button>
      </div>
      {open && (
        <>
          {outline.scenes.map((s, i) => vis() && (
            <section key={i} className="scene">
              <p className="scene-head">Scene {i + 1} <span className="scene-sep" /> <Pin /> <span className="scene-place">{s.place}</span></p>
              <ul>{s.beats.map((b, j) => vis() && <li key={j}>{b}</li>)}</ul>
            </section>
          ))}
          {vis() && <><p className="idea-label">Cliffhanger</p><p className="idea-text">{outline.cliff}</p></>}
          <div className="card-tools">
            <button type="button" className="round-tool" aria-label="Copy outline" onClick={onCopy}><Copy size={14} /></button>
            <button type="button" className="round-tool" aria-label="Refine outline" onClick={onRefine}><Sparkle /></button>
            <button type="button" className="round-tool" aria-label="Edit outline" onClick={onEdit}><Pencil /></button>
            <span className="grow" />
            <button type="button" className="card-go" disabled={busy || shown < lines} onClick={onWrite}>Write episode</button>
          </div>
        </>
      )}
    </article>
  );
}

function Bot({ text, tools, onCopy, onRate }) {
  return (
    <div className="bot">
      {text.split("\n\n").map((p, j) => <p key={j}>{p.split(/\*\*(.+?)\*\*/).map((s, k) => (k % 2 ? <strong key={k}>{s}</strong> : s))}</p>)}
      {tools && (
        <div className="bot-tools">
          <button type="button" aria-label="Copy reply" onClick={onCopy}><Copy /></button>
          <button type="button" aria-label="Good reply" onClick={onRate}><ThumbUp /></button>
          <button type="button" aria-label="Bad reply" onClick={onRate}><ThumbUp down /></button>
        </div>
      )}
    </div>
  );
}

/* Story settings: the length the draft aims for, scenes per plan, and the automatic review. */
function SettingsDialog({ settings, onChange, ownership, onOwnership, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="overlay dim" onClick={onClose}>
      <div className="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="settings-title">Story settings</h2>
          <button type="button" className="x" aria-label="Close" onClick={onClose}><Close /></button>
        </div>
        <div className="settings-body">
          <h3>Episodes</h3>
          <div className="settings-group">
            <div className="setting">
              <div><label htmlFor="set-range">Episode word count</label><p>This is the length your episode aims for, and the feedback checks your draft against it. Only episode prose counts. The maximum is 3,000 words.</p></div>
              <select id="set-range" className="set-select" value={settings.range} onChange={(e) => onChange({ range: e.target.value })}>
                {WORD_RANGES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div className="setting">
              <div><label htmlFor="set-scenes">Scenes per plan</label><p>How many main scenes a plan should have before it is complete. This preview plans up to three.</p></div>
              <select id="set-scenes" className="set-select" value={settings.scenes} onChange={(e) => onChange({ scenes: Number(e.target.value) })}>
                {[1, 2, 3].map((n) => <option key={n} value={n}>{n} scene{n === 1 ? "" : "s"}</option>)}
              </select>
            </div>
          </div>
          <h3>Feedback</h3>
          <div className="settings-group">
            <div className="setting">
              <div><span id="set-fb-label" className="set-label">Automatically get feedback before publishing</span><p>When on, a review runs as soon as a full draft is written. You still decide what to change and when to publish.</p></div>
              <button type="button" role="switch" aria-checked={settings.autoFeedback} aria-labelledby="set-fb-label" className={"switch" + (settings.autoFeedback ? " on" : "")} onClick={() => onChange({ autoFeedback: !settings.autoFeedback })}><span /></button>
            </div>
            <div className="setting">
              <div><span id="set-gate-label" className="set-label">Hold publishing until a human clears the review</span><p>For fact-heavy episodes. When on, you cannot publish until a review has run on the current draft and a person has cleared every item that holds publishing: Mark reviewed on each claim under "Open for a human", and Fix or Keep on each held correction. Routing an item to your co-writer does not clear it. Off, the review warns but still lets you publish.</p></div>
              <button type="button" role="switch" aria-checked={settings.hardGate} aria-labelledby="set-gate-label" className={"switch" + (settings.hardGate ? " on" : "")} onClick={() => onChange({ hardGate: !settings.hardGate })}><span /></button>
            </div>
          </div>
          <h3>Ownership</h3>
          <div className="settings-group">
            <p className="own-statement">Your work is yours. The series, the story bible, and your drafts belong to you. Storyline keeps them in your browser so you stay in control, and claims no rights to your writing.</p>
            <div className="setting">
              <div><label htmlFor="set-license">How others may use your series</label><p>Your declaration, saved with the series. It records what you intend; it does not grant or register any right for you.</p></div>
              <select id="set-license" className="set-select" value={ownership.license} onChange={(e) => onOwnership({ license: e.target.value })}>
                <option value="reserved">All rights reserved</option>
                <option value="credit">Others may share with credit</option>
                <option value="public">Free for anyone to use</option>
              </select>
            </div>
            <div className="setting own-note">
              <div><label htmlFor="set-own-note">In your own words (optional)</label><p>Anything you want recorded about who owns this and how it may be used.</p></div>
              <textarea id="set-own-note" className="set-textarea" rows={3} placeholder="For example: © your name. Please ask before adapting." value={ownership.note} onChange={(e) => onOwnership({ note: e.target.value })} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* Shown once, after the first full draft: how to make focused edits with the sparkle button. */
function LaserIntro({ onDone }) {
  const lines = [92, 88, 70, 0, 95, 60, 0, 90, 84, 0, 76];
  return (
    <div className="overlay dim">
      <div className="laser" role="dialog" aria-modal="true" aria-labelledby="laser-title">
        <div className="laser-demo" aria-hidden="true">
          {lines.map((w, i) => <i key={i} className={w ? (i > 3 && i < 10 ? "hl" : "") : "gap"} style={{ width: `${w}%`, animationDelay: `${0.4 + i * 0.12}s` }} />)}
        </div>
        <p className="laser-kicker">LASER TOOL IN THE EDITOR</p>
        <h2 id="laser-title">Make focused edits to your episode</h2>
        <p className="laser-sub">Select any text in your episode and press the sparkle button to ask for it shorter, longer, restyled, or turned into a dialogue between two characters.</p>
        <button type="button" className="laser-done" autoFocus onClick={onDone}>Done</button>
      </div>
    </div>
  );
}

export default function EpisodePage() {
  const [loading, setLoading] = useState(true);
  const [board, setBoard] = useState(null);
  const [stepsShown, setStepsShown] = useState(0);
  const [stepsOpen, setStepsOpen] = useState(true);
  const [typedIdeas, setTypedIdeas] = useState(0); // ideas fully typed (0..3)
  const [openCard, setOpenCard] = useState("idea-0");
  const [log, setLog] = useState([]); // { kind: "me" | "bot" | "step" | "outline" | "choice" | "next", ... }
  const [chosen, setChosen] = useState(null);
  const [phase, setPhase] = useState("ideas"); // ideas | busy | outline | confirm | writing | done
  const [sceneDone, setSceneDone] = useState(0);
  const [stream, setStream] = useState(null); // { base, full, pos, scenes: [from, to] }
  const [draft, setDraft] = useState("");
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const [notes, setNotes] = useState("");
  const [title, setTitle] = useState("Untitled Episode");
  const [renaming, setRenaming] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [side, setSide] = useState("board");
  const [showChat, setShowChat] = useState(true);
  const [showSide, setShowSide] = useState(true);
  const [fullBoard, setFullBoard] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState("");
  const [copyFallback, setCopyFallback] = useState(null);
  const [atBottom, setAtBottom] = useState(true);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ownership, setOwnership] = useState(DEFAULT_OWNERSHIP);
  const [review, setReview] = useState("idle"); // idle | running | done | stopped
  const [laser, setLaser] = useState(false);
  const [workedOpen, setWorkedOpen] = useState(false);
  const [reviewData, setReviewData] = useState(null); // the counted notes from the last finished review
  const [aiReview, setAiReview] = useState(null); // the co-writer's review from the connector, with the writer's decisions put back on its items
  const [sanction, setSanction] = useState(null); // the stored "sanctioned draft" for the co-writer's review (see sanctionOf); read only through sanctionOf
  const [bible, setBible] = useState([]); // the story bible: canon the continuity check reads
  const [ledger, setLedger] = useState(emptyLedger); // character state and open threads, as of an episode
  const [voiceStep, setVoiceStep] = useState(null); // null | intro | select
  const [vcut, setVcut] = useState(false); // the vertical video plan
  const [linkOn, setLinkOn] = useState(false); // linked to the AI assistant connector
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [epStatus, setEpStatus] = useState({ status: "draft", publishedAt: null });
  // The open episode: its id, its number (its position, 1 is the first; 0 until loaded) and the list for the switcher.
  const [epN, setEpN] = useState(0);
  const [nav, setNav] = useState([]);
  const [epMenu, setEpMenu] = useState(false);
  const epIdRef = useRef(null);
  // The co-writer link syncs the open episode by its id, and the others as the connector changes them
  // (app/assistant-link.js). It is off while nothing here saves (the episode was removed or replaced in another tab).
  const linkLive = linkOn && epN > 0;
  const [plan, setPlan] = useState(null); // the chosen outline in the connector's plan shape (see the effect below)
  const [draftRequest, setDraftRequest] = useState(null); // the writer's open ask for a co-writer draft
  const requestRef = useRef(null);
  requestRef.current = draftRequest;
  const pickedAt = useRef(null); // when the writer last chose an idea's outline
  const editorRef = useRef(null);
  const logRef = useRef(null);
  const draftRef = useRef(null);
  const loaded = useRef(false);
  const timers = useRef([]);
  const writeTimer = useRef(null);
  const announced = useRef(false);
  const textRef = useRef("");
  useEffect(() => { textRef.current = text; }, [text]);
  // The title and Notes this tab shows, set together with the screen (showTitle, showNotes, the inputs), never from a
  // render: a save queued for an older value checks it (pendingSave), so that value is not written once another tab's
  // has been taken in.
  const titleRef = useRef("");
  const showTitle = (v) => { titleRef.current = v; setTitle(v); };
  const streamRef = useRef(null);
  streamRef.current = stream;
  // The episode text as this browser last stored it: textRef differs from it while a change waits for the save.
  const savedText = useRef(null);
  // Keys the browser refused to store (quota full, storage blocked); while any is here the top bar says NOT SAVED.
  const failedKeys = useRef(new Set());
  const [ready, setReady] = useState(false); // the saved story is loaded, so the save effects may write
  const boardKept = useRef(false); // the assistant's board replaced an unsent one, kept as the previous storyboard
  // Every write on this page reports here (track), so the top bar says NOT SAVED while any key is refused and goes
  // back to SAVED once each refused key has been stored again.
  const track = (key, ok) => {
    if (ok) {
      failedKeys.current.delete(key);
      if (!failedKeys.current.size) setSaved((s) => (s === "NOT SAVED" ? "SAVED" : s));
    } else { failedKeys.current.add(key); setSaved("NOT SAVED"); }
    return ok;
  };
  const saveKey = (key, value) => track(key, write(key, value));
  const savedTitle = useRef(null); // the title as this browser last stored it
  // Notes are one text for every tab. notesBase is what this tab last stored or took in; the save merges this tab's
  // change into what is stored now (app/store.js saveNotes), and another tab's save is taken in (takeNotes).
  const notesRef = useRef("");
  const notesBase = useRef(null);
  const showNotes = (v) => { notesRef.current = v; setNotes(v); };
  const takeNotes = (stored) => {
    const s = typeof stored === "string" ? stored : "";
    const m = notesBase.current === null ? s : mergeNotes({ base: notesBase.current, mine: notesRef.current, stored: s, time: clock() });
    notesBase.current = s;
    showNotes(m);
  };
  // An entry at the end of Notes, stored at once (so it is kept even if the page goes away next); when the browser
  // refuses, it stays on the page and the Notes save tries again.
  const keepNote = (entry) => {
    if (!entry) return true;
    const r = appendToNotes(entry);
    track(NOTES_KEY, r.ok);
    if (r.ok) takeNotes(r.notes);
    else showNotes(appendNote(notesRef.current, entry));
    return r.ok;
  };
  // One field of the open episode. Text and title carry this tab's base (what it last stored or took in), so a save
  // over another tab's newer text or title copies that into Notes first; if the copy is refused, nothing is saved.
  const saveField = (field, value) => {
    const id = epIdRef.current;
    if (!id) return track("series:" + field, false);
    const base = field === "text" ? { text: savedText.current } : field === "title" ? { title: savedTitle.current } : {};
    let copied = false;
    const r = updateSeriesDoc((d) => mergeEpisodePatch(d, id, { [field]: value }, base), {
      beforeWrite: (out) => {
        const now = readRawStrict(NOTES_KEY);
        return copyBeforeWrite(out, {
          notes: now.ok ? now.raw : "",
          time: clock(),
          append: (entry) => { const a = appendToNotes(entry); if (a.ok) takeNotes(a.notes); return a.ok; },
          kept: () => { copied = true; },
        });
      },
    });
    if (r.ok && copied) setToast(`Another tab saved this episode's ${field} too. This tab's is kept; the other is in Notes.`);
    return track("series:" + field, r.ok);
  };

  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.current.push(t); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    const b0 = loadBoard();
    setBoard(b0);
    // The episode the address names (?n=2), else the current one, else the first. The document is made from the
    // older keys on the first load (ensureSeriesDoc); a damaged one is never written over, so nothing saves until a
    // restore.
    const ens = ensureSeriesDoc();
    const doc = ens.doc;
    const asked = new URLSearchParams(window.location.search).get("n");
    const open = openFromAddress(doc, asked);
    const ep = open.ep;
    epIdRef.current = ep.id;
    setEpN(open.n); // the address is put back to ?n=<this number> by the effect on epN below
    setNav(navOf(doc));
    // Said once the loading screen is gone (it shows no toasts); a load error below is said instead.
    if (open.missing && ens.ok) later(() => setToast(`Episode ${asked} was not found; opened episode ${open.n}`), 1850);
    if (ens.ok && doc.currentEpisodeId !== ep.id) updateSeriesDoc((d) => setCurrent(d, ep.id));
    if (!ens.ok) {
      track("series:load", false);
      setToast(ens.damaged ? "Your episodes could not be read, so nothing here is saved. Restore a backup from the dashboard." : "This browser refused to save your episodes. Copy your text before closing this page.");
    }
    try {
      const storedText = typeof ep.text === "string" ? ep.text : "";
      const storedTitle = ep.title || "Untitled Episode";
      textRef.current = storedText;
      titleRef.current = storedTitle;
      savedText.current = storedText;
      savedTitle.current = storedTitle;
      setText(storedText);
      const storedNotes = localStorage.getItem(NOTES_KEY) || "";
      notesBase.current = storedNotes;
      notesRef.current = storedNotes;
      setNotes(storedNotes);
      setTitle(storedTitle);
      setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") });
      setOwnership({ ...DEFAULT_OWNERSHIP, ...JSON.parse(localStorage.getItem(OWNERSHIP_KEY) || "{}") });
      setLinkOn(localStorage.getItem(LINK_KEY) === "1");
    } catch {}
    setReady(true);
    setSanction(sanctionIn(ep)); // before any review can arrive: the link only starts once loading is over
    setBible(loadBible() || bibleFromAnswers(b0?.answers || {}));
    setLedger(loadLedger() || emptyLedger());
    setEpStatus(editorStatusOf(ep.status));
    // The outline survives a reload: the saved plan names the idea it came from, so it is chosen again and
    // rebuilt from the storyboard as it is now. The ideas are shown as already written.
    const savedPlan = isPlainObject(ep.plan) ? ep.plan : null;
    setPlan(savedPlan);
    setDraftRequest(loadObject(REQUEST_KEY));
    const ideaList = b0 ? episodeIdeas(b0.answers || {}) : [];
    const back = savedPlan ? ideaList.findIndex((x) => x.title === savedPlan.idea?.title) : -1;
    if (back >= 0) {
      announced.current = true;
      setChosen(back);
      setTypedIdeas(ideaList.length);
      setStepsShown(STEPS.length);
      setStepsOpen(false);
      setOpenCard("outline");
      setPhase("outline");
      setLog([{ kind: "bot", text: `Your outline for **${savedPlan.idea.title}** is back from last time.` }, { kind: "outline" }]);
    }
    later(() => setLoading(false), 1800);
  }, []);

  const answers = board?.answers || {};
  // What the connector holds besides the episode: the storyboard, the canon, and the co-writer's review.
  // A field that is missing is left alone, so this serves a whole story and a partial one alike.
  // `before` is set only on the adopt path: the text the editor held before the connector's text replaced it.
  const ingest = (s, before) => {
    if (s.board?.answers && Object.keys(s.board.answers).length) {
      // The writer's board has changes the connector never had (a new chat): keep it before it is replaced.
      // If no copy can be kept, the writer's board stays and the assistant's is not taken in.
      let keepMine = false;
      if (s.boardUnsent && hasAnswers(board) && boardKey(board) !== boardKey(s.board)) {
        if (archiveBoard(board)) {
          boardKept.current = true;
          setToast("The assistant's storyboard is shown. Yours is kept as the previous storyboard, and travels in backups.");
        } else {
          keepMine = true;
          setToast("Could not keep a copy of your storyboard, so it stays and the assistant's storyboard is not shown.");
        }
      }
      if (!keepMine) {
        const b = { ...(board || {}), name: s.board.name, answers: s.board.answers };
        setBoard(b); track(KEYS.storyboard, saveBoard(b));
      }
    }
    // The canon: the connector's list fills in only when it has some and it differs from the writer's.
    // Compared sanitized (as the connector stores it), so a half-typed "Add character" card neither
    // counts as a difference nor gets overwritten: unnamed cards are kept.
    if (Array.isArray(s.bible)) {
      const theirs = cleanBible(s.bible);
      if (theirs.length && !sameBible(theirs, bible)) {
        const next = [...theirs, ...bible.filter((e) => !cleanBible([e]).length)];
        setBible(next); track(KEYS.bible, saveBible(next));
      }
    }
    // The co-writer's review. Every item arrives open; the writer's decisions are put back from the map
    // kept in this browser (applyAiStatus), so an item they resolved stays resolved while its content is
    // unchanged (across a re-post and across a reload), and one the co-writer changed or added is open.
    // An item it dropped is simply gone. Handlers write that map as the writer decides (see setItem).
    if (s.aiReview !== undefined) {
      const r = s.aiReview && typeof s.aiReview === "object" ? s.aiReview : null;
      setAiReview(r && applyAiStatus(shapeReview(r), loadAiStatus(epIdRef.current)));
    }
    // The episode ledger, when the link says to take it (left out while the writer has rows it has not sent, and with a
    // connector too old to have one). Every row of the writer's the link does not send stays (lib/packet.mjs
    // mergeLedgerIn): a half-typed card, one too long, a repeat, one naming an episode the connector does not have, or
    // one past a row cap. The writer's rows are this tab's and the ledger saved in this browser now, read fresh: another
    // tab may hold a row there (moved past a cap) that this tab never had, and writing this tab's copy alone would
    // delete it. A row the connector had (s.ledgerBase) and no longer has was removed there and goes.
    if (s.ledger !== undefined) {
      const remote = s.ledger && typeof s.ledger === "object" ? s.ledger : emptyLedger();
      const stored = loadLedger();
      const next = mergeLedgerIn(ledger, remote, Array.isArray(s.ledgerIds) ? s.ledgerIds : nav.map((e) => e.id), { stored, base: s.ledgerBase });
      const nextJ = JSON.stringify(next);
      if (nextJ !== JSON.stringify(ledger) || (stored && nextJ !== JSON.stringify(stored))) { setLedger(next); track(KEYS.ledger, saveLedger(next)); }
    }
    // The draft request, when the link says to take it (it is left out while the writer has a newer one of their
    // own). The connector clears it when the co-writer's write_episode fulfils it.
    if (s.draftRequest !== undefined) {
      const next = s.draftRequest && typeof s.draftRequest === "object" ? s.draftRequest : null;
      const was = requestRef.current;
      if (JSON.stringify(next) !== JSON.stringify(was)) {
        changeRequest(next);
        // A draft landed only if the request cleared AND the episode text changed on adoption. A dropped stale
        // request (connector has none, text unchanged) just clears.
        if (was && !next) requestLanded(was, s, typeof before === "string" && typeof s.text === "string" && s.text !== before);
      }
    }
  };
  // Other episodes the connector changed or added (lib/link-merge.mjs decides which): written into the episodes
  // document, never the open one (its text and title come through apply). An episode another tab removed meanwhile is
  // skipped. A new one is placed where the merge put it. Returns true when the document was stored.
  const applyEpisodes = ({ adopt = [], add = [] }) => {
    const now = new Date().toISOString();
    const r = updateSeriesDoc((d) => {
      let doc = d;
      for (const e of adopt) {
        if (e.id === epIdRef.current || !doc.episodes.some((x) => x.id === e.id)) continue;
        const out = patchEpisode(doc, e.id, { title: e.title, text: e.text });
        if (!out.ok) return out;
        doc = out.doc;
      }
      for (const e of add) {
        if (doc.episodes.some((x) => x.id === e.id)) continue;
        const plan = isPlainObject(e.plan) && planProblems(e.plan).length === 0 ? e.plan : null;
        const up = upsertEpisode(doc, { id: e.id, title: e.title, text: e.text, status: { status: "draft", publishedAt: null }, plan, beat: "", arc: 0, createdAt: now, updatedAt: now });
        if (!up.ok) return up;
        const ids = up.doc.episodes.map((x) => x.id).filter((id) => id !== e.id);
        ids.splice(Math.min(Math.max(0, e.at), ids.length), 0, e.id);
        const ro = reorder(up.doc, ids);
        if (!ro.ok) return ro;
        doc = ro.doc;
      }
      return { ok: true, doc };
    });
    if (r.ok) {
      setNav(navOf(r.doc));
      const n = r.doc.episodes.findIndex((e) => e.id === epIdRef.current) + 1;
      if (n > 0) setEpN(n);
    }
    return track("series:link", r.ok);
  };
  // A browser that started empty takes the connector's episodes on its first link (lib/link-merge.mjs blankStart): they
  // go into the document in the connector's order and the blank open episode is dropped. Refused, with nothing changed,
  // when that episode has gained text, a plan or a title of its own meanwhile (here or in another tab); the link then
  // goes on as a usual first link. openEpisode then opens the connector's current episode.
  const takeConnector = ({ drop, add, open }) => {
    if (textRef.current !== "" || !isDefaultTitle(titleRef.current)) return false;
    const now = new Date().toISOString();
    let guard = false;
    const r = updateSeriesDoc((d) => {
      const blank = d.episodes.length === 1 && d.episodes[0].id === drop ? d.episodes[0] : null;
      if (!blank || (blank.text ?? "") !== "" || blank.plan != null || !isDefaultTitle(blank.title)) { guard = true; return { ok: false }; }
      let doc = d;
      for (const e of add) {
        const plan = isPlainObject(e.plan) && planProblems(e.plan).length === 0 ? e.plan : null;
        const up = upsertEpisode(doc, { id: e.id, title: e.title, text: e.text, status: { status: "draft", publishedAt: null }, plan, beat: "", arc: 0, createdAt: now, updatedAt: now });
        if (!up.ok) return up;
        doc = up.doc;
      }
      const rm = removeEpisode(doc, drop); // never with text: removeEpisode refuses that without force
      if (!rm.ok) return rm;
      const ro = reorder(rm.doc, add.map((e) => e.id));
      return ro.ok ? setCurrent(ro.doc, open) : ro;
    });
    if (guard) return false;
    return track("series:link", r.ok);
  };
  const openEpisode = (id) => {
    const r = readSeriesDoc();
    const n = r.ok && r.doc ? r.doc.episodes.findIndex((e) => e.id === id) + 1 : 0;
    window.location.replace(`/create/episode/?n=${n || 1}`);
  };
  // The AI assistant link: the assistant's edits appear here, the writer's reach the assistant.
  const linkStatus = useAssistantLink({
    enabled: linkLive && !loading, paused: !!stream, openId: epIdRef.current, readEpisodes: storedEpisodes, applyEpisodes, takeConnector, openEpisode,
    text, title, board, bible, ledger, aiReview, plan, draftRequest,
    apply: (s) => {
      const before = textRef.current; // read before the new text replaces it
      setText(s.text || "");
      showTitle(s.title || "Untitled Episode");
      ingest(s, before);
    },
    // Taken in without a notice after it (a refused send whose story had not moved): ingest says itself what happened
    // to the storyboard, so the next notice must not repeat it.
    ingest: (s) => { ingest(s); boardKept.current = false; },
    // The writer's text and, when the connector's differs, their title, before the connector's replaced them. Stored
    // at once, on the end of Notes as stored now (another tab's Notes stay).
    keepInNotes: (t, why, oldTitle) => {
      const parts = [];
      if (t) parts.push(`Your text ${why} (${clock()}):\n${t}`);
      if (oldTitle) parts.push(`Title ${why}: ${oldTitle}`);
      keepNote(parts.join("\n\n"));
    },
    notice: (m) => {
      const kept = boardKept.current ? " Your earlier storyboard is kept as the previous storyboard." : "";
      boardKept.current = false;
      setToast(m + kept);
    },
  });
  const toggleLink = () => setLinkOn((v) => { saveKey(LINK_KEY, v ? "0" : "1"); return !v; });
  const ideas = useMemo(() => episodeIdeas(answers), [board]); // eslint-disable-line react-hooks/exhaustive-deps
  const outline = useMemo(() => {
    if (chosen == null) return null;
    const o = outlineFor(ideas[chosen], answers);
    return { ...o, scenes: o.scenes.slice(0, settings.scenes) };
  }, [chosen, ideas, settings.scenes]); // eslint-disable-line react-hooks/exhaustive-deps
  const scenes = useMemo(() => (outline ? draftScenes(outline, answers) : []), [outline]); // eslint-disable-line react-hooks/exhaustive-deps
  const scaffoldWords = useMemo(() => countWords(scenes.map((ps) => ps.join("\n\n")).join("\n\n")), [scenes]);

  // The chosen outline as the connector's plan: saved in this browser and, with the link on, sent to the co-writer
  // (the link sends it when it changes). Only a chosen outline is saved; choosing another replaces it, and the
  // moment between the two (no outline yet) leaves the saved one alone.
  useEffect(() => {
    if (!outline || chosen == null || !ideas[chosen]) return;
    const idea = ideas[chosen];
    const prev = plan;
    const next = {
      idea: { title: idea.title, setup: idea.setup, stakes: idea.stakes, cliff: idea.cliff },
      scenes: outline.scenes.map((s, i) => ({ n: i + 1, place: s.place, beats: [...s.beats] })),
      range: settings.range,
      chosenAt: pickedAt.current || (prev && prev.idea?.title === idea.title && prev.chosenAt) || new Date().toISOString(),
    };
    if (JSON.stringify(next) === JSON.stringify(prev)) return;
    setPlan(next);
    saveField("plan", next);
  }, [outline, settings.range]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (loading || stepsShown >= STEPS.length) return;
    const t = setTimeout(() => setStepsShown((n) => n + 1), 650);
    return () => clearTimeout(t);
  }, [loading, stepsShown]);

  // Save the draft a moment after each change.
  useEffect(() => {
    if (!loaded.current) { loaded.current = true; return; }
    setSaved("UNSAVED CHANGES");
    if (stream) return;
    // SAVED only when the browser kept it: a refused write (quota full, storage blocked) says NOT SAVED. Text that is
    // already what this browser holds (taken from another tab, or typed back to it) is not written again.
    const t = setTimeout(() => {
      if (text === savedText.current) track("series:text", true);
      else if (saveField("text", text)) savedText.current = text;
      setSaved(failedKeys.current.size ? "NOT SAVED" : "SAVED");
    }, 900);
    return () => clearTimeout(t);
  }, [text, stream]); // eslint-disable-line react-hooks/exhaustive-deps
  // Notes are saved as they change, merged into what is stored now (app/store.js saveNotes): another tab's Notes are
  // never written over. When the merge holds more than this tab showed, the page shows the merged Notes. A save for
  // Notes the screen no longer shows (another tab's were taken in after this render) does not run: the next one, for
  // what the screen shows now, does (pendingSave).
  useEffect(() => {
    if (!ready) return;
    const p = pendingSave({ value: notes, screen: notesRef.current, base: notesBase.current });
    if (p === "stale") return;
    if (p === "stored") { track(NOTES_KEY, true); return; }
    const r = saveNotes({ base: notesBase.current, mine: notes, time: clock() });
    track(NOTES_KEY, r.ok);
    if (!r.ok) return;
    notesBase.current = r.notes;
    if (r.notes !== notes) showNotes(r.notes);
  }, [notes, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving the page (closing the tab, switching app on a phone) writes what the 900 ms wait still holds. Only a
  // change this tab has not stored yet is written, so a tab left open on an older copy never writes it back.
  // Also while a draft streams in: the stream only appends to the writer's own text (base + the draft so far) and the
  // editor is read only meanwhile, so the text shown is the writer's text plus part of the draft, the same text Stop
  // keeps. A page that goes away mid-stream never reaches the stream's end, so without this the writer's own unsaved
  // text would be lost with it. If the page comes back (back-forward cache), the stream's end saves the whole draft.
  useEffect(() => {
    const flush = () => {
      if (savedText.current === null) return;
      if (textRef.current !== savedText.current && saveField("text", textRef.current)) savedText.current = textRef.current;
      if (titleRef.current !== savedTitle.current && saveField("title", titleRef.current)) savedTitle.current = titleRef.current;
    };
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", hidden); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Another tab of this browser changed the episodes. What to do is crossTabChange (lib/series-doc.mjs, tested): only a
  // change to this episode's own text, title or status counts, and a save of another episode changes the switcher's
  // list only. Changed text is shown when nothing here is unsaved; with unsaved text here, that text stays and the
  // writer is told (shouldAdopt). What is taken in counts as stored, so it is not written back. When the episode was
  // removed, nothing here saves. When the series was replaced (a schema 1 restore gives episode 1 a new id), the episode
  // at this number is opened afresh if nothing here is unsaved; otherwise the text stays and nothing saves. The link
  // switch follows too: a restore that turns the link off turns it off in an open editor.
  // Notes another tab stored are taken in: shown as they are when nothing here is waiting to be saved, else merged
  // with what this tab typed (takeNotes), which the Notes save then stores. The Notes are read as stored now, not from
  // the event, whose value can be older than a save this tab has just made.
  useEffect(() => subscribe(({ key, oldValue, newValue }) => {
    if (key === LINK_KEY) { setLinkOn(newValue === "1"); return; }
    if (key === NOTES_KEY) {
      if (notesBase.current === null) return;
      const now = readRawStrict(NOTES_KEY);
      takeNotes(now.ok ? now.raw : newValue);
      return;
    }
    if (typeof newValue !== "string") return;
    if (key !== KEYS.series) return;
    const c = crossTabChange({ oldValue, newValue, openId: epIdRef.current, current: textRef.current, saved: savedText.current, streaming: !!streamRef.current });
    if (c.action === "ignore") return;
    setNav(navOf(c.doc));
    if (c.action === "removed") { setEpN(0); setToast("This episode was removed in another tab, so nothing here is saved. Open an episode from the series map."); return; }
    if (c.action === "replaced") {
      if (c.adopt && c.n > 0) { window.location.replace(`/create/episode/?n=${c.n}`); return; }
      setEpN(0);
      setToast("Your episodes were replaced in another tab, so nothing here is saved. Copy your unsaved text, then reload.");
      return;
    }
    const ep = c.ep;
    setEpN(c.n);
    if (c.text !== "none") {
      const incoming = ep.text;
      if (c.text === "same") savedText.current = incoming;
      else if (c.text === "adopt") {
        savedText.current = incoming;
        setText(incoming);
        setToast("This episode was changed in another tab. That version is shown.");
      } else setToast("This episode was changed in another tab. Your unsaved text here is kept.");
    }
    // The title likewise: taken in when this tab has no title change waiting; a waiting one stays (its save then copies
    // the other tab's title into Notes). The rule is takeTitle (lib/doc-merge.mjs, tested).
    const tt = takeTitle({ incoming: ep.title, current: titleRef.current, saved: savedTitle.current });
    savedTitle.current = tt.saved;
    if (tt.show !== null) showTitle(tt.show);
    const st = editorStatusOf(ep.status);
    setEpStatus((cur) => (cur.status === st.status && cur.publishedAt === st.publishedAt && cur.publishedWords === st.publishedWords ? cur : st));
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const changeSettings = (patch) => setSettings((cur) => {
    const next = { ...cur, ...patch };
    saveKey(SETTINGS_KEY, next);
    return next;
  });
  const changeOwnership = (patch) => setOwnership((cur) => {
    const next = { ...cur, ...patch };
    saveKey(OWNERSHIP_KEY, next);
    return next;
  });
  // The story bible: edits persist at once, so "editing the bible is durable".
  const changeBible = (next) => { setBible(next); track(KEYS.bible, saveBible(next)); };
  const changeLedger = (next) => { setLedger(next); track(KEYS.ledger, saveLedger(next)); };
  // The automatic review before publishing: a short pass, then the notes appear in Feedback.
  useEffect(() => {
    // Held while the laser intro is open, so the writer sees the review happen once it closes.
    if (review !== "running" || laser) return;
    const t = setTimeout(() => {
      setReviewData(reviewFor(textRef.current, answers, settings.range, MIN_WORDS, bible));
      setReview("done");
    }, 3500);
    return () => clearTimeout(t);
  }, [review, laser]); // eslint-disable-line react-hooks/exhaustive-deps
  // The title is stored as it changes; one that is already what this browser holds (from another tab) is not written,
  // nor one the screen no longer shows (another tab's was taken in after this render; pendingSave).
  useEffect(() => {
    if (!ready) return;
    const p = pendingSave({ value: title, screen: titleRef.current, base: savedTitle.current });
    if (p === "stale") return;
    if (p === "stored") track("series:title", true);
    else if (saveField("title", title)) savedTitle.current = title;
  }, [title, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);
  // The address names the open episode by its number now: on load (a ?n= that named no episode, or none) and when a
  // reorder or a removal in another tab moves it. A reload or a shared link then opens this episode.
  useEffect(() => {
    if (epN < 1) return;
    try { window.history.replaceState(null, "", "?n=" + epN); } catch {}
  }, [epN]);

  // Keep the chat pinned to the newest line while the reader is at the bottom.
  useEffect(() => {
    if (atBottom) logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  });
  const onScroll = () => {
    const el = logRef.current;
    if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  // Stream the scripted draft into the editor.
  useEffect(() => {
    if (!stream) return;
    if (stream.pos >= stream.full.length) {
      finishWriting(stream);
      return;
    }
    const t = setTimeout(() => {
      const pos = Math.min(stream.full.length, stream.pos + 9);
      setText(stream.base + stream.full.slice(0, pos));
      setStream({ ...stream, pos });
    }, 22);
    return () => clearTimeout(t);
  }, [stream]); // eslint-disable-line react-hooks/exhaustive-deps

  const words = countWords(text);
  const excerpt = text.trim().slice(0, 420).replace(/\s+\S*$/, "") + (text.trim().length > 420 ? "..." : "");
  // The review on the rail: the co-writer's when it has posted one, else the counted one once it has
  // run. The handlers below and the publish gate all read this one, so they never disagree with what the
  // writer sees. With the co-writer's review shown, the studio's own name check still runs on the draft as it
  // is now and its slips join the corrections (withFloor), so turning the AI layer on never drops that floor.
  // This is worked out each render and never stored in aiReview: the writer's decisions live on the co-writer's
  // own items, and a slip has none to keep. (The counted review already carries its slips from when it ran.)
  const aiShown = Boolean(aiReview);
  const countedDone = review === "done" && reviewData;
  const floorSlips = useMemo(() => (aiShown ? continuityItems(text, bible) : []), [aiShown, text, bible]);
  const activeReview = aiShown ? withFloor(aiReview, floorSlips) : countedDone ? reviewData : null;
  // A co-writer review run on an earlier draft must not look current. It is current for the draft it was run on,
  // and for the draft after each correction the writer applied exactly as the co-writer suggested it (sanctionOf);
  // any other edit makes it stale: the writer's own typing, a change by the assistant, or a Fix on a studio name
  // slip. With no stamp there is nothing to compare, so it isn't called stale.
  const stamped = aiShown && aiReview.reviewedHash != null;
  const sanctioned = stamped ? sanctionOf(aiReview, sanction) : null;
  const stale = stamped && staleFor(text, sanctioned);
  // Tier 2: Fix applies the right text to the span and marks the item fixed; Keep leaves the text; Discuss hands
  // it to the co-writer. Tier 3: Mark reviewed clears the item; routing it to the co-writer clears it only under
  // the soft gate (see openBlockers). Nothing changes the draft without a click.
  const setItem = (tier, id, patch) => {
    const update = (d) => d && { ...d, [tier]: d[tier].map((x) => (x.id === id ? { ...x, ...patch } : x)) };
    if (!aiShown) { setReviewData(update); return; }
    // Only the co-writer's own items carry a decision. A studio name slip (floor) is not in aiReview, so this finds
    // nothing for one: no patch and, above all, no entry written to the status map.
    const item = aiReview[tier].find((x) => x.id === id);
    if (!item) return;
    setAiReview(update);
    // The writer's decision on a co-writer item outlives a re-post and a reload: write it to the map.
    if (patch.status) track("series:review", rememberAiStatus(epIdRef.current, tier, item, patch.status));
  };
  const fixItem = (it) => {
    if (!it.right || !it.wrong) return;
    const cur = textRef.current;
    // A studio name slip is one wrong spelling wherever it appears, so its Fix changes every one and the slip goes
    // with them. A correction changes the one spot it names (the first). The span must be in the draft as a whole word
    // (applyFix, lib/gate.mjs): the co-writer's may be a phrase that isn't there (any more), and a counted review's may
    // have been edited away since it ran. Changing nothing and marking it fixed would clear a blocker for nothing, so
    // the writer is told instead, for every kind of item.
    const fix = applyFix(cur, it.wrong, it.right, !!it.floor);
    if (!fix.ok) { setToast(`${quoted(it.wrong)} isn't in the draft, so nothing changed. ${it.floor ? "Fix it in the text, or add this spelling to the story bible." : "Keep it, or ask your co-writer."}`); return; }
    const next = fix.text;
    setText((t) => (t === cur ? next : applyFix(t, it.wrong, it.right, !!it.floor).text));
    if (!it.floor) setItem("tier2", it.id, { status: "fixed" }); // a slip has no status: it is gone once the draft stops drifting
    // Applying a co-writer correction as suggested keeps its review current, but only if the review was current just
    // before it: with an edit of the writer's own already in the draft, moving the sanctioned draft would carry that
    // edit in as well. A studio name-slip Fix is not the co-writer's text, so it never moves it.
    if (stamped && !it.floor && !staleFor(cur, sanctioned)) {
      const s = { forHash: aiReview.reviewedHash, forAt: aiReview.at ?? null, hash: fingerprint(next), len: next.length };
      setSanction(s); track("series:review", saveSanction(epIdRef.current, s));
    }
    const n = fix.count;
    setToast(`Changed ${quoted(it.wrong)} to ${quoted(it.right)}${n > 1 ? ` in ${n} places` : ""}.`);
  };
  // The assistant link is the only way the co-writer reaches this draft, and nothing the writer marks
  // here travels with it (the connector keeps review items open). So these say where to take an item
  // up, never that it was sent.
  const viaLink = (linked, off) => linkLive && linkStatus === "linked" ? linked
    : linkOn ? "The assistant link is on, but your assistant isn't running yet."
    : off || "Turn on the assistant link (More menu) to bring in your co-writer.";
  const askCoWriter = () => viaLink("Your co-writer sees the draft through the link. Ask them about it.");
  // The studio's own Write makes a scripted demo draft (draftScenes): the page cannot call a model. The real
  // draft is the co-writer's, written through the link (write_episode) and adopted here. Said wherever a
  // scripted draft is offered or finished, worked out when it is shown so it follows the link's state then.
  const scriptedNote = () => "**Scripted demo draft.** The studio assembles it from your outline; no model writes it. "
    + viaLink("Your co-writer can write the real episode through the assistant link, and it will appear here.",
      "Turn on the assistant link (More menu) and your co-writer can write the real episode, which will appear here.");
  // A studio name slip (floor) has no Keep and no Discuss: it is settled by Fix, or by adding the draft's spelling to
  // the bible. The rail doesn't offer them; the guard keeps it that way if anything else calls these.
  const keepItem = (it) => { if (it.floor) return; setItem("tier2", it.id, { status: "keep" }); setToast(it.span ? `Kept ${quoted(it.wrong)}.` : "Kept as written."); };
  // Routing takes an item to the co-writer; it is not a way to clear it. Under the hard gate only a person's Fix or Keep
  // (tier 2) or Mark reviewed (tier 3) does, so the note says so there.
  const routedNote = () => (settings.hardGate ? "Routed, but it still needs your sign-off. " : "Routed. ");
  const discussItem = (it) => {
    if (it.floor) return;
    if (it.blocks) { setItem("tier2", it.id, { status: "routed" }); setToast(routedNote() + askCoWriter()); }
    else setToast(askCoWriter());
  };
  const routeItem = (it) => { setItem("tier3", it.id, { status: "routed" }); setToast(routedNote() + askCoWriter()); };
  const reviewedItem = (it) => { setItem("tier3", it.id, { status: "reviewed" }); setToast("Marked reviewed by a person."); };
  // The count can be re-run here; the co-writer's review can't, it is asked for in the assistant.
  const reviewAgain = () => (aiShown ? setToast(viaLink("Ask your co-writer to review the draft again. The new review appears here.")) : setReview("running"));
  const chooseVoice = (v) => {
    saveKey(VOICE_KEY, v.id);
    setVoiceStep(null);
    setToast(`Voice chosen: ${v.name}. Turning episodes into audio isn't part of this preview.`);
  };
  const reviewed = Boolean(activeReview);
  // Blocking items hold the gate, counted from the review on the rail (the rule is openBlockersOf in lib/gate.mjs):
  // under the hard gate only a person clears one, so an item routed to the co-writer still holds; under the soft gate
  // (a warning only) routing clears it, as it always has.
  const hard = settings.hardGate;
  const openBlockers = openBlockersOf(activeReview, hard);
  // Hard gate (a per-series setting for fact-heavy work): publishing waits until a review (the
  // co-writer's, or the count) is on the rail and every blocking item is cleared by a person. A stale
  // co-writer review counts as no review: its items may be out of date. The soft gate only warns (the banner).
  const gateClear = !settings.hardGate || (reviewed && !stale && openBlockers === 0);
  const canPublish = words >= MIN_WORDS && gateClear;
  const published = epStatus.status === "published";
  const gateReason = words < MIN_WORDS ? `Write at least ${MIN_WORDS} words to publish`
    : settings.hardGate && !reviewed ? "Run the feedback review before publishing"
    : settings.hardGate && stale ? "The draft changed since the last review. Review again before publishing"
    : settings.hardGate && openBlockers ? `${openBlockers} item${openBlockers === 1 ? " holds" : "s hold"} publishing; a human must clear ${openBlockers === 1 ? "it" : "them"}`
    : "";
  // The badge and the voice step follow the save (publishOutcome in lib/gate.mjs): a refused write leaves the status as
  // it was and says why, so the page never shows Published for an episode the browser did not keep. The refusal is said by
  // the toast and the badge stays as it was, so it is not put in failedKeys (the NOT SAVED bar would stay up with nothing
  // on screen left to save); a save that lands clears an earlier failure of the status.
  // The words at this click are the episode's published words (owner decision E2): later edits leave the count alone
  // until the writer publishes again. The stamp rides in the status that is saved, so it is kept only when the save is.
  const doPublish = () => {
    const next = { status: "published", publishedAt: Date.now(), publishedWords: words };
    const r = saveEpisodeResult(epIdRef.current, { status: next });
    const out = publishOutcome({ saved: r.ok, before: epStatus, next, reason: r.reason });
    if (r.ok) track("series:status", true);
    setEpStatus(out.status);
    if (out.voice) setVoiceStep("intro");
    if (out.refused) setToast(out.story ? STORY_UNSAVABLE : "Not published. " + REFUSED_SAVE);
  };
  const publish = () => {
    if (!canPublish) return;
    // Soft gate: open human-review items are allowed through, but warned on first.
    if (!settings.hardGate && openBlockers && !confirm(`${openBlockers} item${openBlockers === 1 ? " still holds" : "s still hold"} publishing (continuity or human review). Publish anyway?`)) return;
    doPublish();
  };
  const fb = feedbackFor(text);
  const ideasDone = typedIdeas >= ideas.length;
  const busy = phase === "busy" || phase === "writing" || !ideasDone;
  const push = (...items) => setLog((l) => [...l, ...items]);
  const dropSteps = () => setLog((l) => l.filter((x) => x.kind !== "step"));
  const copy = async (t) => {
    const result = await copyText(t);
    if (result.status === "copied") setToast("Copied.");
    else setCopyFallback(result.text);
  };
  const rate = () => setToast("Thanks for the feedback.");
  const toChat = (t) => { setDraft(t); setTimeout(() => draftRef.current?.focus(), 0); };
  const ideaText = (i) => `${ideas[i].title}\n\nSetup: ${ideas[i].setup}\nStakes & Consequences: ${ideas[i].stakes}\nCliffhanger: ${ideas[i].cliff}`;

  const generateOutline = (i, asked) => {
    if (busy) return;
    setChosen(null);
    setSceneDone(0);
    announced.current = false;
    setPhase("busy");
    setStepsOpen(false);
    setOpenCard(null);
    setLog((l) => l.filter((x) => x.kind !== "outline" && x.kind !== "choice" && x.kind !== "next"));
    push({ kind: "me", text: asked || `Generate outline for Idea ${i + 1}` }, { kind: "step", text: "Writing the outline..." });
    later(() => {
      dropSteps();
      pickedAt.current = new Date().toISOString();
      setChosen(i);
      showTitle(ideas[i].title);
      setOpenCard("outline");
      push({ kind: "outline" });
    }, 1500);
  };
  const outlineReady = () => {
    if (announced.current || chosen == null) return;
    announced.current = true;
    setPhase("outline");
    push({ kind: "bot", tools: true, text: `OUTLINE 1 is ready, structured across ${NUM_WORDS[outline?.scenes.length ?? 3] || "three"} scene${(outline?.scenes.length ?? 3) === 1 ? "" : "s"} based on **${ideas[chosen].title}**.\n\nTake a look at the beats, and let me know if you want to tweak anything or jump straight into drafting Scene 1.` });
  };
  // Write episode. With the assistant link on, the studio does not assemble anything: the choice asks the co-writer
  // for the draft (requestDraft). With it off, the choice offers the scripted scaffold, labelled for what it is, or
  // connecting the co-writer. The choice card follows the link as it is when shown, so turning it on there switches.
  const writeEpisode = () => {
    if (busy || !outline) return;
    if (linkLive && draftRequest) {
      const elsewhere = requestElsewhere(draftRequest);
      push({ kind: "me", text: "Let's write this episode" }, { kind: "bot", tools: true, text: elsewhere
        ? `A draft request for episode ${elsewhere} is already waiting for your co-writer. One request is open at a time; cancel it from that episode if you want to ask for this one.`
        : "A draft request is already waiting for your co-writer. Cancel it from the request card above the text if you want to ask for something else." });
      return;
    }
    setPhase("busy");
    push({ kind: "me", text: "Let's write this episode" });
    later(() => {
      push(linkLive
        ? { kind: "bot", tools: true, text: `Your co-writer will write this episode from your outline, aiming for ${settings.range}.\n\nAsk for it one scene at a time, giving you more control over each moment, or ask for the full episode in one go and refine it afterward.` }
        : { kind: "bot", tools: true, text: "The episode is ready to be written.\n\nThis studio does not write prose itself. It can lay out a scaffold from your outline, with each beat marked for you to write, or your co-writer can write the real draft through the assistant link." },
      { kind: "choice" });
      setPhase("confirm");
    }, 1100);
  };
  const changeRequest = (r) => { setDraftRequest(r); requestRef.current = r; track(REQUEST_KEY, saveObject(REQUEST_KEY, r)); };
  // The number of the episode a draft request is for, when that is not the open one (0 when it is the open one, or
  // names no episode: an older request is for the open episode).
  const requestElsewhere = (r) => {
    if (!r || !r.episodeId || r.episodeId === epIdRef.current) return 0;
    const at = nav.findIndex((e) => e.id === r.episodeId);
    return at >= 0 ? at + 1 : 0;
  };
  // Ask the co-writer for a draft: the next scene, the rest, or the full episode. Nothing is written here; the
  // request goes to the connector over the link, and the draft arrives through it.
  const requestDraft = (want) => {
    if (!outline || requestRef.current) return;
    const n = outline.scenes.length;
    const next = sceneDone + 1;
    const has = textRef.current.trim() !== "";
    let req;
    if (want === "scene" && next <= n) req = { mode: "scene", scenes: [next], label: `Request Scene ${next}`, note: `Write Scene ${next} only${has ? ", continuing from the episode text already there" : ""}.` };
    else if (sceneDone > 0 && next <= n) req = { mode: "scene", scenes: Array.from({ length: n - sceneDone }, (_, k) => next + k), label: "Request the rest", note: `Write ${next === n ? `Scene ${n}` : `Scenes ${next} to ${n}`}, continuing from the episode text already there.` };
    else req = { mode: "full", scenes: "all", label: "Request full episode", note: "Write the full episode from the plan." + (has ? " The episode already has text. If it is the studio's scaffold, with [Beat: ...] notes, replace it; otherwise add after it." : "") };
    const r = { id: "dr-" + Date.now().toString(36), requestedAt: new Date().toISOString(), scenes: req.scenes, mode: req.mode, range: settings.range, minWords: MIN_WORDS, note: req.note, episodeId: epIdRef.current };
    changeRequest(r);
    setLog((l) => l.filter((x) => x.kind !== "choice" && x.kind !== "next"));
    push({ kind: "me", text: req.label }, { kind: "bot", tools: true, text: "Draft requested from your co-writer. In your Claude window, say: Write the requested episode. It will appear here when it lands."
      + (linkStatus === "linked" ? "" : "\n\nYour assistant isn't running yet. The request goes across as soon as it starts.") });
    setPhase(sceneDone ? "done" : "outline");
  };
  const cancelRequest = () => {
    if (!requestRef.current) return;
    changeRequest(null);
    setToast("Draft request cancelled.");
  };
  // The connector cleared the request: the co-writer's write_episode fulfilled it (or another window cancelled it).
  const requestLanded = (was, s, textChanged) => {
    const elsewhere = requestElsewhere(was);
    if (elsewhere) { push({ kind: "bot", tools: true, text: s.by === "assistant" ? `The draft request for episode ${elsewhere} was fulfilled. Open episode ${elsewhere} to read it through.` : "The draft request was cleared." }); return; }
    if (s.by !== "assistant" || !textChanged) { push({ kind: "bot", tools: true, text: "The draft request was cleared." }); return; }
    const total = countWords(typeof s.text === "string" ? s.text : textRef.current);
    push({ kind: "bot", tools: true, text: `Your co-writer's draft landed in the editor: ${total} words. Read it through and make it yours${total < MIN_WORDS ? `; you need ${MIN_WORDS} words to publish` : ""}.` });
    const n = outline ? outline.scenes.length : 0;
    setSceneDone((d) => (was.mode === "scene" && Array.isArray(was.scenes) ? Math.min(n, Math.max(d, ...was.scenes)) : n));
    setPhase((p) => (p === "busy" || p === "writing" || p === "confirm" ? p : "done"));
    if (was.mode === "full" && settings.autoFeedback) { setShowSide(true); setSide("feedback"); setReview("running"); }
  };
  const startWriting = (from, to, label) => {
    if (busy || !outline) return;
    setPhase("writing");
    setLog((l) => l.filter((x) => x.kind !== "choice" && x.kind !== "next"));
    push({ kind: "me", text: label }, { kind: "step", text: "Writing the scene..." });
    const body = scenes.slice(from, to).map((ps) => ps.join("\n\n")).join("\n\n");
    // Tracked so an early Stop (before streaming begins) can cancel it; see stop().
    const t = setTimeout(() => {
      writeTimer.current = null;
      setLog((l) => l.map((x) => (x.kind === "step" ? { ...x, text: "Bringing the episode together..." } : x)));
      const cur = textRef.current;
      const base = cur.trim() ? cur.replace(/\s+$/, "") + "\n\n" : "";
      setText(base);
      setStream({ base, full: body, pos: 0, scenes: [from, to] });
    }, 1300);
    writeTimer.current = t;
    timers.current.push(t);
  };
  const finishWriting = (s, stopped) => {
    setStream(null);
    dropSteps();
    const [from, to] = s.scenes;
    setSceneDone(stopped ? sceneDone : to);
    setPhase("done");
    const total = countWords(s.base + s.full.slice(0, s.pos));
    if (stopped) push({ kind: "bot", tools: true, text: "Stopped. What was written so far (a scripted demo draft) is in the editor." });
    else if (to >= scenes.length) {
      push({ kind: "worked", steps: to - from > 1 ? ["Writing the scene...", "Bringing the episode together..."] : ["Writing the scene..."] },
        { kind: "bot", tools: true, scripted: true, text: `Drafted the episode in the editor: ${total} words built from your outline. Treat it as a starting point and rewrite it in your own voice; you need ${MIN_WORDS} words to publish.` });
      if (settings.autoFeedback) { setShowSide(true); setSide("feedback"); setReview("running"); }
      let seen = false;
      try { seen = localStorage.getItem(LASER_KEY) === "1"; } catch {}
      if (!seen) later(() => setLaser(true), 700);
    }
    else push({ kind: "bot", tools: true, text: `Scene ${to} is in the editor (a scripted demo draft). Read it through and make it yours, then write the next scene when you're ready.` }, { kind: "next" });
  };
  const stop = () => {
    if (writeTimer.current) {
      clearTimeout(writeTimer.current);
      writeTimer.current = null;
      dropSteps();
      setPhase(sceneDone ? "done" : "outline");
      push({ kind: "bot", tools: true, text: "Stopped before writing began. Use the outline to write when you're ready." });
      return;
    }
    if (stream) { finishWriting(stream, true); return; }
    if (!ideasDone) { setTypedIdeas(ideas.length); setStepsShown(STEPS.length); setOpenCard(`idea-${ideas.length - 1}`); }
  };

  const send = () => {
    const t = draft.trim();
    if (!t || busy) return;
    setDraft("");
    const pick = t.match(/idea\s*0?([1-3])/i);
    if (pick && /outline|develop|go with|pick|choose|use/i.test(t)) { generateOutline(Number(pick[1]) - 1, t); return; }
    if (outline && /\bwrite\b/i.test(t) && phase === "outline") { writeEpisode(); return; }
    push({ kind: "me", text: t });
    setPhase("busy");
    later(() => {
      push({ kind: "bot", tools: true, text: outline
        ? "Noted. In this preview the outline stays as written: make the change directly in the editor, and I'll keep the storyboard beside you."
        : "Noted. In this preview the ideas stay as written. Pick the one closest to what you want and generate its outline; you can change everything in the editor." });
      setPhase(stream ? "writing" : outline ? (sceneDone ? "done" : "outline") : "ideas");
    }, 1100);
  };

  const askAboutSelection = () => {
    const el = editorRef.current;
    const sel = el ? el.value.slice(el.selectionStart, el.selectionEnd).trim() : "";
    if (!sel) { setToast("Select some text in the editor first."); return; }
    setShowChat(true);
    toChat(`About this part: "${sel.slice(0, 200)}${sel.length > 200 ? "…" : ""}" `);
  };
  const edit = (cmd) => { editorRef.current?.focus(); document.execCommand(cmd); };

  if (loading) {
    return (
      <main className="ready-screen" aria-busy="true">
        <div className="pixel-loader" aria-hidden="true"><i /><i /><i /><i /><i /></div>
        <h1>Storyline is getting ready...</h1>
        <p>Organizing context, syncing your work,<br />and preparing your workspace.</p>
      </main>
    );
  }

  if (!board) {
    return (
      <main className="ready-screen">
        <h1>No storyboard yet</h1>
        <p>Start a chat first, so there&apos;s a story to write.</p>
        <a className="ep-btn on ready-link" href="/create/">Start a new series</a>
      </main>
    );
  }

  // Before the page leaves this episode on the writer's click, what it still waits to save is saved first (beforeLeave,
  // lib/series-doc.mjs), the text and then the title. When either save is refused or can't be made (a draft is streaming
  // in, the episode was removed in another tab), the page stays and says which, so nothing is lost. True when the page
  // may go: nothing unsaved, or both saves landed.
  const saveBeforeLeaving = () => {
    const leave = beforeLeave({ current: textRef.current, saved: savedText.current, streaming: !!streamRef.current }, (t) => saveField("text", t));
    if (leave.saved) savedText.current = textRef.current;
    if (!leave.ok) { setToast(UNSAVED_LEAVE); return false; }
    if (titleRef.current !== savedTitle.current) {
      if (!saveField("title", titleRef.current)) { setToast(UNSAVED_TITLE_LEAVE); return false; }
      savedTitle.current = titleRef.current;
    }
    return true;
  };
  // Back, Previous, Next and the episode menu leave this episode too, so they pass the same guard first. They stay links
  // (Enter opens them from the keyboard, and the address shows on hover); a click opening a new tab or window
  // (Ctrl, Cmd, Shift or Alt, or not the main button) is left to the browser, since this page stays open then. The
  // episode menu's items (role menuitem) also open on Space, as a menu item does (leaveKey); a link opens on Enter alone.
  const goTo = (href) => {
    setEpMenu(false);
    if (saveBeforeLeaving()) window.location.assign(href);
  };
  const leaveTo = (href) => (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    goTo(href);
  };
  const leaveKey = (href) => (e) => {
    if (e.key !== " " || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); // Space would scroll the page
    goTo(href);
  };
  // New episode: the same guard, then the new episode is added at the end and opened (nothing is added when the guard
  // keeps the page).
  const newEpisode = () => {
    setEpMenu(false);
    if (!saveBeforeLeaving()) return;
    const r = updateSeriesDoc((d) => addEpisode(d));
    if (!r.ok) { setToast("Could not add an episode: this browser refused to save it."); return; }
    window.location.assign(`/create/episode/?n=${r.doc.episodes.length}`);
  };

  const writing = Boolean(stream) || log.some((x) => x.kind === "step" && phase === "writing");
  const stepItem = (x, i) => <p key={i} className="ed-step-live"><Pixels />{x.text}</p>;

  return (
    <main className={"ed" + (showChat ? "" : " no-chat") + (showSide ? "" : " no-side")}>
      <div className="cw-bg" aria-hidden="true" />
      <header className="ed-top">
        <div className="ed-top-left">
          <a className="back-circle" href="/create/chat/" onClick={leaveTo("/create/chat/")} aria-label="Back to chat"><ChevronLeft /></a>
          <span className="ed-logo">storyline</span>
          <span className="beta">IN BETA</span>
          <span className="ed-top-tools">
            <button type="button" className="icon-btn" aria-label="New chat" onClick={() => { setLog([]); setToast("Started a new chat. Your ideas and outline are kept."); }}><ChatPlus /></button>
            <span className="vsep" />
            <button type="button" className="icon-btn" aria-label={showChat ? "Hide chat" : "Show chat"} onClick={() => setShowChat((v) => !v)}><PanelLeft /></button>
          </span>
        </div>
        <div className="ed-top-mid">
          <nav className="ep-switch" aria-label="Episodes">
            {epN > 1
              ? <a className="icon-btn" href={`/create/episode/?n=${epN - 1}`} onClick={leaveTo(`/create/episode/?n=${epN - 1}`)} aria-label={`Previous: episode ${epN - 1}`} title={`Episode ${epN - 1}`}><ChevronLeft /></a>
              : <span className="icon-btn off" aria-hidden="true"><ChevronLeft /></span>}
            <div className="menu-wrap">
              <button type="button" className="ep-switch-list" aria-expanded={epMenu} aria-haspopup="menu" onClick={() => setEpMenu((v) => !v)}>Episode {epN || 1} of {nav.length || 1} <ChevronDown /></button>
              {epMenu && (
                <div className="recent-menu" role="menu">
                  {nav.map((e) => <a key={e.id} role="menuitem" href={`/create/episode/?n=${e.n}`} onClick={leaveTo(`/create/episode/?n=${e.n}`)} onKeyDown={leaveKey(`/create/episode/?n=${e.n}`)} aria-current={e.n === epN ? "page" : undefined}>{e.n}. {e.title || "Untitled Episode"}</a>)}
                  <button type="button" role="menuitem" onClick={newEpisode}>New episode</button>
                </div>
              )}
            </div>
            {epN > 0 && epN < nav.length
              ? <a className="icon-btn" href={`/create/episode/?n=${epN + 1}`} onClick={leaveTo(`/create/episode/?n=${epN + 1}`)} aria-label={`Next: episode ${epN + 1}`} title={`Episode ${epN + 1}`}><ChevronRight /></a>
              : <span className="icon-btn off" aria-hidden="true"><ChevronRight /></span>}
          </nav>
          <img className="ep-thumb" alt="" src="/placeholders/cover.svg" />
          {renaming
            ? <input className="ep-name-input" autoFocus value={title} aria-label="Episode title" onChange={(e) => showTitle(e.target.value)} onBlur={() => setRenaming(false)} onKeyDown={(e) => e.key === "Enter" && setRenaming(false)} />
            : <button type="button" className="ep-name" onClick={() => setRenaming(true)}>{epN || 1}. {title || "Untitled Episode"}</button>}
          <button type="button" className="ep-caret" aria-label="Rename episode" onClick={() => setRenaming(true)}><ChevronDown /></button>
          <span className={"ep-status " + epStatus.status}>{epStatus.status === "published" ? "Published" : epStatus.status === "review" ? "In review" : "Draft"}</span>
        </div>
        <div className="ed-top-right">
          {linkLive && <button type="button" className={"save-state link-state " + linkStatus} onClick={() => setAssistantOpen(true)} title="AI assistant link">{linkLabel(linkStatus)}</button>}
          {saved && <span className={"save-state" + (saved === "NOT SAVED" ? " bad" : "")} aria-live="polite" title={saved === "NOT SAVED" ? REFUSED_SAVE : undefined}>{saved}</span>}
          <div className="menu-wrap">
            <button type="button" className="icon-btn" aria-label="More" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Kebab /></button>
            {menu && (
              <div className="recent-menu right" role="menu">
                <button type="button" role="menuitem" className="assistant-open" onClick={() => { setMenu(false); setAssistantOpen(true); }}>{linkOn ? "AI assistant: linked" : "Connect AI assistant"}</button>
                <button type="button" role="menuitem" className="vcut-open" onClick={() => { setMenu(false); setVcut(true); }}>Plan a vertical video cut</button>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); copy(text); }}>Copy episode text</button>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); if (confirm("Clear this episode's text? This also clears its published status: the episode goes back to Draft.")) { setText(""); const s = { status: "draft", publishedAt: null }; setEpStatus(s); saveField("status", s); } }}>Clear episode</button>
              </div>
            )}
          </div>
          <button type="button" className={"publish" + (canPublish || published ? " on" : "") + (published ? " done" : "")} disabled={!canPublish} title={published ? "Published. Click to publish again." : gateReason} onClick={publish}>{published ? "Published" : "Publish"}</button>
        </div>
      </header>

      {showChat && (
        <section className="ed-chat" aria-label="Chat">
          <div className="ed-log" ref={logRef} onScroll={onScroll}>
            <Bot text={`Your storyboard is set. Let's plan how Episode ${epN || 1} opens so the first minute hooks your listeners.`} />
            {ideasDone && !stepsOpen ? (
              <button type="button" className="steps-sum" onClick={() => setStepsOpen(true)}><ChevronDown /> Working from your episode {epN || 1} plan</button>
            ) : (
              <ul className="ed-steps">
                {ideasDone && <li><button type="button" className="steps-sum open" onClick={() => setStepsOpen(false)}><ChevronDown /> Working from your episode {epN || 1} plan</button></li>}
                {STEPS.slice(0, stepsShown).map((x) => ({ ...x, text: x.text.replace("{n}", String(epN || 1)) })).map(({ Icon, text: t }, i) => (
                  <li key={i} className={i === stepsShown - 1 && !ideasDone ? "busy" : ""}>{Icon ? <Icon /> : <Pixels />}{t}</li>
                ))}
              </ul>
            )}
            {stepsShown >= STEPS.length && ideas.slice(0, Math.min(ideas.length, typedIdeas + 1)).map((idea, i) => (
              <IdeaCard
                key={i} idea={idea} num={i + 1} typing={i === typedIdeas} busy={busy}
                open={openCard === `idea-${i}`}
                onToggle={() => setOpenCard((c) => (c === `idea-${i}` ? null : `idea-${i}`))}
                onDone={() => { setTypedIdeas((n) => Math.max(n, i + 1)); if (i + 1 < ideas.length) setOpenCard(`idea-${i + 1}`); else setStepsOpen(false); }}
                onOutline={() => generateOutline(i)}
                onCopy={() => copy(ideaText(i))}
                onRefine={() => toChat(`Make Idea ${i + 1} more `)}
                onEdit={() => toChat(`Change Idea ${i + 1}: `)}
              />
            ))}
            {ideasDone && (
              <Bot tools onCopy={() => copy(`Here are three distinct directions for Episode ${epN || 1}.`)} onRate={rate}
                text={`Here are three distinct directions for Episode ${epN || 1} to kick off your story.\n\nLet me know which premise you'd like to develop into an outline, or if you want to tweak any of these angles.`} />
            )}
            {log.map((x, i) => {
              if (x.kind === "me") return <div key={i} className="bubble">{x.text}</div>;
              if (x.kind === "bot") return <Bot key={i} text={x.scripted ? x.text + "\n\n" + scriptedNote() : x.text} tools={x.tools} onCopy={() => copy(x.text.replace(/\*\*/g, ""))} onRate={rate} />;
              if (x.kind === "step") return stepItem(x, i);
              if (x.kind === "worked") return (
                <div key={i} className="worked">
                  <button type="button" className="steps-sum" aria-expanded={workedOpen} onClick={() => setWorkedOpen((v) => !v)}><ChevronDown /> Working from your direction</button>
                  {workedOpen && <ul className="worked-list">{x.steps.map((t) => <li key={t}><Pencil /> {t.replace("...", "")}</li>)}</ul>}
                </div>
              );
              if (x.kind === "outline" && outline) return (
                <OutlineCard key={`o-${chosen}`} outline={outline} ideaNum={chosen + 1} busy={busy}
                  open={openCard === "outline"} onToggle={() => setOpenCard((c) => (c === "outline" ? null : "outline"))}
                  onRevealed={outlineReady} onWrite={writeEpisode}
                  onCopy={() => copy(outline.scenes.map((s, k) => `Scene ${k + 1} (${s.place})\n- ${s.beats.join("\n- ")}`).join("\n\n") + `\n\nCliffhanger: ${outline.cliff}`)}
                  onRefine={() => toChat("Make the outline more ")} onEdit={() => toChat("Change the outline: ")} />
              );
              if (x.kind === "choice") return (
                <div key={i} className="choice">
                  <p className="choice-q">How would you like to proceed?</p>
                  {linkLive ? (
                    <div className="choice-row">
                      {sceneDone < scenes.length && <button type="button" disabled={Boolean(draftRequest)} onClick={() => requestDraft("scene")}>{sceneDone ? `Request Scene ${sceneDone + 1}` : "Request scene by scene"}</button>}
                      <button type="button" disabled={Boolean(draftRequest)} onClick={() => requestDraft("full")}>{sceneDone && sceneDone < scenes.length ? "Request the rest" : "Request full episode"}</button>
                    </div>
                  ) : (
                    <div className="choice-row">
                      <button type="button" onClick={() => startWriting(0, scenes.length, "Scaffold from outline")}>Scaffold from outline (demo, about {Math.max(10, Math.round(scaffoldWords / 10) * 10)} words)</button>
                      <button type="button" onClick={() => setAssistantOpen(true)}>Connect your co-writer for a real draft</button>
                    </div>
                  )}
                </div>
              );
              if (x.kind === "next" && sceneDone < scenes.length) return (
                <div key={i} className="choice"><div className="choice-row">
                  {linkLive ? (<>
                    <button type="button" disabled={Boolean(draftRequest)} onClick={() => requestDraft("scene")}>Request Scene {sceneDone + 1}</button>
                    <button type="button" disabled={Boolean(draftRequest)} onClick={() => requestDraft("full")}>Request the rest</button>
                  </>) : (<>
                    <button type="button" onClick={() => startWriting(sceneDone, sceneDone + 1, `Write Scene ${sceneDone + 1}`)}>Write Scene {sceneDone + 1}</button>
                    <button type="button" onClick={() => startWriting(sceneDone, scenes.length, "Write the rest")}>Write the rest</button>
                  </>)}
                </div></div>
              );
              return null;
            })}
          </div>
          {!atBottom && <button type="button" className="to-bottom" aria-label="Scroll to the newest message" onClick={() => { setAtBottom(true); logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" }); }}><ArrowDown /></button>}
          {ideasDone && phase === "ideas" && chosen == null && (
            <button type="button" className="suggest" onClick={() => generateOutline(ideas.length - 1)}>Generate outline for Idea {ideas.length}</button>
          )}
          <form className="cw-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <label htmlFor="ed-draft" className="sr-only">Chat with Storyline</label>
            <textarea id="ed-draft" ref={draftRef} rows={2} placeholder="Chat with Storyline..." value={draft} onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <div className="cw-input-row">
              <button type="button" className="mic-btn" aria-label="Voice chat" onClick={() => setToast("Voice input works on the home page in this preview.")}><Mic /></button>
              {busy && (stream || !ideasDone)
                ? <button type="button" className="send-btn stop" aria-label="Stop" onClick={stop}><Stop /></button>
                : <button type="submit" className={"send-btn" + (draft.trim() ? " on" : "")} aria-label="Send" disabled={!draft.trim() || busy}><ArrowUp /></button>}
            </div>
          </form>
          <p className="cw-note">Storyline chat uses scripted replies in this preview.</p>
        </section>
      )}

      <section className={"ed-main" + (writing ? " writing" : "")} aria-label="Episode editor">
        <div className="ed-toolbar">
          <button type="button" className="icon-btn" aria-label="Undo" onClick={() => edit("undo")}><Undo /></button>
          <button type="button" className="icon-btn" aria-label="Redo" onClick={() => edit("redo")}><Redo /></button>
          <div className="menu-wrap">
            <button type="button" className="zoom-btn" aria-expanded={zoomOpen} onClick={() => setZoomOpen((v) => !v)}>{zoom}% <ChevronDown /></button>
            {zoomOpen && (
              <div className="recent-menu" role="menu">
                {[75, 100, 125, 150].map((z) => <button key={z} type="button" role="menuitem" onClick={() => { setZoom(z); setZoomOpen(false); }}>{z}%</button>)}
              </div>
            )}
          </div>
          {text.trim() && <button type="button" className="icon-btn" aria-label="Ask Storyline about the selected text" title="Ask Storyline about the selected text" onClick={askAboutSelection}><Sparkle size={16} /></button>}
          <span className="grow" />
          <span className="word-count" aria-live="polite">{words} / {MIN_WORDS} words</span>
          <button type="button" className="icon-btn" aria-label="Story settings" onClick={() => setSettingsOpen(true)}><Sliders /></button>
          <button type="button" className="icon-btn" aria-label="Version history" onClick={() => setToast("Your draft saves in this browser as you type.")}><Clock /></button>
          <button type="button" className="icon-btn" aria-label={showSide ? "Hide side panel" : "Show side panel"} onClick={() => setShowSide((v) => !v)}><PanelRight /></button>
        </div>
        {draftRequest && requestElsewhere(draftRequest) > 0 && <p className="ep-link-note" role="status"><LinkIcon size={14} /> A draft request for episode {requestElsewhere(draftRequest)} is waiting for your co-writer.</p>}
        {draftRequest && !requestElsewhere(draftRequest) && <RequestCard request={draftRequest} linkOn={linkLive} linkStatus={linkStatus} onCancel={cancelRequest} />}
        <label htmlFor="ep-text" className="sr-only">Episode text</label>
        <textarea
          id="ep-text" ref={editorRef} className="ep-text" style={{ fontSize: `${(15 * zoom) / 100}px` }} readOnly={Boolean(stream)}
          placeholder={writing ? "" : `Write your story here. Write at least ${MIN_WORDS} words to publish this episode.`}
          value={text} onChange={(e) => setText(e.target.value)}
        />
        {writing && (
          <div className="ed-bar" role="status">
            <span>{stream ? "Bringing the episode together..." : "Writing the scene..."}</span>
            <button type="button" className="icon-btn" aria-label="Stop writing" onClick={stop}><Target /></button>
          </div>
        )}
      </section>

      {showSide && (
        <aside className="ed-side" aria-label="Side panel">
          <div className="side-tabs" role="tablist">
            {[["board", "STORYBOARD", Board], ["notes", "NOTES", NoteIcon], ["bible", "BIBLE", BookIcon], ["state", "STATE", Pin], ["feedback", "FEEDBACK", Feedback]].map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={side === id} className={side === id ? "on" : ""} onClick={() => setSide(id)}><Icon /> {label}</button>
            ))}
          </div>
          <div className="side-body">
            {side === "board" && <Storyboard answers={answers} compact guideFirst="Summary" focus={outline ? "chars" : null} episode={{ text, status: epStatus.status, n: epN || 1 }} />}
            {side === "notes" && (
              <div className="notes">
                <label htmlFor="notes" className="sr-only">Notes</label>
                <textarea id="notes" placeholder="Jot down ideas, names and loose threads. Notes save in this browser." value={notes} onChange={(e) => showNotes(e.target.value)} />
              </div>
            )}
            {side === "bible" && (
              <StoryBible entries={bible} onChange={changeBible} onReseed={() => changeBible(bibleFromAnswers(answers))} />
            )}
            {side === "state" && (
              <EpisodeLedger ledger={ledger} episodes={nav} currentId={nav.find((e) => e.n === epN)?.id || ""} onChange={changeLedger} />
            )}
            {side === "feedback" && (
              <div className={"feedback" + (review === "running" ? " reviewing" : "")}>
                {review === "running" ? (
                  <>
                    <p className="review-live" role="status"><span className="spin" aria-hidden="true" /> Reviewing your episode...</p>
                    <button type="button" className="stop-review" onClick={() => setReview("stopped")}><Target size={14} /> Stop reviewing</button>
                  </>
                ) : review === "stopped" ? (
                  <div className="review-stopped">
                    <p className="later">Review stopped.</p>
                    <button type="button" className="ep-btn" onClick={() => setReview("running")}>Review again</button>
                  </div>
                ) : activeReview ? (
                  <FeedbackRail result={activeReview} provenance={{ kind: aiShown ? "cowriter" : "counted", stale, linked: linkStatus === "linked" }} hardGate={settings.hardGate}
                    onFix={fixItem} onKeep={keepItem} onDiscuss={discussItem}
                    onRoute={routeItem} onReviewed={reviewedItem} onReviewAgain={reviewAgain} />
                ) : fb
                  ? <><p className="fb-aim">Aiming for {settings.range}.</p><ul>{fb.map((f) => <li key={f}>{f}</li>)}</ul>
                      <button type="button" className="ep-btn get-fb" onClick={() => setReview("running")}>Get feedback</button></>
                  : <p className="later">Write at least 150 words and feedback on length, pacing and dialogue will appear here.</p>}
              </div>
            )}
          </div>
          {side === "board" && <button type="button" className="full-board" onClick={() => setFullBoard(true)}><ChevronsLeft /> View full storyboard</button>}
        </aside>
      )}

      {fullBoard && <FullStoryboard answers={answers} onClose={() => setFullBoard(false)} onOpenChat={() => { setFullBoard(false); setShowChat(true); }} />}
      {assistantOpen && <AssistantDialog on={linkOn} status={linkStatus} onToggle={toggleLink} onClose={() => setAssistantOpen(false)} onCopy={copy} />}
      {settingsOpen && <SettingsDialog settings={settings} onChange={changeSettings} ownership={ownership} onOwnership={changeOwnership} onClose={() => setSettingsOpen(false)} />}
      {laser && <LaserIntro onDone={() => { setLaser(false); write(LASER_KEY, "1"); }} />}
      {voiceStep === "intro" && <AddVoiceIntro onContinue={() => setVoiceStep("select")} onBack={() => setVoiceStep(null)} />}
      {voiceStep === "select" && <SelectVoice excerpt={excerpt} tone={answers.tone || ""} onBack={() => setVoiceStep("intro")} onClose={() => setVoiceStep(null)} onConfirm={chooseVoice} onNotice={setToast} />}
      {vcut && <VerticalCut text={text} title={title} answers={answers} onClose={() => setVcut(false)} onNotice={setToast} onCopy={copy} />}
      {copyFallback !== null && <CopyDialog text={copyFallback} onClose={() => setCopyFallback(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
