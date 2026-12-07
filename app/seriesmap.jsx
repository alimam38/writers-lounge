"use client";
// The series at a glance: published words against the milestone ladder, every episode as a card sized by its words,
// the season arcs under them, and every episode as a row: open it, see its words and status, and plan the ones to come
// (title, beat, arc). Everything is drawn as inline SVG in JSX. The rules (status, totals, scale, layout, moves) live
// in lib/seriesmap.mjs; the page owns the episodes document and makes each change. Nothing here edits an episode's
// text, and the first episode stays first and read only here while the co-writer link syncs episode 1 only.
import { useRef } from "react";
import { MILESTONES } from "./journey";
import { cumulativePublished, scaleMax, milestoneFractions, milestoneLabel, draftQueue, sequenceWarnings, layoutCards, moveIds } from "./lib/seriesmap.mjs";

const W = 960;
const PAD = 24;
const TRACK_W = W - PAD * 2;
const CARD_H = 64;
const BAND_H = 20;
const BAND_GAP = 6;
const STATUS_LABEL = { published: "Published", complete: "Complete", drafting: "Drafting", planned: "Planned" };
const PLANNED_STATUSES = ["planned", "drafting", "complete"];

const arcTitle = (a, i) => (typeof a === "string" ? a : a?.title) || `Arc ${i + 1}`;
// Visible characters that fit a label of pixel width w (about 7px a character at the label size, 10px padding each side).
const budget = (w) => Math.max(4, Math.floor((w - 20) / 7));
const clip = (s, n) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s);
const openHref = (n) => `/create/episode/?n=${n}`;

