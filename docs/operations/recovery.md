---
title: Recovering your writing
type: operation
created: 2026-11-30
updated: 2026-12-29
sources:
  - code: mcp/storyline-mcp.mjs
  - code: mcp/restore.mjs
  - code: mcp/history.mjs
  - code: mcp/file-lock.mjs
  - code: app/assistant-link.js
  - code: app/backup.jsx
  - code: app/lib/backup.mjs
verified_at: a399ffa
---

# Recovering your writing

This page is for you, the writer, when something you wrote has gone missing or looks wrong. Each scenario says when
it applies, what to check first, the steps, and how to tell it worked. The sentences in quotes are what you type to
Claude (the assistant attached to Storyline); type them as shown, with your own dates and numbers.

> ⚠️ **A restore brings back the ledger only when you name it.** Character and power state and open threads (the
> STATE tab, `ledger`) are a restore part since [[0005-ledger-restore-part]], but not a default one: "Dry-run a restore
> from snapshot 2026-11-29." leaves them as they are. Say "the ledger" to bring them back (scenario 8).
> The contest brief (`contest`) and the publish progress (`publishProgress`) are never restored: only the studio writes them.

Why the studio works this way (which copy wins, and when) is in
`docs/decisions/0001-rule-of-truth-for-series-data.md`; the rule itself is in [[running]], "Where your writing lives".

## Before anything else

- **Stop writing in the studio** until you have checked. Every save makes a new copy and can push an older one out.
- **Make a backup of what you have now**, even if it looks wrong: in the studio, open the Dashboard, find **Backup**,
  and press **Download backup (.json)**. The file lands in your Downloads folder as
  `storyline-backup-YYYY-MM-DD-HHMM.json`.
- **Open the connector's folder** to see its files: press Windows key + R, type `%USERPROFILE%\.storyline` and press
  Enter. (If you set `STORYLINE_DATA`, it is that folder instead.)

## The connector's files

