"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { titleFrom, tagsFrom, castFrom, arcsFrom } from "./story";
import { buildEpisodes } from "./lib/seriesmap.mjs";
import { Hourglass, PanelLeft, Sparkle } from "./icons2";
import { ChevronLeft, Close } from "./icons";

export const FILL_LATER = "Storyline will fill this in as you chat.";

function GuideCard({ title, text }) {
  const [open, setOpen] = useState(false);
  return (
    <article className={"guide-card" + (open ? " open" : "")}>
      <h3>{title}</h3>
      {text
        ? <button type="button" className="guide-text" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{text}</button>
        : <p className="later">{FILL_LATER}</p>}
    </article>
  );
}

function CharGrid({ cast }) {
  return (
    <div className="char-grid">
      {cast.map((c, i) => (
        <article key={i} className="char-card">
          <img className="char-pic" alt="" src={`/placeholders/silhouette-${(i % 3) + 1}.svg`} />
          <div className="char-body">
            <h3>{c.name}</h3>
            <span className="char-role">{c.role}</span>
            {c.about.toUpperCase() !== c.role && <p>{c.about}</p>}
          </div>
        </article>
      ))}
    </div>
  );
}

/* The current arc: conflict, a collapsible progression and the sequences, one open at a time. */
function CurrentArc({ arc }) {
  const [open, setOpen] = useState(false);
  const [seq, setSeq] = useState(0);
  const s = arc.sequences[seq];
  return (
    <div className="arc-row">
      <span className="arc-num">1</span>
      <article className="arc-card current">
        <div className="arc-top"><h3>{arc.title}</h3><span className="arc-eps">{arc.eps}</span></div>
        <p className="arc-label teal">CENTRAL CONFLICT</p>
        <p className="arc-text strong">{arc.conflict}</p>
        <button type="button" className="arc-prog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className="arc-label teal">PROGRESSION</span><span className="arc-pm" aria-hidden="true">{open ? "−" : "+"}</span>
        </button>
        {open && (
          <dl className="arc-steps">
            {arc.progression.map((p) => (
              <div key={p.label}><dt>{p.label.toUpperCase()}</dt><dd>{p.text}</dd></div>
            ))}
          </dl>
        )}
        <p className="arc-label">SEQUENCES</p>
        <div className="arc-seqs" role="tablist" aria-label="Sequences">
          {arc.sequences.map((x, i) => (
            <button key={x.eps} type="button" role="tab" aria-selected={seq === i} className={seq === i ? "on" : ""} onClick={() => setSeq(i)}>{x.eps}</button>
          ))}
        </div>
        <div className="arc-seq-body">
          <p className="arc-label">CENTRAL CONFLICT</p>
          <p className="arc-text strong">{s.conflict}</p>
          <hr />
          <p className="arc-label">END POINT</p>
          <p className="arc-text strong">{s.end}</p>
        </div>
      </article>
    </div>
  );
}

