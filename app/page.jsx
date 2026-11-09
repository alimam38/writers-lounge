"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  PHRASES, GENRES, CONTESTS, SERIES, STORIES, FLAGS, TESTIMONIALS, PRESS, FOOTER,
} from "./data";
import {
  Feather, Headphones, MoneyBag, Question, Mic, ChevronLeft, ChevronRight, Play,
  External, Share, Ribbon, Coins, Close, Social,
} from "./icons";
import { HeroTitle, Logo, Contests } from "./ui";
import { getUser, signIn, chatHref } from "./session";

/* A horizontally scrolling row with left/right buttons that disable at the ends. */
function Rail({ title, label, gap = "g16", step, children, id, nested = false }) {
  const ref = useRef(null);
  const [ends, setEnds] = useState({ left: true, right: false });
  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEnds({ left: el.scrollLeft <= 1, right: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 });
  }, []);
  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [update]);
  const move = (dir) => ref.current?.scrollBy({ left: dir * (step || ref.current.clientWidth * 0.8) });
  const body = (
    <>
      <div className="sec-head">
        <h2 className="h2">{title}</h2>
        <div className="arrows">
          <button type="button" className="arrow" disabled={ends.left} aria-label={`Scroll ${label} left`} onClick={() => move(-1)}><ChevronLeft /><span className="sr-only">Chevron Left icon</span><span className="sr-only">Scroll {label} left</span></button>
          <button type="button" className="arrow" disabled={ends.right} aria-label={`Scroll ${label} right`} onClick={() => move(1)}><ChevronRight /><span className="sr-only">Chevron Right icon</span><span className="sr-only">Scroll {label} right</span></button>
        </div>
      </div>
      <div className={"rail " + gap} ref={ref} onScroll={update}>{children}</div>
    </>
  );
  return nested
    ? <section className="sec" id={id}><section className="sec-inner">{body}</section></section>
    : <section className="sec" id={id}>{body}</section>;
}