All of these sit in `%USERPROFILE%\.storyline\`. "The connector" is the small program Claude starts to read and edit
your series (`mcp/storyline-mcp.mjs`).

| File | What it is | What writes it, and when | How long it is kept |
|---|---|---|---|
| `series.json` | Your series as the connector holds it now: every episode (its text, title, plan and co-writer review) and which one is current, the storyboard, the story bible, the ledger (character and power state and open threads), the contest brief, the publish progress (published words and episodes as the studio last sent them), the open draft request, and inside it `history`, the last 20 earlier versions: the newest a copy of the whole series, each older one stored as the changes from the version after it (a restore rebuilds it whole; [[0008-history-as-changes]]) | Every save: each change Claude makes, each save the studio sends over the link, each restore | Always; it is the current copy. Its `history` keeps 20 entries, newest first |
| `series.bak` | `series.json` as it was just before the latest save | Copied before every save | Until the next save replaces it (one copy only) |
| `snapshots/series-YYYY-MM-DD.json` | `series.json` as it was before the first save of that day (this computer's date) | Copied at the first save of each day | The newest 14 are kept; older ones are deleted at the next day's first save |
| `series.corrupt-<time>.json` | A `series.json` that was damaged (failed to parse as a series), moved aside untouched; never directly restorable (see scenario 3) | The connector, the moment it finds the damage; it then starts a blank series | Never deleted by the connector; delete it yourself once you are sure |
| `series.pre-restore-<time>.json` | A full copy of `series.json` taken just before a restore through Claude | Every real restore (`restore_series`), before it changes anything | Never deleted by the connector; delete old ones yourself |
| `series.pre-migration-<time>.json` | `series.json` byte for byte as it was before the connector moved it to episodes (a file saved with one episode's text and title at the top) | The connector, once, the first time it reads such a file, before it rewrites it | Never deleted by the connector; restorable through its `file:` id (`list_restore_points` lists it) |
| `series.pre-recovery-<time>.json` | `series.json` byte for byte as it was before the connector moved words an older connector left outside the episodes (a `title` or `text` at the top) into an episode of their own | The connector, the first time it reads such a file, before it rewrites it | Never deleted by the connector; restorable through its `file:` id (`list_restore_points` lists it) |
| `series.pre-history-<time>.json` | `series.json` byte for byte as it was before the connector first stored its history as changes (a file whose 20 history entries were each the whole series; for a 100,000-word series, about 19 MB) | The connector, once, at the first save after the update, before it rewrites the file | Never deleted by the connector; its series is restorable through its `file:` id (`list_restore_points` lists it as `pre-history`); its history entries are the `history:` points of `series.json` |
| `series.lock` | A small file that says a connector is saving right now (its process number and the time) | Every save, for the moment it takes, then removed | Removed by the connector when the save ends; one older than 10 seconds was left by a connector that stopped mid-save, and the next save removes it |
| `series.lock.<pid>-<hex>.stale` | A `series.lock` older than 10 seconds that a connector moved aside to check it before removing it (`<pid>` is that connector's process number, `<hex>` eight random letters and digits) | A connector, when it finds a stale `series.lock` | Removed at once by that connector; one left behind (the connector stopped in between) and older than 10 seconds is removed the next time a connector starts, which logs its name |
| `series.lock.<pid>-<hex>.probe` | An empty file a connector creates for a moment to tell whether the folder takes new files at all (only when it could not create `series.lock`) | A connector, when `series.lock` is refused | Removed at once; one left behind and older than 10 seconds is removed the next time a connector starts, which logs its name |

`<time>` is when it happened, in world time (UTC), with `-` in place of `:`, for example
`2026-11-30T10-15-30.123Z`. A `series.json.<number>.tmp` (the number is the saving connector's process) may appear
for a moment during a save; ignore it.

**Several Claude windows on one series.** Each Claude window that uses Storyline runs its own connector, and all of
them save the same `series.json`. Each save takes `series.lock` first, so two windows never write over each other's
change: one waits for the other, usually for a few thousandths of a second. If one waits more than 5 seconds, the save
is refused and nothing is changed: the studio shows the link as waiting and sends your words again at a later check,
and Claude answers "Another assistant is saving the series; try again in a moment. Nothing was changed." Ask Claude to
try again. If it keeps happening for more than 10 seconds, a connector has hung: quit the Claude windows you are not
using. You never need to delete `series.lock` yourself; one older than 10 seconds is cleared by the next save.
A save can also wait for another program that has `series.json` open (an antivirus scan, a backup or sync tool such
as OneDrive or Dropbox): the connector tries again for about a second and a half. If the file is still held, nothing
is saved: the studio shows the link as waiting and sends your words again at a later check, and Claude answers
"Another program has the series file open, so it could not be replaced; try again in a moment. Nothing was changed."
If that keeps happening, close the program that has the file open, or keep the folder out of its reach.

After updating the connector, quit every Claude window that was open before the update. A connector from before the
history was stored as changes does not take `series.lock`, so it can still write over a change another window just
made, and it lists only the newest history entry: the older ones are stored as changes it does not read, so it can
neither restore from them nor misread them (ask a window opened after the update to restore those). A connector process started
from the older code (before episodes) can keep running in one, and once `series.json` holds episodes, whatever it
writes lands at the top of the file as `title` and `text`. The new connector recovers those words the next time it
reads the file: it first copies the file to `series.pre-recovery-<time>.json`, then adds an episode at the end titled
"Recovered from older connector" (or with the title the older connector gave, if any) holding them, removes the two
fields and records the recovery in `history`; the version goes up by one, so the studio picks the new episode up at
its next check. Nothing else changes, and a file with nothing left over is never rewritten. If the copy can't be
written (the folder is read-only or the disk is full), `series.json` is left exactly as it is, the words still show as
that episode, and every save is refused with a message saying why, until the folder is writable again. Each further
write from an old window adds another recovered episode, so quit those windows; then move or merge the words where
they belong and remove the extra episode on the series map.

## What to say to Claude

| You want | Type | What Claude does |
|---|---|---|
| See every earlier state | "List the restore points." | `list_restore_points`: the series now first, then every point newest first, with its id, version, title, how many episodes and their words, story bible entries and plan scenes |
| See what a restore would change | "Dry-run a restore from snapshot 2026-11-29." | `restore_series` with `dry_run`: shows the words, title, bible entries and scenes before and after; writes nothing |
| Restore it | "RESTORE from snapshot 2026-11-29 at version 57." | `restore_series` with `confirm: "RESTORE"` at version 57; answers with the new version and the undo |
| Restore one part only | "Dry-run a restore of only the title from history version 55." | the same, with `parts: ["title"]` (parts are text, title, plan of the current episode; board, bible, ledger; episodes; episode:<id>) |
| Restore the STATE ledger | "Dry-run a restore of only the ledger from history version 55." | `parts: ["ledger"]`: character and power state and open threads as the source had them, less rows naming episodes the series will not have, half-typed cards and rows over the row caps (the summary counts them); see scenario 8 |
| Restore one episode | "Dry-run a restore of only episode 2 from history version 55." | the same, with `parts: ["episode:<its id>"]` (Claude reads the id from `list_episodes`): that episode is put back in its place, or added at the end if it was removed; the others stay |
| Restore every episode | "Dry-run a restore of all the episodes from snapshot 2026-11-29." | `parts: ["episodes"]`: the whole list of episodes as the source had it, in its order |
| Restore from a history entry | "Dry-run a restore from history version 55." | source `history:55` |
| Restore from the previous save | "Dry-run a restore from the bak." | source `bak` |
| Restore from a file | "Dry-run a restore from the file C:\Users\you\Downloads\storyline-backup-2026-11-29-0905.json." | source `file:<that path>`; a studio backup or a connector series file, on this computer (a network path such as `\\server\share` is refused: copy the file first) |
| Undo a restore | "Undo the last restore." then "RESTORE from pre-restore 2026-11-30T10-15-30.123Z at version 58." | source `pre-restore:<time>`, which the restore's answer named (with `parts`, when the restore named parts: the answer's sentence says them) |
| Check where things stand | "Read my series and tell me the version, title and word count." | `get_series` |

Claude must show you a dry run first and restores only after you type the word **RESTORE**. It never restores on its
own. The version in your RESTORE sentence must be the current one (the dry run and the list show it); if the series
changed since, Claude is refused, tells you the new version, and you look at a fresh dry run.

## 1. Your text vanished after the assistant edited

**When this happens:** Claude wrote, replaced or edited the episode, and words of yours are gone.

**What to check first:**

1. In the editor, open **Notes**. If you were typing while Claude changed the story, your text and title were copied
   there, under "Your text before the assistant's change (time):" and "Title before the assistant's change: ...".
   Copy them back from Notes if that is all you need. The same copy is made when two tabs of the studio saved the same
   episode's text or title: the earlier tab's value is in Notes as "Episode N text saved in another tab, replaced by
   this tab's (time): ...", so look there too ([[0006-two-tab-document-merge]]).
2. Make a backup of what you have now (see "Before anything else").

**Steps:**

1. Type: "List the restore points."
2. Find the newest point from before Claude's edit: a `history` entry whose `by` is `writer`, or `bak` (the save just
   before the latest one). Note its id and the current version (the first line, `current`).
3. Type: "Dry-run a restore from history version 55." (with that entry's number). Read the summary: the words now and
   after, and what is replaced.
4. If it is right, type: "RESTORE from history version 55 at version 57." (57 being the current version).
5. Claude answers with the new version and a sentence like "The writer can undo this with restore_series
   source=pre-restore:2026-11-30T10-15-30.123Z." Keep that time.

**How to confirm it worked:** with the link on, the editor shows the restored text within a few seconds (the top bar
says ASSISTANT LINKED). If you had typed anything new meanwhile, it is in Notes. Type "List the restore points." and
the newest `history` entry's note reads "restored from history:55".

## 2. The browser's storage was cleared, or you are in a different browser or at a different address

**When this happens:** the studio opens empty, or shows an old story. Each browser keeps its own copy, and so does
each address: `http://127.0.0.1:3000` and `http://localhost:3000` are two different stores, and a private window
keeps none after it closes.

