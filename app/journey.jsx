"use client";
// The progression spine shown on the dashboard. Every rung's state comes from real
// data: series existence, episode 1 status, and published words across every episode. The
// Contract and Earnings rungs are honest placeholders, locked and with no figures,
// until a real signal exists.

export const MILESTONES = [10000, 30000, 50000, 70000, 90000, 110000];
const fmtK = (n) => (n % 1000 === 0 ? n / 1000 + "K" : n.toLocaleString());

const Check = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7" /></svg>
);
const Lock = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>
);

// episodes and finished (complete or published), when given, are the totals across the series, shown above the ladder.
export function JourneyLadder({ seriesExists, ep1Published, publishedWords, episodes, finished }) {
  const steps = [
    { key: "series", label: "Series created", done: seriesExists },
    { key: "ep1", label: "Episode 1 published", done: ep1Published },
    ...MILESTONES.map((m) => ({ key: "w" + m, label: fmtK(m) + " words", threshold: m, done: publishedWords >= m })),
  ];
  const currentIndex = steps.findIndex((s) => !s.done);
  const state = (i) => (steps[i].done ? "cleared" : i === currentIndex ? "current" : "locked");
  const placeholders = [
    { key: "contract", label: "Contract", note: "Unlocks with a real contract offer" },
    { key: "earnings", label: "Earnings", note: "Unlocks when you start earning" },
  ];
  return (
    <section className="journey" aria-label="Your journey">
      <h2 className="journey-title">Your journey</h2>
      {episodes != null && (
        <p className="journey-sum">{episodes} episode{episodes === 1 ? "" : "s"}, {finished || 0} finished, {publishedWords.toLocaleString()} published words</p>
      )}
      <ol className="ladder" role="list">
        {steps.map((s, i) => {
          const st = state(i);
          return (
            <li key={s.key} className={"rung " + st}>
              <span className="rung-mark" aria-hidden="true">{st === "cleared" ? <Check /> : st === "current" ? <span className="rung-dot" /> : <Lock />}</span>
              <span className="rung-body">
                <span className="rung-label">{s.label}</span>
                {s.threshold != null && st === "current" && (
                  <span className="rung-prog">{publishedWords.toLocaleString()} of {s.threshold.toLocaleString()} published words</span>
                )}
              </span>
              <span className="rung-state">{st === "cleared" ? "Done" : st === "current" ? "You are here" : ""}</span>
            </li>
          );
        })}
        {placeholders.map((p) => (
          <li key={p.key} className="rung locked placeholder">
            <span className="rung-mark" aria-hidden="true"><Lock /></span>
            <span className="rung-body">
              <span className="rung-label">{p.label}</span>
              <span className="rung-prog muted">{p.note}</span>
            </span>
            <span className="rung-state">Locked</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
