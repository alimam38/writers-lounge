"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Logo } from "../../ui";
import { getUser } from "../../session";
import { loadBoard, arcsFrom } from "../../story";
import SeriesMap from "../../seriesmap";
import { episodesFromDoc, refusalMessage } from "../../lib/seriesmap.mjs";
import { patchEpisode, setStatus, addEpisode, removeEpisode, reorder } from "../../lib/series-doc.mjs";
import { KEYS, read, readRaw, viewSeriesDoc, updateSeriesDoc, readSeriesDoc, subscribe } from "../../store";
import { briefCard, localDate } from "../../lib/brief-card.mjs";

/* The series map: every episode, its words, and the plan for the ones still to come. The episodes are the one
   document (storyline-series, lib/series-doc.mjs). Opening the map writes nothing (viewSeriesDoc: with no document
   stored yet, the older keys are migrated in memory); every change re-reads the stored document and saves it through
   app/store.js, and the first change stores the document the map showed. */
export default function SeriesMapPage() {
  const [user, setUser] = useState(null);
  const [doc, setDoc] = useState(null);
  const [arcs, setArcs] = useState([]);
  const [toast, setToast] = useState("");
  const [contest, setContest] = useState(() => briefCard({ brief: null }));
  const docRef = useRef(null);
  docRef.current = doc;

  useEffect(() => {
    setUser(getUser());
    const ens = viewSeriesDoc();
    setDoc(ens.doc);
    if (ens.damaged) setToast("Your episodes could not be read, so changes here are not saved. Restore a backup from the dashboard.");
    const board = loadBoard();
    setArcs(board?.answers ? arcsFrom(board.answers) : []);
    // The same brief card as the dashboard, from the same saved brief and episodes document. today is the local
    // calendar day, so the pace and the words left agree on both pages (lib/brief-card.mjs).
    const raw = readRaw(KEYS.contest);
    setContest(briefCard({ brief: raw == null ? null : read(KEYS.contest, "unreadable"), series: ens.doc, today: localDate(new Date()) }));
    // Another tab (the editor, say) saved the episodes: show them as stored.
    return subscribe(({ key }) => {
      if (key !== KEYS.series) return;
      const r = readSeriesDoc();
      if (r.ok && r.doc) setDoc(r.doc);
    });
  }, []);

  const episodes = useMemo(() => episodesFromDoc(doc), [doc]);

  // One change to the stored document; the page shows what was saved. A refusal says why (refusalMessage): the
  // document is read again, and when another tab changed it (an episode that gained text there can't be removed here
  // without asking), the map shows it as stored now and says it was refreshed.
  const change = (fn) => {
    const shown = docRef.current;
    const r = updateSeriesDoc(fn, { fallback: shown });
    if (r.ok) { setDoc(r.doc); return; }
    const now = readSeriesDoc();
    const stored = now.ok ? now.doc : null;
    if (stored) setDoc(stored);
    setToast(refusalMessage(r.error, shown, stored));
  };
  const onUpdate = (id, patch) => change((d) => {
    const { status, ...rest } = patch;
    const a = Object.keys(rest).length ? patchEpisode(d, id, rest) : { ok: true, doc: d };
    return a.ok && status ? setStatus(a.doc, id, status) : a;
  });
  // A new episode from the map goes at the end; the episode the editor opens by default stays as it was.
  const onAdd = () => change((d) => {
    const a = addEpisode(d, { title: "" });
    return a.ok ? { ...a, doc: { ...a.doc, currentEpisodeId: d.currentEpisodeId } } : a;
  });
  // force: the writer confirmed removing an episode that has text.
  const onRemove = (id, force) => change((d) => removeEpisode(d, id, { force }));
  const onReorder = (ids) => change((d) => reorder(d, ids));

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const initial = (user?.name || "W").charAt(0).toUpperCase();

  return (
    <main className="app-shell dash smap-page">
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
        <div className="smap-col">
          <div className="dash-card smap-contest">
            <div className="dash-info">
              <p className="dash-title">{contest.title}</p>
              <ul className="contest-lines">{contest.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
              {contest.pace && <p className={"contest-pace " + contest.pace.status}>{contest.pace.message}</p>}
            </div>
            <Link className="dash-go" href="/create/contest/">{contest.state === "none" ? "Set up brief" : "Edit brief"}</Link>
          </div>
          <div className="smap-head">
            <Link className="smap-back" href="/create/dashboard/">Back to dashboard</Link>
            <h1>Series map</h1>
          </div>
          <SeriesMap episodes={episodes} arcs={arcs} onUpdate={onUpdate} onAdd={onAdd} onRemove={onRemove} onReorder={onReorder} />
        </div>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
