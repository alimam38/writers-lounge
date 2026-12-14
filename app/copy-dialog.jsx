"use client";

import { useEffect, useRef } from "react";
import { Close } from "./icons";

// Shown only when neither the browser's clipboard nor its older copy command worked. Selecting the
// text in the page keeps it available even where a website is not allowed to touch the clipboard.
export function CopyDialog({ text, onClose, title = "Copy your text" }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const el = ref.current;
    if (el) { el.focus(); el.select(); el.setSelectionRange(0, el.value.length); }
    const key = (e) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="overlay dim copy-overlay" onClick={onClose}>
      <div className="settings copy-dialog" role="dialog" aria-modal="true" aria-labelledby="copy-dialog-title" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="copy-dialog-title">{title}</h2>
          <button type="button" className="x" aria-label="Close" onClick={onClose}><Close /></button>
        </div>
        <div className="settings-body">
          <p className="sherpa-note">Your browser did not allow automatic copying. The text is selected below: press <b>Ctrl+C</b> (or <b>Cmd+C</b> on a Mac), then paste it where you need it.</p>
          <textarea ref={ref} className="copy-text" value={text} readOnly rows={12} aria-label="Selected text to copy" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="ep-btn on" onClick={() => { ref.current?.focus(); ref.current?.select(); }}>Select all text</button>
        </div>
      </div>
    </div>
  );
}
