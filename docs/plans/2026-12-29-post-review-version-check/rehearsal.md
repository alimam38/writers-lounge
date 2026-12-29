---
title: post_review version check rehearsal (live connector)
type: operation
created: 2026-12-29
updated: 2026-12-29
sources:
  - code: mcp/storyline-mcp.mjs
verified_at: a81bc63
---

# post_review version check rehearsal (2026-12-29, America/New_York)

Rule 10 in `CONTRIBUTING.md`. Plan: [plan.md](plan.md). Ran on 2026-12-29 at about 01:30 EST, Windows 11, Node
v24.22.1. The script lives outside the repository, at `C:\Users\alima\AppData\Local\Temp\rehearse\run.mjs`, and was
run with the repository folder as its argument. It starts its own connector over stdio with `STORYLINE_DATA` set to a
fresh temp folder and `STORYLINE_NO_LINK=1` (no editor link, so port 4723 and the owner's `~/.storyline` were not
touched), then calls the tools in order and prints each answer and the series file after each post.

No browser rehearsal: this change touches no browser code, and the studio's staleness check is unchanged
(`test:gate` 64 passed).

## After: the branch fix/post-review-version-check

Run on the working tree just before it was committed as a81bc63; the connector code is the same in that commit.

Output as printed:

```
data folder: C:\Users\alima\AppData\Local\Temp\storyline-rehearsal-lbgAyi
1. write_episode replace at expected_version 0
  isError: false
  text: (ok)
  structured: {"version":1,"words":4}
2. get_series: the reviewer reads version 1, text "Mara opened the letter."
3. write_episode append (the text changes after the read)
  isError: false
  text: (ok)
  structured: {"version":2,"words":6}
   file: version 2, text "Mara opened the letter.\n\nShe leaves.", aiReview null
4. post_review with base_version 1 (the version read)
  isError: true
  text: The text changed since you read it (version 1 to 2). Read it again, then post.
  structured: {"code":409,"base_version":1,"version":2,"episode":"ep-1","n":1}
   file: version 2, text "Mara opened the letter.\n\nShe leaves.", aiReview null
5. post_review with no base_version
  isError: true
  text: base_version is needed: pass the version you read the episode at (get_series returns it; the story is at version 2). Nothing was posted.
  structured: {"code":400,"version":2}
   file: version 2, text "Mara opened the letter.\n\nShe leaves.", aiReview null
6. get_series again: version 2, text "Mara opened the letter.\n\nShe leaves." (length 36)
7. post_review with base_version 2 (the version re-read)
  isError: false
  text: (ok)
  structured: {"version":3,"aiReview":{"baseVersion":2,"reviewedLen":36,"reviewedHash":2683022782}}
   file: version 3, text "Mara opened the letter.\n\nShe leaves.", aiReview baseVersion 2, reviewedLen 36
```

Read at version 1 and posted at version 2: refused with the plain sentence, and the file still holds no review.
Without `base_version`: refused, naming the argument. Read again at version 2: accepted, stamped with version 2 and
the 36 characters the reviewer read.

## Before: origin/main at 365776e

The same script against a throwaway detached worktree of `origin/main` (removed afterwards). Step 4 only, as printed:

```
4. post_review with base_version 1 (the version read)
  isError: false
  text: (ok)
  structured: {"version":3,"aiReview":{"baseVersion":2,"reviewedLen":36,"reviewedHash":2683022782}}
   file: version 3, text "Mara opened the letter.\n\nShe leaves.", aiReview baseVersion 2, reviewedLen 36
```

On `main` the review read at version 1 is accepted and stamped as if it had been run on version 2, so the studio
would show it as current for "She leaves.", which the reviewer never saw. This is the ChatGPT finding, reproduced.
