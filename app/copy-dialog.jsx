"use client";

import { useEffect, useRef } from "react";
import { Close } from "./icons";

// Shown only when neither the browser's clipboard nor its older copy command worked. Selecting the
// text in the page keeps it available even where a website is not allowed to touch the clipboard.
export function CopyDialog({ text, onClose, title = "Copy your text" }) {
  const ref = useRef(null);
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    // The element that had focus when the dialog opened (the button that was pressed); focus goes back to it on close.
    const opener = document.activeElement;
    const el = ref.current;
    if (el) { el.focus(); el.select(); el.setSelectionRange(0, el.value.length); }
    // Capture phase, so Escape and the arrow keys are handled here and never reach the vertical cut or the assistant dialog
    // that may be open underneath, which listen on window for the same keys.
    const key = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeRef.current(); return; }
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && dialogRef.current && dialogRef.current.contains(e.target)) e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      if (opener && opener !== document.body && document.contains(opener) && typeof opener.focus === "function") opener.focus();
    };
  }, []);
  return (
    <div className="overlay dim copy-overlay" onClick={onClose}>
      <div ref={dialogRef} className="settings copy-dialog" role="dialog" aria-modal="true" aria-labelledby="copy-dialog-title" onClick={(e) => e.stopPropagation()}>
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
