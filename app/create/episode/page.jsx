"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, ChevronLeft, ChevronDown, ArrowUp, Stop, Close, Copy, ThumbUp } from "../../icons";
import { Pencil, Doc, Undo, Redo, Sliders, Clock, PanelRight, PanelLeft, ChatPlus, Kebab, Board, NoteIcon, Feedback, ChevronsLeft, Sparkle, Pin, LinkIcon, ArrowDown, Target } from "../../icons2";
import { loadBoard, saveBoard, episodeIdeas, outlineFor, draftScenes } from "../../story";
import { useAssistantLink, LINK_KEY } from "../../assistant-link";
import { AssistantDialog, linkLabel } from "../../assistant";
import { Storyboard, FullStoryboard } from "../../storyboard";
import { reviewFor, ReviewResults } from "../../feedback";
import { AddVoiceIntro, SelectVoice, VOICE_KEY } from "../../voice";
import { VerticalCut } from "../../verticut";

const MIN_WORDS = 1000;
const STEPS = [
  { Icon: Pencil, text: "Developing pilot episode concepts" },
  { Icon: Pencil, text: "Loading your episode plan..." },
  { Icon: Doc, text: "Reading how Episode 1 opens..." },
  { Icon: null, text: "Writing episode ideas..." },
];
const DRAFT_KEY = "storyline-episode-1";
const NOTES_KEY = "storyline-notes";
const SETTINGS_KEY = "storyline-settings";
const LASER_KEY = "storyline-laser-seen";
const WORD_RANGES = ["800–1,000 words", "1,000–1,200 words", "1,200–1,500 words", "1,500–1,800 words", "1,800–2,000 words", "2,000–3,000 words"];
const DEFAULT_SETTINGS = { range: "1,800–2,000 words", scenes: 3, autoFeedback: true };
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
function SettingsDialog({ settings, onChange, onClose }) {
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
              <div><label htmlFor="set-range">Episode word count</label><p>Storyline aims for this range when writing an episode draft. Only episode prose counts. The maximum is 3,000 words.</p></div>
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
  const [atBottom, setAtBottom] = useState(true);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [review, setReview] = useState("idle"); // idle | running | done | stopped
  const [laser, setLaser] = useState(false);
  const [workedOpen, setWorkedOpen] = useState(false);
  const [reviewData, setReviewData] = useState(null); // the counted notes from the last finished review
  const [voiceStep, setVoiceStep] = useState(null); // null | intro | select
  const [vcut, setVcut] = useState(false); // the vertical video plan
  const [linkOn, setLinkOn] = useState(false); // linked to the AI assistant connector
  const [assistantOpen, setAssistantOpen] = useState(false);
  const editorRef = useRef(null);
  const logRef = useRef(null);
  const draftRef = useRef(null);
  const loaded = useRef(false);
  const timers = useRef([]);
  const announced = useRef(false);
  const textRef = useRef("");
  useEffect(() => { textRef.current = text; }, [text]);

  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.current.push(t); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    setBoard(loadBoard());
    try {
      setText(localStorage.getItem(DRAFT_KEY) || "");
      setNotes(localStorage.getItem(NOTES_KEY) || "");
      setTitle(localStorage.getItem(DRAFT_KEY + "-title") || "Untitled Episode");
      setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") });
      setLinkOn(localStorage.getItem(LINK_KEY) === "1");
    } catch {}
    later(() => setLoading(false), 1800);
  }, []);

  const answers = board?.answers || {};
  // The AI assistant link: the assistant's edits appear here, the writer's reach the assistant.
  const linkStatus = useAssistantLink({
    enabled: linkOn && !loading, paused: !!stream, text, title, board,
    apply: (s) => {
      setText(s.text || "");
      setTitle(s.title || "Untitled Episode");
      if (s.board?.answers && Object.keys(s.board.answers).length) {
        const b = { ...(board || {}), name: s.board.name, answers: s.board.answers };
        setBoard(b); saveBoard(b);
      }
    },
    keepInNotes: (t, why) => setNotes((n) => `${n ? n.replace(/\s+$/, "") + "\n\n" : ""}Your text ${why} (${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}):\n${t}`),
    notice: setToast,
  });
  const toggleLink = () => setLinkOn((v) => { try { localStorage.setItem(LINK_KEY, v ? "0" : "1"); } catch {} return !v; });
  const ideas = useMemo(() => episodeIdeas(answers), [board]); // eslint-disable-line react-hooks/exhaustive-deps
  const outline = useMemo(() => {
    if (chosen == null) return null;
    const o = outlineFor(ideas[chosen], answers);
    return { ...o, scenes: o.scenes.slice(0, settings.scenes) };
  }, [chosen, ideas, settings.scenes]); // eslint-disable-line react-hooks/exhaustive-deps
  const scenes = useMemo(() => (outline ? draftScenes(outline, answers) : []), [outline]); // eslint-disable-line react-hooks/exhaustive-deps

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
    const t = setTimeout(() => { try { localStorage.setItem(DRAFT_KEY, text); } catch {} setSaved("SAVED"); }, 900);
    return () => clearTimeout(t);
  }, [text, stream]);
  useEffect(() => { try { localStorage.setItem(NOTES_KEY, notes); } catch {} }, [notes]);
  const changeSettings = (patch) => setSettings((cur) => {
    const next = { ...cur, ...patch };
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch {}
    return next;
  });
  // The automatic review before publishing: a short pass, then the notes appear in Feedback.
  useEffect(() => {
    // Held while the laser intro is open, so the writer sees the review happen once it closes.
    if (review !== "running" || laser) return;
    const t = setTimeout(() => {
      setReviewData(reviewFor(textRef.current, answers, settings.range, MIN_WORDS));
      setReview("done");
    }, 3500);
    return () => clearTimeout(t);
  }, [review, laser]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(DRAFT_KEY + "-title", title); } catch {} }, [title]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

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
  const fixWord = (s) => {
    const re = new RegExp("\\b" + s.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "g");
    setText((t) => t.replace(re, s.fix));
    setReviewData((d) => d && { ...d, spelling: d.spelling.filter((x) => x.word !== s.word) });
    setToast(`Changed "${s.word}" to "${s.fix}".`);
  };
  const chooseVoice = (v) => {
    try { localStorage.setItem(VOICE_KEY, v.id); } catch {}
    setVoiceStep(null);
    setToast(`Voice chosen: ${v.name}. Turning episodes into audio isn't part of this preview.`);
  };
  const canPublish = words >= MIN_WORDS;
  const fb = feedbackFor(text);
  const ideasDone = typedIdeas >= ideas.length;
  const busy = phase === "busy" || phase === "writing" || !ideasDone;
  const push = (...items) => setLog((l) => [...l, ...items]);
  const dropSteps = () => setLog((l) => l.filter((x) => x.kind !== "step"));
  const copy = (t) => navigator.clipboard?.writeText(t).then(() => setToast("Copied."), () => setToast("Couldn't copy."));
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
      setChosen(i);
      setTitle(ideas[i].title);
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
  const writeEpisode = () => {
    if (busy || !outline) return;
    setPhase("busy");
    push({ kind: "me", text: "Let's write this episode" });
    later(() => {
      push({ kind: "bot", tools: true, text: "The episode is ready to be written.\n\nWe can build it one scene at a time, giving you more control over each moment, or generate the full episode in one go and refine it afterward." }, { kind: "choice" });
      setPhase("confirm");
    }, 1100);
  };
  const startWriting = (from, to, label) => {
    if (busy || !outline) return;
    setPhase("writing");
    setLog((l) => l.filter((x) => x.kind !== "choice" && x.kind !== "next"));
    push({ kind: "me", text: label }, { kind: "step", text: "Writing the scene..." });
    const body = scenes.slice(from, to).map((ps) => ps.join("\n\n")).join("\n\n");
    later(() => {
      setLog((l) => l.map((x) => (x.kind === "step" ? { ...x, text: "Bringing the episode together..." } : x)));
      const cur = textRef.current;
      const base = cur.trim() ? cur.replace(/\s+$/, "") + "\n\n" : "";
      setText(base);
      setStream({ base, full: body, pos: 0, scenes: [from, to] });
    }, 1300);
  };
  const finishWriting = (s, stopped) => {
    setStream(null);
    dropSteps();
    const [from, to] = s.scenes;
    setSceneDone(stopped ? sceneDone : to);
    setPhase("done");
    const total = countWords(s.base + s.full.slice(0, s.pos));
    if (stopped) push({ kind: "bot", tools: true, text: "Stopped. What was written so far is in the editor." });
    else if (to >= scenes.length) {
      push({ kind: "worked", steps: to - from > 1 ? ["Writing the scene...", "Bringing the episode together..."] : ["Writing the scene..."] },
        { kind: "bot", tools: true, text: `Drafted the episode in the editor: ${total} words built from your outline. Treat it as a starting point and rewrite it in your own voice; you need ${MIN_WORDS} words to publish.` });
      if (settings.autoFeedback) { setShowSide(true); setSide("feedback"); setReview("running"); }
      let seen = false;
      try { seen = localStorage.getItem(LASER_KEY) === "1"; } catch {}
      if (!seen) later(() => setLaser(true), 700);
    }
    else push({ kind: "bot", tools: true, text: `Scene ${to} is in the editor. Read it through and make it yours, then write the next scene when you're ready.` }, { kind: "next" });
  };
  const stop = () => {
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

  const writing = Boolean(stream) || log.some((x) => x.kind === "step" && phase === "writing");
  const stepItem = (x, i) => <p key={i} className="ed-step-live"><Pixels />{x.text}</p>;

  return (
    <main className={"ed" + (showChat ? "" : " no-chat") + (showSide ? "" : " no-side")}>
      <div className="cw-bg" aria-hidden="true" />
      <header className="ed-top">
        <div className="ed-top-left">
          <a className="back-circle" href="/create/chat/" aria-label="Back to chat"><ChevronLeft /></a>
          <span className="ed-logo">storyline</span>
          <span className="beta">IN BETA</span>
          <span className="ed-top-tools">
            <button type="button" className="icon-btn" aria-label="New chat" onClick={() => { setLog([]); setToast("Started a new chat. Your ideas and outline are kept."); }}><ChatPlus /></button>
            <span className="vsep" />
            <button type="button" className="icon-btn" aria-label={showChat ? "Hide chat" : "Show chat"} onClick={() => setShowChat((v) => !v)}><PanelLeft /></button>
          </span>
        </div>
        <div className="ed-top-mid">
          <img className="ep-thumb" alt="" src="/placeholders/cover.svg" />
          {renaming
            ? <input className="ep-name-input" autoFocus value={title} aria-label="Episode title" onChange={(e) => setTitle(e.target.value)} onBlur={() => setRenaming(false)} onKeyDown={(e) => e.key === "Enter" && setRenaming(false)} />
            : <button type="button" className="ep-name" onClick={() => setRenaming(true)}>1. {title || "Untitled Episode"}</button>}
          <button type="button" className="ep-caret" aria-label="Rename episode" onClick={() => setRenaming(true)}><ChevronDown /></button>
        </div>
        <div className="ed-top-right">
          {linkOn && <button type="button" className={"save-state link-state " + linkStatus} onClick={() => setAssistantOpen(true)} title="AI assistant link">{linkLabel(linkStatus)}</button>}
          {saved && <span className="save-state" aria-live="polite">{saved}</span>}
          <div className="menu-wrap">
            <button type="button" className="icon-btn" aria-label="More" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Kebab /></button>
            {menu && (
              <div className="recent-menu right" role="menu">
                <button type="button" role="menuitem" className="assistant-open" onClick={() => { setMenu(false); setAssistantOpen(true); }}>{linkOn ? "AI assistant: linked" : "Connect AI assistant"}</button>
                <button type="button" role="menuitem" className="vcut-open" onClick={() => { setMenu(false); setVcut(true); }}>Plan a vertical video cut</button>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); copy(text); }}>Copy episode text</button>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); if (confirm("Clear this episode's text?")) setText(""); }}>Clear episode</button>
              </div>
            )}
          </div>
          <button type="button" className={"publish" + (canPublish ? " on" : "")} disabled={!canPublish} title={canPublish ? "" : `Write at least ${MIN_WORDS} words to publish`} onClick={() => setVoiceStep("intro")}>Publish</button>
        </div>
      </header>

      {showChat && (
        <section className="ed-chat" aria-label="Chat">
          <div className="ed-log" ref={logRef} onScroll={onScroll}>
            <Bot text="Your storyboard is set. Let's plan how Episode 1 opens so the first minute hooks your listeners." />
            {ideasDone && !stepsOpen ? (
              <button type="button" className="steps-sum" onClick={() => setStepsOpen(true)}><ChevronDown /> Working from your episode 1 plan</button>
            ) : (
              <ul className="ed-steps">
                {ideasDone && <li><button type="button" className="steps-sum open" onClick={() => setStepsOpen(false)}><ChevronDown /> Working from your episode 1 plan</button></li>}
                {STEPS.slice(0, stepsShown).map(({ Icon, text: t }, i) => (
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
              <Bot tools onCopy={() => copy("Here are three distinct directions for Episode 1.")} onRate={rate}
                text={"Here are three distinct directions for Episode 1 to kick off your story.\n\nLet me know which premise you'd like to develop into an outline, or if you want to tweak any of these angles."} />
            )}
            {log.map((x, i) => {
              if (x.kind === "me") return <div key={i} className="bubble">{x.text}</div>;
              if (x.kind === "bot") return <Bot key={i} text={x.text} tools={x.tools} onCopy={() => copy(x.text.replace(/\*\*/g, ""))} onRate={rate} />;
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
                  <div className="choice-row">
                    <button type="button" onClick={() => startWriting(0, 1, "Write scene by scene")}>Write scene by scene</button>
                    <button type="button" onClick={() => startWriting(0, scenes.length, "Write full episode")}>Write full episode</button>
                  </div>
                </div>
              );
              if (x.kind === "next" && sceneDone < scenes.length) return (
                <div key={i} className="choice"><div className="choice-row">
                  <button type="button" onClick={() => startWriting(sceneDone, sceneDone + 1, `Write Scene ${sceneDone + 1}`)}>Write Scene {sceneDone + 1}</button>
                  <button type="button" onClick={() => startWriting(sceneDone, scenes.length, "Write the rest")}>Write the rest</button>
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
            {[["board", "STORYBOARD", Board], ["notes", "NOTES", NoteIcon], ["feedback", "FEEDBACK", Feedback]].map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={side === id} className={side === id ? "on" : ""} onClick={() => setSide(id)}><Icon /> {label}</button>
            ))}
          </div>
          <div className="side-body">
            {side === "board" && <Storyboard answers={answers} compact guideFirst="Summary" focus={outline ? "chars" : null} />}
            {side === "notes" && (
              <div className="notes">
                <label htmlFor="notes" className="sr-only">Notes</label>
                <textarea id="notes" placeholder="Jot down ideas, names and loose threads. Notes save in this browser." value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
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
                ) : review === "done" && reviewData ? (
                  <ReviewResults result={reviewData} onFix={fixWord}
                    onKeepAll={() => { setReviewData((d) => ({ ...d, spelling: [] })); setToast("Spelling kept as written."); }}
                    onReviewAgain={() => setReview("running")} />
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
      {settingsOpen && <SettingsDialog settings={settings} onChange={changeSettings} onClose={() => setSettingsOpen(false)} />}
      {laser && <LaserIntro onDone={() => { setLaser(false); try { localStorage.setItem(LASER_KEY, "1"); } catch {} }} />}
      {voiceStep === "intro" && <AddVoiceIntro onContinue={() => setVoiceStep("select")} onBack={() => setVoiceStep(null)} />}
      {voiceStep === "select" && <SelectVoice excerpt={excerpt} tone={answers.tone || ""} onBack={() => setVoiceStep("intro")} onClose={() => setVoiceStep(null)} onConfirm={chooseVoice} onNotice={setToast} />}
      {vcut && <VerticalCut text={text} title={title} answers={answers} onClose={() => setVcut(false)} onNotice={setToast} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
