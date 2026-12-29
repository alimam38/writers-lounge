"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Logo } from "../../ui";
import { getUser } from "../../session";
import { KEYS, read, readRaw, write } from "../../store";
import { createBrief, validateBrief, CONTENT_RATINGS, RUBRIC_LAYOUTS } from "../../lib/contest.mjs";
import { formFromBrief, briefInputFromForm, briefWarnings, localDate } from "../../lib/brief-card.mjs";

const RATING_LABELS = { explicit_forbidden: "Explicit content not allowed", adult_permitted: "Adult content permitted", unstated: "Not stated" };
const LAYOUT_LABELS = { hour1_hour5: "Hour 1 and Hour 5", chapter1_chapter5_hour5: "Chapter 1, Chapter 5 and Hour 5", none: "No checklist" };
const DATES = [["opens", "Opens"], ["joinBy", "Join by"], ["wordsBy", "Words due by"], ["results", "Results"]];
const LISTS = [
  ["requiredElements", "Required elements"], ["forbiddenElements", "Not allowed"], ["disqualifiers", "Disqualifiers"],
  ["judging", "Judging notes"], ["premises", "Premises"], ["prizes", "Prizes (for your decision only; never sent to the co-writer)"],
];

/* The Contest Brief, filled in by hand from the contest page (nothing is scraped). Save runs createBrief and
   validateBrief (lib/contest.mjs) and stores the brief only when it has no problems, in its own key
   (storyline-contest) through app/store.js. The dashboard's Contest brief card reads it. A valid brief is saved even
   when briefWarnings (lib/brief-card.mjs) has advice for it (dates passed, rules read long ago, an empty rubric, a hard
   pace): the advice shows under "Saved with warnings" and never blocks the save. Clear and the next save remove it. */
