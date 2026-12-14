// Checks the backup builder and reader (app/lib/backup.mjs): the file's shape (schema 2, with the episodes document),
// a round trip, a schema 1 file restoring through the migration, damaged and foreign files, a newer schema, the diff a
// restore shows (a line per episode), and sizes in UTF-8. Run: npm run test:backup
import { buildBackup, parseBackup, diffBackup, restorePlan, planRestoreWrites, applyPlan, KEEP_IF_ABSENT, backupFileName, summarize, SCHEMA, CONFIRM_WORD } from "./backup.mjs";
import { KEYS, DURABLE, RESTORABLE, LEGACY, serialize } from "./store-core.mjs";
import { validateDoc } from "./series-doc.mjs";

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
  check(b.schema === SCHEMA && SCHEMA === 2 && b.app === "storyline" && b.exportedAt === at.toISOString(), "a backup says schema 2, app storyline and when it was made", show({ schema: b.schema, app: b.app, at: b.exportedAt }));
  check(b.keys[KEYS.episode] === text && b.keys[KEYS.episodeTitle] === "The Letter" && Array.isArray(b.keys[KEYS.bible]) && b.keys[KEYS.plan].idea.title === "A Door Left Open",
    "text keys are kept as text and JSON keys are parsed");
  const bdoc = b.keys[KEYS.series];
  check(validateDoc(bdoc).length === 0 && bdoc.episodes.length === 2 && bdoc.episodes[0].text === text && bdoc.episodes[0].plan.idea.title === "A Door Left Open" && bdoc.episodes[1].id === "e2",
    "a browser that never stored the episodes document backs up the document its older keys migrate to", show(bdoc && bdoc.episodes.map((e) => e.id)));
  check(!(KEYS.assistantLink in b.keys) && !(KEYS.linkSync in b.keys), "the link switch and link bookkeeping are not in a backup", show(Object.keys(b.keys)));
  check(b.summary.title === "Lighthouse Keeper Finds" && b.summary.words === 9 && b.summary.episodes === 2 && b.summary.bible === 2, "the summary has the title, the words and the episode count", show(b.summary));
  check(show(b.summary.perEpisode) === show([{ n: 1, title: "The Letter", words: 9, status: "drafting" }, { n: 2, title: "The Storm", words: 0, status: "planned" }]),
    "the summary lists each episode with its number, title, words and status", show(b.summary.perEpisode));

  // A browser that stores the document: the older keys in the file are a copy of its first episode, not what is stored.
  const doc2 = JSON.parse(JSON.stringify(bdoc));
  doc2.episodes[0].text = "A newer opening, five words.";
  doc2.episodes[1].text = "The storm came in at dusk.";
  doc2.episodes[1].status = { status: "published", publishedAt: 1764500000000 };
  const snap2 = { ...snapshot, [KEYS.series]: raw(KEYS.series, doc2) };
  const b2 = buildBackup(snap2, { exportedAt: at });
  check(show(b2.keys[KEYS.series]) === show(doc2) && b2.keys[KEYS.episode] === "A newer opening, five words." && b2.keys[KEYS.episodes][0].status === "complete" && b2.summary.words === 11,
    "with a stored document, the file holds it as stored and the older keys as a copy of its first episode (a published later episode reads complete there)", show({ ep: b2.keys[KEYS.episode], planned: b2.keys[KEYS.episodes], words: b2.summary.words }));
  const badDoc = buildBackup({ ...snapshot, [KEYS.series]: '{"schema":2,"episodes":[]}' }, { exportedAt: at });
  check(!(KEYS.series in badDoc.keys) && badDoc.keys[KEYS.episode] === text && badDoc.warnings.some((w) => /Episodes could not be read/.test(w)),
    "a stored document that is damaged is left out with a warning, and the older keys go in as they are stored", show(badDoc.warnings));
  const emptyB = buildBackup({}, { exportedAt: at });
  check(show(emptyB.keys) === "{}" && emptyB.warnings.length === 0, "an empty browser backs up nothing: keys is {} (no episodes document is made up)", show(emptyB.keys));
  const notesOnly = buildBackup({ [KEYS.notes]: "Just a note." }, { exportedAt: at });
  check(show(Object.keys(notesOnly.keys)) === show([KEYS.notes]), "a browser with notes but no episodes backs up the notes only", show(Object.keys(notesOnly.keys)));
  const plannedOnly = buildBackup({ [KEYS.episodes]: raw(KEYS.episodes, [{ id: "e2", n: 2, title: "Planned" }]) }, { exportedAt: at });
  check(validateDoc(plannedOnly.keys[KEYS.series]).length === 0 && plannedOnly.keys[KEYS.series].episodes.length === 2, "planned records alone are enough to back up the migrated document");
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
  check(!restorePlan(back.data).some(([k]) => LEGACY.includes(k)) && restorePlan(back.data).some(([k]) => k === KEYS.series),
    "a restore writes the episodes document and never the older episode keys", show(restorePlan(back.data).map(([k]) => k)));
  // Schema 2 round trip: a browser that stores the document gets back exactly the raw values it stored.
  const back2 = parseBackup(b2.text);
  const restored = {};
  for (const [k, v] of restorePlan(back2.data)) if (v !== null) restored[k] = serialize(k, v).raw;
  const restorableOnly = Object.fromEntries(Object.entries(snap2).filter(([k]) => RESTORABLE.includes(k)));
  check(back2.ok && back2.data.schema === 2 && show(restored) === show(Object.fromEntries(Object.keys(restored).map((k) => [k, restorableOnly[k]]))) && Object.keys(restored).length === Object.keys(restorableOnly).length,
    "round trip (schema 2): restoring the backup writes back exactly the raw values that were stored, the document included", show(Object.keys(restored)));
  check(parseBackup("﻿" + b.text).ok, "a file saved with a byte order mark still reads");

  // ---------- parseBackup: a schema 1 file restores through the migration ----------
  const v1 = { schema: 1, app: "storyline", exportedAt: at.toISOString(), summary: { title: "x" }, keys: {
    [KEYS.episode]: text, [KEYS.episodeTitle]: "The Letter", [KEYS.episodeStatus]: { status: "published", publishedAt: 1764400000000 }, [KEYS.plan]: plan,
    [KEYS.episodes]: [{ id: "e3", n: 3, title: "Third", beat: "", arc: 2, status: "drafting" }, { id: "e2", n: 2, title: "The Storm", beat: "b", arc: 0, status: "planned" }],
    [KEYS.aiReviewStatus]: { "i-1": { status: "fixed", sig: "abc" } }, [KEYS.notes]: "Old notes." } };
  const p1 = parseBackup(JSON.stringify(v1));
  const d1 = p1.ok ? p1.data.keys[KEYS.series] : null;
  check(p1.ok && validateDoc(d1).length === 0 && d1.episodes.map((e) => e.title).join("|") === "The Letter|The Storm|Third" && d1.episodes[0].text === text
    && d1.episodes[0].status.status === "published" && d1.episodes[0].plan.idea.title === "A Door Left Open" && d1.episodes[0].aiReview.decisions["i-1"].sig === "abc" && d1.episodes[2].arc === 2,
    "a schema 1 file migrates into the document: episode 1 with its text, status, plan and review decisions, then the planned episodes in order", show(d1 && d1.episodes.map((e) => [e.id, e.title, e.status.status])));
  const plan1 = restorePlan(p1.data);
  check(plan1.find(([k]) => k === KEYS.series)?.[1] === d1 && !plan1.some(([k]) => LEGACY.includes(k)) && plan1.find(([k]) => k === KEYS.notes)?.[1] === "Old notes.",
    "a schema 1 restore writes the migrated document and the other keys, and none of the older episode keys", show(plan1.map(([k]) => k)));
  check(p1.data.summary.words === 9 && p1.data.summary.episodes === 3, "a schema 1 file's summary counts its migrated episodes", show(p1.data.summary));
  const v1bare = parseBackup(JSON.stringify({ schema: 1, app: "storyline", exportedAt: at.toISOString(), keys: { [KEYS.notes]: "only notes" } }));
  const bareDoc = v1bare.ok ? v1bare.data.keys[KEYS.series] : null;
  check(v1bare.ok && bareDoc.episodes.length === 1 && bareDoc.episodes[0].text === "" && validateDoc(bareDoc).length === 0,
    "a schema 1 file without episode keys restores one empty episode, as Episode 1 was emptied before", show(bareDoc));
  const damagedDoc = JSON.parse(b2.text);
  damagedDoc.keys[KEYS.series] = { schema: 2, episodes: [{ id: "" }] };
  const pd = parseBackup(JSON.stringify(damagedDoc));
  check(pd.ok && pd.data.skipped.includes(KEYS.series) && !(KEYS.series in pd.data.keys) && !restorePlan(pd.data).some(([k]) => k === KEYS.series)
    && pd.warnings.some((w) => /Episodes is not restored/.test(w)),
    "a damaged document in a file is skipped and not rebuilt from the older keys: the writer's current episodes stay", show(pd.warnings));

  // ---------- parseBackup: damaged and foreign files ----------
  const notJson = parseBackup('{"schema": 1, "app": "storyline", "keys": {');
  check(!notJson.ok && /not valid JSON/.test(notJson.errors[0]) && notJson.data === null, "a malformed file is refused as not valid JSON", show(notJson.errors));
  check(!parseBackup("").ok && !parseBackup("   ").ok && !parseBackup(null).ok, "an empty file is refused");
  const notOurs = parseBackup(JSON.stringify({ schema: 1, app: "sherpa", keys: {} }));
  check(!notOurs.ok && /not a Storyline backup/.test(notOurs.errors[0]), "a file from another app is refused", show(notOurs.errors));
  check(!parseBackup("[1,2,3]").ok && !parseBackup('"hello"').ok, "JSON that is not an object is refused");
  const newer = parseBackup(JSON.stringify({ ...JSON.parse(b.text), schema: 3 }));
  check(!newer.ok && /newer Storyline \(schema 3\)/.test(newer.errors[0]) && /Nothing was changed/.test(newer.errors[0]), "a newer schema is refused with a clear message", show(newer.errors));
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
  check(m.warnings.some((w) => /Episode plan \(before multi-episode\) is not restored \(plan\.idea\.title must be non-empty text/.test(w)) && m.warnings.filter((w) => /ignored/.test(w)).length === 2,
    "warnings name what was skipped (with the connector's plan rule) and what was ignored", show(m.warnings));
  const plannedSkipped = restorePlan(m.data);
  check(!plannedSkipped.some(([k]) => k === KEYS.plan || k === KEYS.episode) && plannedSkipped.find(([k]) => k === KEYS.notes)[1] === "Remember the gull.",
    "a restore leaves skipped keys alone (the writer's current value stays)");
  const noDate = parseBackup(JSON.stringify({ schema: 1, app: "storyline", keys: { [KEYS.notes]: "n" } }));
  check(noDate.ok && noDate.warnings.some((w) => /does not say when/.test(w)), "a backup without a date still restores, with a warning");

  // ---------- diffBackup ----------
  const longer = JSON.parse(JSON.stringify(b.keys[KEYS.series]));
  longer.episodes[0].text = text + " She waited for an answer that never came.";
  const nowKeys = { ...b.keys, [KEYS.series]: longer, [KEYS.voice]: "v-ana", [KEYS.recentChats]: [{ idea: "x", title: "X" }] };
  delete nowKeys[KEYS.notes];
  const d = diffBackup(nowKeys, back.data);
  check(d.words.current === 17 && d.words.incoming === 9 && d.words.delta === -8, "the diff gives the word count now, in the backup, and the difference", show(d.words));
  check(d.changed.includes("Episodes") && d.added.includes("Notes") && d.removed.includes("Recent chats") && d.unchanged > 0 && !d.changed.some((l) => /before multi-episode/.test(l)),
    "the diff lists what is replaced, added back and removed, and never the older episode keys", show({ changed: d.changed, added: d.added, removed: d.removed }));
  check(d.lines[0] === "Episode 1: 17 words now, 9 in the backup (8 fewer)." && d.lines[1] === "Episode 2: 0 words now, 0 in the backup (no change)."
    && d.lines.includes("Episodes: 2 now, 2 in the backup.") && d.lines.some((l) => l.startsWith("Removed (not in the backup): Recent chats")),
    "the diff's lines read plainly, one per episode", show(d.lines));
  const three = JSON.parse(JSON.stringify(doc2));
  three.episodes.push({ ...three.episodes[1], id: "e9", text: "One two three." });
  const dd = diffBackup({ ...b.keys }, { keys: { [KEYS.series]: three }, skipped: [] });
  check(dd.lines[0] === "Episode 1: 9 words now, 5 in the backup (4 fewer)." && dd.lines[1] === "Episode 2: 0 words now, 6 in the backup (6 more)." && dd.lines[2] === "Episode 3: not here now, 3 words in the backup."
    && dd.lines[3] === "Episodes: 2 now, 3 in the backup.", "an episode only the backup has reads as not here now", show(dd.lines));
  const fewer = diffBackup({ [KEYS.series]: three }, { keys: { ...b.keys }, skipped: [] });
  check(fewer.lines[2] === "Episode 3: 3 words now, not in the backup.", "an episode only the studio has reads as not in the backup", show(fewer.lines));
  const keptDoc = diffBackup({ [KEYS.series]: three }, { keys: { [KEYS.notes]: "n", [KEYS.episode]: "x" }, skipped: [KEYS.series] });
  check(keptDoc.lines[0] === "Episode 1: 5 words now, 5 in the backup (no change)." && keptDoc.lines.includes("Episodes: 3 now, 3 in the backup.") && !keptDoc.removed.includes("Episodes"),
    "a damaged document in the backup leaves the episodes as they are, and the lines say so", show(keptDoc.lines));

  // ---------- the contest brief (storyline-contest) travels like the rest of the writer's work ----------
  const contestBrief = { name: "The Billionaire Next Door", genre: "Drama", dates: { opens: "2026-10-29", joinBy: "2026-12-29", wordsBy: "2027-01-29", results: null }, prizes: ["1st $2,000"] };
  const withBrief = buildBackup({ ...snap2, [KEYS.contest]: raw(KEYS.contest, contestBrief) }, { exportedAt: at });
  const briefBack = parseBackup(withBrief.text);
  check(show(withBrief.keys[KEYS.contest]) === show(contestBrief) && briefBack.ok && restorePlan(briefBack.data).some(([k, v]) => k === KEYS.contest && show(v) === show(contestBrief)),
    "a backup carries the contest brief as stored, and a restore writes it back", show(withBrief.keys[KEYS.contest]));
  const briefDiff = diffBackup({ ...b2.keys, [KEYS.contest]: contestBrief }, back2.data);
  check(briefDiff.kept.includes("Contest brief") && !briefDiff.removed.includes("Contest brief") && !briefDiff.lines.some((l) => l.startsWith("Removed")) && diffBackup(b2.keys, briefBack.data).added.includes("Contest brief"),
    "the restore diff lists the contest brief as kept (not removed) when the backup lacks it, and as added when the backup brings it", show({ kept: briefDiff.kept, removed: briefDiff.removed }));
  const olderPlan = restorePlan(back2.data);
  check(!olderPlan.some(([k]) => k === KEYS.contest) && olderPlan.some(([k, v]) => k === KEYS.recentChats && v === null),
    "restoring a backup made before the contest brief existed leaves the saved brief alone (no write, no remove)", show(olderPlan.map(([k, v]) => [k, v === null ? "remove" : "write"])));
  const damagedBrief = parseBackup(JSON.stringify({ ...JSON.parse(withBrief.text), keys: { ...JSON.parse(withBrief.text).keys, [KEYS.contest]: "not a brief" } }));
  check(damagedBrief.ok && damagedBrief.warnings.some((w) => /^Contest brief is not restored \(the contest brief must be an object\)/.test(w)) && !restorePlan(damagedBrief.data).some(([k]) => k === KEYS.contest),
    "a hand-damaged contest brief in a backup is not restored, with a warning, and the current one stays", show(damagedBrief.warnings));

  // ---------- keys a restore keeps when the backup lacks them ----------
  check(KEEP_IF_ABSENT.has(KEYS.storyboardPrev) && KEEP_IF_ABSENT.has(KEYS.demoUser) && KEEP_IF_ABSENT.has(KEYS.voice) && KEEP_IF_ABSENT.has(KEYS.contest) && KEEP_IF_ABSENT.size === 4,
    "the keep-if-absent set is the previous storyboard, your name, the narrator voice and the contest brief");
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
  check(okRes.ok && JSON.parse(okRun.m.get(KEYS.series)).episodes[0].text === text && okRun.m.get(KEYS.episode) === "Mine, newer." && okRun.m.get(KEYS.assistantLink) === "0" && !okRun.m.has(KEYS.recentChats),
    "a restore whose writes all land writes the backup's document, leaves the older episode key alone, turns the link off and removes what the backup lacks", show(okRes));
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
  const stuckRun = fake(start, { refuse: [KEYS.bible], refuseRaw: [KEYS.notes] });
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
