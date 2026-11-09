"use client";

import { useEffect, useRef, useState } from "react";
import { HeroTitle, Contests } from "../ui";
import { SIGNED_IN_GENRES } from "../data";
import { Mic, ChevronLeft, History, ChevronDown, Bulb, ArrowRight } from "../icons";
import { chatHref } from "../session";
import { recentChats } from "../story";

export default function CreateStart() {
  const [idea, setIdea] = useState("");
  const [recent, setRecent] = useState([]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState("");
  const menuRef = useRef(null);

  useEffect(() => { setRecent(recentChats()); }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const start = () => { window.location.href = chatHref(idea.trim()); };

  return (
    <main className="app-shell">
      <header className="top create-top"><div className="top-inner">
        <a className="back-link" href="/create/dashboard/">
          <span className="back-circle"><ChevronLeft /></span>
          <span>New series</span>
        </a>
      </div></header>

      <main className="scroller">
        <main className="onb create">
          <div className="bg" aria-hidden="true">
            <div className="bg-glow" />
            <div className="bg-shade" />
            <div className="bg-scene" />
          </div>
          <div className="stack">
            <div className="m-spacer" />
            <div className="chat-col">
              <div className="hero-copy">
                <HeroTitle />
                <p className="hero-sub">{"Start with an idea, develop your storyboard and\njump into the editor to create a blockbuster."}</p>
              </div>
              <div className="chat-area">
                <div className="create-box">
                  <form className="chat" onSubmit={(e) => { e.preventDefault(); start(); }}>
                    <label htmlFor="idea" className="sr-only">Share your story idea</label>
                    <textarea
                      id="idea" rows={1} placeholder="Share your story idea..." value={idea}
                      onChange={(e) => setIdea(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); start(); } }}
                    />
                    <div className="chat-row">
                      <div className="chat-row-left">
                        <div className="recent" ref={menuRef}>
                          <button type="button" className="recent-chip" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                            <History /> Recent chats <ChevronDown />
                          </button>
                          {open && (
                            <div className="recent-menu" role="menu">
                              {recent.length === 0 && <p className="recent-empty">No chats yet. Share an idea to start one.</p>}
                              {recent.map((r) => (
                                <a key={r.id} role="menuitem" href={chatHref(r.idea)}>{r.title}</a>
                              ))}
                            </div>
                          )}
                        </div>
                        <button type="button" className="mic-btn" aria-label="Voice chat" onClick={() => setToast("Voice input works on the home page in this preview.")}>
                          <Mic /><span className="sr-only">Mic Icon</span>
                        </button>
                      </div>
                      <button type="submit" className="start-btn">Let&apos;s start</button>
                    </div>
                  </form>
                  <div className="skip-bar">
                    <span className="skip-q"><Bulb /> Prefer to start without chat?</span>
                    <button type="button" className="skip-btn" onClick={() => setToast("The episode editor isn't part of this preview yet.")}>
                      SKIP CHAT <ArrowRight />
                    </button>
                  </div>
                </div>
                <Contests genres={SIGNED_IN_GENRES} onJoin={() => setToast("Contest entry opens once your series has episodes.")} />
              </div>
            </div>
          </div>
        </main>
      </main>
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
