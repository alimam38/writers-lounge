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
const Person = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.5 3.1-5.5 7-5.5s7 2 7 5.5" /></svg>
);
const Chat = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /></svg>
);

/* Tier 1 strength: a short label and the why it holds, both shown. No action. */
function Hold({ item }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={"fb-row" + (open ? " open" : "")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="fb-ok"><CheckCircle /></span>
        <span className="fb-title">{item.label}</span>
        <span className="fb-chev"><ChevronDown /></span>
      </button>
      {open && <p className="fb-detail">{item.why}</p>}
    </li>
  );
}

/* Tier 2 correction. Span items show wrong -> right and a Fix; craft notes have no span,
   so they show the why only. Every item shows its why and its source. A co-writer's item also
   supports Keep and Discuss. The studio's own name slips (item.floor) support Fix only: a name
   that contradicts the story bible is settled by changing the draft, or by adding the draft's
   spelling to the bible, never by keeping it. Nothing is applied without a click.
   Under the hard gate a routed blocking item has not been cleared by a person, so it is not
   shown as resolved: it stays a holding card, with Fix and Keep still on it. */
function Correction({ item, hard, onFix, onKeep, onDiscuss }) {
  const fixable = Boolean(item.right && item.wrong);
  const holding = Boolean(hard && item.blocks && item.status === "routed");
  if (!holding && (item.status === "fixed" || item.status === "keep" || item.status === "routed")) {
    const label = item.status === "fixed" ? "Fixed" : item.status === "routed" ? "Routed to your co-writer" : "Kept as written";
    return (
      <li className={"fb-item fb-corr resolved " + item.status}>
        <span className="fb-res-mark"><CheckCircle /></span>
        <span className="fb-res-text">{label}{item.span && item.status !== "routed" ? `: “${item.wrong}”` : ""}</span>
      </li>
    );
  }
  return (
    <li className={"fb-item fb-corr" + (item.blocks ? " fb-human" : "")}>
      <p className="fb-why">{item.why}</p>
      {fixable && (
        <p className="fb-change"><span className="fb-wrong">{item.wrong}</span><span className="fb-arrow" aria-hidden="true">→</span><span className="fb-right">{item.right}</span></p>
      )}
      {holding && <p className="fb-routed"><Person /> Routed to your co-writer. Still needs your sign-off.</p>}
      {item.floor && <p className="fb-hint">Fix uses the bible&apos;s spelling everywhere in the draft. To accept “{item.wrong}” instead, add it as an alias in the Bible tab.</p>}
      <div className="fb-foot">
        <span className="fb-source">{item.blocks && <span className="fb-blocks">Holds publishing</span>}{item.floor && <span className="fb-origin">Studio name check</span>}{item.source}</span>
        <span className="fb-acts">
          {fixable && <button type="button" className="fb-mini fb-apply" onClick={() => onFix(item)}>Fix</button>}
          {!item.floor && <button type="button" className="fb-mini" onClick={() => onKeep(item)}>Keep</button>}
          {!item.floor && !holding && <button type="button" className="fb-mini fb-ghost" onClick={() => onDiscuss(item)}><Chat /> Discuss</button>}
        </span>
      </div>
    </li>
  );
}

/* Tier 3 open-for-a-human item. The review cannot verify it, so it offers no correction:
   it can be routed to the co-writer, and a person marks it reviewed. Under the hard gate it holds
   publishing until a person has marked it reviewed: routing it does not clear it, so a routed
   item is not shown as resolved there. It stays a holding card with Mark reviewed on it. */