**What to check first:**

1. The address bar. Go back to the address you normally use (Open Studio.cmd opens
   `http://127.0.0.1:3000/create/dashboard/`) and the browser you normally use. If your story is there, nothing is
   lost.
2. Your Downloads folder for a `storyline-backup-...json` file.

**Steps (from a backup file, the fullest recovery):**

1. Dashboard, **Backup**, **Restore from backup**, and pick the newest backup file.
2. Read what would change. Leave **Turn the assistant link off before restoring (recommended)** ticked if it shows.
   A backup made before the Contest brief existed leaves a brief you saved since as it is (the preview says "Kept as
   they are (not in the backup): Contest brief."); a backup that holds a brief replaces the saved one.
3. Type `RESTORE` in the box and confirm.

**Steps (with no backup file, from the connector):**

1. In the editor, open the ⋮ menu, choose **Connect AI assistant** and turn the switch on.
2. The editor shows the connector's copy: every episode's text and title (episodes the browser lost are added back,
   with their plans), the open episode's plan, the story bible, the storyboard and the co-writer review. A browser
   that starts empty has a blank first episode of its own (no text, no plan, the default title): on this first link it
   is dropped, the connector's episodes take its place in the connector's order, and the editor reopens on the
   connector's current episode. A first episode with any text, a plan or a title you gave it is never dropped: it is
   kept and sent, and the connector's episodes are added beside it.
3. Notes, story settings, ownership, each episode's published status, beat and arc, the narrator voice and your review
   decisions are not in the connector; only a backup file has them. Your Contest brief is: a browser with no brief of
   its own takes the one the connector holds (the brief the studio last sent) at this first link.

**How to confirm it worked:** the Dashboard shows your story's title and word count, and the editor shows your text.
Make a fresh backup straight away.

## 3. The connector says the file was quarantined (series.corrupt-...)

**When this happens:** Claude or the connector's log says `series.json` "is not valid JSON" or "has no version
number" and "was moved to ...series.corrupt-<time>.json and a blank series started". Claude now sees an empty series.

**Read this first:** a file the connector quarantined is never directly restorable. It was moved aside because it failed
to parse (cut off, empty, or not a series), so the connector cannot read it as it stands. The real routes back are
`series.bak`, the newest snapshot, or a browser backup file. A hand-repaired copy of the quarantined file can be used
too, through `file:<path>` (see step 4).

**What to check first:**

1. Act before more saves: the first save after this leaves `series.bak` alone (there was no file to copy), but the
   second replaces it with whatever the first save wrote.
2. If the studio is open with the link on and still shows your story, it sends your copy to the blank connector by
   itself (the connector is at version 0, so your words win). Check: "Read my series and tell me the version, title
   and word count."

**Steps:**

1. Type: "List the restore points."
2. Look at the `corrupt` line. It always says it failed to parse and is usable only through `file:<path>` after
   repair. It is listed as unreadable with the reason when it still cannot be read (the usual case). It shows
   `usable: true` only if the file turns out to be a studio browser backup that was copied over `series.json`.
3. Pick the newest usable point that holds your story: `bak`, else the newest snapshot, else a browser backup file
   (Downloads, `storyline-backup-...json`). Do not pick the corrupt file unless step 4 applies.
4. Only if you repaired a copy of the quarantined file by hand (copy it elsewhere first, fix it so it is valid JSON
   with a `version` number, and keep the original): "Dry-run a restore from the file `C:\Users\you\Documents\repaired.json`."
5. Type: "Dry-run a restore from the bak." (or the point you picked), read it, then "RESTORE from the bak at version
   0." (use the current version the list shows: 0 right after the quarantine, higher once anything was saved).

**How to confirm it worked:** "Read my series and tell me the version, title and word count." shows your title and
words. Keep the `series.corrupt-...json` file until you are sure, then delete it yourself.

## 4. Go back to the start of today (or of yesterday)

**When this happens:** today's work went wrong and you want the series as it was at the start of the day.

**What to check first:** `snapshots/series-<date>.json` holds the series as it was before the first save of that
date, so **today's snapshot is the state at the start of today**. Today is 2026-11-30 in the examples below; use your
computer's date. Yesterday's snapshot (`series-2026-11-29.json`) is for "yesterday's work went wrong": it is the state
at the start of yesterday, and restoring it also throws away everything you did today. Make a backup of what you have
now.

**Steps:**

1. Type: "List the restore points." Find `snapshot:2026-11-30` (today's date) and the current version.
2. Type: "Dry-run a restore from snapshot 2026-11-30."
3. Read the summary. To bring back only some parts, say so: "Dry-run a restore of only the text and title from
   snapshot 2026-11-30."
4. Type: "RESTORE from snapshot 2026-11-30 at version 57."

**How to confirm it worked:** Claude's answer says `restored: true`, the new version, and the pre-restore file it kept.
The editor shows the restored text at its next check.

## 5. Undo a restore

**When this happens:** a restore brought back the wrong thing.

**What to check first:** the restore's answer named the undo, for example `restore_series
source=pre-restore:2026-11-30T10-15-30.123Z`. If you lost it, "List the restore points." shows every `pre-restore`
point, newest first.

**Steps:**

1. Type: "Undo the last restore." Claude dry-runs the newest pre-restore point and shows the summary.
2. Type: "RESTORE from pre-restore 2026-11-30T10-15-30.123Z at version 58."

**How to confirm it worked:** the text, title, board (storyboard), bible and plan are back as they were before the
restore: those five parts, and only those. **The open draft request is not restored by undo**: a restore clears it (the
dry run says so, "The open draft request (id ...) will be cleared; undo does not bring it back."), and the undo does
not bring it back. If you need it, ask Claude for the draft again. The undo is itself a restore, so it kept its own
pre-restore copy: you can undo the undo the same way. An undo takes the default parts, so if the restore you are undoing
was of `episodes`, `episode:<id>` or `ledger`, name the same parts in the undo ("RESTORE all the episodes from pre-restore
...", "RESTORE the ledger from pre-restore ..."). Claude's answer to a restore that named parts says them in the undo
sentence (`restore_series source=pre-restore:<time> parts=["ledger"]`); follow it as given.

## 6. Move the studio to a new computer

**When this happens:** you are changing computers.

**What to check first:** Node.js 22.13 or newer on the new computer (`node --version` in a terminal; `package.json` `engines`).

**Steps:**

1. On the old computer: Dashboard, **Backup**, **Download backup (.json)**.
2. On the old computer: copy the whole `%USERPROFILE%\.storyline` folder (series.json and everything beside it) to a
   USB stick or cloud folder.
3. On the new computer: get the project (clone the repository from GitHub), then in its folder run `npm install` and
   `npm run build`.
4. Register the connector with Claude again, with the new folder's path (`mcp/README.md`, "Set it up once").
5. Put the copied `.storyline` folder at `%USERPROFILE%\.storyline` on the new computer.
6. Open the studio (Open Studio.cmd) at the same address as before, `http://127.0.0.1:3000/create/dashboard/`.
7. Dashboard, **Backup**, **Restore from backup**, pick the file from step 1, leave the link-off box ticked, type
   `RESTORE`.
8. In the editor, turn the assistant link on.

**How to confirm it worked:** the Dashboard shows your story, the top bar says ASSISTANT LINKED, and "Read my series
and tell me the version, title and word count." matches the editor. If the two copies differed, the connector's is
shown and yours is in Notes.

## 7. Move a story between the browser and the connector

### 7a. Restore the connector from a browser backup file

**When this happens:** the connector's file is lost or wrong, and you have a studio backup file.

**Steps:**

1. Type: "List the restore points." to see the current version.
2. Type: "Dry-run a restore from the file C:\Users\you\Downloads\storyline-backup-2026-11-29-0905.json." (the full
   path of the file). By default the current episode's text, title and plan, the storyboard and the story bible are
   taken. A schema 2 backup (from the multi-episode studio) holds every episode: to bring them all back, ask for "all
   the episodes" (`parts: ["episodes"]`), or one with `episode:<id>`. A schema 1 backup reads as one episode. The
   summary lists the rest (notes, settings, status and so on) as ignored, because the connector does not keep them. The
   backup's STATE ledger is read but comes back only when you ask for it ("... of all the episodes and the ledger ...",
   scenario 8).
3. Type: "RESTORE from the file C:\Users\you\Downloads\storyline-backup-2026-11-29-0905.json at version 12."

**How to confirm it worked:** "Read my series and tell me the version, title and word count." matches the backup.

### 7b. Restore the browser from a connector file (through the link)

**When this happens:** the browser's copy is lost or wrong, and the connector holds the story (now, or in one of its
restore points).

