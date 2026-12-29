---
title: "Baseline review as of 14 December 2026 (Kimi Code 3.1 Pro)"
type: handoff
created: 2026-12-14
updated: 2026-12-14
sources:
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/HANDOFF.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/assistant-link.js
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/backup.jsx
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/create/chat/page.jsx
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/create/dashboard/page.jsx
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/create/episode/page.jsx
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/page.jsx
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/store.js
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/story.js
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/mcp/storyline-mcp.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/package.json
verified_at: 365776e
---

> Review by Kimi (Kimi Code 3.1 Pro); kept for the record, not updated.

Baseline Review as 12.14.2026 - Kimi Code 3.1 Pro

Overall assessment
------------------

I reviewed `main` at commit `365776e`. This is a substantial, thoughtfully engineered beta—not just a landing page. The strongest areas are the pure data modules, connector validation, backup/restore design, conflict handling, and the 16 test suites running in CI.

I would **not consider it production-ready for irreplaceable writing yet**. The main gaps are series lifecycle handling, a few data-integrity edge cases, browser-level testing, and several controls that still behave like preview placeholders.

This was a source and configuration review; I did not modify the repository or independently rerun the test suites.
What is already strong
----------------------

* **Good separation of pure logic and browser code.** Modules such as `series-doc.mjs`, `store-core.mjs`, `backup.mjs`, and `link-merge.mjs` are testable without a browser.

* **Careful connector security.** The connector restricts network address, host, origin, request headers, and request size.

* **Thoughtful recovery mechanisms.** Restore dry runs, typed confirmation, pre-restore copies, snapshots, corrupt-file quarantine, and migration copies are all valuable.

* **Optimistic concurrency exists.** The browser/connector link uses versions and content hashes.

* **Useful failure reporting.** The editor distinguishes saved, unsaved, and refused browser writes.

* **CI is present.** Every `test:*` script and the static build run on pull requests and pushes to `main`.

* **No browser API-key exposure.** Keeping model access through the local connector is the right architectural decision.

Changes that should be made
---------------------------

### 1. Critical: “New series” does not actually create a separate series

The dashboard’s **New series** flow replaces or archives the storyboard, but it does not create or reset the underlying series document. Existing episodes, bible entries, ledger rows, notes, and related state can remain attached to the new storyboard.

Relevant areas:

* `app/create/dashboard/page.jsx`

* `app/create/chat/page.jsx`

* `app/story.js`

* `app/store.js`

That can produce a dashboard showing a new series title with the previous series’ episodes and word count. “Recent chats” has a similar problem: it recalls an idea, not a complete series.

**Recommended fix:** implement a real `seriesId` and per-series storage. Until that exists, relabel the action and provide an explicit **Replace current series** flow that downloads a backup and clears all series-scoped state together. Do not leave the current mixed-state behavior.

### 2. High: Require versions for every connector mutation

Several mutating connector tools accept a missing `expected_version` and merely return a warning afterward. This affects operations including append, passage replacement, title changes, and storyboard updates.

Relevant area: `mcp/storyline-mcp.mjs`, particularly `checkVersion()` and the mutating cases in `callTool()`.

The instructions tell the assistant to read first, but the server does not consistently enforce it. A stale append or replacement can therefore modify a newer version instead of being refused.

**Recommended fix:** require `expected_version` for every content-changing tool, not only full episode replacement and plan updates. On mismatch, return the current version and episode identifier without writing. Add stale-read tests for every mutation.

### 3. High: Browser multi-tab updates are not atomic

`updateSeriesDoc()` re-reads storage before applying a change, which reduces accidental overwrites but does not eliminate the race:

1. Two tabs read the same document.

2. Each modifies a different episode.

3. Both write the complete document.

4. The last write can discard the other tab’s change.

Relevant area: `app/store.js`.

**Recommended fix:** use IndexedDB transactions, or serialize updates with Web Locks plus a revision check and retry. Add a real two-tab browser test; pure Node tests cannot reproduce this race.

### 4. High: Fix the remaining ledger reconnect defect

The current handoff accurately identifies this one. In `app/assistant-link.js`, ledger sync bookkeeping is reset whenever `connect()` receives a prefetched series. That includes reconnects caused by the open episode being missing—not only an actual rollback or blank connector.

A removed ledger row can consequently be treated as unsent and reappear.

**Recommended fix:** distinguish an actual file rollback from an open-episode-missing reconnect, similar to the contest-brief correction. Add tests proving that a deleted ledger row stays deleted after reconnect and restore.

### 5. High: Make pre-restore recovery genuinely reliable

`app/backup.jsx` initiates a pre-restore download and immediately proceeds. The browser does not confirm that the download completed or that the user kept the file. Rollback is also necessarily best-effort when several independent `localStorage` writes are involved.

**Recommended fix:**

* Keep a pre-restore snapshot inside the application before changing anything.

* Retain it after a successful restore as an explicit restore point.

* Describe the file download as an additional copy, not a guaranteed undo.

