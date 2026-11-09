"use client";

import { useEffect, useState } from "react";
import { PHRASES, GENRES, CONTESTS } from "./data";
import { ChevronRight } from "./icons";

export const BLANK = "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";

/* Split a phrase into two lines at the word gap closest to its middle. */
export function splitPhrase(text) {
  const words = text.split(" ");
  if (words.length < 2) return [text, ""];
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ").length;
    const b = words.slice(i).join(" ").length;
    const diff = Math.abs(a - b);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

/* Types each phrase letter by letter, holds it, deletes it, then moves on. */
export function useTypewriter(phrases) {
  const [state, setState] = useState({ index: 0, count: 0 });
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let { index, count } = { index: 0, count: 0 };
    let deleting = false;
    let timer;
    const tick = () => {
      const full = phrases[index];
      if (reduce) { setState({ index, count: full.length }); return; }
      if (!deleting) {
        count += 1;
        if (count >= full.length) { count = full.length; deleting = true; setState({ index, count }); timer = setTimeout(tick, 2200); return; }
        setState({ index, count });
        timer = setTimeout(tick, 70);
      } else {
        count -= 1;
        if (count <= 0) { count = 0; deleting = false; index = (index + 1) % phrases.length; setState({ index, count }); timer = setTimeout(tick, 450); return; }
        setState({ index, count });
        timer = setTimeout(tick, 32);
      }
    };
    timer = setTimeout(tick, 600);
    return () => clearTimeout(timer);
  }, [phrases]);
  return state;
}

export function HeroTitle() {
  const { index, count } = useTypewriter(PHRASES);
  const [l1, l2] = splitPhrase(PHRASES[index]);
  const shown1 = l1.slice(0, count);
  // the space between the two lines counts as one typed letter
  const shown2 = count > l1.length + 1 ? l2.slice(0, count - l1.length - 1) : "";
  const onSecond = count > l1.length;
  const typed = (shown1 + (shown2 ? " " + shown2 : "")).trim();
  return (
    <h1 className="hero-title">
      <span className="ghost" aria-hidden="true">
        <span>Explore a story idea</span>
        <span>with Storyline</span>
      </span>
      <span className="type-layer">
        <span className="sr-only">{PHRASES[index]}</span>
        <span className="type-line" aria-hidden="true" style={{ top: 0 }}>
          {shown1}
          {!onSecond && <span className="caret" />}
        </span>
        <span className="type-line" aria-hidden="true" style={{ top: "1lh" }}>
          {onSecond ? <>{shown2}<span className="caret" /></> : " "}
        </span>
      </span>
    </h1>
  );
}

export function Logo() {
  return (
    <a className="logo" href="./" aria-label="Go to home">
      <svg viewBox="0 0 200 32" aria-hidden="true">
        <text x="0" y="24" fill="#fff" fontFamily="Source Sans 3, sans-serif">
          <tspan fontSize="26" fontWeight="600" letterSpacing="-0.3">storyline</tspan>
          <tspan fontSize="18" fontWeight="400" dx="5">by Inkhouse</tspan>
        </text>
      </svg>
    </a>
  );
}

export function Contests({ onJoin, bare = false, genres = GENRES }) {
  const [genre, setGenre] = useState("Recommended");
  const list = genre === "Recommended"
    ? CONTESTS
    : CONTESTS.filter((c) => c.tags.some((t) => t.toLowerCase() === genre.toLowerCase()));
  return (
    <div className={"contest" + (bare ? " bare" : "")}>
      {!bare && <div className="contest-head">
        <div className="badge-holder"><span className="badge">Win 2X Prizes</span></div>
        <span className="contest-title">
          <span>Join writing contests for a chance to win </span>
          <span>a share of the $200,000 prize pool</span>
        </span>
      </div>}
      <div className="chips-wrap">
        <div className="chips" role="toolbar" aria-label="Contest genres">
          {genres.map((g) => (
            <button key={g} type="button" aria-pressed={g === genre} className={"chip" + (g === genre ? " on" : "")} onClick={() => setGenre(g)}>
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="cgrid">
        {list.length === 0 && <p className="empty-note">No open contests in this genre right now.</p>}
        {list.map((c, i) => (
          <div className="citem" key={genre + i}>
            <div className="ccard" role="button" tabIndex={0} onClick={() => onJoin()} onKeyDown={(e) => e.key === "Enter" && onJoin()}>
              <div className="cimg">
                <img className="art" alt={c.prize} src={c.img || `/placeholders/contest-${CONTESTS.indexOf(c) + 1}.svg`} style={{ background: c.art, objectFit: "fill" }} />
                <div className={"days" + (c.days <= 7 ? " soon" : "")}>{c.days} days left</div>
              </div>
              <div className="cinfo">
                <div className="cleft">
                  <p className="prize">{c.prize}</p>
                  <div className="tags">{c.tags.map((t) => <span className="tag" key={t}>{t}</span>)}</div>
                </div>
                <button type="button" className="join-btn" onClick={(e) => { e.stopPropagation(); onJoin(); }}>Join</button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {!bare && <button type="button" className="view-all" onClick={() => onJoin()}>
        View all contests <ChevronRight size={20} /><span className="sr-only">Chevron Right icon</span>
      </button>}
    </div>
  );
}

