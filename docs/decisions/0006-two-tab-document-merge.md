---
title: "0006: Two tabs of one browser merge by episode and field, and Notes by appending"
type: decision
created: 2026-12-29
updated: 2026-12-29
sources:
  - code: app/lib/doc-merge.mjs
  - code: app/store.js
  - code: app/create/episode/page.jsx
  - code: app/lib/series-doc.mjs
  - code: app/lib/store-core.mjs
verified_at: 90c1161
---

# 0006: Two tabs of one browser merge by episode and field, and Notes by appending

## Status

Accepted, 2026-12-29, built on branch `fix/two-tab-document-merge` and merged as PR #35 (a399ffa; plan
`docs/plans/2026-12-29-two-tab-merge/plan.md`).
It refines [[0001-rule-of-truth-for-series-data]] inside the browser and changes nothing between the browser and the
connector.

## Context

With the assistant link off, the browser's storage is the record ([[0001-rule-of-truth-for-series-data]]). Two tabs of
the studio in one browser share that storage (`localStorage`, keys in `app/lib/store-core.mjs`), and nothing
coordinated their writes:

- **The episodes document** (`storyline-series`). Each save already read the stored document again and replaced one
  field of one episode (`updateSeriesDoc` in `app/store.js`, called with `patchEpisode`), so two tabs on different
  episodes both kept their work. Two tabs on the same field did not: a tab that had unsaved text when the other tab's
  save arrived kept its own text ("Your unsaved text here is kept"), and its save 900 ms later went over the other
  tab's text with no copy anywhere. The other tab, with nothing unsaved, then showed the winner's text, so the first
  text was gone from both. A title arriving from another tab was taken in even while this tab was typing one.
- **Notes** (`storyline-notes`) are one text for the whole browser. Each tab kept its own copy in memory, wrote all of
  it on every keystroke, and did not listen for the other tab's writes, so whichever tab typed last replaced what the
  other had typed. The Phase 2 plan listed this as a known risk (`docs/plans/2026-12-07-multi-episode-phase2/plan.md`,
  "Known risks": "the Notes key is written by whichever tab saves last").

The browser rehearsal for this change shows both losses on `main` at 365776e: tab A's "Seed one. Alpha from tab A." in
no episode and not in Notes, and tab B's Notes gone after both tabs typed (`docs/plans/2026-12-29-two-tab-merge/rehearsal.md`,
control run).

`localStorage` offers no lock and no compare-and-swap, and a tab learns of another tab's write only from a `storage`
event that arrives after it.

## Decision

1. **The document is merged on write, by episode and field.** A save reads the stored document immediately before
   writing (as before) and applies this tab's field to that fresh copy by episode id (`mergeEpisodePatch` in
   `app/lib/doc-merge.mjs`, through `updateSeriesDoc`). For text and title the save carries this tab's base: the value
   it last stored or took in from another tab. When the stored value is neither the base nor this tab's value, another
   tab saved the same field in between: **this tab's value wins, and the other tab's text or title is copied into
   Notes first** ("Episode N text saved in another tab, replaced by this tab's (time): ...", `conflictNote`), the way
   [[0001-rule-of-truth-for-series-data]] copies a differing text and title into Notes when the connector's copy wins.
   The copy is written before the document (`beforeWrite` in `updateSeriesDoc`, the rule in `copyBeforeWrite`); when
   Notes can't take it, the save is not made and the top bar says NOT SAVED, so the other tab's words are never
   dropped. A text or title the stored Notes already end with is not copied again: the link put the same text into
   Notes ("Your text before ..."), or an earlier try of this same save copied it and then the browser refused the
   episodes. Status, plan, beat, arc and
   review decisions have no base: the last save wins, with no copy.
2. **Notes merge on write by appending, never by replacing.** A Notes save reads the stored Notes again and puts this
   tab's change together with them (`mergeNotes`, through `saveNotes` in `app/store.js`): what this tab added at the end
   goes after what is stored; when the other tab added at the end and this tab changed earlier text, this tab's Notes
   are kept with the other tab's addition after them; when both changed earlier text, the stored Notes stay whole and
   this tab's whole Notes follow as an entry of their own. Entries the page adds (a conflict copy, the link's "Your
   text before ...") are appended to the stored Notes in one write (`appendToNotes`).
