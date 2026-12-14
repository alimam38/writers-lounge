"use client";

import { useEffect, useMemo, useState } from "react";
import { shotsFrom, clipsFrom, scriptText, mmss, wc } from "./lib/plan.mjs";

export { shotsFrom, clipsFrom, mmss };
import { Close } from "./icons";
import { copyText } from "./clipboard";
import { CopyDialog } from "./copy-dialog";

function download(name, body, type) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "episode";
const TINTS = ["#3a2a1c", "#1c2a3a", "#2a1c3a", "#1c3a2c", "#3a1c24", "#2c2c2c"];

export function VerticalCut({ text, title, answers, onClose, onNotice, onCopy }) {
  const [copyFallback, setCopyFallback] = useState(null);
  const shots = useMemo(() => shotsFrom(text, answers), [text, answers]);
  const clips = useMemo(() => clipsFrom(shots), [shots]);
  const [sel, setSel] = useState(0); // index into shots
  const total = clips.reduce((a, c) => a + c.seconds, 0);
  const shot = shots[sel];
  const clipOf = shot ? clips.find((c) => c.shots.includes(shot)) : null;

  useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setSel((i) => Math.min(shots.length - 1, i + 1));
      if (e.key === "ArrowLeft") setSel((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose, shots.length]);

  const copyList = async () => {
    const script = scriptText(title, clips);
    // The editor supplies the same copy path as its episode text; standalone use keeps the local fallback.
    if (onCopy) { onCopy(script); return; }
    const result = await copyText(script);
    if (result.status === "copied") onNotice("Shot list copied.");
    else setCopyFallback(result.text);
  };
  const json = () => JSON.stringify({
    format: "storyline.vertical-cut/v1",
    note: "Plan only: timings are estimated from word counts at speaking pace; no video was generated.",
    series: { lead: answers?.characters || "", world: answers?.world || "", tone: answers?.tone || "", idea: answers?.idea || "" },
    episode: { title, words: wc(text) },
    aspect: "9:16",
    clips: clips.map((c) => ({ clip: c.n, seconds: c.seconds, ending: c.ending.note, shots: c.shots.map(({ n, kind, framing, speaker, seconds, text: t }) => ({ shot: n, kind, framing, speaker, seconds, text: t })) })),
  }, null, 2);

  return (
    <div className="vcut" role="dialog" aria-modal="true" aria-labelledby="vcut-title">
      <header className="vcut-top">
        <div>
          <h2 id="vcut-title">Vertical cut</h2>
          <p>{shots.length ? `${title} · ${clips.length} clip${clips.length === 1 ? "" : "s"} · about ${mmss(total)} · 9:16` : title}</p>
        </div>
        <button type="button" className="voice-x static" aria-label="Back to editor" onClick={onClose}><Close /></button>
      </header>

      {!shots.length ? (
        <p className="vcut-empty">Write the episode first. Each paragraph becomes a shot, and the shots are grouped into clips of about a minute.</p>
      ) : (
        <div className="vcut-body">
          <section className="vcut-stage" aria-label="Shot preview">
            <div className="vcut-phone" style={{ "--tint": TINTS[(clipOf?.n - 1) % TINTS.length] }}>
              <div className="vcut-bars" aria-hidden="true">
                {clipOf?.shots.map((s) => <span key={s.n} className={s.n < shot.n ? "done" : s.n === shot.n ? "now" : ""} />)}
              </div>
              <span className="vcut-tag">Clip {clipOf?.n} · Shot {shot.n}</span>
              <span className="vcut-frame">{shot.framing}{shot.speaker ? ` · ${shot.speaker}` : ""}</span>
              <p className={"vcut-caption" + (shot.kind === "Dialogue" ? " said" : "")}>{shot.kind === "Dialogue" ? `“${shot.line}”` : shot.line}</p>
              <span className="vcut-time">{shot.seconds}s</span>
            </div>
            <div className="vcut-nav">
              <button type="button" className="voice-secondary" disabled={sel === 0} onClick={() => setSel((i) => i - 1)}>Previous</button>
              <span>{sel + 1} / {shots.length}</span>
              <button type="button" className="voice-secondary" disabled={sel === shots.length - 1} onClick={() => setSel((i) => i + 1)}>Next</button>
            </div>
          </section>

          <section className="vcut-list" aria-label="Clips">
            {clips.map((c) => (
              <article key={c.n} className={"vcut-clip" + (clipOf === c ? " on" : "")}>
                <h3><span>CLIP {c.n}</span><span>{mmss(c.seconds)}</span></h3>
                <p className="vcut-hook"><b>Opens on:</b> {c.hook.line}</p>
                <p className={"vcut-end" + (c.ending.ok ? " ok" : "")}>{c.ending.note}</p>
                <ol>
                  {c.shots.map((s) => (
                    <li key={s.n}>
                      <button type="button" className={s === shot ? "on" : ""} aria-current={s === shot} onClick={() => setSel(s.n - 1)}>
                        <span className="vcut-n">{s.n}</span>
                        <span className="vcut-kind">{s.framing}</span>
                        <span className="vcut-line">{s.line}</span>
                        <span className="vcut-s">{s.seconds}s</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </article>
            ))}
          </section>
        </div>
      )}

      <footer className="vcut-foot">
        <p>Each paragraph is one shot; screen time is estimated at speaking pace. Video isn't generated in this preview: the shot list is a brief you can take to any video tool.</p>
        <div>
          <button type="button" className="voice-secondary" disabled={!shots.length} onClick={copyList}>Copy shot list</button>
          <button type="button" className="voice-secondary" disabled={!shots.length} onClick={() => { download(`${slug(title)}-vertical-cut.txt`, scriptText(title, clips), "text/plain"); onNotice("Script downloaded."); }}>Download script</button>
          <button type="button" className="voice-primary" disabled={!shots.length} onClick={() => { download(`${slug(title)}-vertical-cut.json`, json(), "application/json"); onNotice("Saved as JSON for AI tools and connectors."); }}>Export for AI tools</button>
        </div>
      </footer>
      {copyFallback !== null && <CopyDialog title="Copy your shot list" text={copyFallback} onClose={() => setCopyFallback(null)} />}
    </div>
  );
}
