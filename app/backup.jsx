"use client";

import { useEffect, useRef, useState } from "react";
import { Close } from "./icons";
import { KEYS, readRaw, readRawStrict, write, writeRaw, remove, snapshot } from "./store";
import { labelOf } from "./lib/store-core.mjs";
import { buildBackup, parseBackup, diffBackup, planRestoreWrites, applyPlan, CONFIRM_WORD } from "./lib/backup.mjs";
import { formatBytes } from "./lib/sherpa-pack.mjs";

// Starts a download of a file the page built. Returns nothing: whether the browser kept the file is the browser's.
function downloadText(text, fileName) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* The Backup panel: download everything this browser keeps for the studio as one .json file, or restore from one.
   A restore shows what it would change, asks for the word RESTORE, downloads what is here now first, then writes. */
export function BackupDialog({ title, onClose, onNotice, onRestored }) {
  const [review, setReview] = useState(null); // { name, parsed, diff } once a file is read
  const [problem, setProblem] = useState(null); // { errors, warnings } when a file is refused
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState(null); // what to say when a restore did not go through
  const [anyway, setAnyway] = useState(false); // restore although the file had warnings
  const [linkOff, setLinkOff] = useState(true); // with the link on: turn it off before restoring
  const fileRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const linkOn = readRaw(KEYS.assistantLink) === "1";

  useEffect(() => {
    const k = (e) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const current = () => buildBackup(snapshot(), { title });
  const now = current();
  const empty = Object.keys(now.keys).length === 0;

  const download = () => {
    const b = current();
    downloadText(b.text, b.fileName);
    if (onNotice) onNotice(`Backup downloaded: ${b.fileName} (${formatBytes(b.bytes)}).`);
  };

  const pick = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setReview(null); setProblem(null); setTyped(""); setFailed(null); setAnyway(false); setLinkOff(true);
    let text = "";
    try { text = await file.text(); } catch (err) { setProblem({ errors: [`The file could not be read (${err && err.message ? err.message : "unknown error"}).`], warnings: [] }); return; }
    const parsed = parseBackup(text);
    if (!parsed.ok) { setProblem({ errors: parsed.errors, warnings: parsed.warnings }); return; }
    setReview({ name: file.name, parsed, diff: diffBackup(current().keys, parsed.data) });
  };

  const warned = !!review && review.parsed.warnings.length > 0;
  const canRestore = !!review && typed.trim() === CONFIRM_WORD && (!warned || anyway);
  const restore = () => {
    if (!canRestore) return;
    const turnOff = linkOn && linkOff;
    const plan = planRestoreWrites(review.parsed.data, { linkOff: turnOff });
    // Every key the restore touches, as stored now, read before any write: a refused write puts them all back.
    const before = {};
    for (const [key] of plan) {
      const r = readRawStrict(key);
      if (!r.ok) { setFailed("This browser would not read what is saved now, so nothing was restored and nothing changed."); return; }
      before[key] = r.raw;
    }
    // What is here now goes to a file first, so a restore can always be undone by restoring that file.
    const now = buildBackup(snapshot(), { title });
    if (Object.keys(now.keys).length) downloadText(now.text, now.fileName.replace(/\.json$/, "-before-restore.json"));
    const result = applyPlan(plan, { write, remove, writeRaw }, before);
    if (!result.ok) {
      setFailed(result.rolledBack
        ? `The browser refused to save ${result.failedKey ? labelOf(result.failedKey) : "the restore"}, so the restore rolled back; nothing changed.`
        : `The browser refused to save ${labelOf(result.failedKey)}, and could not put back ${result.rollbackFailed.map(labelOf).join(", ")}. The copy that downloaded before the restore holds what you had: restore it once the browser has space.`);
      if (!result.rolledBack && onRestored) onRestored();
      return;
    }
    if (onRestored) onRestored();
    if (onNotice) onNotice(`Restored from ${review.name}. What you had was downloaded first.${turnOff ? " The assistant link is now off, so the restored story stays." : ""}`);
    onClose();
  };

  return (
    <div className="overlay dim" onClick={onClose}>
      <div className="settings backup" role="dialog" aria-modal="true" aria-labelledby="backup-title" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="backup-title">Backup</h2>
          <button type="button" className="x" aria-label="Close" onClick={onClose}><Close /></button>
        </div>
        <div className="settings-body">
          <p className="sherpa-note">Your writing is kept in this browser only. A backup is one file with everything the studio keeps here: every episode with its title, plan and status, your notes, storyboard and story bible. Keep it somewhere safe; clearing the browser&apos;s data deletes the studio&apos;s copy.</p>
          {empty
            ? <p className="sherpa-note">Nothing is saved in this browser yet.</p>
            : <p className="sherpa-size" role="status"><b>{now.fileName}</b> <span>{formatBytes(now.bytes)}, {now.summary.words.toLocaleString("en-US")} words across {now.summary.episodes === 1 ? "1 episode" : `${now.summary.episodes} episodes`}</span></p>}
          {now.warnings.length > 0 && <ul className="sherpa-warns">{now.warnings.map((w) => <li key={w} className="warn">{w}</li>)}</ul>}
          <div className="sherpa-actions">
            <button type="button" className="ep-btn on" disabled={empty} onClick={download}>Download backup (.json)</button>
            <button type="button" className="ep-btn on" onClick={() => fileRef.current && fileRef.current.click()}>Restore from backup</button>
            <input ref={fileRef} type="file" accept=".json,application/json" className="backup-file" aria-label="Backup file to restore" onChange={pick} />
          </div>

          {problem && (
            <>
              <h3>This file can&apos;t be restored</h3>
              <ul className="sherpa-warns">
                {problem.errors.map((e) => <li key={e} className="error">{e}</li>)}
                {problem.warnings.map((w) => <li key={w} className="warn">{w}</li>)}
              </ul>
            </>
          )}

          {review && (
            <div className="backup-review">
              <h3>Restore {review.name}?</h3>
              <p className="sherpa-note">{review.parsed.data.exportedAt ? `Made ${new Date(review.parsed.data.exportedAt).toLocaleString()}` : "The file does not say when it was made"}, for &quot;{review.parsed.data.summary.title}&quot;. Restoring replaces what this browser holds now:</p>
              <ul className="sherpa-warns">{review.diff.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              {review.parsed.warnings.length > 0 && <ul className="sherpa-warns">{review.parsed.warnings.map((w) => <li key={w} className="warn">{w}</li>)}</ul>}
              {linkOn && (
                <>
                  <label className="backup-check">
                    <input type="checkbox" checked={linkOff} onChange={(e) => setLinkOff(e.target.checked)} />
                    <span>Turn the assistant link off before restoring (recommended)</span>
                  </label>
                  {!linkOff && <p className="sherpa-note backup-fail" role="alert">With the link left on, the connector will overwrite the restored story bible and storyboard at the next link, and its episode is shown (the restored text and title go to Notes).</p>}
                </>
              )}
              {warned && (
                <label className="backup-check">
                  <input type="checkbox" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} />
                  <span>Restore anyway, despite the warnings above</span>
                </label>
              )}
              <label className="backup-label" htmlFor="backup-confirm">Type {CONFIRM_WORD} to confirm. A copy of what you have now downloads first.</label>
              <div className="sherpa-actions">
                <input id="backup-confirm" className="backup-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
                <button type="button" className="ep-btn on" disabled={!canRestore} onClick={restore}>Restore</button>
              </div>
              {failed && <p className="sherpa-note backup-fail" role="alert">{failed}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
