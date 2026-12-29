// The shapes the studio and the connector both trust, in one place: the episode plan, the draft request,
// the episodes document (storyline-series) and the planned episodes of the series map (before multi-episode). Pure, no browser or Node API, so the connector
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

// The writer's ask for a draft: { id, requestedAt, scenes: "all" | [n...], mode, range, minWords, note, episodeId }.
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
  if (d.episodeId != null && !isText(d.episodeId)) problems.push("draftRequest.episodeId must be non-empty text");
  return problems;
}

// One episode of the series document (storyline-series, app/lib/series-doc.mjs): { id, title, text,
// status: { status, publishedAt, publishedWords? }, plan, beat, arc, aiReview?, createdAt, updatedAt }. status.status is the editor's
// draft, review or published, or a status the series map can set on an episode with no text yet (planned, drafting,
// complete). aiReview holds only the writer's decisions on the co-writer's items and the sanctioned-draft stamp, never
// the co-writer's review itself. `where` names the episode in each problem.
export const EPISODE_STATUSES = ["draft", "review", "published", "planned", "drafting", "complete"];
export const SERIES_SCHEMA = 2;
const isTime = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));
export function episodeProblems(ep, where = "episode") {
  if (!isObject(ep)) return [`${where} must be an object`];
  const p = [];
  if (!isText(ep.id)) p.push(`${where}.id must be non-empty text`);
  if (typeof ep.title !== "string") p.push(`${where}.title must be text`);
  if (typeof ep.text !== "string") p.push(`${where}.text must be text`);
  if (!isObject(ep.status)) p.push(`${where}.status must be an object with status and publishedAt`);
  else {
    if (!EPISODE_STATUSES.includes(ep.status.status)) p.push(`${where}.status.status must be one of ${EPISODE_STATUSES.join(", ")}`);
    if (!(ep.status.publishedAt == null || (typeof ep.status.publishedAt === "number" && Number.isFinite(ep.status.publishedAt)))) p.push(`${where}.status.publishedAt must be a time or null`);
    if (!(ep.status.publishedWords == null || (Number.isSafeInteger(ep.status.publishedWords) && ep.status.publishedWords >= 0))) p.push(`${where}.status.publishedWords must be a whole number, 0 or more, or absent`);
  }
  if (ep.plan != null) for (const x of planProblems(ep.plan)) p.push(`${where}.${x}`);
  if (ep.beat !== undefined && typeof ep.beat !== "string") p.push(`${where}.beat must be text`);
  if (ep.arc !== undefined && !(Number.isInteger(ep.arc) && ep.arc >= 0 && ep.arc <= 3)) p.push(`${where}.arc must be 0 to 3`);
  if (ep.aiReview !== undefined) {
    const r = ep.aiReview;
    if (!isObject(r)) p.push(`${where}.aiReview must be an object`);
    else {
      if (r.decisions !== undefined && !(isObject(r.decisions) && Object.values(r.decisions).every((m) => isObject(m) && typeof m.status === "string" && typeof m.sig === "string"))) p.push(`${where}.aiReview.decisions must map each item to a status and a sig`);
      if (r.sanction != null && !isObject(r.sanction)) p.push(`${where}.aiReview.sanction must be an object or null`);
    }
  }
  if (!isTime(ep.createdAt)) p.push(`${where}.createdAt must be a time`);
  if (!isTime(ep.updatedAt)) p.push(`${where}.updatedAt must be a time`);
  return p;
}

// The series document: { schema: 2, episodes: [episode...], currentEpisodeId, migratedAt }. At least one episode, ids
// unique, the current episode one of them (or null).
export function seriesDocProblems(doc) {
  if (!isObject(doc)) return ["the episodes document must be an object"];
  const p = [];
  if (doc.schema !== SERIES_SCHEMA) p.push(`the episodes document must say schema ${SERIES_SCHEMA}`);
  if (!Array.isArray(doc.episodes) || doc.episodes.length === 0) return [...p, "the episodes document must list at least one episode"];
  const seen = new Set();
  doc.episodes.forEach((ep, i) => {
    p.push(...episodeProblems(ep, `episodes[${i}]`));
    if (isObject(ep) && isText(ep.id)) { if (seen.has(ep.id)) p.push(`episodes[${i}].id repeats an earlier episode's id`); seen.add(ep.id); }
  });
  if (!(doc.currentEpisodeId == null || (typeof doc.currentEpisodeId === "string" && seen.has(doc.currentEpisodeId)))) p.push("currentEpisodeId must name one of the episodes");
  if (!(doc.migratedAt == null || isTime(doc.migratedAt))) p.push("migratedAt must be a time or null");
  return p;
}

// The series map's planned episodes (2 and up), as the page can trust them: strings stay strings, the arc is one of
// the four, the status is one the list can set (published is never stored here; it comes from Episode 1's own status).
// Entries that are not objects, or whose id is not non-empty text (missing, blank, a number), are dropped: an episode
// id must be non-empty text (episodeProblems), so a blank one would make the document unsound.
export const PLANNED_STATUSES = ["planned", "drafting", "complete"];
export function cleanPlanned(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p) => isObject(p) && isText(p.id))
    .map((p, i) => ({
      id: p.id,
      n: Number(p.n) || i + 2,
      title: typeof p.title === "string" ? p.title : "",
      beat: typeof p.beat === "string" ? p.beat : "",
      arc: Number.isInteger(p.arc) && p.arc >= 0 && p.arc <= 3 ? p.arc : 0,
      status: PLANNED_STATUSES.includes(p.status) ? p.status : "planned",
    }));
}
