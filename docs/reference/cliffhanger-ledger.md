---
title: Cliffhanger Rotation and Paywall Gates
type: reference
created: 2026-12-06
updated: 2026-12-13
sources:
  - raw: serialized-audio-framework.md
  - code: app/lib/review.mjs
  - ext: https://sherpa.pocketfm.com/academy/write-your-episodes/cliffhangers
  - ext: https://sherpa.pocketfm.com/academy/grow-your-audience/why-listeners-drop
verified_at: 63f33bb
---

Lookup rules for ending episodes and pacing season paywall spikes. Used alongside [[episode-architecture]].

## Cliffhanger Types (Mandatory Rotation)

House rule (unverified): the four types and the mandatory rotation are the studio's own, not the platform's. The platform's Writer Academy teaches ten ending types and only warns against repeating one every time ("Cliffhangers: 10 types", read 2026-11-26, recorded in the task notes `academy-teaching-points.md`, outside this repo). The counted review checks hook *length* (last paragraph past 80 words, when the draft is in range) in `app/lib/review.mjs`. It does not check type or rotation; those stay intended, not implemented.

| Type           | Definition                                                         | Audio Cut Trigger                                        |
|:-------------- |:------------------------------------------------------------------ |:-------------------------------------------------------- |
| **Revelation** | A hidden identity, secret power tier, or betrayal is exposed.      | Cut immediately on the reaction or spoken reveal.        |
| **Reversal**   | A sure victory flips into defeat, or an underdog turns the tables. | Cut on the physical impact or decisive system alert.     |
| **Deadline**   | A ticking clock, incoming strike, or survival threshold begins.    | Cut as the timer/threat locks in—never after resolution. |
| **Intrusion**  | An unexpected third party or catastrophic external event enters.   | Cut on the arrival line or sensory disruption.           |

How the four house types map to the academy's ten ending types (the studio's reading, unverified):

| House type | Closest academy ending types |
|:-------------- |:------------------------------------------------------------------ |
| **Revelation** | sudden twist; half a secret; teased reveal (the listener knows more than the character) |
| **Reversal**   | sudden twist; the hidden card (the underestimated lead uses a secret power) |
| **Deadline**   | life or death; dilemma between two bad options |
| **Intrusion**  | sudden twist; life or death |

The academy's other types have no house type: unanswered question, emotional peak, and refusal of the very thing the title promises. "One problem solved while a bigger one opens" is what the Every +10 row below asks for.

## Paywall Gate Thresholds

House rule (unverified): the windows (Episodes 1 to 3, 8 to 12, and every +10) are the studio's own. The academy reports that its top shows are free for roughly their first five hours, around Episode 30, and that a steep drop mid-show usually marks the paywall rather than a story failure ("Why do listeners stop listening?", read 2026-11-26). That is later than the first gate below, so treat Episodes 8 to 12 as the studio's pacing choice, not the platform's paywall.

| Episode Window         | Gate Role          | Required Hook Intensity                                                                      |
|:---------------------- |:------------------ |:-------------------------------------------------------------------------------------------- |
| **Episodes 1–3**       | Series Hook        | Establish core system/power anomaly + immediate personal betrayal or threat.                 |
| **Episodes 8–12**      | First Paywall Gate | Peak **Revelation** or **Reversal**; protagonist crosses first major power/status threshold. |
| **Every +10 Episodes** | Arc Paywall Spike  | Resolve current sub-antagonist while opening a higher-tier threat in the final 50 words.     |

## Guardrails

> ⚠️ **No Consecutive Repeats:** Never use the same cliffhanger type in Episode `N` that was used in Episode `N-1`.

> ⚠️ **Final 50-Word Cut:** End the episode at peak unresolved tension. Never include wind-down reflection, aftermath walking, or summary lines after the hook lands.
