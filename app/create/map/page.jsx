"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Logo } from "../../ui";
import { getUser } from "../../session";
import { loadBoard, loadEpisodeStatus, arcsFrom } from "../../story";
import SeriesMap from "../../seriesmap";
import { buildEpisodes } from "../../lib/seriesmap.mjs";
import { cleanPlanned } from "../../lib/shapes.mjs";
import { KEYS, write } from "../../store";

const PLAN_KEY = KEYS.episodes;

/* The series map: every episode, its words, and the plan for the ones still to come. */
export default function SeriesMapPage() {
  const [user, setUser] = useState(null);
  const [legacy, setLegacy] = useState({ text: "", title: "", status: "draft" });
  const [arcs, setArcs] = useState([]);
  const [planned, setPlanned] = useState([]);
  const [toast, setToast] = useState("");

  useEffect(() => {
    setUser(getUser());
    let text = "";
    let title = "";
    let planStored = [];
    try { text = localStorage.getItem(KEYS.episode) || ""; } catch {}
    try { title = localStorage.getItem(KEYS.episodeTitle) || ""; } catch {}
    try { planStored = JSON.parse(localStorage.getItem(PLAN_KEY) || "[]"); } catch {}
    setLegacy({ text, title, status: loadEpisodeStatus().status });
    const board = loadBoard();
    setArcs(board?.answers ? arcsFrom(board.answers) : []);
    setPlanned(cleanPlanned(planStored));
  }, []);

  const episodes = useMemo(() => buildEpisodes({ legacy, planned }), [legacy, planned]);

  const changePlanned = (next) => {
    const clean = cleanPlanned(next);
    setPlanned(clean);
    if (!write(PLAN_KEY, clean)) setToast("This browser refused to save the series map.");
  };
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
          <div className="smap-head">
            <Link className="smap-back" href="/create/dashboard/">Back to dashboard</Link>
            <h1>Series map</h1>
          </div>
          <SeriesMap episodes={episodes} arcs={arcs} onChangePlanned={changePlanned} />
        </div>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
