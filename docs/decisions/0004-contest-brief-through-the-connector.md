---
title: "0004: The Contest Brief crosses to the connector over the link, without its prizes"
type: decision
created: 2026-12-13
updated: 2026-12-29
sources:
  - code: app/lib/packet.mjs
  - code: app/lib/brief-card.mjs
  - code: app/lib/series-doc.mjs
  - code: mcp/storyline-mcp.mjs
  - code: app/assistant-link.js
  - code: app/lib/link-merge.mjs
  - code: app/lib/contest.mjs
  - code: app/lib/prompts.mjs
  - code: prompts/premise.md
verified_at: c675b0a
---

# 0004: The Contest Brief crosses to the connector over the link, without its prizes

## Status

Accepted, 2026-12-13 (contest pipeline step 2, branch `feat/contest-brief-connector`). The owner took decisions 1 to
5 in the plan before the build; this record writes down why.

Correction, 2026-12-13 (after the independent review): the Consequences bullet on two browsers first said the later
save is kept. That is not what the rule does: the later link wins. The rule compares each browser's brief with what its
link last had, so a brief changed in one browser while its link was off is sent when that link comes back, over a brief
another browser saved (and sent) in the meantime. The bullet below now says so; the Decision is unchanged.

Update, 2026-12-29 (owner decisions E1 "finish, do not park" and E2; plan
`docs/plans/2026-12-29-publish-progress/plan.md`): **progress now crosses the link.** The bullet "Progress is not on
the connector" below is superseded. The studio sends `publishProgress` (`{ publishedWords, publishedEpisodes,
startedOn }`) as another optional top-level field; the connector checks it with `cleanPublishProgress`
(`app/lib/packet.mjs`, 400 "The publish progress was not saved." for anything else), serves it, carries it in history
and leaves it on restore, and `get_contest_brief` plans from it (with `progress` in the payload and no standing-start
note). The browser is its only author: no take, an older connector is left alone, and a different aggregate from
another browser stands until this browser's changes (`progressToSend`, `app/lib/link-merge.mjs`). **Record and
who sends (review fix, same day):** the record is kept in `storyline-link-sync` (`progJ`, like the brief's), survives
reloads and reconnects, and is dropped only when the connector's file went back or starts blank; a browser sends only
when its aggregate differs from the connector's, changed since its record, and it has published something or its
record shows a count of its own above zero (so the author may lower or clear it). A browser with no record and nothing
published never sends over the connector's count. **Known limit:** publish status does not cross the link, so the
progress reflects the browser that publishes; syncing the status is a later step. **Hash rule:** the
field is hashed only when set, so a series without progress keeps the hash it had (pinned against 365776e in
`npm run test:mcp`). **Published count (E2):** an episode's published words are the words it had when Publish was
clicked, stored as the optional `status.publishedWords` (schema stays 2; older episodes fall back to their words now),
so editing a published episode does not change the count until it is published again.

## Context

Step 1 put the Contest Brief in the browser: one `createBrief` record in its own durable key, `storyline-contest`,
saved from `/create/contest/` and shown on the dashboard card ([[contest-brief]]). The co-writer talks to the
connector only, so for the premise step (three variants against the judging notes) the brief has to reach the
connector. The brief also holds `prizes`, which are there for the writer's decision and must never reach a model
prompt. The connector file has a schema contract (`docs/operations/recovery.md`) and a restore with named parts;
[[0002-publish-gate-ledger]] already set the pattern for an additive series field that the link sends.

## Decision

- **The brief is one optional top-level field, `contest`, in `series.json`**, sent by the editor link beside
  `ledger`. A file without it reads as before; no migration and no pre-change copy are needed because nothing
  existing changes shape. The connector checks it with `validateBrief` on PUT and refuses it whole with 400 ("The
  contest brief was not saved. ..." and every problem); `null` clears it; a valid one is stored exactly as sent.
- **It rides the version, the content hash and every history entry, like the ledger**, and it is not a restore part:
  `restore_series` leaves it as it is, on a dry run and a real restore. With no brief the hash is computed as a
  connector from before the brief computes it, so updating the connector does not look like a changed file.
- **The browser is the author.** No tool writes the brief. The link's rule has no merge (`contestAction`,
  `app/lib/link-merge.mjs`): the browser's copy wins when it changed since the link last had it (a clear sends
  `null`); with no record of the connector's brief, a brief in the browser goes across and a browser with none takes
  the connector's into `storyline-contest` (a new browser profile); a brief changed only on the connector, by another
  browser, is taken (last writer wins). A brief that fails `validateBrief` in the browser is neither sent nor replaced,
  so it can never make the connector refuse a PUT that carries the writer's words.
- **The connector strips prizes from anything the co-writer can read.** `get_contest_brief` builds its brief from a
  list of fields (`COWRITER_FIELDS`, `app/lib/contest.mjs`) that leaves prizes out, so a field added to the brief later
  stays away from the co-writer until someone adds it to the list. Its summary and schedule are worked out from the
  stored brief and name no prize. A restore refused on an old version, which returns the series to the co-writer,
  returns the brief the same way. The link's own GET, which only the studio on this computer reads, serves the brief
  as stored, prizes included.
- **Prompt files fill only brief variables.** `prompts/premise.md` is filled by `fillPrompt` (`app/lib/prompts.mjs`),
  which refuses `{{prizes}}` by name and names any variable the brief does not fill.

## Consequences

Good:

- Old connector files and old browser profiles still load; a connector from before the brief leaves the browser's
  brief alone (its GET has no `contest` field).
- The co-writer can read the brief and the schedule, and the payload holds no prize (tested in `npm run test:mcp`,
  "contest:" checks, and in the live rehearsal).
- A new browser profile gets the brief from the connector on its first link.
- A brief cleared here stays cleared when the link reconnects because the open episode is missing on the connector
  (another client removed it, a restore): the link keeps its record then, and drops it only when the connector's file
  went back or starts blank (`contestHadOnConnect`, `app/lib/link-merge.mjs`). Fixed after the review; before, the
  reconnect dropped the record and took the connector's brief back.
- A brief the connector refuses (its `validateBrief` stricter than the browser's, say a newer connector) no longer
  blocks the link: the link records that exact brief as refused (`contestNo` in `storyline-link-sync`), shows the
  connector's message once, and sends the words, plan and request without it; it is not sent again until the writer
  changes it (`sendableContest(raw, { refused })`, `contestRefusal`). Fixed after the review; before, every send was
  refused and nothing else reached the connector.

Bad, accepted:

- **The brief crosses only while an editor tab is open with the link on.** The link runs in the episode editor; a
  brief saved on `/create/contest/` with no editor open goes across the next time one links.
- **A restore cannot bring an older brief back** (the ledger can come back, when named: [[0005-ledger-restore-part]]): it survives in `series.bak`, the snapshots and
  the history entries only as JSON. The browser's backup holds `storyline-contest`.
- **Progress is not on the connector** (superseded on 2026-12-29, see the update above). The connector holds no publish status (it stays in the studio), so
  `get_contest_brief` returns no published counts, and its schedule is worked out from a standing start (0 words, 0
  episodes) with a fixed note saying so. The owner took this over sending counts that would always read 0. The
  co-writer cannot see pace against what is published; the dashboard card is the place for that. Sending progress
  over the link is a later step (roadmap row 9).
- **Between browsers, the later link wins, not the later save.** A brief changed in one profile while its link was off
  goes across when that link comes back, over a brief another profile saved and sent meanwhile; there is no merge and
  no copy of the other.
- A connector file rebuilt, restored or edited by hand drops the link's record: a browser with a brief sends it again;
  a browser that had cleared its brief takes the file's brief back.

## Alternatives considered

- **Store the brief inside the series document (the episodes).** Rejected, as in step 1 (plan decision 1 of
  `docs/plans/2026-12-13-contest-brief-card/plan.md`): the brief is none of the series' text and would need a schema
  bump and a migration; a top-level optional field needs neither.
- **Let the connector author the brief (a write tool for the co-writer).** Rejected: the writer fills the brief in by
  hand from the contest page; a co-writer that could edit it could also loosen a disqualifier or invent a rule.
- **Send prizes and trust the prompt to ignore them.** Rejected: a rule the model is asked to follow is not a rule the
  code enforces; the thesis is that AI output is ungameable, not trusted to behave. Prizes are stripped where the
  payload is built.

## Links

- Plan: `docs/plans/2026-12-13-contest-brief-connector/plan.md`; rehearsal record beside it.
- [[contest-brief]], [[0002-publish-gate-ledger]], [[0001-rule-of-truth-for-series-data]], [[recovery]].