**Steps:**

1. Make a backup of the browser's copy first (Dashboard, **Download backup (.json)**).
2. If the story you want is an older connector state, restore the connector to it first (scenario 4 or 1).
3. In the editor, turn the assistant link on (⋮, **Connect AI assistant**). If it is already on, wait a few seconds.
4. The editor shows the connector's copy. Words of yours it did not have go to Notes.

**How to confirm it worked:** the editor shows the connector's text and title, and the top bar says ASSISTANT LINKED.

> ⚠️ A restore in the browser while the link is on is replaced by the connector's copy at the next link, because
> with the link on the connector's version wins. The browser's restore panel turns the link off first (the ticked
> box); leave it ticked unless you mean the connector's copy to win.

> ⚠️ A restore through Claude raises the version, so an open editor takes the restored copy at its next check (about
> a second) and puts any words you typed meanwhile into Notes. Stop typing before you say RESTORE.

> ⚠️ `series.bak` is replaced at every save, and the connector keeps only 20 history entries and 14 daily snapshots.
> When you need an older state, restore it before more saves push it out; the pre-restore copies and your own backup
> files are never pruned.

## 8. Bring back the STATE ledger

**When this happens:** the STATE tab's character and power state or open threads are wrong or gone (a card removed by
mistake, a cleared ledger), and an earlier state of the series still had them.

