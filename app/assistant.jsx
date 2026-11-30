"use client";

import { useEffect } from "react";
import { Close } from "./icons";

const STATUS = {
  off: "Off. Your assistant can't see this episode.",
  connecting: "Linking...",
  linked: "Linked. Your assistant sees this episode, and its changes appear here as it makes them.",
  waiting: "Waiting for your assistant. Start it with the Storyline connector and the editor links on its own.",
};

const CONFIG = `{
  "mcpServers": {
    "storyline": {
      "command": "node",
      "args": ["path\\\\to\\\\app\\\\mcp\\\\storyline-mcp.mjs"]
    }
  }
}`;

export const linkLabel = (s) => ({ linked: "ASSISTANT LINKED", waiting: "ASSISTANT NOT RUNNING", connecting: "LINKING" }[s] || "");

/* How to connect an AI assistant, and the switch that links this editor to it. */
export function AssistantDialog({ on, status, onToggle, onClose, onCopy }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="overlay dim" onClick={onClose}>
      <div className="settings assistant" role="dialog" aria-modal="true" aria-labelledby="assistant-title" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="assistant-title">AI assistant</h2>
          <button type="button" className="x" aria-label="Close" onClick={onClose}><Close /></button>
        </div>
        <div className="settings-body">
          <div className="settings-group">
            <div className="setting">
              <div>
                <span id="assistant-link-label" className="set-label">Link this editor to your assistant</span>
                <p className={"link-status " + status} role="status">{STATUS[status] || STATUS.off}</p>
              </div>
              <button type="button" role="switch" aria-checked={on} aria-labelledby="assistant-link-label" className={"switch" + (on ? " on" : "")} onClick={onToggle}><span /></button>
            </div>
          </div>
          <h3>Connect your assistant once</h3>
          <ol className="assistant-steps">
            <li><b>Have Node.js on this computer.</b> The connector is a small program that runs with it.</li>
            <li><b>Add Storyline to your assistant.</b> In Claude Desktop, open Settings, then Developer, then Edit config, and add this, with the path to the connector in this project:
              <pre className="assistant-code">{CONFIG}</pre>
              <button type="button" className="ep-btn" onClick={() => onCopy(CONFIG)}>Copy</button>
              <span className="assistant-alt">In Claude Code: <code>claude mcp add storyline -- node path\to\app\mcp\storyline-mcp.mjs</code></span>
            </li>
            <li><b>Restart the assistant and turn the switch on.</b> Then ask it, for example, to read your series and tighten the opening.</li>
          </ol>
          <h3>What it can do</h3>
          <p className="assistant-note">Read the storyboard and episode, update the storyboard, rename or write the episode, replace one exact passage, run the same review as the Feedback tab, and plan the vertical cut. Each change carries a version number: if you both edit at once, you see its version and your episode text and title are kept in Notes.</p>
          <p className="assistant-note">The link only answers this computer. The connector keeps the series in a file in your user folder, with a copy of the previous save and a daily snapshot. For your own copy of everything, use Backup on the dashboard.</p>
        </div>
      </div>
    </div>
  );
}