export default function ContestPage() {
  const [user, setUser] = useState(null);
  const [form, setForm] = useState(() => formFromBrief(null));
  const [saved, setSaved] = useState(null);
  const [problems, setProblems] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [note, setNote] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setUser(getUser());
    const raw = readRaw(KEYS.contest);
    const brief = raw == null ? null : read(KEYS.contest, null);
    if (raw != null && (brief === null || typeof brief !== "object" || Array.isArray(brief))) {
      setNote("The saved brief could not be read. Saving replaces it.");
      return;
    }
    if (brief) {
      setSaved(brief);
      setForm(formFromBrief(brief));
      const v = validateBrief(brief);
      if (!v.ok) setProblems(v.problems);
    }
  }, []);

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setNote(""); };

  const onSave = (e) => {
    e.preventDefault();
    setConfirmClear(false);
    const brief = createBrief(briefInputFromForm(form, saved));
    const v = validateBrief(brief);
    setProblems(v.problems);
    setWarnings([]);
    if (!v.ok) { setNote("Not saved: fix the problems below first."); return; }
    if (!write(KEYS.contest, brief)) { setNote("Not saved: this browser refused to store the brief."); return; }
    // The clock is read here, at Save, as the local calendar day; the advice itself is the pure briefWarnings.
    const advice = briefWarnings(brief, localDate(new Date()));
    setSaved(brief);
    setForm(formFromBrief(brief));
    setWarnings(advice);
    setNote(advice.length ? "Saved with warnings. The dashboard card now shows this brief." : "Saved. The dashboard card now shows this brief.");
  };

  // Clear is two steps on two different buttons: the first click disables Clear (so a double-click lands on a dead
  // button) and shows "Yes, clear it" and "Keep it"; only "Yes, clear it" removes the key.
  const onClear = () => { setConfirmClear(true); setNote(""); };
  const onYesClear = () => {
    setConfirmClear(false);
    if (!write(KEYS.contest, null)) { setNote("Not cleared: this browser refused to remove the brief."); return; }
    setSaved(null);
    setForm(formFromBrief(null));
    setProblems([]);
    setWarnings([]);
    setNote("Brief cleared.");
  };

  const initial = (user?.name || "W").charAt(0).toUpperCase();
  const field = (k, label, props = {}) => (
    <div className="cb-field" key={k}>
      <label htmlFor={`cb-${k}`}>{label}</label>
      <input id={`cb-${k}`} className="cb-input" value={form[k]} onChange={set(k)} {...props} />
    </div>
  );

  return (
    <main className="app-shell dash cb-page">
      <header className="top">
        <div className="top-blur" aria-hidden="true" />
        <div className="top-fade" aria-hidden="true" />
        <div className="top-inner">
        <section className="top-left"><Logo /></section>
        <div className="top-right dash-right">
          <span className="dash-avatar" aria-label={user?.name ? `Signed in as ${user.name}` : "Your profile"}>{initial}</span>
        </div>
      </div></header>

      <div className="scroller">
        <div className="cb-col">
          <div className="cb-head">
            <Link className="cb-back" href="/create/dashboard/">Back to dashboard</Link>
            <h1>Contest brief</h1>
          </div>
          <p className="cb-intro">Copy the contest&apos;s rules from its page. The dashboard uses this brief to show your pace to the word target.</p>

          <form className="cb-form" onSubmit={onSave} noValidate>
            <fieldset className="cb-set">
              <legend>The contest</legend>
              {field("name", "Contest name")}
              {field("genre", "Genre")}
              {field("sourceUrl", "Contest page address", { type: "url", placeholder: "https://" })}
              {field("readOn", "Date you read the page", { type: "date" })}
            </fieldset>

            <fieldset className="cb-set">
              <legend>Dates</legend>
              <div className="cb-row">{DATES.map(([k, label]) => field(k, label, { type: "date" }))}</div>
            </fieldset>

            <fieldset className="cb-set">
              <legend>Words</legend>
              <div className="cb-row">
                {field("wordTarget", "Word target", { inputMode: "numeric", placeholder: "100,000" })}
                {field("min", "Episode words, advised minimum", { inputMode: "numeric" })}
                {field("max", "Episode words, advised maximum", { inputMode: "numeric" })}
              </div>
            </fieldset>

            <fieldset className="cb-set">
              <legend>Rules</legend>
              <div className="cb-field">
                <label htmlFor="cb-contentRating">Content rating</label>
                <select id="cb-contentRating" className="cb-input" value={form.contentRating} onChange={set("contentRating")}>
                  {!CONTENT_RATINGS.includes(form.contentRating) && <option value={form.contentRating}>{form.contentRating}</option>}
                  {CONTENT_RATINGS.map((r) => <option key={r} value={r}>{RATING_LABELS[r] || r}</option>)}
                </select>
              </div>
              <p className="cb-hint">One item per line in each box.</p>
              {LISTS.map(([k, label]) => (
                <div className="cb-field" key={k}>
                  <label htmlFor={`cb-${k}`}>{label}</label>
                  <textarea id={`cb-${k}`} className="cb-input cb-area" rows={3} value={form[k]} onChange={set(k)} />
                </div>
              ))}
            </fieldset>

            <fieldset className="cb-set">
              <legend>Rubric</legend>
              <div className="cb-field">
                <label htmlFor="cb-layout">Rubric layout</label>
                <select id="cb-layout" className="cb-input" value={form.layout} onChange={set("layout")}>
                  {Object.keys(RUBRIC_LAYOUTS).map((l) => <option key={l} value={l}>{LAYOUT_LABELS[l] || l}</option>)}
                </select>
              </div>
              <div className="cb-field">
                <label htmlFor="cb-rubric">Rubric items, one per line as checkpoint: text (for example, Hour 1: a hook in the first scene)</label>
                <textarea id="cb-rubric" className="cb-input cb-area" rows={4} value={form.rubric} onChange={set("rubric")} />
              </div>
            </fieldset>

            {problems.length > 0 && (
              <div className="cb-problems" role="alert">
                <p>The brief has {problems.length === 1 ? "a problem" : `${problems.length} problems`}:</p>
                <ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
              </div>
            )}

            <div className="cb-actions">
              <button type="submit" className="dash-go">Save brief</button>
              <button type="button" className="cb-clear" onClick={onClear} disabled={confirmClear}>Clear brief</button>
              {confirmClear && <button type="button" className="cb-clear armed" onClick={onYesClear}>Yes, clear it</button>}
              {confirmClear && <button type="button" className="cb-clear" onClick={() => setConfirmClear(false)}>Keep it</button>}
            </div>
            <p className="cb-note" role="status">{note}</p>
            {warnings.length > 0 && (
              <div className="cb-warnings">
                <p>{warnings.length === 1 ? "One point" : `${warnings.length} points`} to check (advice only; the brief is saved):</p>
                <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              </div>
            )}
          </form>
        </div>
      </div>
    </main>
  );
}
