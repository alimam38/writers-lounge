---
status: built
branch: fix/two-tab-document-merge
---

# Browser rehearsal: two tabs of one browser (2026-12-29)

CONTRIBUTING.md rule 10. The script is `two-tab-merge.mjs`, kept outside the repository in
`C:\Users\alima\AppData\Local\Temp\wl-rehearsal\` (playwright-core from
`C:\Users\alima\AppData\Local\Temp\wl-reconnect-rehearsal\node_modules`, headless Chrome at
`C:\Program Files\Google\Chrome\Application\chrome.exe`). It serves a built `out/` on a loopback port
(127.0.0.1, 6800 to 7199) and opens two pages in one browser context: they share `localStorage` and get each other's
`storage` events, as two tabs of one browser do. Each scenario starts from a fresh context seeded with two episodes
("Seed one.", "Seed two.") and empty Notes.

1. Two tabs on different episodes type at the end of their text; after the save both tabs reload.
2. Two tabs on the same episode: tab A types, tab B types 300 ms later (while A's save is still waiting), both saves
   run, both tabs reload.
3. Notes: tab A types a note, tab B (which shows it) types after it; both tabs reload.
4. A probe, not a gate: both tabs type Notes in the same instant (no person can), five rounds in fresh contexts. It
   stages the race decision record 0006 names under Consequences (no lock in `localStorage`).

The fixed run is this branch's build (`npm run build` in `C:\Users\alima\Code\wl-tabs`, after the last code change);
the control run is `origin/main` at 365776e, built in a detached worktree at
`C:\Users\alima\AppData\Local\Temp\wl-rehearsal\tabs-control`. Both outputs below are verbatim. The times in the
Notes entries are the machine's local clock.

## Fixed (this branch)

```text
[fixed] 1. tab A (episode 1) after reload: "Seed one. Alpha typed in tab A."
[fixed] 1. tab B (episode 2) after reload: "Seed two. Beta typed in tab B."
[fixed] 1. stored episode 1: "Seed one. Alpha typed in tab A." | stored episode 2: "Seed two. Beta typed in tab B."
[fixed] PASS 1. two tabs on different episodes: both texts present after reloading both
[fixed] 2. tab B toast after tab A saved: "This episode was changed in another tab. Your unsaved text here is kept."
[fixed] 2. tab B toast after its own save: "Another tab saved this episode's text too. This tab's is kept; the other is in Notes."
[fixed] 2. before reload: tab A shows "Seed one. Beta from tab B." | tab B shows "Seed one. Beta from tab B."
[fixed] 2. after reload: tab A text "Seed one. Beta from tab B." | tab B text "Seed one. Beta from tab B."
[fixed] 2. stored episode 1: "Seed one. Beta from tab B."
[fixed] 2. stored Notes: "Episode 1 text saved in another tab, replaced by this tab's (01:49 AM):\nSeed one. Alpha from tab A."
[fixed] 2. Notes in tab A: "Episode 1 text saved in another tab, replaced by this tab's (01:49 AM):\nSeed one. Alpha from tab A." | in tab B: "Episode 1 text saved in another tab, replaced by this tab's (01:49 AM):\nSeed one. Alpha from tab A."
[fixed] PASS 2. two tabs on the same episode: the last save (tab B) wins in storage and in both tabs
[fixed] PASS 2. the other tab's text (tab A) is in Notes, stored and shown in both tabs
[fixed] 3. tab B Notes after tab A typed: "Note typed in tab A."
[fixed] 3. tab A Notes after tab B typed: "Note typed in tab A. Note typed in tab B."
[fixed] 3. stored Notes after reloading both: "Note typed in tab A. Note typed in tab B."
[fixed] 3. Notes in tab A: "Note typed in tab A. Note typed in tab B." | in tab B: "Note typed in tab A. Note typed in tab B."
[fixed] PASS 3. Notes typed in two tabs, one after the other, both survive a reload of both
[fixed] 4. round 1: stored "BA at once." | tab A shows "BA at once." | tab B shows "BA at once." | both whole: false
[fixed] 4. round 2: stored "B nA at once." | tab A shows "B nA at once." | tab B shows "B nA at once." | both whole: false
[fixed] 4. round 3: stored "B at once.A at once." | tab A shows "B at once.A at once." | tab B shows "B at once.A at once." | both whole: true
[fixed] 4. round 4: stored "B at once.A at once." | tab A shows "B at once.A at once." | tab B shows "B at once.A at once." | both whole: true
[fixed] 4. round 5: stored "B A at once." | tab A shows "B A at once." | tab B shows "B A at once." | both whole: false
[fixed] 4. probe: both tabs' Notes whole in 2 of 5 rounds
[fixed] page errors and console errors: none
[fixed] 4 passed, 0 failed
```

## Control (`origin/main` at 365776e)

```text
[control] 1. tab A (episode 1) after reload: "Seed one. Alpha typed in tab A."
[control] 1. tab B (episode 2) after reload: "Seed two. Beta typed in tab B."
[control] 1. stored episode 1: "Seed one. Alpha typed in tab A." | stored episode 2: "Seed two. Beta typed in tab B."
[control] PASS 1. two tabs on different episodes: both texts present after reloading both
[control] 2. tab B toast after tab A saved: "This episode was changed in another tab. Your unsaved text here is kept."
[control] 2. tab B toast after its own save: "This episode was changed in another tab. Your unsaved text here is kept."
[control] 2. before reload: tab A shows "Seed one. Beta from tab B." | tab B shows "Seed one. Beta from tab B."
[control] 2. after reload: tab A text "Seed one. Beta from tab B." | tab B text "Seed one. Beta from tab B."
[control] 2. stored episode 1: "Seed one. Beta from tab B."
[control] 2. stored Notes: ""
[control] 2. Notes in tab A: "" | in tab B: ""
[control] PASS 2. two tabs on the same episode: the last save (tab B) wins in storage and in both tabs
[control] FAIL 2. the other tab's text (tab A) is in Notes, stored and shown in both tabs
[control] 3. tab B Notes after tab A typed: ""
[control] 3. tab A Notes after tab B typed: "Note typed in tab A."
[control] 3. stored Notes after reloading both: " Note typed in tab B."
[control] 3. Notes in tab A: " Note typed in tab B." | in tab B: " Note typed in tab B."
[control] FAIL 3. Notes typed in two tabs, one after the other, both survive a reload of both
[control] 4. round 1: stored "A at once." | tab A shows "A at once." | tab B shows "B at once." | both whole: false
[control] 4. round 2: stored "A at once." | tab A shows "A at once." | tab B shows "B at once." | both whole: false
[control] 4. round 3: stored "A at once." | tab A shows "A at once." | tab B shows "B at once." | both whole: false
[control] 4. round 4: stored "A at once." | tab A shows "A at once." | tab B shows "B at once." | both whole: false
[control] 4. round 5: stored "A at once." | tab A shows "A at once." | tab B shows "B at once." | both whole: false
[control] 4. probe: both tabs' Notes whole in 0 of 5 rounds
[control] page errors and console errors: none
[control] 2 passed, 2 failed
```

## Reading

- Scenario 1 passes on both: saving one field of one episode on a fresh read already kept another tab's episode.
- Scenario 2: on `main` tab A's "Seed one. Alpha from tab A." is gone from the episode and from Notes; on this branch
  the last save still wins, tab A's text is in Notes, stored and shown in both tabs, and tab B is told.
- Scenario 3: on `main` the second tab's Notes replace the first tab's ("Note typed in tab A." is lost, and tab B never
  showed it); on this branch both notes survive and each tab shows the other's.
- Probe 4: on `main` the two tabs end with different Notes and storage holds one tab's (0 of 5 whole); on this branch
  the two tabs always end with the same Notes, whole in 2 of 5 rounds, and in the others some characters of one tab
  are lost. This is the residual risk recorded in decision record 0006 (Consequences, "Not airtight"), not a gate.
- No page errors and no console errors in either run.

## Fix pass after the review (2026-12-29)

The review's probes, copied outside the repository to `C:\Users\alima\AppData\Local\Temp\wl-fix\` (`r4-probe.mjs`, `probe-passive.mjs`,
`review-tabs.mjs`, the same playwright-core and Chrome as above), run against this worktree's build. "Before" is the
branch at d7791b5; "after" is 0162df2 (the Notes and title guard, `pendingSave`). The r4 probe types "one ", "two ",
"three ", "four ", "five" into Notes in two tabs in turn, 400 ms apart, each round in a fresh context.

Before (d7791b5), the 0 ms rows verbatim and the three totals:

```text
[before] alternate, key delay 0 ms, round 1: LOST | stored "oe two three four five" | A "oe two three four five" | B "oe two three four five"
[before] alternate, key delay 0 ms, round 2: LOST | stored "oe two three four five" | A "oe two three four five" | B "oe two three four five"
[before] alternate, key delay 0 ms, round 3: LOST | stored "oe two three four five" | A "oe two three four five" | B "oe two three four five"
[before] alternate, key delay 0 ms, round 4: LOST | stored "oe two three four five" | A "oe two three four five" | B "oe two three four five"
[before] alternate, key delay 0 ms, round 5: LOST | stored "oe two three four five" | A "oe two three four five" | B "oe two three four five"
[before] alternate, key delay 0 ms, round 6: LOST | stored "oe two three four five" | A "oe two three four five" | B "oe two three four five"
[before] alternate, key delay 0 ms: whole in 0 of 6
[before] alternate, key delay 40 ms: whole in 4 of 4
[before] alternate, key delay 90 ms: whole in 4 of 4
```

After (0162df2), the 0 ms rows verbatim and the three totals:

```text
[after] alternate, key delay 0 ms, round 1: whole | stored "one two three four five" | A "one two three four five" | B "one two three four five"
[after] alternate, key delay 0 ms, round 2: whole | stored "one two three four five" | A "one two three four five" | B "one two three four five"
[after] alternate, key delay 0 ms, round 3: whole | stored "one two three four five" | A "one two three four five" | B "one two three four five"
[after] alternate, key delay 0 ms, round 4: whole | stored "one two three four five" | A "one two three four five" | B "one two three four five"
[after] alternate, key delay 0 ms, round 5: whole | stored "one two three four five" | A "one two three four five" | B "one two three four five"
[after] alternate, key delay 0 ms, round 6: whole | stored "one two three four five" | A "one two three four five" | B "one two three four five"
[after] alternate, key delay 0 ms: whole in 6 of 6
[after] alternate, key delay 40 ms: whole in 4 of 4
[after] alternate, key delay 90 ms: whole in 4 of 4
```

The passive probe after the fix (tab A types Notes or a title, tab B only watches; "tab B wrote" counts B's writes of
Notes or the episodes). At d7791b5 tab B wrote older Notes back 1 to 3 times in each of the 5 rounds at 0 ms (for
example `["oe tw"]`), with A's Notes still whole at the end in that probe. After, every round with a tab B printed "tab B wrote 0" (18 of
18; the 0 ms Notes rows verbatim, then the totals):

```text
[fixed] notes, A alone (no tab B), delay 0: whole in 3 of 3
[fixed] notes, tab B passive, delay 0 round 1: whole | stored "one two three four five six seven" | A shows "one two three four five six seven" | tab B wrote 0
[fixed] notes, tab B passive, delay 0 round 2: whole | stored "one two three four five six seven" | A shows "one two three four five six seven" | tab B wrote 0
[fixed] notes, tab B passive, delay 0 round 3: whole | stored "one two three four five six seven" | A shows "one two three four five six seven" | tab B wrote 0
[fixed] notes, tab B passive, delay 0 round 4: whole | stored "one two three four five six seven" | A shows "one two three four five six seven" | tab B wrote 0
[fixed] notes, tab B passive, delay 0 round 5: whole | stored "one two three four five six seven" | A shows "one two three four five six seven" | tab B wrote 0
[fixed] notes, tab B passive, delay 0: whole in 5 of 5
[fixed] notes, tab B passive, delay 90 ms: whole in 4 of 4
[fixed] title, tab B passive on the same episode, delay 0: whole in 5 of 5
[fixed] title, tab B passive on the same episode, delay 90 ms: whole in 4 of 4
```

The rehearsal above, run again on 0162df2 (scenarios 1 to 3 the gate, probe 4 the same-instant race):

```text
[fixed] PASS 1. two tabs on different episodes: both texts present after reloading both
[fixed] PASS 2. two tabs on the same episode: the last save (tab B) wins in storage and in both tabs
[fixed] PASS 2. the other tab's text (tab A) is in Notes, stored and shown in both tabs
[fixed] PASS 3. Notes typed in two tabs, one after the other, both survive a reload of both
[fixed] 4. probe: both tabs' Notes whole in 2 of 5 rounds
[fixed] page errors and console errors: none
[fixed] 4 passed, 0 failed
```

Reading: the Medium is closed (whole in 14 of 14 r4 rounds, no write from a passive tab). Probe 4, both tabs typing in
the same instant, is unchanged at 2 of 5: that is the storage lag decision record 0006 records, not this save. The
review's R1 probe (tab A adds an episode while tab B's text save lands) undid something in 2 of 30 rounds, and a copy
recording tab B's screen in 4 of 42; 0006 (Consequences, "Not airtight") describes both outcomes.

### After the rebase onto `main` at b182b6f

The same probes on the rebased build (totals verbatim):

```text
[rebased] alternate, key delay 0 ms: whole in 6 of 6
[rebased] alternate, key delay 40 ms: whole in 4 of 4
[rebased] alternate, key delay 90 ms: whole in 4 of 4
[rebased] notes, A alone (no tab B), delay 0: whole in 3 of 3
[rebased] notes, tab B passive, delay 0: whole in 5 of 5
[rebased] notes, tab B passive, delay 90 ms: whole in 4 of 4
[rebased] title, tab B passive on the same episode, delay 0: whole in 5 of 5
[rebased] title, tab B passive on the same episode, delay 90 ms: whole in 4 of 4
```

Every passive round printed "tab B wrote 0". The review's whole script (`review-tabs.mjs`) on the rebased build
passed R1, R3, R4 and R6a to R6d and failed R2 (a title typed slowly in tab A while tab B saves that episode's text
four times). R2 was then run six times on each of three builds, the two before the rebase from `git archive` copies
built outside the repository: it fails at the same rate on all three, so it is the storage lag decision record 0006
describes (Consequences, "A title typed in one tab ..."), not the guard and not the rebase. Verbatim:

```text
d7791b5 (before the review fix):
[review] R2 tab A title input "One renamed slowly in tab A" | tab B title "One renamed slowly in tab A" | stored title "One renamed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renaed slowly in tab A" | tab B title "One renaed slowly in tab A" | stored title "One renaed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renaed slwly in tab A" | tab B title "One renaed slwly in tab A" | stored title "One renaed slwly in tab A"
[review] R2 stored text "Seed one. b1 b3 b4" | tab A text "Seed one. b1 b3 b4" | stored Notes "Episode 1 title saved in another tab, replaced by this tab's: One renaed slo"
[review] R2 tab A title input "One renamed slowly in tab " | tab B title "One renamed slowly in tab A" | stored title "One renamed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renamed slowly in tab A" | tab B title "One renamed slowly in tab A" | stored title "One renamed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renaed slowly in tab A" | tab B title "One renaed slowly in tab A" | stored title "One renaed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
0162df2 (the review fix, before the rebase):
[review] R2 tab A title input "One renamed slowly in tab A" | tab B title "One renamed slowly in tab A" | stored title "One renamed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renamed slowly in tab A" | tab B title "One renamed slowly in tab A" | stored title "One renamed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renaed slowly in tab A" | tab B title "One renaed slowly in tab A" | stored title "One renaed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renamed slwly in tab A" | tab B title "One renamed slwly in tab A" | stored title "One renamed slwly in tab A"
[review] R2 stored text "Seed one. b1 b3 b4" | tab A text "Seed one. b1 b3 b4" | stored Notes "Episode 1 title saved in another tab, replaced by this tab's: One renamed slo"
[review] R2 tab A title input "One renaed slowly i tab A" | tab B title "One renaed slowly i tab A" | stored title "One renaed slowly i tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renaed slowly in tab A" | tab B title "One renaed slowly in tab A" | stored title "One renaed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
after the rebase onto main at b182b6f:
[review] R2 tab A title input "One renamed slowly i tab A" | tab B title "One renamed slowly i tab A" | stored title "One renamed slowly i tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renamed slowly in tab A" | tab B title "One renamed slowly in tab A" | stored title "One renamed slowly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renamed slwly in tab A" | tab B title "One renamed slwly in tab A" | stored title "One renamed slwly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes "Episode 1 title saved in another tab, replaced by this tab's: One renamed slo"
[review] R2 tab A title input "One renaed slwly in tab " | tab B title "One renaed slwly in tab A" | stored title "One renaed slwly in tab A"
[review] R2 stored text "Seed one. b1 b3" | tab A text "Seed one. b1 b3 b4" | stored Notes "Episode 1 title saved in another tab, replaced by this tab's: One renaed slo"
[review] R2 tab A title input "One renaed slwly in tab A" | tab B title "One renaed slwly in tab A" | stored title "One renaed slwly in tab A"
[review] R2 stored text "Seed one. b1 b2 b3 b4" | tab A text "Seed one. b1 b2 b3 b4" | stored Notes null
[review] R2 tab A title input "One renamed slwly in tab A" | tab B title "One renamed slwly in tab A" | stored title "One renamed slwly in tab A"
[review] R2 stored text "Seed one. b1 b3 b4" | tab A text "Seed one. b1 b3 b4" | stored Notes "Episode 1 title saved in another tab, replaced by this tab's: One renamed slo"
```

In R6c the link's copy into Notes and the tab merge no longer both copy the same text: " A-unsaved." is in Notes once
(twice in the review's run on d7791b5).
