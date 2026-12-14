// Checks the studio's copy path (app/clipboard.js, copyText) against minimal browser doubles: these exercise the
// fallback's decisions, not a real browser's permission UI. clipboard.js is a client module, but it touches
// navigator and document only when called, so Node can import it. Run: npm run test:clipboard
import assert from "node:assert/strict";
import { copyText } from "../clipboard.js";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);

function browser({ clipboard, command = false } = {}) {
  const previous = { navigator: globalThis.navigator, document: globalThis.document };
  const area = {
    style: {}, value: "", readOnly: false,
    setAttribute(name, value) { this[name] = value; },
    focus() {}, select() { this.selected = true; }, setSelectionRange() {},
  };
  Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: clipboard ? { clipboard } : {} });
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: {
    body: { appendChild(el) { el.parent = this; } },
    createElement(name) { assert.equal(name, "textarea"); return area; },
    execCommand(name) { assert.equal(name, "copy"); return command; },
  } });
  area.remove = () => { area.parent = null; };
  return { area, restore() {
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: previous.navigator });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: previous.document });
  } };
}

try {
  {
    let written = "";
    const b = browser({ clipboard: { async writeText(text) { written = text; } } });
    try {
      const r = await copyText("episode text");
      check(show(r) === show({ status: "copied" }), "uses the browser clipboard when it accepts the text", show(r));
      check(written === "episode text", "the clipboard receives the exact text", show(written));
    } finally { b.restore(); }
  }
  {
    const b = browser({ command: true });
    try {
      const r = await copyText("selected script");
      check(show(r) === show({ status: "copied" }), "tries the old copy command when the clipboard is missing", show(r));
      check(b.area.value === "selected script" && b.area.selected === true, "the old command copies from a selected text box", show({ value: b.area.value, selected: b.area.selected }));
      check(b.area.parent === null, "the temporary text box is removed afterwards", show(b.area.parent));
    } finally { b.restore(); }
  }
  {
    const b = browser({ clipboard: { async writeText() { throw new Error("denied"); } }, command: false });
    try {
      const r = await copyText("line one\nline two");
      check(show(r) === show({ status: "manual", text: "line one\nline two" }), "returns the full text for manual copying when clipboard access is refused", show(r));
      check(b.area.selected === true && b.area.parent === null, "the refused path still selects, then removes, the temporary text box", show({ selected: b.area.selected, parent: b.area.parent }));
    } finally { b.restore(); }
  }
  {
    const b = browser();
    b.area.remove = () => {};
    globalThis.document.execCommand = () => { throw new Error("blocked"); };
    try {
      const r = await copyText("keep me");
      check(show(r) === show({ status: "manual", text: "keep me" }), "returns manual text when the old command itself throws", show(r));
    } finally { b.restore(); }
  }
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
