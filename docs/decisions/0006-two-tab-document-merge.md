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
verified_at: 365776e
---

# 0006: Two tabs of one browser merge by episode and field, and Notes by appending

## Status

Accepted, 2026-12-29, on branch `fix/two-tab-document-merge` (plan `docs/plans/2026-12-29-two-tab-merge/plan.md`).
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
   The copy is written before the document (`beforeWrite` in `updateSeriesDoc`); when Notes can't take it, the save
   is not made and the top bar says NOT SAVED, so the other tab's words are never dropped. Status, plan, beat, arc and
   review decisions have no base: the last save wins, with no copy.
2. **Notes merge on write by appending, never by replacing.** A Notes save reads the stored Notes again and puts this
   tab's change together with them (`mergeNotes`, through `saveNotes` in `app/store.js`): what this tab added at the end
   goes after what is stored; when the other tab added at the end and this tab changed earlier text, this tab's Notes
   are kept with the other tab's addition after them; when both changed earlier text, the stored Notes stay whole and
   this tab's whole Notes follow as an entry of their own. Entries the page adds (a conflict copy, the link's "Your
   text before ...") are appended to the stored Notes in one write (`appendToNotes`).
3. **The storage listener takes in what another tab saved**, for every field this tab has not edited since its last
   write: the open episode's text (the existing `shouldAdopt` rule in `app/lib/store-core.mjs`), its title (now the
   same rule: a title being typed here stays, and its save then copies the other title into Notes) and Notes (read as
   stored now rather than from the event, and shown as they are, or merged with what this tab is still saving).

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
  copy: the later one writes the whole value it read. For the document, an episode the other tab saved in that moment
  goes back to its earlier text (on screen in that tab too, which takes in the older copy), and a same-field conflict
  goes unnoticed, with no copy in Notes; the text save waits 900 ms after typing stops, so this needs two saves landing
  in the same moment (not staged). For Notes, which save on every keystroke, it was measured: with both tabs typing
  into Notes in the same instant, which no person can do, both tabs' Notes came through whole in 2 of 5 rounds, and
  in the others some characters of one tab were lost, both tabs then showing the same Notes (rehearsal, probe 4).
  Notes typed in one tab and then the other, which is how a person uses two tabs, came through whole. A Notes entry
  the page adds by itself (a conflict copy, the link's copy into Notes in a linked background tab) is one write, and
  is exposed only if it lands in the same moment as a keystroke in the other tab.
- **Fields with no base go to the last save** with no copy: status, plan, beat, arc and the review decisions (these
  change by a click, not by typing). The series map and the link's writes into closed episodes carry no base either;
  the link's own rules (`app/lib/link-merge.mjs`) decide what reaches the document there.
- Two linked tabs still share one link record (`storyline-link-sync`), as the Phase 2 plan's known risks say. Unchanged.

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
