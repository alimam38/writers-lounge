"use client";

import { useEffect, useRef, useState } from "react";

// The editor's side of the Storyline connector. When the writer switches it on, the editor and
// the connector (started by their AI assistant) keep one copy of the series in step. One loop
// does both directions, so they never cross:
// - the writer's changes are sent once they pause typing, with the version they were made on;
// - otherwise the editor asks for the assistant's changes about once a second.
// If the assistant changed the story in between, the connector refuses the writer's send; the
// editor then shows the assistant's version and keeps the writer's text in Notes, so nothing is
// lost. The connector only answers this computer (see mcp/storyline-mcp.mjs).

export const LINK_KEY = "storyline-assistant-link";
export const LINK_URL = "http://127.0.0.1:4723/series";
const LOOP_MS = 1000;
const RETRY_MS = 3000;
const QUIET_MS = 700; // send after the writer has paused this long
const HEADERS = { "x-storyline": "1" };

async function getSeries(since) {
  const r = await fetch(LINK_URL + (since == null ? "" : `?since=${since}`), { headers: HEADERS, cache: "no-store" });
  if (r.status === 204) return null;
  if (!r.ok) throw new Error(`link ${r.status}`);
  return r.json();
}
async function putSeries(body) {
  const r = await fetch(LINK_URL, { method: "PUT", headers: { ...HEADERS, "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data };
}

const hasStory = (x) => !!(x && x.text && x.text.trim());

// Returns the link's status: off | connecting | linked | waiting (the connector isn't running).
export function useAssistantLink({ enabled, paused, text, title, board, apply, keepInNotes, notice }) {
  const [status, setStatus] = useState("off");
  const version = useRef(null);
  const synced = useRef(null); // { text, title } as the connector last had it
  const lastEdit = useRef(0);
  const latest = useRef({});
  latest.current = { text, title, board, paused };
  const cb = useRef({});
  cb.current = { apply, keepInNotes, notice };

  useEffect(() => { lastEdit.current = Date.now(); }, [text, title]);

  useEffect(() => {
    if (!enabled) { setStatus("off"); version.current = null; return; }
    let stop = false;
    let timer;

    const adopt = (s) => {
      synced.current = { text: s.text, title: s.title };
      version.current = s.version;
      cb.current.apply(s);
    };

    async function connect() {
      const s = await getSeries();
      const local = latest.current;
      const fresh = s.version === 0 || (!hasStory(s) && hasStory(local));
      // Back after a break, and the assistant changed nothing meanwhile: the writer's words are newest.
      const resumed = synced.current && s.text === synced.current.text && s.title === synced.current.title;
      if (fresh || resumed) {
        const sent = { text: local.text, title: local.title };
        const { status: code, data } = await putSeries({ base_version: s.version, ...sent, board: fresh ? local.board || undefined : undefined });
        if (code !== 200) throw new Error(`link ${code}`);
        version.current = data.version;
        synced.current = sent;
        cb.current.notice(fresh ? "Assistant linked. It now sees this episode." : "Assistant link is back.");
      } else {
        const differs = s.text !== local.text;
        if (differs && hasStory(local)) cb.current.keepInNotes(local.text, "before linking");
        adopt(s);
        cb.current.notice(differs ? "Assistant linked. Its copy of the episode is shown; your earlier text is in Notes." : "Assistant linked.");
      }
    }

    async function step() {
      if (version.current == null) return connect();
      const local = latest.current;
      const dirty = !local.paused && (local.text !== synced.current.text || local.title !== synced.current.title);
      if (dirty) {
        if (Date.now() - lastEdit.current < QUIET_MS) return; // still typing: send on a later turn
        const sent = { text: local.text, title: local.title };
        const { status: code, data } = await putSeries({ base_version: version.current, ...sent });
        if (code === 200) { version.current = data.version; synced.current = sent; return; }
        if (code !== 409) throw new Error(`link ${code}`);
        if (data.text !== sent.text) cb.current.keepInNotes(sent.text, "before the assistant's change");
        adopt(data);
        cb.current.notice("Your assistant changed the story while you typed. Its version is shown; yours is in Notes.");
        return;
      }
      const s = await getSeries(version.current);
      if (!s) return;
      if (local.paused) return; // the editor is writing a draft itself; pick this up afterwards
      adopt(s);
      cb.current.notice(s.by === "assistant" ? "Your assistant changed the story." : "Story updated.");
    }

    async function loop() {
      let wait = LOOP_MS;
      try {
        await step();
        if (!stop) setStatus("linked");
      } catch {
        if (!stop) setStatus("waiting");
        version.current = null; // reconnect when it's back (synced is kept to tell who changed what)
        wait = RETRY_MS;
      }
      if (!stop) timer = setTimeout(loop, wait);
    }

    setStatus("connecting");
    loop();
    return () => { stop = true; clearTimeout(timer); };
  }, [enabled]);

  return status;
}
