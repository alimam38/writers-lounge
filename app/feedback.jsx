"use client";

import { useState } from "react";
import { reviewFor, rangeOf, MISSPELLINGS } from "./lib/review.mjs";

export { reviewFor, rangeOf, MISSPELLINGS };
import { ChevronDown } from "./icons";

const CheckCircle = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.6 2.5L16 9.5" /></svg>
);
const Refresh = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>
);

function Row({ item, icon }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={"fb-row" + (open ? " open" : "")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {icon && <span className="fb-ok"><CheckCircle /></span>}
        <span className="fb-title">{item.title}</span>
        <span className="fb-chev"><ChevronDown /></span>
      </button>
      {open && <p className="fb-detail">{item.detail}</p>}
    </li>
  );
}

/* The review's results, grouped like the original: strengths, suggested improvements, spelling. */
export function ReviewResults({ result, onFix, onKeepAll, onReviewAgain }) {
  const { strengths, improvements, spelling } = result;
  return (
    <div className="fb-results">
      <h3 className="fb-head">STRENGTHS ({strengths.length})</h3>
      {strengths.length ? <ul className="fb-list">{strengths.map((s) => <Row key={s.title} item={s} icon />)}</ul> : <p className="later">No strengths counted yet. Keep writing and review again.</p>}
      <h3 className="fb-head">SUGGESTED IMPROVEMENTS ({improvements.length})</h3>
      {improvements.length ? <ul className="fb-list">{improvements.map((s) => <Row key={s.title} item={s} />)}</ul> : <p className="later">Nothing to suggest from what this review counts.</p>}
      <h3 className="fb-head">SPELLING ({spelling.length})</h3>
      {spelling.length ? (
        <div className="fb-spell">
          {spelling.map((s) => (
            <div key={s.word} className="fb-spell-row">
              <span className="fb-word">{s.word}</span>
              <span className="fb-fix">→ {s.fix}</span>
              <button type="button" className="fb-mini" onClick={() => onFix(s)}>Fix</button>
            </div>
          ))}
          <div className="fb-spell-foot"><button type="button" className="fb-keep" onClick={onKeepAll}>Keep all as is</button></div>
        </div>
      ) : <p className="later">No common misspellings found.</p>}
      <div className="fb-again-wrap"><button type="button" className="fb-again" onClick={onReviewAgain}><Refresh /> Review again</button></div>
    </div>
  );
}
