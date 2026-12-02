// The shapes the studio and the connector both trust, in one place: the episode plan, the draft request,
// and the planned episodes of the series map. Pure, no browser or Node API, so the connector
// (mcp/storyline-mcp.mjs), the series map page and the backup reader (app/lib/backup.mjs) share one rule.
// Each *Problems function returns the list of problems (empty when the value is fine), worded as the
// connector has always worded them.

export const MAX_SCENES = 5;
export const isText = (v) => typeof v === "string" && v.trim() !== "";
export const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// The plan the writer chose: { idea: { title, setup, stakes, cliff }, scenes: [{ n, place, beats }], range, chosenAt }.
export function planProblems(p) {
  if (!isObject(p)) return ["plan must be an object with idea, scenes and range"];
  const problems = [];
  const idea = isObject(p.idea) ? p.idea : null;
  if (!idea) problems.push("plan.idea must be an object with title, setup, stakes and cliff");
  else {
    if (!isText(idea.title)) problems.push("plan.idea.title must be non-empty text");
    for (const k of ["setup", "stakes", "cliff"]) if (idea[k] != null && typeof idea[k] !== "string") problems.push(`plan.idea.${k} must be text`);
  }
  if (!Array.isArray(p.scenes) || p.scenes.length === 0 || p.scenes.length > MAX_SCENES) problems.push(`plan.scenes must be a list of 1 to ${MAX_SCENES} scenes`);
  else p.scenes.forEach((sc, i) => {
    if (!isObject(sc)) { problems.push(`plan.scenes[${i}] must be an object with place and beats`); return; }
    if (sc.n != null && !(Number.isInteger(sc.n) && sc.n >= 1)) problems.push(`plan.scenes[${i}].n must be a whole number from 1`);
    if (typeof sc.place !== "string") problems.push(`plan.scenes[${i}].place must be text`);
    if (!Array.isArray(sc.beats) || !sc.beats.some(isText)) problems.push(`plan.scenes[${i}].beats must list at least one beat`);
    else if (sc.beats.some((b) => typeof b !== "string")) problems.push(`plan.scenes[${i}].beats must all be text`);
  });
  if (p.range != null && !isText(p.range)) problems.push("plan.range must be text, such as 1,800-2,000 words");
  return problems;
}

// The writer's ask for a draft: { id, requestedAt, scenes: "all" | [n...], mode, range, minWords, note }.
export function draftRequestProblems(d) {
  if (!isObject(d)) return ["draftRequest must be an object, or null to clear it"];
  const problems = [];
  if (!(isText(d.id) || (typeof d.id === "number" && Number.isFinite(d.id)))) problems.push("draftRequest.id must be non-empty text");
  if (d.mode !== "scene" && d.mode !== "full") problems.push("draftRequest.mode must be 'scene' or 'full'");
  const list = Array.isArray(d.scenes) && d.scenes.length > 0 && d.scenes.length <= MAX_SCENES && d.scenes.every((n) => Number.isInteger(n) && n >= 1);
  if (d.scenes !== "all" && !list) problems.push(`draftRequest.scenes must be "all" or a list of scene numbers (1 to ${MAX_SCENES} of them)`);
  if (d.range != null && !isText(d.range)) problems.push("draftRequest.range must be text");
  if (d.minWords != null && !(typeof d.minWords === "number" && Number.isFinite(d.minWords))) problems.push("draftRequest.minWords must be a number");
  if (d.note != null && typeof d.note !== "string") problems.push("draftRequest.note must be text");
  return problems;
}

// The series map's planned episodes (2 and up), as the page can trust them: strings stay strings, the arc is one of
// the four, the status is one the list can set (published is never stored here; it comes from Episode 1's own status).
// Entries that are not objects, or have no id, are dropped.
export const PLANNED_STATUSES = ["planned", "drafting", "complete"];
export function cleanPlanned(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p) => p && typeof p === "object" && p.id != null)
    .map((p, i) => ({
      id: String(p.id),
      n: Number(p.n) || i + 2,
      title: typeof p.title === "string" ? p.title : "",
      beat: typeof p.beat === "string" ? p.beat : "",
      arc: Number.isInteger(p.arc) && p.arc >= 0 && p.arc <= 3 ? p.arc : 0,
      status: PLANNED_STATUSES.includes(p.status) ? p.status : "planned",
    }));
}