/* The full-page storyboard: everything on the left, the season's arcs on the right. */
export function FullStoryboard({ answers, onClose, onOpenChat }) {
  const cast = castFrom(answers);
  const tags = tagsFrom(Object.values(answers).join(" "));
  const arcs = arcsFrom(answers);
  const guide = [["Summary", answers.idea], ["Themes", answers.themes], ["World & Setting", answers.world], ["Tone & Style", answers.tone]];
  return (
    <div className="fullsb" role="dialog" aria-modal="true" aria-label="Full storyboard">
      <header className="fullsb-top">
        <a className="back-circle" href="/create/chat/" aria-label="Back to chat"><ChevronLeft /></a>
        <span className="ed-logo">storyline</span>
        <span className="beta">IN BETA</span>
        <button type="button" className="icon-btn fullsb-panel" aria-label="Back to the editor" onClick={onClose}><PanelLeft /></button>
        <button type="button" className="fullsb-x" aria-label="Close full storyboard" onClick={onClose}><Close /></button>
        <span className="fullsb-title">Full Storyboard</span>
      </header>
      <button type="button" className="open-chat-tab" onClick={onOpenChat}><span>OPEN CHAT</span><Sparkle /></button>
      <div className="fullsb-body">
        <span className="board-label">YOUR STORYBOARD</span>
        <section className="fullsb-left">
          <h2 className="board-title">{titleFrom(answers.idea)}</h2>
          <p className="board-desc">{answers.idea}</p>
          <ul className="board-tags">{tags.map((t) => <li key={t}>{t}</li>)}</ul>
          <div className="guide-grid">{guide.map(([t, x]) => <GuideCard key={t} title={t} text={x} />)}</div>
          <h2 className="chars-title">Story characters</h2>
          {cast.length ? <CharGrid cast={cast} /> : <p className="later">{FILL_LATER}</p>}
        </section>
        <section className="fullsb-right" aria-label="Story arcs">
          <span className="arc-pill teal">CURRENT ARC</span>
          <CurrentArc arc={arcs[0]} />
          <span className="arc-pill">FUTURE ARCS</span>
          {arcs.slice(1).map((a, i) => (
            <div key={a.title} className="arc-row">
              <span className="arc-num">{i + 2}</span>
              <article className="arc-card"><div className="arc-top"><h3>{a.title}</h3><span className="arc-eps">{a.eps}</span></div></article>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

/* The storyboard: cover, title, description, tags and the Story guide / Characters / Arc tabs.
   compact = the narrower version shown beside the episode editor. */
export function Storyboard({ answers, compact = false, guideFirst = "Story idea", focus = null, episode = null }) {
  const [tab, setTab] = useState(focus || "guide");
  // The open episode's status and word count come from the series map's own rules; with no episode given, it is episode 1,
  // empty and planned. episode.n is its number (1 when not given).
  const ep1 = buildEpisodes({ legacy: episode || {} })[0];
  // When the flow moves on (e.g. an outline appears), the panel turns to the tab that now matters.
  useEffect(() => { if (focus) setTab(focus); }, [focus]);
  const tags = tagsFrom(Object.values(answers).join(" "));
  const cast = castFrom(answers);
  const guide = [
    { title: guideFirst, text: answers.idea },
    { title: "Themes", text: answers.themes },
    { title: "World & Setting", text: answers.world },
    { title: "Tone & Style", text: answers.tone },
  ];
  const head = (
    <>
      {!compact && <img className="cover" alt="" src="/placeholders/cover.svg" />}
      <h2 className="board-title">{titleFrom(answers.idea)}</h2>
      <p className="board-desc">{answers.idea}</p>
      <ul className="board-tags">{tags.map((t) => <li key={t}>{t}</li>)}</ul>
    </>
  );
  const tabs = (
    <div className="board-tabs" role="tablist" aria-label="Storyboard sections">
      {[["guide", "Story guide"], ["chars", "Characters"], ["arc", "Arc"]].map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
      ))}
    </div>
  );

  return (
    <div className={"board-full" + (compact ? " compact" : "") + (tab === "chars" && !compact ? " chars-view" : "")}>
      {tab === "chars" && !compact ? (
        <>
          <div className="chars-head">
            <h2>Story characters</h2>
            {tabs}
          </div>
        </>
      ) : (<>{head}{tabs}</>)}

      {tab === "guide" && (
        <div className="guide-grid">{guide.map((g) => <GuideCard key={g.title} {...g} />)}</div>
      )}

      {tab === "chars" && compact && <h2 className="chars-title">Story characters</h2>}
      {tab === "chars" && (
        cast.length === 0
          ? <div className="arc-empty"><p>{FILL_LATER}</p></div>
          : <CharGrid cast={cast} />
      )}

      {tab === "arc" && (ep1.words > 0 ? (
        <>
          <CurrentArc arc={arcsFrom(answers)[0]} />
          <p className="arc-text">Episode {episode?.n || 1}: {ep1.status}, {ep1.words} {ep1.words === 1 ? "word" : "words"}</p>
          <p className="arc-label teal"><Link href="/create/map/">Open series map</Link></p>
        </>
      ) : (
        <div className="arc-empty">
          <span className="arc-icon"><Hourglass /></span>
          <p>Once you write your first episode, your story arc will begin to appear here.</p>
        </div>
      ))}
    </div>
  );
}