function Testimonials() {
  const [flag, setFlag] = useState(2);
  const quote = (t) => {
    const [before, after] = t.quote.split(t.strong);
    return <>“{before}<strong>{t.strong}</strong>{after}”</>;
  };
  return (
    <section className="sec" style={{ gap: 0 }}>
      <div className="flags" role="tablist" aria-label="Writers by country">
        {FLAGS.map((f, i) => (
          <span key={i} role="tab" tabIndex={0} aria-label={`Writers from region ${i + 1}`} aria-selected={i === flag} className={"flag" + (i === flag ? " on" : "")}
            onClick={() => setFlag(i)} onKeyDown={(e) => e.key === "Enter" && setFlag(i)}>
            <img className="flag-img" alt="" src={`/placeholders/flag-${i + 1}.svg`} style={{ background: f[1] }} />
          </span>
        ))}
      </div>
      <h2 className="h2 t-h2">What writers say about writing with Storyline.</h2>
      <div className="t-list">
        {TESTIMONIALS.map((t, i) => {
          const author = (
            <div className="tauthor">
              {!t.reverse && <img className="avatar" alt={t.name} src={`/placeholders/avatar-${i + 1}.svg`} style={{ background: `linear-gradient(135deg, hsl(${i * 70} 40% 45%), hsl(${i * 70 + 40} 50% 25%))` }} />}
              <div><p className="t-name">{t.name}</p><p className="t-show">{t.show}</p></div>
              {t.reverse && <img className="avatar" alt={t.name} src={`/placeholders/avatar-${i + 1}.svg`} style={{ background: `linear-gradient(135deg, hsl(${i * 70} 40% 45%), hsl(${i * 70 + 40} 50% 25%))` }} />}
            </div>
          );
          const q = <blockquote className="tquote">{quote(t)}</blockquote>;
          return (
            <article className={"trow" + (t.reverse ? " rev" : "")} key={i}>
              {t.reverse ? <>{author}{q}</> : <>{q}{author}</>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Invite({ onShare }) {
  return (
    <section className="sec" id="earnings" style={{ gap: 0 }}><section className="sec-inner" style={{ gap: 0 }}>
      <button type="button" className="inv-head" onClick={onShare}>
        <p className="h2">Invite writers and earn</p>
        <ChevronRight size={20} />
      </button>
      <div className="inv-card">
        <div className="inv-glow" />
        <img className="inv-art" alt="" src="/placeholders/invite-art.svg" />
        <p className="inv-title">Earn up to $500 per invite</p>
        <p className="inv-sub">Start earning with every writer you invite</p>
        <div className="perks">
          <div className="perk"><span className="perk-icon"><Ribbon /></span><p>Get an extra 20% of their contest winnings</p></div>
          <div className="vdiv" />
          <div className="perk"><span className="perk-icon"><Coins /></span><p>Help writers grow while increasing your earnings</p></div>
        </div>
        <button type="button" className="share-btn" onClick={onShare}><Share /><span className="sr-only">Share</span> Share invite</button>
      </div>
    </section></section>
  );
}

function SignInDialog({ idea, onClose }) {
  const [name, setName] = useState("");
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const enter = (e) => {
    e.preventDefault();
    signIn(name);
    window.location.href = idea ? chatHref(idea) : "/create/dashboard/";
  };
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="signin-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="x" aria-label="Close" onClick={onClose}><Close /></button>
        <h2 id="signin-title">Sign in to start writing</h2>
        <p>This preview uses a pretend sign-in. Your name stays in this browser.</p>
        {idea && <p className="idea">“{idea}”</p>}
        <form className="opts" onSubmit={enter}>
          <label htmlFor="demo-name" className="sr-only">Your first name</label>
          <input id="demo-name" className="opt-input" autoFocus placeholder="Your first name" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="opt primary">Continue</button>
        </form>
      </div>
    </div>
  );
}

export default function Page() {
  const [tab, setTab] = useState("home");
  const [idea, setIdea] = useState("");
  const [dialog, setDialog] = useState(null); // null | { idea }
  const [toast, setToast] = useState("");
  const [listening, setListening] = useState(false);
  const [dragging, setDragging] = useState(false);
  const recRef = useRef(null);
  const scrollerRef = useRef(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const openSignIn = (withIdea = "") => {
    if (getUser()) { window.location.href = withIdea ? chatHref(withIdea) : "/create/dashboard/"; return; }
    setDialog({ idea: withIdea });
  };

  const go = (name) => {
    setTab(name);
    if (name === "home") { scrollerRef.current?.scrollTo({ top: 0, behavior: "smooth" }); return; }
    const el = document.getElementById(name === "series" ? "series" : "earnings");
    if (el && el.offsetParent !== null) el.scrollIntoView({ behavior: "smooth", block: "start" });
    else setToast(name === "series" ? "Series open in the app on phones." : "Sign in to see your earnings.");
  };

  const toggleMic = () => {
    const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) { setToast("Voice input isn't available in this browser."); return; }
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const said = Array.from(e.results).map((r) => r[0].transcript).join(" ");
      setIdea((v) => (v ? v + " " : "") + said);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); setToast("Couldn't hear you. Try again."); };
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const tabs = [
    { id: "home", label: "Home", Icon: Feather },
    { id: "series", label: "Series", Icon: Headphones },
    { id: "earnings", label: "Earnings", Icon: MoneyBag },
  ];

  return (
    <main className="app-shell">      <div className="layout">
      <div style={{ display: "contents" }}>
      <header className="top">
        <div className="top-blur" aria-hidden="true" />
        <div className="top-fade" aria-hidden="true" />
        <div className="top-inner">
        <section className="top-left"><Logo /></section>
        <nav className="top-nav" aria-label="Main">
          <div className="top-nav-inner surface">
            {tabs.map(({ id, label, Icon }) => (
              <button key={id} type="button" className={"top-tab" + (tab === id ? " active" : "")} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>
                <Icon /><span className="sr-only">{label} icon</span> {label}
              </button>
            ))}
          </div>
        </nav>
        <div className="top-right">
          <button type="button" className="help-btn" aria-label="Help" onClick={() => setToast("Help centre is coming soon.")}>
            <span className="surface"><Question /><span className="sr-only">Question icon</span></span>
          </button>
          <button type="button" className="signin-btn surface" onClick={() => openSignIn()}>
            <span className="long">Sign in</span><span className="short">Log in</span>
          </button>
        </div>
      </div></header>
      <nav className="bnav" aria-label="Main">
        <ul>
          {tabs.map(({ id, label, Icon }) => (
            <li key={id}>
              <button type="button" className={"btab" + (tab === id ? " active" : "")} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>
                <Icon size={24} />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      </div>

      <main className="scroller" ref={scrollerRef}>
        <main className="onb">
          <div className="bg" aria-hidden="true">
            <div className="bg-glow" />
            <div className="bg-shade" />
            <picture>
              <source media="(min-width: 768px) and (max-width: 1023px)" srcSet="/placeholders/bg-768.png" />
              <img className="bg-scene" alt="" src="/placeholders/bg-1440.png" />
            </picture>
            <img className="bg-art" alt="" src="/art/night.svg" />
          </div>
          <div className="dw"><div className="dw"><div className="dw"><div className="dw"><div className="dw"><div className="dw"><div className="dw"><div className="dw">
          <div className="stack">
            <div className="m-spacer" />
            <div className="chat-col">
              <div className="hero-copy">
                <HeroTitle />
                <p className="hero-sub">{"Start with an idea, develop your storyboard and\njump into the editor to create a blockbuster."}</p>
              </div>
              <div className="chat-area">
                <form
                  className="chat"
                  onDragEnter={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragOver={(e) => e.preventDefault()}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
                  onDrop={(e) => {
                    e.preventDefault(); setDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (!file) return;
                    if (file.type.startsWith("text/") || /\.(txt|md)$/i.test(file.name)) {
                      file.text().then((t) => setIdea((v) => (v ? v + " " : "") + t.slice(0, 4000)));
                    } else setToast(`Added “${file.name}” to your story world.`);
                  }}
                  onSubmit={(e) => { e.preventDefault(); openSignIn(idea.trim()); }}
                >
                  <div className={"drop" + (dragging ? " on" : "")} aria-hidden={!dragging}>
                    <span className="drop-icon"><Share /><span className="sr-only">Upload Icon</span></span>
                    <span className="drop-text">Drop your files to build your story world</span>
                  </div>
                  <label htmlFor="idea" className="sr-only">Share your story idea</label>
                  <textarea
                    id="idea"
                    rows={1}
                    placeholder="Share your story idea..."
                    value={idea}
                    onChange={(e) => setIdea(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); openSignIn(idea.trim()); }
                    }}
                  />
                  <div className="chat-row">
                    <div className="chat-row-left">
                      <div />
                      <button type="button" className={"mic-btn" + (listening ? " listening" : "")} aria-label="Voice chat" aria-pressed={listening} onClick={toggleMic}>
                        <Mic /><span className="sr-only">Mic Icon</span>
                      </button>
                    </div>
                    <button type="submit" className="start-btn">Let&apos;s start</button>
                  </div>
                </form>
                <Contests onJoin={() => openSignIn()} />
              </div>
            </div>

            <div className="lower">
              <Rail id="series" title="Hit audio dramas. Created with Storyline." label="series" step={672}>
                {SERIES.map((s, i) => (
                  <a key={s.title} className="scard" href="#series" onClick={(e) => { e.preventDefault(); setToast(`“${s.title}” is a sample series.`); }}>
                    <div className="sq"><img className="art" alt={s.title} src={`/placeholders/series-${i + 1}.svg`} style={{ background: s.art }} /></div>
                    <div><p className="s-title">{s.title}</p><p className="s-author">{s.author}</p></div>
                  </a>
                ))}
              </Rail>

              <Rail title="A story can change your life" label="stories" step={496} nested>
                {STORIES.map((bg, i) => (
                  <button key={i} type="button" className="vcard" aria-label={`Play story video ${i + 1}`} onClick={() => setToast("Videos aren't included in this preview.")}>
                    <img className="art" alt="" src={`/placeholders/story-${i + 1}.svg`} style={{ background: bg }} />
                    <span className="play"><Play /></span>
                  </button>
                ))}
              </Rail>

              <Testimonials />
              <Invite onShare={() => openSignIn()} />

              <Rail title="In the press" label="press cards" gap="g33" step={606}>
                {PRESS.map((p) => (
                  <a key={p.text} className="pcard" href="#press" onClick={(e) => e.preventDefault()}>
                    <div className="p-top">
                      <div className="p-outlet"><img alt={p.outlet} src={`/placeholders/press-${PRESS.indexOf(p) + 1}.svg`} /></div>
                      <div className="p-rule" />
                      <p className="p-text">{p.text}</p>
                    </div>
                    <div className="p-foot">
                      <span className="p-date">{p.date}</span>
                      <span className="p-more">READ MORE <External /><span className="sr-only">External link</span></span>
                    </div>
                  </a>
                ))}
              </Rail>
            </div>
          </div></div></div></div></div></div></div></div></div>

          <div className="dw"><div className="dw"><div className="dw"><div className="dw"><div className="dw"><div className="dw"><div className="dw"><div className="dw"><footer className="footer"><div className="f-pad">
            <div className="f-inner">
              <div className="f-top">
                <div className="f-brand">
                  <Logo />
                  <p className="f-tag">The home of the best audio stories.</p>
                  <nav aria-label="Social"><ul className="social">
                    {["a", "b", "c", "d", "e"].map((k) => <li key={k}><a href="#social" aria-label="Social link" onClick={(e) => e.preventDefault()}><Social kind={k} /></a></li>)}
                  </ul></nav>
                </div>
                <nav className="f-nav" aria-label="Footer">
                  {FOOTER.map((col) => (
                    <div key={col.title}>
                      <h3>{col.title}</h3>
                      <ul>
                        {col.links.map((l) => (
                          <li key={l}>
                            {l === "Manage cookies"
                              ? <button type="button" onClick={() => setToast("Cookie settings saved.")}>{l}</button>
                              : <a href="#footer" onClick={(e) => e.preventDefault()}>{l}</a>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </nav>
              </div>
              <div className="f-bottom"><span>Inkhouse Studio.</span><span>© 2026 All rights reserved.</span></div>
            </div>
          </div></footer></div></div></div></div></div></div></div></div>
          <div className="tail-gap" aria-hidden="true" />
        </main>
      </main>


      </div>
      <div id="portal">
      {dialog && <SignInDialog idea={dialog.idea} onClose={() => setDialog(null)} />}
      </div>
      <section aria-label="Notifications alt+T">
      {toast && <div className="toast" role="status">{toast}</div>}
      </section>
      <section aria-label="Notifications alt+T" />
    </main>
  );
}
