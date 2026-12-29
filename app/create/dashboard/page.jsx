"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Logo, Contests } from "../../ui";
import { SIGNED_IN_GENRES } from "../../data";
import { Feather, Headphones, MoneyBag, Question, ChevronRight, ChevronDown } from "../../icons";
import { getUser } from "../../session";
import { loadBoard, titleFrom } from "../../story";
import { JourneyLadder } from "../../journey";
import { SherpaExportDialog } from "../../sherpa-export";
import { BackupDialog } from "../../backup";
import { KEYS, persist, read, readRaw, viewSeriesDoc } from "../../store";
import { summarize } from "../../lib/series-doc.mjs";
import { briefCard, localDate } from "../../lib/brief-card.mjs";

const Chart = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 20h16M7 16v-4M12 16V8M17 16v-7" /></svg>
);
const Bell = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 004 0" /></svg>
);
const Plus = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
);

/* The signed-in home: the writer's series first, then the live contests. */
export default function Dashboard() {
  const [user, setUser] = useState(null);
  const [series, setSeries] = useState(null);
  const [keptEpisodes, setKeptEpisodes] = useState(false); // episodes with writing are stored although there is no storyboard
  const [toast, setToast] = useState("");
  const [sherpaOpen, setSherpaOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [contest, setContest] = useState(() => briefCard({ brief: null }));

  // Read again after a restore, so the card shows the restored series. Read only (viewSeriesDoc): with no document
  // stored yet, the older keys are migrated in memory and nothing is written; the editor stores the document when it
  // first opens. The totals count every episode.
  const loadSeries = () => {
    const ens = viewSeriesDoc();
    if (ens.damaged) setToast("Your episodes could not be read. Restore a backup to bring them back.");
    const board = loadBoard();
    const s = summarize(ens.doc);
    setKeptEpisodes(s.written > 0);
    if (board?.answers?.idea) {
      setSeries({
        title: titleFrom(board.answers.idea), words: s.totalWords, episodes: s.count, finished: s.finished, published: s.published,
        publishedWords: s.publishedWords, firstPublished: s.episodes[0]?.status === "published",
      });
    } else setSeries(null);
    // The Contest brief card (lib/brief-card.mjs) from its own key; a stored brief that won't parse reads as invalid.
    // today is the local calendar day, so a writer late in the evening does not see tomorrow's pace.
    const raw = readRaw(KEYS.contest);
    setContest(briefCard({ brief: raw == null ? null : read(KEYS.contest, "unreadable"), series: ens.doc, today: localDate(new Date()) }));
  };
  useEffect(() => {
    setUser(getUser());
    loadSeries();
    persist(); // ask the browser, once, not to clear the studio's storage under storage pressure
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const tabs = [
    { id: "home", label: "Home", Icon: Feather },
    { id: "series", label: "Series", Icon: Headphones },
    { id: "analytics", label: "Analytics", Icon: Chart },
    { id: "earnings", label: "Earnings", Icon: MoneyBag },
  ];
  const initial = (user?.name || "W").charAt(0).toUpperCase();
  const backupCard = (
    <div className="dash-card dash-backup">
      <div className="dash-info">
        <p className="dash-title">Backup</p>
        <p className="dash-meta">Your writing lives in this browser. Download a backup file, or restore from one.</p>
      </div>
      <button type="button" className="dash-go" onClick={() => setBackupOpen(true)}>Backup</button>
    </div>
  );

  const contestCard = (
    <div className={"dash-card dash-contest " + contest.state}>
      <div className="dash-info">
        <p className="dash-title">{contest.title}</p>
        <ul className="contest-lines">{contest.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        {contest.pace && <p className={"contest-pace " + contest.pace.status}>{contest.pace.message}</p>}
      </div>
      <Link className="dash-go" href="/create/contest/">{contest.state === "none" ? "Set up brief" : "Edit brief"}</Link>
    </div>
  );

  return (
    <main className="app-shell dash">
      <header className="top">
        <div className="top-blur" aria-hidden="true" />
        <div className="top-fade" aria-hidden="true" />
        <div className="top-inner">
        <section className="top-left"><Logo /></section>
        <nav className="top-nav" aria-label="Main">
          <div className="top-nav-inner surface">
            {tabs.map(({ id, label, Icon }) => (
              <button key={id} type="button" className={"top-tab" + (id === "home" ? " active" : "")} aria-current={id === "home" ? "page" : undefined}
                onClick={() => id !== "home" && setToast(`${label} opens once your first episode is published.`)}>
                <Icon /> {label}
              </button>
            ))}
          </div>
        </nav>
        <div className="top-right dash-right">
          <button type="button" className="help-btn" aria-label="Help" onClick={() => setToast("Help centre is coming soon.")}><span className="surface"><Question /></span></button>
          <button type="button" className="help-btn" aria-label="Notifications" onClick={() => setToast("No new notifications.")}><span className="surface"><Bell /></span></button>
          <span className="dash-avatar" aria-label={user?.name ? `Signed in as ${user.name}` : "Your profile"}>{initial}</span>
        </div>
      </div></header>

      <div className="scroller">
        <div className="dash-col">
          {/* The studio keeps one series per browser: a new idea replaces the storyboard only (the chat keeps the old one
              as the previous storyboard), and the episodes, the bible, the ledger and the brief stay (owner decision E3,
              docs/plans/2026-12-29-editor-safety/plan.md). So the action says that, and shows only once there is a
              storyboard to replace; before that the empty card's "Start your first series" is the way in. */}
          <div className="dash-head">
            <h1>Your series</h1>
            {series && <a className="dash-pill" href="/create/" aria-describedby="replace-note"><Plus /> Replace storyboard</a>}
          </div>
          {series && <p id="replace-note" className="dash-note">Starts a new storyboard. Your episodes, story bible, STATE ledger and contest brief stay.</p>}

          {series ? (
            <div className="dash-series">
              <div className="dash-card">
                <img className="dash-thumb" alt="" src="/placeholders/cover.svg" />
                <div className="dash-info">
                  <p className="dash-title">{series.title} <ChevronDown /></p>
                  <p className="dash-meta">{series.words.toLocaleString()} words <span aria-hidden="true">•</span> {series.episodes} episode{series.episodes === 1 ? "" : "s"} <span className={"dash-status " + (series.published ? "published" : "draft")}>{series.published ? `${series.published} published` : "Draft"}</span></p>
                </div>
                <a className="dash-go" href="/create/episode/">Continue writing</a>
              </div>
              <JourneyLadder seriesExists={Boolean(series)} ep1Published={series.firstPublished} publishedWords={series.publishedWords} episodes={series.episodes} finished={series.finished} />
              <div className="dash-card dash-map">
                <div className="dash-info">
                  <p className="dash-title">Series map</p>
                  <p className="dash-meta">Every episode, its words and the arcs, in one view.</p>
                </div>
                <Link className="dash-go" href="/create/map/">Series map</Link>
              </div>
              {contestCard}
              <div className="dash-card dash-sherpa">
                <div className="dash-info">
                  <p className="dash-title">Export for Sherpa</p>
                  <p className="dash-meta">A story pack to upload to Sherpa, with your details and your finished episodes.</p>
                </div>
                <button type="button" className="dash-go" onClick={() => setSherpaOpen(true)}>Export for Sherpa</button>
              </div>
              {backupCard}
            </div>
          ) : (
            <>
              <div className="dash-empty">
                <p>{keptEpisodes ? "No storyboard yet. Your episodes are kept." : "You haven't started a series yet."}</p>
                <a className="dash-go" href="/create/">Start your first series</a>
              </div>
              <div className="dash-series dash-backup-only">{contestCard}{backupCard}</div>
            </>
          )}

          <div className="dash-head contests-head">
            <h2>Live contests</h2>
            <button type="button" className="dash-pill" onClick={() => setToast("All contests open once your first episode is published.")}>View all <ChevronRight size={14} /></button>
          </div>
          <Contests bare genres={SIGNED_IN_GENRES} onJoin={() => setToast("Contest entry opens once your first episode is published.")} />
        </div>
      </div>
      {sherpaOpen && <SherpaExportDialog onClose={() => setSherpaOpen(false)} onNotice={setToast} />}
      {backupOpen && <BackupDialog title={series?.title} onClose={() => setBackupOpen(false)} onNotice={setToast} onRestored={loadSeries} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