**What to check first:**

1. Make a backup of what you have now (see "Before anything else").
2. Type: "List the restore points." Each point lists its `parts`, and every point lists `ledger`: a point saved before
   ledgers existed, or before you typed any STATE card, has an empty ledger, and restoring it clears yours (the dry run
   says so, "... now, none after."). Pick a point from when the cards were as you want them. Note its id and the
   current version (the first line, `current`).

**Steps:**

1. Type: "Dry-run a restore of only the ledger from history version 55." (with that entry's number). Read the summary.
   The line "Ledger: 1 state row now, 3 state rows and 2 threads after." gives the rows before and after. A line such as
   "2 state rows and 1 thread name episodes that will not exist and are left out." means those rows named episodes the
   series no longer has; "... are over the row caps ..." means an episode would have had more than 6 state rows or 3
   threads. Either way those rows are not brought back.
2. If it is right, type: "RESTORE the ledger from history version 55 at version 57." (57 being the current version).
3. Claude answers with the new version and the undo sentence. Keep the time it names.

To bring back the episodes and the ledger together, from the same point: "Dry-run a restore of all the episodes and the
ledger from snapshot 2026-11-29.", then "RESTORE all the episodes and the ledger from snapshot 2026-11-29 at version 57."
Rows naming an episode the restored list does not have are left out, and the summary says how many.

From a studio backup file: "Dry-run a restore of only the ledger from the file
C:\Users\you\Downloads\storyline-backup-2026-11-29-0905.json." A backup's half-typed cards (a state with no name or text, a
thread with no description) are left out, and the summary says so ("1 state row and 1 thread are unfinished and are left
out."); the finished cards come back. A point whose ledger was empty brings back none: the summary reads "Ledger: 3 state
rows and 2 threads now, none after." and the restore clears the ledger; so does a point saved before ledgers existed. If
the dry run says the source's ledger can't be restored, it names the problem (a repeated state or thread id, a card over
its length limit); the part is refused whole.

**How to confirm it worked:** with the link on, the STATE tab shows the restored cards at the editor's next check (a few
seconds). Cards the restore took away go from the tab too; a half-typed card that was only in this browser stays. Type
"List the restore points." and the newest `history` entry's note reads "restored from history:55".

> ⚠️ **Undo a ledger restore by naming the ledger.** "Undo the last restore." takes the default parts, which leave the
> ledger alone: say "RESTORE the ledger from pre-restore 2026-11-30T10-15-30.123Z at version 58." (Claude's answer to the
> ledger restore gives this as `restore_series source=pre-restore:2026-11-30T10-15-30.123Z parts=["ledger"]`.) This works
> on every series, including one that never had a ledger: its copy has no ledger, which is an empty one, so the undo
> clears the restored rows again (its dry run reads "Ledger: 3 state rows and 2 threads now, none after."). An undo
> brings back only rows the connector can keep: rows naming episodes that no longer exist stay out (the dry run counts
> them), and the pre-restore copy still holds them if you want to copy one back by hand.

> ⚠️ **A restore of the episodes alone does not tidy the ledger.** Rows naming an episode the restore removed stay; the
> drafter's packet ignores them and the STATE tab keeps them unsent. Name the ledger as well ("all the episodes and the
> ledger") to have them left out.
