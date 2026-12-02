// Checks the backup builder and reader (app/lib/backup.mjs): the file's shape, a round trip, damaged and foreign files,
// a newer schema, the diff a restore shows, and sizes in UTF-8. Run: npm run test:backup
import { buildBackup, parseBackup, diffBackup, restorePlan, planRestoreWrites, applyPlan, KEEP_IF_ABSENT, backupFileName, summarize, SCHEMA, CONFIRM_WORD } from "./backup.mjs";
import { KEYS, DURABLE, serialize } from "./store-core.mjs";

let failed = 0;
let passed = 0;
const check = (ok, what, extra = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}${!ok && extra ? `  -> ${extra}` : ""}`); };
const show = (v) => JSON.stringify(v);

// A snapshot shaped like a real browser's: raw stored strings, as app/store.js snapshot() returns them.
const raw = (key, value) => serialize(key, value).raw;
const text = "Mara climbed the lighthouse stairs.\n\n\"Who's there?\" she called.";
const plan = { idea: { title: "A Door Left Open", setup: "s", stakes: "t", cliff: "c" }, scenes: [{ n: 1, place: "The lighthouse", beats: ["Mara climbs"] }], range: "1,800–2,000 words", chosenAt: "2026-11-30T10:00:00.000Z" };
const snapshot = {
  [KEYS.episode]: text,
  [KEYS.episodeTitle]: "The Letter",
  [KEYS.episodeStatus]: raw(KEYS.episodeStatus, { status: "draft", publishedAt: null }),
  [KEYS.notes]: "Remember the gull.",
  [KEYS.storyboard]: raw(KEYS.storyboard, { name: "Aliman Neal", answers: { idea: "A lighthouse keeper finds a letter", characters: "Mara, the keeper", cast: "Tom, her rival", world: "Calder Point", tone: "Quiet", themes: "What do we owe the past?" } }),
  [KEYS.bible]: raw(KEYS.bible, [{ id: "b-0-mara", name: "Mara", aka: "", note: "the keeper" }, { id: "b-1-tom", name: "Tom", aka: "", note: "" }]),
  [KEYS.plan]: raw(KEYS.plan, plan),
  [KEYS.episodes]: raw(KEYS.episodes, [{ id: "e2", n: 2, title: "The Storm", beat: "b", arc: 0, status: "planned" }]),
  [KEYS.settings]: raw(KEYS.settings, { range: "1,800–2,000 words", scenes: 3, autoFeedback: true, hardGate: false }),
  [KEYS.assistantLink]: "1", // not durable: must not travel
  [KEYS.linkSync]: '{"planJ":"null","drJ":"null"}',
};
const at = new Date(2026, 10, 30, 9, 5); // 30 Nov 2026 09:05 local

try {
  // ---------- buildBackup ----------
  const b = buildBackup(snapshot, { exportedAt: at, title: "Lighthouse Keeper Finds" });
  check(b.schema === SCHEMA && b.app === "storyline" && b.exportedAt === at.toISOString(), "a backup says schema 1, app storyline and when it was made", show({ schema: b.schema, app: b.app, at: b.exportedAt }));
  check(b.keys[KEYS.episode] === text && b.keys[KEYS.episodeTitle] === "The Letter" && Array.isArray(b.keys[KEYS.bible]) && b.keys[KEYS.plan].idea.title === "A Door Left Open",
    "text keys are kept as text and JSON keys are parsed");
  check(!(KEYS.assistantLink in b.keys) && !(KEYS.linkSync in b.keys), "the link switch and link bookkeeping are not in a backup", show(Object.keys(b.keys)));
  check(b.summary.title === "Lighthouse Keeper Finds" && b.summary.words === 9 && b.summary.episodes === 2 && b.summary.bible === 2, "the summary has the title, Episode 1's words and the episode count", show(b.summary));
  check(b.fileName === "storyline-backup-2026-11-30-0905.json" && backupFileName(new Date(2027, 0, 2, 23, 59)) === "storyline-backup-2027-01-02-2359.json", "the file is named storyline-backup-YYYY-MM-DD-HHMM.json", b.fileName);
  check(b.bytes === Buffer.byteLength(b.text, "utf8") && JSON.parse(b.text).keys[KEYS.notes] === "Remember the gull." && !("text" in JSON.parse(b.text)), "bytes is the file's UTF-8 size, and the file holds the keys, not its own text");

  // Multibyte: the size is counted in bytes, not characters.
  const multi = buildBackup({ [KEYS.episode]: "é😀 Привет 你好" }, { exportedAt: at });
  check(multi.bytes === Buffer.byteLength(multi.text, "utf8") && multi.bytes > multi.text.length && multi.keys[KEYS.episode] === "é😀 Привет 你好",
    "a backup with accents, emoji and other scripts is sized in UTF-8 bytes and keeps the text exactly", show({ bytes: multi.bytes, chars: multi.text.length }));

  const broken = buildBackup({ ...snapshot, [KEYS.settings]: "{broken" }, { exportedAt: at });
  check(!(KEYS.settings in broken.keys) && broken.warnings.length === 1 && /Story settings/.test(broken.warnings[0]), "a stored JSON key that doesn't parse is left out of the backup with a warning", show(broken.warnings));
  const legacy = buildBackup({ [KEYS.episodeStatus]: "published" }, { exportedAt: at });
  check(legacy.keys[KEYS.episodeStatus]?.status === "published", "an episode status stored as a bare word is backed up as { status }");
  check(summarize({}).title === "Untitled series" && summarize({}).words === 0 && summarize({}).episodes === 1, "an empty studio summarises as an untitled series of one episode with no words");

  // ---------- parseBackup: round trip ----------
  const back = parseBackup(b.text);
  check(back.ok && back.errors.length === 0 && back.warnings.length === 0, "a backup this studio made reads back with no errors or warnings", show({ errors: back.errors, warnings: back.warnings }));
  const restored = {};
  for (const [k, v] of restorePlan(back.data)) if (v !== null) restored[k] = serialize(k, v).raw;
  const durableOnly = Object.fromEntries(Object.entries(snapshot).filter(([k]) => DURABLE.includes(k)));
  check(show(restored) === show(Object.fromEntries(Object.keys(restored).map((k) => [k, durableOnly[k]]))) && Object.keys(restored).length === Object.keys(durableOnly).length,
    "round trip: restoring the backup writes back exactly the raw values that were stored", show(Object.keys(restored)));
  check(parseBackup("﻿" + b.text).ok, "a file saved with a byte order mark still reads");

  // ---------- parseBackup: damaged and foreign files ----------
  const notJson = parseBackup('{"schema": 1, "app": "storyline", "keys": {');
  check(!notJson.ok && /not valid JSON/.test(notJson.errors[0]) && notJson.data === null, "a malformed file is refused as not valid JSON", show(notJson.errors));
  check(!parseBackup("").ok && !parseBackup("   ").ok && !parseBackup(null).ok, "an empty file is refused");
  const notOurs = parseBackup(JSON.stringify({ schema: 1, app: "sherpa", keys: {} }));
  check(!notOurs.ok && /not a Storyline backup/.test(notOurs.errors[0]), "a file from another app is refused", show(notOurs.errors));
  check(!parseBackup("[1,2,3]").ok && !parseBackup('"hello"').ok, "JSON that is not an object is refused");
  const newer = parseBackup(JSON.stringify({ ...JSON.parse(b.text), schema: 2 }));
  check(!newer.ok && /newer Storyline \(schema 2\)/.test(newer.errors[0]) && /Nothing was changed/.test(newer.errors[0]), "a newer schema is refused with a clear message", show(newer.errors));
  const noSchema = parseBackup(JSON.stringify({ app: "storyline", keys: { [KEYS.notes]: "x" } }));
  const zero = parseBackup(JSON.stringify({ app: "storyline", schema: 0, keys: { [KEYS.notes]: "x" } }));
  check(!noSchema.ok && /no schema/.test(noSchema.errors[0]) && !zero.ok, "a missing or impossible schema is refused", show([noSchema.errors, zero.errors]));
  const empty = parseBackup(JSON.stringify({ schema: 1, app: "storyline", exportedAt: at.toISOString(), keys: {} }));
  check(!empty.ok && /nothing that can be restored/.test(empty.errors[0]), "a backup with nothing restorable is refused");

  // ---------- parseBackup: bad shapes are skipped, the rest restores ----------
  const mixed = JSON.parse(b.text);
  mixed.keys[KEYS.plan] = { idea: {}, scenes: [] };
  mixed.keys[KEYS.episode] = 42;
  mixed.keys[KEYS.episodes] = [{ title: "no id" }];
  mixed.keys["storyline-assistant-link"] = "1";
  mixed.keys["someone-elses-key"] = "x";
  const m = parseBackup(JSON.stringify(mixed));
  check(m.ok && m.data.skipped.includes(KEYS.plan) && m.data.skipped.includes(KEYS.episode) && m.data.skipped.includes(KEYS.episodes) && !(KEYS.plan in m.data.keys) && m.data.keys[KEYS.notes] === "Remember the gull.",
    "a key with the wrong shape (plan, episode text, planned episodes) is skipped and the rest still restores", show(m.data && m.data.skipped));
  check(m.warnings.some((w) => /Episode plan is not restored \(plan\.idea\.title must be non-empty text/.test(w)) && m.warnings.filter((w) => /ignored/.test(w)).length === 2,
    "warnings name what was skipped (with the connector's plan rule) and what was ignored", show(m.warnings));
  const plannedSkipped = restorePlan(m.data);
  check(!plannedSkipped.some(([k]) => k === KEYS.plan || k === KEYS.episode) && plannedSkipped.find(([k]) => k === KEYS.notes)[1] === "Remember the gull.",
    "a restore leaves skipped keys alone (the writer's current value stays)");
  const noDate = parseBackup(JSON.stringify({ schema: 1, app: "storyline", keys: { [KEYS.notes]: "n" } }));
  check(noDate.ok && noDate.warnings.some((w) => /does not say when/.test(w)), "a backup without a date still restores, with a warning");

  // ---------- diffBackup ----------
  const nowKeys = { ...b.keys, [KEYS.episode]: text + " She waited for an answer that never came.", [KEYS.voice]: "v-ana", [KEYS.recentChats]: [{ idea: "x", title: "X" }] };
  delete nowKeys[KEYS.notes];
  const d = diffBackup(nowKeys, back.data);
  check(d.words.current === 17 && d.words.incoming === 9 && d.words.delta === -8, "the diff gives Episode 1's word count now, in the backup, and the difference", show(d.words));
  check(d.changed.includes("Episode 1 text") && d.added.includes("Notes") && d.removed.includes("Recent chats") && d.unchanged > 0,
    "the diff lists what is replaced, added back and removed", show({ changed: d.changed, added: d.added, removed: d.removed }));
  check(d.lines[0] === "Episode 1: 17 words now, 9 in the backup (8 fewer)." && d.lines.some((l) => l.startsWith("Removed (not in the backup): Recent chats")),
    "the diff's lines read plainly", show(d.lines));

  // ---------- keys a restore keeps when the backup lacks them ----------
  check(KEEP_IF_ABSENT.has(KEYS.storyboardPrev) && KEEP_IF_ABSENT.has(KEYS.demoUser) && KEEP_IF_ABSENT.has(KEYS.voice) && KEEP_IF_ABSENT.size === 3,
    "the keep-if-absent set is the previous storyboard, your name and the narrator voice");
  const prevBoard = { name: "N", answers: { idea: "An older series" }, archivedAt: "2026-11-01T00:00:00.000Z" };
  const withExtras = { ...b.keys, [KEYS.storyboardPrev]: prevBoard, [KEYS.demoUser]: { name: "Aliman Neal" }, [KEYS.voice]: "rowan" };
  const kd = diffBackup(withExtras, back.data);
  check(kd.removed.length === 0 && ["Previous storyboard (kept copy)", "Your name", "Narrator voice"].every((l) => kd.kept.includes(l))
    && kd.lines.some((l) => l.startsWith("Kept as they are (not in the backup):")) && !kd.lines.some((l) => l.startsWith("Removed")),
    "the previous storyboard, your name and the voice are not listed as removed when the backup lacks them; they are listed as kept", show({ removed: kd.removed, kept: kd.kept }));
  const kp = restorePlan(back.data);
  check(![KEYS.storyboardPrev, KEYS.demoUser, KEYS.voice].some((k) => kp.some(([key]) => key === k)) && kp.some(([k, v]) => k === KEYS.recentChats && v === null),
    "a restore never removes them when the backup lacks them (other keys the backup lacks are still removed)", show(kp.map(([k, v]) => [k, v === null ? "remove" : "write"])));
  const carrying = parseBackup(buildBackup({ ...snapshot, [KEYS.voice]: "marlow", [KEYS.storyboardPrev]: raw(KEYS.storyboardPrev, prevBoard) }, { exportedAt: at }).text);
  const cp = restorePlan(carrying.data);
  check(cp.find(([k]) => k === KEYS.voice)?.[1] === "marlow" && cp.find(([k]) => k === KEYS.storyboardPrev)?.[1]?.answers?.idea === "An older series",
    "a backup that holds one of them still restores it");

  // ---------- the restore's write sequence and its all-or-nothing run ----------
  const plain = planRestoreWrites(back.data);
  const linkOff = planRestoreWrites(back.data, { linkOff: true });
  check(show(plain) === show(restorePlan(back.data)) && show(linkOff[0]) === show([KEYS.assistantLink, "0"]) && show(linkOff.slice(1)) === show(plain),
    "with the link on and turned off, the restore writes the link switch off first, then the backup's keys");

  // A fake browser: raw strings in a Map, a byte quota, and a list of keys whose writes are refused.
  const fake = (start, { quota = Infinity, refuse = [], refuseRaw = [] } = {}) => {
    const m = new Map(Object.entries(start));
    const used = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
    const put = (k, v) => {
      if (refuse.includes(k)) return false;
      const next = used() - (m.has(k) ? k.length + m.get(k).length : 0) + k.length + v.length;
      if (next > quota) return false;
      m.set(k, v);
      return true;
    };
    return {
      m,
      ops: { write: (k, v) => put(k, serialize(k, v).raw), remove: (k) => { m.delete(k); return true; }, writeRaw: (k, r) => !refuseRaw.includes(k) && put(k, r) },
      beforeOf: (plan) => Object.fromEntries(plan.map(([k]) => [k, m.has(k) ? m.get(k) : null])),
    };
  };
  const sorted = (m) => show(Object.fromEntries([...m].sort()));
  const start = { [KEYS.episode]: "Mine, newer.", [KEYS.notes]: "My notes", [KEYS.settings]: "{broken", [KEYS.storyboard]: '{"answers":{"idea":"mine"}}', [KEYS.assistantLink]: "1", [KEYS.recentChats]: '[{"idea":"x"}]' };
  const okRun = fake(start);
  const okRes = applyPlan(linkOff, okRun.ops, okRun.beforeOf(linkOff));
  check(okRes.ok && okRun.m.get(KEYS.episode) === text && okRun.m.get(KEYS.assistantLink) === "0" && !okRun.m.has(KEYS.recentChats),
    "a restore whose writes all land writes the backup, turns the link off and removes what the backup lacks", show(okRes));
  // The storyboard is refused every time (writes and put-backs alike): it is never touched, the rest goes back.
  const failRun = fake(start, { refuse: [KEYS.storyboard] });
  const failRes = applyPlan(linkOff, failRun.ops, failRun.beforeOf(linkOff));
  check(!failRes.ok && failRes.failedKey === KEYS.storyboard && failRes.rolledBack && failRes.rollbackFailed.length === 0 && sorted(failRun.m) === sorted(new Map(Object.entries(start))),
    "a refused write rolls every touched key back to its raw value (the damaged settings string, the link switch and a removed key too): nothing changed", show({ failRes, m: [...failRun.m] }));
  // The old values fit the quota; removing everything touched before putting values back keeps the undo within it.
  const tight = { [KEYS.episode]: "e".repeat(40), [KEYS.notes]: "n".repeat(40) };
  const growPlan = [[KEYS.notes, "N".repeat(10)], [KEYS.episode, "E".repeat(75)], [KEYS.bible, [{ name: "Mara" }]]];
  const quotaRun = fake(tight, { quota: 140 }); // 114 used before; the bible would take it to 151
  const quotaRes = applyPlan(growPlan, quotaRun.ops, quotaRun.beforeOf(growPlan));
  check(!quotaRes.ok && quotaRes.failedKey === KEYS.bible && quotaRes.rolledBack && quotaRun.m.get(KEYS.episode) === tight[KEYS.episode] && quotaRun.m.get(KEYS.notes) === tight[KEYS.notes] && !quotaRun.m.has(KEYS.bible),
    "a restore refused for space rolls back inside the same space", show({ quotaRes, m: [...quotaRun.m] }));
  const stuckRun = fake(start, { refuse: [KEYS.plan], refuseRaw: [KEYS.notes] });
  const stuckRes = applyPlan(linkOff, stuckRun.ops, stuckRun.beforeOf(linkOff));
  check(!stuckRes.ok && !stuckRes.rolledBack && show(stuckRes.rollbackFailed) === show([KEYS.notes]), "a key that can't be put back is named, and the rollback is not called complete", show(stuckRes));
  const noBefore = fake(start);
  const noBeforeRes = applyPlan(linkOff, noBefore.ops, { [KEYS.assistantLink]: "1" });
  check(!noBeforeRes.ok && noBeforeRes.failedKey === null && show([...noBefore.m]) === show(Object.entries(start)), "without the value of every key it touches, a restore writes nothing");
  const nothing = diffBackup(b.keys, back.data);
  check(nothing.changed.length === 0 && nothing.added.length === 0 && nothing.removed.length === 0 && nothing.lines.includes("The backup matches what is saved now."), "restoring the same state shows no change");
  const big = diffBackup({}, { keys: { [KEYS.episode]: "word ".repeat(1500) }, skipped: [] });
  check(big.lines[0] === "Episode 1: 0 words now, 1,500 in the backup (1,500 more).", "word counts read with thousands separators", big.lines[0]);
  check(CONFIRM_WORD === "RESTORE", "the confirm word is RESTORE");
} catch (e) {
  check(false, "test ran to the end", e.stack);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
