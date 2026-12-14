"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, ChevronLeft, ArrowRight, ArrowUp, Stop, Copy, ThumbUp, Notebook, Close } from "../../icons";
import { getUser } from "../../session";
import { QUESTIONS, titleFrom, rememberChat, saveBoard, loadBoard, archiveBoard } from "../../story";
import { KEYS, write } from "../../store";
import { hasAnswers } from "../../lib/store-core.mjs";
import { Storyboard } from "../../storyboard";
import { copyText } from "../../clipboard";
import { CopyDialog } from "../../copy-dialog";

const NOT_SAVED = "This browser refused to save.";

const GENRE_CARDS = [
  { title: "A GHOST STORY", tag: "THRILLER", art: "linear-gradient(160deg,#1f3b3a,#0d1716 60%,#2c4a3f)", tone: "teal" },
  { title: "A SUPERHERO STORY", tag: "FANTASY", art: "linear-gradient(160deg,#4a3bb0,#1c1450 55%,#7a5be0)", tone: "violet" },
  { title: "HEARTFELT DRAMA", tag: "DRAMA", art: "linear-gradient(160deg,#3a3048,#1b1622 55%,#7a5a48)", tone: "rose" },
];

function reflect(idea) {
  const t = titleFrom(idea);
  return `“${t}” has a strong hook: listeners can picture it from the first minute, and it leaves room for a long run of episodes.`;
}

