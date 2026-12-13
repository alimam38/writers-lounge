"use client";

/* Episode ledger. Fully controlled: the parent persists every change. A half-typed
   card stays here; only a complete row is sent to the connector. A row past a row cap
   stays here too, marked as kept in this browser (lib/packet.mjs cappedRows). */

import { STATE_MAX, THREAD_MAX, STATE_PER_EPISODE, THREADS_PER_EPISODE, STATES_MAX, THREADS_MAX, cappedRows } from "./lib/packet.mjs";

// The text boxes stop at the connector's limits, so a typed row is never too long to send.
const EMPTY = { states: [], threads: [] };

export function EpisodeLedger({ ledger, episodes, currentId, onChange }) {
  const data = ledger && Array.isArray(ledger.states) && Array.isArray(ledger.threads) ? ledger : EMPTY;
  const eps = Array.isArray(episodes) ? episodes : [];
  const here = currentId && eps.some((e) => e.id === currentId) ? currentId : (eps[0] ? eps[0].id : "");
  const nOf = (id) => (eps.find((e) => e.id === id) || {}).n || "";

  // The caps (docs/decisions/0003-ledger-row-cap.md): Add stops at the current episode's cap or the series stop.
  const count = (rows, key, id) => rows.filter((r) => r && r[key] === id).length;
  const stateFull = data.states.length >= STATES_MAX ? `The ledger holds ${STATES_MAX} state rows, the most the connector keeps.`
    : count(data.states, "asOf", here) >= STATE_PER_EPISODE ? `Episode ${nOf(here)} already holds ${STATE_PER_EPISODE} state rows. Edit or remove one.` : "";
  const threadFull = data.threads.length >= THREADS_MAX ? `The ledger holds ${THREADS_MAX} threads, the most the connector keeps.`
    : count(data.threads, "opened", here) >= THREADS_PER_EPISODE ? `Episode ${nOf(here)} already opens ${THREADS_PER_EPISODE} threads.` : "";
  const capped = cappedRows(data, eps.map((e) => e.id));
  const heldState = new Set(capped.states);
  const heldThread = new Set(capped.threads);
  const heldNote = (rows, key, id, per, word, max) => count(rows, key, id) > per
    ? `Kept in this browser, not sent: episode ${nOf(id)} already has ${per} ${word}.`
    : `Kept in this browser, not sent: the ledger already has ${max} ${word}.`;

  const set = (next) => onChange(next);
  const editState = (index, field, value) => set({ ...data, states: data.states.map((row, i) => (i === index ? { ...row, [field]: value } : row)) });
  const editThread = (index, field, value) => set({ ...data, threads: data.threads.map((row, i) => (i === index ? { ...row, [field]: value } : row)) });

  const addState = () => set({
    ...data,
    states: [...data.states, { name: "", asOf: here, text: "" }],
  });
  const addThread = () => set({
    ...data,
    threads: [...data.threads, { id: "t" + Date.now() + "-" + data.threads.length, what: "", opened: here, due: here, closed: "" }],
  });

  return (
    <div className="bible">
      <p className="bible-intro">
        State and threads as of an episode. The drafter sees only what is true by the episode it is writing, including a thread due then.
      </p>

      <h3 className="ledger-h">Character and power state</h3>
      {data.states.length === 0 ? <p className="bible-empty">No state yet. Add what is true at an episode, such as a cooldown.</p> : (
        <ul className="bible-list" aria-label="Character and power state">
          {data.states.map((row, index) => (
            <li key={"s" + index} className={heldState.has(index) ? "bible-entry is-held" : "bible-entry"}>
              <label className="bible-field">
                <span>Who or what</span>
                <input type="text" className="bible-name" placeholder="Character or power" value={row.name ?? ""} onChange={(e) => editState(index, "name", e.target.value)} autoComplete="off" spellCheck={false} />
              </label>
              <EpisodeField label="True as of" value={row.asOf} episodes={eps} onChange={(v) => editState(index, "asOf", v)} />
              <label className="bible-field">
                <span>State</span>
                <textarea className="bible-note" rows={2} maxLength={STATE_MAX} placeholder="What is true then" value={row.text ?? ""} onChange={(e) => editState(index, "text", e.target.value)} />
              </label>
              {heldState.has(index) && <p className="ledger-held">{heldNote(data.states, "asOf", row.asOf, STATE_PER_EPISODE, "state rows", STATES_MAX)}</p>}
              <button type="button" className="bible-remove" onClick={() => set({ ...data, states: data.states.filter((_, i) => i !== index) })}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="bible-add" onClick={addState} disabled={!!stateFull} aria-describedby={stateFull ? "ledger-state-full" : undefined}>Add state</button>
      {stateFull && <p id="ledger-state-full" className="ledger-cap">{stateFull}</p>}

      <h3 className="ledger-h">Open threads</h3>
      {data.threads.length === 0 ? <p className="bible-empty">No threads yet. Add one with the episode it opened and the episode it is due.</p> : (
        <ul className="bible-list" aria-label="Open threads">
          {data.threads.map((row, index) => (
            <li key={row.id || "t" + index} className={heldThread.has(index) ? "bible-entry is-held" : "bible-entry"}>
              <label className="bible-field">
                <span>Thread</span>
                <textarea className="bible-note" rows={2} maxLength={THREAD_MAX} placeholder="What is still open" value={row.what ?? ""} onChange={(e) => editThread(index, "what", e.target.value)} />
              </label>
              <EpisodeField label="Opened" value={row.opened} episodes={eps} onChange={(v) => editThread(index, "opened", v)} />
              <EpisodeField label="Due" value={row.due} episodes={eps} allowEmpty onChange={(v) => editThread(index, "due", v)} />
              <EpisodeField label="Closed" value={row.closed} episodes={eps} allowEmpty onChange={(v) => editThread(index, "closed", v)} />
              {heldThread.has(index) && <p className="ledger-held">{heldNote(data.threads, "opened", row.opened, THREADS_PER_EPISODE, "threads", THREADS_MAX)}</p>}
              <button type="button" className="bible-remove" onClick={() => set({ ...data, threads: data.threads.filter((_, i) => i !== index) })}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="bible-add" onClick={addThread} disabled={!!threadFull} aria-describedby={threadFull ? "ledger-thread-full" : undefined}>Add thread</button>
      {threadFull && <p id="ledger-thread-full" className="ledger-cap">{threadFull}</p>}
    </div>
  );
}

function EpisodeField({ label, value, episodes, onChange, allowEmpty }) {
  return (
    <label className="bible-field">
      <span>{label}</span>
      <select className="bible-name" value={value || ""} onChange={(e) => onChange(e.target.value)}>
        {allowEmpty && <option value="">None</option>}
        {episodes.map((e) => <option key={e.id} value={e.id}>{e.n}. {e.title || "Untitled"}</option>)}
      </select>
    </label>
  );
}