3. **The storage listener takes in what another tab saved**, for every field this tab has not edited since its last
   write: the open episode's text (the existing `shouldAdopt` rule in `app/lib/store-core.mjs`), its title (now the
   same rule, `takeTitle`: a title being typed here, or one whose save the browser refused, stays, and its save then
   copies the other title into Notes) and Notes (read as stored now rather than from the event, and shown as they are,
   or merged with what this tab is still saving).
4. **A Notes or title save runs only for what the screen still shows** (`pendingSave`). The editor saves Notes and
   the title after each render; another tab's Notes or title can be taken in between a render and its save. That
   save then belongs to a value the screen no longer shows, and does not run: the next save, for what the screen
   shows now, does. The page keeps what it shows (`notesRef`, `titleRef`) in step with the screen itself, not from a
   render, so the check sees the value that replaced it.

## Consequences

Good:

- No silent loss between two tabs of one browser for an episode's text, its title or Notes. The rehearsal: two tabs on
  different episodes keep both texts after reloading both; on the same episode the last save wins in both tabs and the
  other tab's text is in Notes in both; Notes typed in one tab and then the other both survive a reload of both
  (`docs/plans/2026-12-29-two-tab-merge/rehearsal.md`).
- The rule is the one the writer already knows from the link: the record decides, and the words it replaced are in
  Notes.

Bad, accepted:

- **The last save wins.** The tab that loses shows the winner's text; its own is in Notes, to be moved back by hand.
- **Notes can repeat lines.** When both tabs changed earlier Notes text at the same moment, this tab's whole Notes are
  appended after the stored ones, so the lines both had appear twice. Two tabs typing at the end at the same moment
  get both additions, one after the other, with no separator between them.