export default function ChatPage() {
  const [name, setName] = useState("Writer");
  const [messages, setMessages] = useState([]); // { from: "me" | "bot", text }
  const [answers, setAnswers] = useState({}); // idea, characters, world, tone, themes
  const [step, setStep] = useState(-1); // -1 waiting for idea, 0..3 waiting for answer to QUESTIONS[step], 4 done
  const [thinking, setThinking] = useState(false);
  const [draft, setDraft] = useState("");
  const [tip, setTip] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [copyFallback, setCopyFallback] = useState(null);
  const timer = useRef(null);
  const pending = useRef(null);
  const logRef = useRef(null);
  const started = useRef(false);

  const ready = Boolean(answers.idea);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" }); }, [messages, thinking]);

  const reply = (text, after) => {
    setThinking(true);
    pending.current = { text, after };
    timer.current = setTimeout(() => {
      pending.current = null;
      setThinking(false);
      setMessages((m) => [...m, { from: "bot", text }]);
      after?.();
    }, 1400);
  };

  // Stop finalizes the pending reply instead of dropping it: the typed answer is
  // kept, the bot reply (which carries the next question) is shown, and step advances.
  const stopReply = () => {
    clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    setThinking(false);
    if (p) {
      setMessages((m) => [...m, { from: "bot", text: p.text }]);
      p.after?.();
    }
  };

  const send = (raw, who = name) => {
    const text = (raw || "").trim();
    if (!text || thinking) return;
    setDraft("");
    setMessages((m) => [...m, { from: "me", text }]);
    if (step === -1) {
      if (!rememberChat(text)) setToast(NOT_SAVED);
      reply(`Hi ${who},\n\n${reflect(text)}\n\n${QUESTIONS[0].ask}`, () => { setAnswers({ idea: text }); setStep(0); });
    } else if (step < QUESTIONS.length) {
      const key = QUESTIONS[step].key;
      setAnswers((a) => ({ ...a, [key]: text }));
      const next = step + 1;
      const msg = next < QUESTIONS.length
        ? `Got it. I've added that to your storyboard.\n\n${QUESTIONS[next].ask}`
        : "That's everything I need. Your storyboard is complete: review it, change anything you like by telling me, then move to Episode 1.";
      reply(msg, () => setStep(next));
    } else {
      reply("Noted. In this preview the storyboard keeps your first answers. Move to Episode 1 when you're ready.");
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const user = getUser();
    const who = user?.name || "Writer";
    setName(who);
    try { if (!localStorage.getItem(KEYS.tipSeen)) setTip(true); } catch {}
    const idea = new URLSearchParams(window.location.search).get("idea");
    const saved = loadBoard();
    if (idea) {
      // A new idea replaces the storyboard only when the writer says so; the one it replaces is kept as the
      // previous storyboard (KEYS.storyboardPrev). Declining keeps the series and continues it below.
      const replace = !hasAnswers(saved)
        || window.confirm(`Start a new series from this idea? It replaces your storyboard for “${titleFrom(saved.answers.idea || "")}”. That storyboard is kept as your previous one in this browser.`);
      // The idea leaves the address either way, so a reload or Back can't ask again and replace the kept copy.
      try { window.history.replaceState(null, "", window.location.pathname); } catch {}
      if (replace) {
        // No copy kept, no replacing: the storyboard stays as it is and the series continues below.
        if (hasAnswers(saved) && !archiveBoard(saved)) setToast("Could not keep a copy of your storyboard, so nothing changed.");
        else {
          send(idea, who);
          return () => clearTimeout(timer.current);
        }
      }
    }
    // No new idea in the URL (or the writer kept the current series): this is a return visit. Load the saved
    // storyboard so the existing series continues instead of being overwritten by the next idea.
    if (saved?.answers?.idea) {
      const a = saved.answers;
      setAnswers(a);
      if (saved.name) setName(saved.name);
      setStep(QUESTIONS.filter((q) => a[q.key]).length);
      setMessages([{ from: "bot", text: `Welcome back. Your storyboard for “${titleFrom(a.idea)}” is here. Tell me any change, or move to Episode 1.` }]);
    }
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeTip = () => { setTip(false); if (!write(KEYS.tipSeen, "1")) setToast(NOT_SAVED); };
  const toEpisode = () => { if (ready) window.location.href = "/create/episode/"; };
  const copy = async (text) => {
    const result = await copyText(text);
    if (result.status === "copied") setToast("Copied.");
    else setCopyFallback(result.text);
  };

  useEffect(() => { if (answers.idea && !saveBoard({ answers, name })) setToast("This browser refused to save your storyboard."); }, [answers, name]);

  return (
    <main className="cw">
      <div className="cw-bg" aria-hidden="true" />
      <header className="cw-top">
        <a className="back-circle" href="/create/" aria-label="Back to new series"><ChevronLeft /></a>
        <div className="cw-top-right">
          <button type="button" className="cw-board-toggle" onClick={() => setBoardOpen(true)}>Storyboard</button>
          <button type="button" className={"ep-btn" + (ready ? " on" : "")} disabled={!ready} onClick={toEpisode}>Move to Episode 1</button>
        </div>
      </header>

      <section className="cw-chat" aria-label="Chat">
        <div className="cw-log" ref={logRef}>
          <div className="cw-hello">
            <h1>Welcome to Storyline, {name}!</h1>
            <p className="cw-lead">Let&apos;s build your audio blockbuster.</p>
            <p className="cw-intro">Tell me about your genre, characters, conflict, and world. Then I&apos;ll turn it into a storyboard for you to review. Once that&apos;s approved, we&apos;ll start creating your episodes!</p>
          </div>
          {messages.map((m, i) => m.from === "me"
            ? <div key={i} className="bubble">{m.text}</div>
            : (
              <div key={i} className="bot">
                {m.text.split("\n\n").map((p, j) => <p key={j}>{p}</p>)}
                <div className="bot-tools">
                  <button type="button" aria-label="Copy reply" onClick={() => copy(m.text)}><Copy /></button>
                  <button type="button" aria-label="Good reply" onClick={() => setToast("Thanks for the feedback.")}><ThumbUp /></button>
                  <button type="button" aria-label="Bad reply" onClick={() => setToast("Thanks for the feedback.")}><ThumbUp down /></button>
                </div>
              </div>
            ))}
          {thinking && <p className="cooking"><span className="cook-dot" aria-hidden="true" />Cooking up a good question...</p>}
        </div>

        <div className="cw-input-wrap">
          {tip && (
            <div className="tip" role="dialog" aria-labelledby="tip-title">
              <p id="tip-title" className="tip-title">Chat with Storyline and build your storyboard.</p>
              <p className="tip-text">Your storyboard keeps your story details, writing style, characters and more in one place.</p>
              <button type="button" className="tip-ok" onClick={closeTip}>Okay</button>
            </div>
          )}
          {ready && (
            <div className="ready-bar">
              <span className="ready-left"><Notebook /> Your storyboard is ready</span>
              <button type="button" className="ready-go" onClick={toEpisode}>MOVE TO EPISODE 1 <ArrowRight /></button>
            </div>
          )}
          <form className="cw-input" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
            <label htmlFor="cw-draft" className="sr-only">Chat with Storyline</label>
            <textarea
              id="cw-draft" rows={2} placeholder="Chat with Storyline..." value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(draft); } }}
            />
            <div className="cw-input-row">
              <button type="button" className="mic-btn" aria-label="Voice chat" onClick={() => setToast("Voice input works on the home page in this preview.")}><Mic /></button>
              {thinking
                ? <button type="button" className="send-btn stop" aria-label="Stop" onClick={stopReply}><Stop /></button>
                : <button type="submit" className={"send-btn" + (draft.trim() ? " on" : "")} aria-label="Send" disabled={!draft.trim()}><ArrowUp /></button>}
            </div>
          </form>
          <p className="cw-note">Storyline chat uses scripted replies in this preview.</p>
        </div>
      </section>

      <section className={"board" + (boardOpen ? " open" : "")} aria-label="Storyboard">
        <button type="button" className="board-close" aria-label="Close storyboard" onClick={() => setBoardOpen(false)}><Close /></button>
        {!ready ? (
          <div className="board-empty">
            <div className="fan" aria-hidden="true">
              {GENRE_CARDS.map((g) => (
                <div key={g.title} className={"fan-card " + g.tone}>
                  <div className="fan-art" style={{ background: g.art }} />
                  <p className="fan-title">{g.title}</p>
                  <span className="fan-tag">{g.tag}</span>
                </div>
              ))}
            </div>
            <h2>Let&apos;s build your story</h2>
            <p>Your storyboard will appear here as you chat. It keeps your story details, writing style, characters and more in one place.</p>
          </div>
        ) : (
          <>
            <span className="board-label">YOUR STORYBOARD</span>
            <Storyboard answers={answers} />
          </>
        )}
      </section>

      {copyFallback !== null && <CopyDialog text={copyFallback} onClose={() => setCopyFallback(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