// episodes: rows from episodesFromDoc (lib/seriesmap.mjs). onUpdate(id, patch) for title, beat, arc or status;
// onAdd(); onRemove(id, force); onReorder(ids). The page saves each change and passes the new rows back.
export default function SeriesMap({ episodes = [], arcs = [], onUpdate, onAdd, onRemove, onReorder }) {
  const rows = useRef({});
  const arcNames = [0, 1, 2, 3].map((i) => arcTitle(arcs[i], i));
  const ids = episodes.map((e) => e.id);

  const { total } = cumulativePublished(episodes);
  const max = scaleMax(total, MILESTONES);
  const ticks = milestoneFractions(MILESTONES, max).filter((m) => m.value <= max);
  const fill = Math.min(1, total / max) * TRACK_W;
  const pastEnd = total >= MILESTONES[MILESTONES.length - 1];
  const queue = draftQueue(episodes);
  const warnings = sequenceWarnings(episodes);

  const cards = layoutCards(episodes, { width: W });
  const bands = [0, 1, 2, 3]
    .map((i) => ({ i, list: cards.filter((c) => c.arc === i) }))
    .filter((b) => b.list.length)
    .map((b, row) => {
      const x1 = Math.min(...b.list.map((c) => c.x));
      const x2 = Math.max(...b.list.map((c) => c.x + c.w));
      return { i: b.i, row, x: x1, w: x2 - x1 };
    });
  const bandsTop = CARD_H + 16;
  const trackH = 4 + bandsTop + bands.length * (BAND_H + BAND_GAP);

  const update = (id, patch) => onUpdate && onUpdate(id, patch);
  // The confirm stays. An episode with text says how many words go with it.
  const remove = (e) => {
    const name = e.title.trim() ? `“${e.title.trim()}”` : e.hasText ? `Episode ${e.n}` : "this planned episode";
    const ask = e.hasText
      ? `Remove ${name} from the series? Its ${e.words.toLocaleString()} ${e.words === 1 ? "word" : "words"} of text, its title and its beat are deleted. Download a backup first if you may want it back.`
      : `Remove ${name} from the series map? Its title and beat are deleted.`;
    if (window.confirm(ask) && onRemove) onRemove(e.id, e.hasText);
  };
  // The first episode stays first (pinned): the co-writer link syncs episode 1 by its place until the connector update.
  const move = (id, delta) => {
    const next = moveIds(ids, id, delta, { pinned: 1 });
    if (next && onReorder) onReorder(next);
  };

  const label = (c) => `Episode ${c.n}, ${STATUS_LABEL[c.status] || c.status}, ${c.title || "Untitled"}`;
  const clipId = (c) => "smap-clip-" + String(c.id).replace(/[^A-Za-z0-9_-]/g, "");
  const cardBody = (c) => (
    <>
      <clipPath id={clipId(c)}><rect x={c.x + 2} y={4} width={Math.max(0, c.w - 4)} height={CARD_H} rx={6} /></clipPath>
      <rect className="smap-card-box" x={c.x} y={4} width={c.w} height={CARD_H} rx={8} />
      <text className="smap-card-n" x={c.x + 10} y={26} clipPath={`url(#${clipId(c)})`}>{`EP ${c.n}`}</text>
      <text className="smap-card-t" x={c.x + 10} y={48} clipPath={`url(#${clipId(c)})`}>{clip(c.title || "Untitled", budget(c.w))}</text>
    </>
  );

  return (
    <section className="smap" aria-label="Series map">
      <div className="smap-block">
        <p className="smap-caption">
          {pastEnd
            ? `Published words: ${total.toLocaleString()}, past the last milestone ${milestoneLabel(max)}`
            : `Published words: ${total.toLocaleString()} of next milestone ${milestoneLabel(max)}`}
        </p>
        <div className="smap-scroll" role="group" tabIndex={0} aria-label="Milestone axis, scroll sideways on small screens">
        <svg className="smap-svg" viewBox={`0 0 ${W} 64`} role="img" aria-label={`Milestone axis, ${total.toLocaleString()} published words`}>
          <rect className="smap-track" x={PAD} y={12} width={TRACK_W} height={10} rx={5} />
          {fill > 0 && <rect className="smap-fill" x={PAD} y={12} width={fill} height={10} rx={5} />}
          {ticks.map((t) => {
            const x = PAD + t.fraction * TRACK_W;
            return (
              <g key={t.value}>
                <line className="smap-tick" x1={x} y1={8} x2={x} y2={26} />
                <text className="smap-tick-label" x={x} y={46} textAnchor="middle">{t.label}</text>
              </g>
            );
          })}
        </svg>
        </div>
      </div>

      <div className="smap-block">
        <div className="smap-scroll" role="group" tabIndex={0} aria-label="Episode track, scroll sideways on small screens">
        <svg className="smap-svg" viewBox={`0 0 ${W} ${trackH}`} aria-label="Episodes">
          {cards.map((c) => (
            <a key={c.id} className={"smap-card " + c.status} href={openHref(c.n)} aria-label={`Open ${label(c)}`}>{cardBody(c)}</a>
          ))}
          {bands.map((b) => {
            const y = 4 + bandsTop + b.row * (BAND_H + BAND_GAP);
            return (
              <g key={b.i} className="smap-band">
                <rect className="smap-band-box" x={b.x} y={y} width={b.w} height={BAND_H} rx={6} />
                <text className="smap-band-t" x={b.x + 10} y={y + 14}>{clip(arcNames[b.i], budget(b.w))}</text>
              </g>
            );
          })}
        </svg>
        </div>
      </div>

      <div className="smap-status">
        <p className={"smap-queue" + (queue.over ? " over" : "")}>Drafts in flight: {queue.inFlight} of {queue.limit}</p>
        {warnings.length > 0 && (
          <ul className="smap-warn">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        )}
        <ul className="smap-legend" aria-label="Status colours">
          {["published", "complete", "drafting", "planned"].map((s) => (
            <li key={s}><span className={"smap-swatch " + s} aria-hidden="true" />{STATUS_LABEL[s]}</li>
          ))}
        </ul>
        {/* Thresholds and draft rules as shown on the platform's journey and drafts pages, read 15 Nov 2026. */}
        <p className="smap-note">Milestones follow the platform ladder: 10K published words unlocks more covers, 50K qualifies you to apply for a contract. Keep at most three drafts open and publish them in sequence.</p>
      </div>

      <div className="smap-listwrap">
        <ol className="smap-list">
          {episodes.map((e) =>
            e.n === 1 ? (
              <li key={e.id} className="smap-row fixed" ref={(el) => { rows.current[e.id] = el; }} tabIndex={-1}>
                <span className="smap-n">EP 1</span>
                <span className="smap-title">{e.title || "Untitled"}</span>
                <span className={"smap-badge " + e.status}>{STATUS_LABEL[e.status]}</span>
                <span className="smap-words">{e.words.toLocaleString()} words</span>
                <a className="smap-open" href={openHref(1)}>Open episode</a>
              </li>
            ) : (
              <li key={e.id} className="smap-row" ref={(el) => { rows.current[e.id] = el; }} tabIndex={-1}>
                <span className="smap-n">EP {e.n}</span>
                <input className="smap-in title" type="text" value={e.title} placeholder="Episode title" aria-label={`Episode ${e.n} title`} onChange={(ev) => update(e.id, { title: ev.target.value })} />
                <input className="smap-in beat" type="text" value={e.beat} placeholder="What this episode has to do" aria-label={`Episode ${e.n} beat`} onChange={(ev) => update(e.id, { beat: ev.target.value })} />
                <select className="smap-in" value={e.arc} aria-label={`Episode ${e.n} arc`} onChange={(ev) => update(e.id, { arc: Number(ev.target.value) })}>
                  {arcNames.map((name, i) => <option key={i} value={i}>{name}</option>)}
                </select>
                {e.hasText
                  ? <span className={"smap-badge " + e.status}>{STATUS_LABEL[e.status]}</span>
                  : (
                    <select className="smap-in" value={PLANNED_STATUSES.includes(e.status) ? e.status : "planned"} aria-label={`Episode ${e.n} status`} onChange={(ev) => update(e.id, { status: ev.target.value })}>
                      {PLANNED_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </select>
                  )}
                <span className="smap-words">{e.words.toLocaleString()} words</span>
                <span className="smap-actions">
                  <a className="smap-open" href={openHref(e.n)} aria-label={`Open episode ${e.n}`}>Open</a>
                  <button type="button" className="smap-btn" disabled={e.n <= 2} aria-label={`Move episode ${e.n} up`} onClick={() => move(e.id, -1)}>Up</button>
                  <button type="button" className="smap-btn" disabled={e.n >= episodes.length} aria-label={`Move episode ${e.n} down`} onClick={() => move(e.id, 1)}>Down</button>
                  <button type="button" className="smap-btn" onClick={() => remove(e)}>Remove</button>
                </span>
              </li>
            )
          )}
        </ol>
        {episodes.length <= 1 && <p className="smap-empty">Add a planned episode to see the series take shape.</p>}
        <button type="button" className="smap-add" onClick={() => onAdd && onAdd()}>Add planned episode</button>
      </div>
    </section>
  );
}