- **Not airtight.** There is no lock (see Alternatives). Each save is a read and a write in one turn of the page, but a
  tab's view of storage can lag another tab's write by a moment. Two saves inside that moment both read the older
  copy, and the later one writes the whole value it read, so the earlier one's change is undone. Measured for the
  document with the review's probe (tab A adds an episode while tab B's text save lands, 0 to 1,200 ms after B's
  last key; 2026-12-29, this branch): something was undone in 2 of 30 rounds over three runs, and in 4 of 42 rounds
  of a copy that also records tab B's screen, run at 840 to 915 ms. Two ways were seen:
  - **B's save read the copy from before A's change** (all 4 recorded with the screen, at 840 and 860 ms): the
    episode A added is gone from the stored list, and an episode removed in the same moment would come back the same
    way (not staged). B's text is stored, but B's screen took in A's older copy and shows B's text without the words it had just
    saved (they are back on reload; if B types on first, its save sees the stored text as another tab's and copies it
    into Notes, so the words are kept there: the merge rule, not staged). In A, the added episode is no longer there: a save into it is refused
    (the episode is not in the series, so nothing is written and the top bar says NOT SAVED), and what A typed there
    stays on A's screen only, to be copied out. No typed words are written over in this case.
  - **A's change read the copy from before B's save** (once, at 850 ms): B's text save goes back to its
    earlier text in storage, and B, which has nothing unsaved, takes that older copy in, so **the words of that one
    save are lost** from storage and from both screens, with no copy in Notes. A same-field save inside the moment
    likewise goes unnoticed, with no copy in Notes (the review's same-episode probe kept the loser in Notes in 4 of 6
    rounds). The text save waits 900 ms after typing stops, so between two text saves this needs another tab's save
    to land within the lag.
  - **A title typed in one tab while the other tab saves that episode's text.** The title is saved on every key, and
    each of the other tab's text saves writes the whole document as it read it, title included. In the review's
    probe (tab A types a title, a key every 180 ms, while tab B saves four text changes 1.1 s apart) a text save
    carried a title a key or two old in 4, 4 and 5 of 6 rounds on three builds (this branch before the review fix,
    after it, and after the rebase onto `main` at b182b6f): tab A, with nothing unsaved at that instant, took the
    older title in and lost a character of what it was typing ("One renaed slwly"). In 1 or 2 of the 6 rounds on each
    build, one of tab B's text saves was also undone (stored "Seed one. b1 b3 b4", without " b2"), the other direction
    of the same lag: a title save from tab A read the copy from before it. Those words are lost. It needs both tabs
    typing in the same episode at once, which takes two people or a script.
  For Notes, which save on every keystroke, it was measured: with both tabs typing into Notes in the same instant,
  which no person can do, some characters of one tab were lost in some rounds, both tabs then showing the same Notes
  (rehearsal, probe 4). Notes typed in one tab and then the other, which is how a person uses two tabs, come through
  whole (the review's probe, keys at 0, 40 and 90 ms: 14 of 14 rounds; see the dated note below). A Notes entry the
  page adds by itself (a conflict copy, the link's copy into Notes in a linked background tab) is one write, and is
  exposed only if it lands in the same moment as a keystroke in the other tab.
- **A copy into Notes can repeat.** A save whose copy into Notes was made but whose episodes write the browser then
  refused (storage full) is tried again by the next save, which copies the other tab's text again unless Notes still
  end with it (`copyBeforeWrite` skips it then). When something was added to Notes in between, the text is in Notes
  twice: a repeat, never a loss. The link's copy into Notes and a tab conflict on the same text are skipped the same
  way.
- **Fields with no base go to the last save** with no copy: status, plan, beat, arc and the review decisions (these
  change by a click, not by typing). The series map and the link's writes into closed episodes carry no base either;
  the link's own rules (`app/lib/link-merge.mjs`) decide what reaches the document there.
- Two linked tabs still share one link record (`storyline-link-sync`), as the Phase 2 plan's known risks say. Unchanged.

### Dated note, 2026-12-29: the Notes save after another tab's Notes arrive (review fix)

An independent review found that a Notes save the editor had queued for one render still ran after another tab's
Notes were taken in. It held the screen's older Notes and treated them as this tab's own edit over the new base, so
`mergeNotes` wrote them back, and the tab that was only watching wrote it: Notes typed in two tabs in turn, keys at
0 ms, ended as "oe two three four five" in 6 of 6 rounds (the review's probe, this branch before the fix; whole in
4 of 4 at 40 ms and at 90 ms). Decision 4 (`pendingSave`) is the fix: the save runs only for Notes the screen still
shows, and the page sets what it shows together with the screen. After it: whole in 6 of 6 at 0 ms and 4 of 4 at
40 and 90 ms, and a passive tab wrote nothing in 18 of 18 rounds (Notes and title). The title save had the same
shape and takes the same rule. After the rebase onto `main` at b182b6f: whole in 6 of 6 at 0 ms and 4 of 4 at 40 and
90 ms again, and no write from a watching tab. The guard does not cover the document's own lag (the title probe
above fails at the same rate with and without it). The tests are in `test:series` (the rule, a passive tab typed into from another tab,
the title rule and the copy before a write) and `test:store` (a retried save copies once).


## Alternatives considered

- **A lock** (the Web Locks API, or a lock key in `localStorage` with a lease). Rejected: a Web Lock is asynchronous,
  and the editor's saves are synchronous, including the one made as the page goes away (`pagehide`), which can't wait
  for a lock; a lock key in `localStorage` has no atomic take, so two tabs can both believe they hold it, and a tab
  closed while holding it blocks every save until the lease runs out. Even while holding a lock, a tab's view of
  storage can lag another's write. It narrows the moment above without closing it, and adds a way for saves to fail.
- **Last writer wins only** (what the code did for a same-field save, and for Notes as a whole). Rejected: it loses the
  writer's words with no trace, which [[0001-rule-of-truth-for-series-data]] rules out ("No silent overwrite").
- **One tab at a time** (other tabs made read only). Rejected: it changes how the writer works, and a tab made read
  only while it holds unsaved text still has to put that text somewhere.
- **A merge per character, or a CRDT.** Rejected for the reasons in [[0001-rule-of-truth-for-series-data]]: a merged
  draft can hold sentences neither tab wrote together.

## Links

- [[0001-rule-of-truth-for-series-data]] (the rule this refines; its dated note of 2026-12-29).
- [[running]] (`docs/operations/running.md`, "Episodes", the Save bullet).
- `docs/plans/2026-12-29-two-tab-merge/plan.md` and `rehearsal.md`.
