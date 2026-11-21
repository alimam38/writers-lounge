"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Logo } from "../../ui";
import { getUser } from "../../session";
import { loadBoard, loadEpisodeStatus, arcsFrom } from "../../story";
import SeriesMap from "../../seriesmap";
import { buildEpisodes } from "../../lib/seriesmap.mjs";

const PLAN_KEY = "storyline-episodes";
const PLANNED_STATUSES = ["planned", "drafting", "complete"];

// A stored plan entry the page can trust: strings stay strings, the arc is one of the four, the status is one the
// list can set (published is never stored here; it comes from Episode 1's own status).
function cleanPlanned(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p) => p && typeof p === "object" && p.id != null)
    .map((p, i) => ({
      id: String(p.id),
      n: Number(p.n) || i + 2,
      title: typeof p.title === "string" ? p.title : "",
      beat: typeof p.beat === "string" ? p.beat : "",
      arc: Number.isInteger(p.arc) && p.arc >= 0 && p.arc <= 3 ? p.arc : 0,
      status: PLANNED_STATUSES.includes(p.status) ? p.status : "planned",
    }));
}

/* The series map: every episode, its words, and the plan for the ones still to come. */
export default function SeriesMapPage() {
  const [user, setUser] = useState(null);
  const [legacy, setLegacy] = useState({ text: "", title: "", status: "draft" });
  const [arcs, setArcs] = useState([]);
  const [planned, setPlanned] = useState([]);

  useEffect(() => {
    setUser(getUser());
    let text = "";
    let title = "";
    let planStored = [];
    try { text = localStorage.getItem("storyline-episode-1") || ""; } catch {}
    try { title = localStorage.getItem("storyline-episode-1-title") || ""; } catch {}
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
    try { localStorage.setItem(PLAN_KEY, JSON.stringify(clean)); } catch {}
  };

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
    </main>
  );
}
