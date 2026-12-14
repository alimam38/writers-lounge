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
  const doc = {};
  // The button the writer pressed: it holds focus until the helper box takes it, and should get it back.
  const trigger = { focusCalls: 0, focus() { this.focusCalls++; doc.activeElement = this; } };
  const area = {
    style: {}, value: "", readOnly: false, removals: 0,
    setAttribute(name, value) { this[name] = value; },
    focus() { doc.activeElement = this; }, select() { this.selected = true; }, setSelectionRange() {},
    remove() { this.removals++; this.parent = null; },
  };
  Object.assign(doc, {
    activeElement: trigger,
    body: { appendChild(el) { el.parent = this; } },
    createElement(name) { assert.equal(name, "textarea"); return area; },
    execCommand(name) { assert.equal(name, "copy"); return command; },
  });
  Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: clipboard ? { clipboard } : {} });
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: doc });
  return { area, trigger, doc, restore() {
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
    b.doc.execCommand = () => { throw new Error("blocked"); };
    try {
      const r = await copyText("keep me");
      check(show(r) === show({ status: "manual", text: "keep me" }), "returns manual text when the old command itself throws", show(r));
      check(b.area.removals === 1 && b.area.parent === null, "the temporary text box is removed even when the old command throws", show({ removals: b.area.removals, parent: b.area.parent }));
      check(b.doc.activeElement === b.trigger, "focus returns to the pressed button even when the old command throws", show({ focusCalls: b.trigger.focusCalls }));
    } finally { b.restore(); }
  }
  {
    const b = browser({ clipboard: { async writeText() { throw new Error("denied"); } }, command: true });
    try {
      const r = await copyText("second route");
      check(show(r) === show({ status: "copied" }), "a refused clipboard write still copies through the old command", show(r));
      check(b.area.removals === 1 && b.area.parent === null, "the temporary text box is removed after the second route", show({ removals: b.area.removals }));
    } finally { b.restore(); }
  }
  {
    const b = browser({ command: true });
    try {
      await copyText("focus check");
      check(b.doc.activeElement === b.trigger && b.trigger.focusCalls === 1, "focus returns to the pressed button after the old command", show({ focusCalls: b.trigger.focusCalls }));
    } finally { b.restore(); }
  }
  {
    const b = browser({ clipboard: { async writeText() {} } });
    try {
      await copyText("clipboard route");
      check(b.doc.activeElement === b.trigger && b.trigger.focusCalls === 0, "the clipboard route never moves focus", show({ focusCalls: b.trigger.focusCalls }));
    } finally { b.restore(); }
  }
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