* Longer term, move the durable document to IndexedDB so restoration can be transactional.

### 6. Remove or clearly isolate misleading preview behavior

Several controls look operational but do not perform the action their labels imply:

* **Version history** only displays an autosave toast in `app/create/episode/page.jsx`.

* **Publish** changes local status; it does not publish anywhere.

* Unsupported dropped files can produce “Added to your story world” without being stored or used in `app/page.jsx`.

* Press, social, and most footer links are placeholders.

* Cookie settings display a success toast without managing anything.

* Invite earnings and testimonial content need to remain unmistakably marked as sample content before public deployment.

**Recommended fix:** disable unfinished controls with a consistent “Preview” label, or finish them. In particular, unsupported file drops should report that the type is unsupported rather than claiming the file was added.

### 7. Address accessibility and semantic HTML

Concrete issues include:

* Nested `<main>` elements on the home and create pages.

* Incomplete keyboard behavior for tab-like controls and menus.

* Dialogs without consistent focus trapping and focus restoration.

* Tabs without complete tab/tabpanel relationships and arrow-key navigation.

* Extensive animation that needs reduced-motion verification.

Run axe and keyboard-only tests across the editor, dashboard, dialogs, series map, and mobile navigation.

### 8. Align the Node requirement and add normal development gates

`package.json` declares Node `>=20`, while `test:scaffold` requires Node 22.7 or newer. Either make that suite compatible with Node 20 or raise the documented engine requirement.

Also add:

* `dev`, `test`, and `lint` scripts.

* ESLint and formatting checks.

* Playwright browser tests committed to the repository.

* Dependency auditing and automated update proposals.

* Coverage targets focused on storage, synchronization, migration, and restore logic.

### 9. Improve repository governance and documentation maintenance

* The branch API reports `main` as unprotected. Add or verify a ruleset requiring pull requests, the **Checks** workflow, and review before merging.

* There is no root `README.md`. Add a concise entry point covering setup, architecture, storage limitations, testing, and deployment.

* `HANDOFF.md` already drifts from `main`: it describes the CI workflow and contest connector as unmerged even though both are present.

* Consider replacing manually maintained test counts and repeated `verified_at` updates with generated CI output.

* Convert the handoff’s open items into GitHub Issues with priorities and owners.

* Prune confirmed stale or merged branches.

* Make docs-lint blocking now that it reportedly passes, rather than advisory.

What I would add to the product
-------------------------------

### 1. A real multi-series library

This is both the most important correction and the most valuable addition:

* Series switcher and archive.

* Independent episodes, bible, ledger, notes, contest progress, and settings.

* Duplicate/rename series.

* Per-series backup and restore.

* Recent chats that reopen the correct complete workspace.

Design this before adding cloud sync or collaboration.

### 2. Browser-accessible version history

The connector already has history, but browser users need it directly:

* Automatic checkpoints per episode.

* Named checkpoints.

* Side-by-side diffs.

* Restore one episode without replacing the whole series.

* Retention limits and storage-size visibility.

This would make the existing **Version history** button genuinely useful.

### 3. Stronger serialized-fiction planning

Build on the existing map, packet, and ledger:

* Season and arc grouping for 30–100 episodes.

* Scene-level cards within each episode.

* Cliffhanger setup/payoff tracking.

* Character timeline and location continuity.

* Recap and “previously on” generation.

* Arc-completion and pacing views.

### 4. A real audio-production path

The voice picker and vertical-cut planner are good starting points. Useful next steps would be:

* Pronunciation dictionary per character.

* TTS preview using explicitly selected providers.

* Narrator/character voice assignments.

* Sound-effect and music cue markup.

* Export to common audio/video editing formats.

* Batch episode export with a clear rights and cost confirmation.

### 5. Better writing and interchange tools

* Markdown, plain-text, and DOCX import/export.

* Find and replace across the series.

* Per-episode notes and comments.

* Custom undo/redo instead of relying on deprecated `document.execCommand`.

* Offline/PWA support after the storage layer is strengthened.

### 6. Complete the contest workflow

The contest brief and scheduler are promising. Add actual published-word progress to the connector so its schedule no longer has to assume a standing start, plus deadline reminders, compliance checks, and submission tracking.
Recommended implementation order
--------------------------------

1. **Fix series lifecycle behavior** so old and new stories cannot mix.

2. **Enforce connector versions and fix the ledger reconnect case.**

3. **Add browser integration tests** for series creation, autosave, two-tab editing, backup/restore, and connector conflicts.

4. **Make restoration transactional or add retained internal restore points.**

5. **Remove misleading preview behavior and address accessibility.**

6. **Refactor the large editor, link, and connector modules into smaller state machines and adapters.**

7. **Then build multi-series, version history, and audio production.**

The best first milestone is a **“safe single-series release”**: no mixed-series state, enforced write versions, reliable recovery, and browser-tested core workflows. Multi-series and the larger feature additions should follow that foundation.
