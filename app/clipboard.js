// One copy path for the studio. Clipboard access can be missing or refused (especially on a plain HTTP
// address), so a failed automatic copy becomes a visible, selectable text box instead of a dead button.
export async function copyText(text) {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return { status: "copied" };
    }
  } catch {}
  if (typeof document === "undefined") return { status: "manual", text };
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("aria-label", "Text to copy");
  area.readOnly = true;
  area.style.position = "fixed";
  area.style.left = "-9999px";
  area.style.top = "0";
  document.body.appendChild(area);
  area.focus();
  area.select();
  area.setSelectionRange(0, area.value.length);
  let copied = false;
  try { copied = !!(document.execCommand && document.execCommand("copy")); } catch {}
  area.remove();
  return copied ? { status: "copied" } : { status: "manual", text };
}