function HumanItem({ item, hard, onRoute, onReviewed }) {
  const holding = Boolean(hard && item.status === "routed");
  if (!holding && (item.status === "routed" || item.status === "reviewed")) {
    return (
      <li className="fb-item fb-human resolved">
        <span className="fb-res-mark"><CheckCircle /></span>
        <span className="fb-res-text">{item.status === "routed" ? "Routed to your co-writer" : "Marked reviewed"}</span>
      </li>
    );
  }
  return (
    <li className="fb-item fb-human">
      <p className="fb-line">“{item.line}”</p>
      <p className="fb-why">{item.why}</p>
      {holding && <p className="fb-routed"><Person /> Routed to your co-writer. Still needs your sign-off.</p>}
      <div className="fb-foot">
        <span className="fb-source"><span className="fb-blocks">Holds publishing</span>{item.source}</span>
        <span className="fb-acts">
          {!holding && <button type="button" className="fb-mini fb-route" onClick={() => onRoute(item)}><Person /> Route to co-writer</button>}
          <button type="button" className={"fb-mini " + (holding ? "fb-apply" : "fb-ghost")} onClick={() => onReviewed(item)}>Mark reviewed</button>
        </span>
      </div>
    </li>
  );
}

/* Which engine produced what the rail shows: a real read by the co-writer, or the plain count.
   They are different things, so the rail says which, above the tiers. No provenance, no banner. */
const PROVENANCE = {
  cowriter: ["fb-prov-ai", "Review by your co-writer: a real AI read this draft. You approve every change."],
  counted: ["fb-prov-counted", "Counted review: no AI read this. Turn on the assistant link and ask your co-writer for real continuity and judgment."],
};

/* A co-writer review run on an earlier draft says so, under its banner. */
const STALE = "This review was run on an earlier draft. Ask your co-writer to review again.";
/* With the assistant link already up there is nothing to turn on, so the counted banner just says to ask. */
const COUNTED_LINKED = "Counted review: no AI read this. Ask your co-writer for a real continuity and judgment pass.";

/* The three-tier rail: What holds up / Corrections / Open for a human.
   provenance is { kind: "cowriter" | "counted", stale?: boolean, linked?: boolean }; stale applies to the
   co-writer's review only, linked (the assistant link is up) to the counted one. hardGate is the story setting
   that holds publishing until a person clears every blocking item: with it on, an item routed to the co-writer
   still needs a person, so it is shown (and counted) as open rather than resolved. */
export function FeedbackRail({ result, provenance, hardGate, onFix, onKeep, onDiscuss, onRoute, onReviewed, onReviewAgain }) {
  const { tier1, tier2, tier3 } = result;
  const hard = Boolean(hardGate);
  const openHuman = tier3.filter((t) => (hard ? t.status !== "reviewed" : t.status === "open")).length;
  const prov = provenance && PROVENANCE[provenance.kind];
  const provText = prov && (provenance.kind === "counted" && provenance.linked ? COUNTED_LINKED : prov[1]);
  return (
    <div className="fb-results">
      {prov && <p className={"fb-prov " + prov[0]}>{provText}</p>}
      {prov && provenance.kind === "cowriter" && provenance.stale && <p className="fb-prov fb-prov-stale">{STALE}</p>}
      <h3 className="fb-head">WHAT HOLDS UP ({tier1.length})</h3>
      {tier1.length ? <ul className="fb-list">{tier1.map((s) => <Hold key={s.id} item={s} />)}</ul> : <p className="later">Nothing counted as a strength yet. Keep writing and review again.</p>}

      <h3 className="fb-head">CORRECTIONS ({tier2.length})</h3>
      {tier2.length ? <ul className="fb-list">{tier2.map((s) => <Correction key={s.id} item={s} hard={hard} onFix={onFix} onKeep={onKeep} onDiscuss={onDiscuss} />)}</ul> : <p className="later">No corrections from what this review counts.</p>}

      <h3 className="fb-head">OPEN FOR A HUMAN ({tier3.length}{openHuman ? `, ${openHuman} open` : ""})</h3>
      {tier3.length ? <ul className="fb-list">{tier3.map((s) => <HumanItem key={s.id} item={s} hard={hard} onRoute={onRoute} onReviewed={onReviewed} />)}</ul> : <p className="later">No claim here needs a person. This review flags specific figures and citations it cannot verify.</p>}

      <div className="fb-again-wrap"><button type="button" className="fb-again" onClick={onReviewAgain}><Refresh /> Review again</button></div>
    </div>
  );
}
