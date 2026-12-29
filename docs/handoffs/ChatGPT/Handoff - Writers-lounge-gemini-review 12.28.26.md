---
title: "Writer's Lounge Gemini pipeline review, 28 December 2026 (ChatGPT)"
type: handoff
created: 2026-12-28
updated: 2026-12-29
sources:
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/CONTRIBUTING.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/HANDOFF.md
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/assistant-link.js
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/eval/score.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/gate.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/packet.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/prompts.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/app/lib/shapes.mjs
  - ext: https://github.com/alimam38/writers-lounge/blob/365776e/mcp/storyline-mcp.mjs
verified_at: 365776e
---

> Review by ChatGPT; kept for the record, not updated.

# Writer’s Lounge | Gemini pipeline review
Engineering addendum to the Writer’s Lounge handoff · [GitHub baseline 365776e](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/HANDOFF.md) · Local checkout 924072c plus uncommitted changes

**Recommendation.** Pilot a writer-approved episode workflow through the existing MCP connector. Start with one episode per draft and up to five planned episodes. Keep the story bible, episode plan and STATE ledger as the records writers edit. Treat proposed changes as suggestions until the writer accepts them. Publishing remains a separate decision.

## What to fix first

### 1. Tie each review to the draft the reviewer read

**Reproduced on GitHub main using synthetic text and a separate data folder.** The [review handler](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/mcp/storyline-mcp.mjs#L857-L862) accepts episode and review, then [stamps the current text](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/mcp/storyline-mcp.mjs#L554-L579). The [editor freshness check](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/gate.mjs#L21-L23) can detect later edits but cannot detect a change between reading and posting.

1. Append “Mara waits.” and read the episode at version 1. Prepare a review with three empty tier arrays.
2. Append “She leaves.” to reach version 2 before posting the prepared review.
3. Post against the same episode ID. Observed baseVersion 2 and staleFor false. The review now appears to cover a sentence the reviewer never saw.

**Change.** Extend post_review to require the version read by the reviewer, validate it before committing, and update client instructions and tests together. A mismatch must leave the last review and manuscript untouched. Return a reread request. Test correct, missing and stale versions, including an edit while four critics are running. A series-wide version is a conservative first choice. If unrelated changes cause frequent retries, introduce a revision tied to the episode and its review inputs.

### 2. Finish the local connector work before testing the pilot

**Local only, static inspection.** In the uncommitted checkout, app/assistant-link.js lines 241–245 assign remoteProgress.current on both branches without a declaration. Lines 343, 506 and 508 call that helper. mcp/storyline-mcp.mjs line 1058 calls cleanPublishProgress for a non-null payload without defining or importing it. These references can fail at runtime. The reviewed GitHub commit does not contain these edits.

Complete or isolate this work. Test a first connection without progress, a populated update, a null reset, invalid input, and reconnect with an older client. The writer remains the authority on publication. Recheck the ledger deletion scenario from WL-03 in the original handoff. Local commit 924072c contains a candidate fix.

### 3. Separate drafting context from established story facts

The [episode packet](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/packet.mjs#L310-L358) supplies a plan, the previous ending, state and open threads. A synthetic episode B received B’s own state and the previous draft’s ending. Episode C’s state was excluded. This matches the current packet’s purpose. It does not establish which facts the viewpoint character knew at the start of B.

Add a drafting view that selects approved facts before the target episode. Keep planned reveals, due threads and the current outline in a separate section. Filter the previous ending, bible notes and any search results by the same policy. The [full connector response](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/mcp/storyline-mcp.mjs#L235-L248) also includes the storyboard and bible, so filtering only the packet is insufficient. Consider a dedicated read-only draft brief.

**Acceptance test.** Ana learns a secret halfway through B. The opening brief must not list it as prior knowledge. B’s outline may deliberately schedule the reveal. C can use it only after approval. Redraft, reorder and restore B, then verify dependent facts are flagged for recheck. Never silently treat previously published or unreviewed legacy drafts as author-approved facts.

## How the eight supplied files fit

| Supplied file | Keep | Adapt or defer |
|---|---|---|
| Gemini_Novel_Writing_Workflow.md | Focused context and goal, complication, turn | Plan up to five episodes. Refresh the brief after each approved episode. |
| Complete_Gemini_Novel_Pipeline.md | Separate drafting, critique and status extraction | Split prose from verification answers. Define one interface shared with the implementation. |
| novel_pipeline.py | Prototype of three processing stages | Keep outside the studio. It has no persistence, approval workflow or enforced batch limit. See below. |
| Gemini_Pipeline_Review_Document.md | Behavioral cues, physical detail, character progression and style examples | Offer genre presets. A reward, fight or villain formula should not apply to every scene. |
| README.md | Guide to the earlier review package | It documents the package, with no application entry point. |
| Gemini_Novel_Pipeline_Team_Review_English_Final.md | Source-linked critique, proposed story updates, human approval and evaluation | Defer its week-one database work. Section 16 records unverified assumptions. Measure retrieval gaps first. |
| narrative-structure-skill.en.md | Optional arc templates, pre-draft beats, four post-draft checks | Apply book-level percentages to arcs when appropriate. Keep episode timing flexible for audio. |
| dialogue-rules-voice-cards-skill.en.md | Character rhythm, vocabulary, subtext, a signature line and speaker identification | Convert automatic rewrites into selectable edits. Distinguish character dialogue from narrator audio settings. |

**Prompt compatibility was tested.** Passing the supplied files to [fillPrompt](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/prompts.mjs) rejected GENRE, CHARACTERS and SAMPLES for dialogue, and GENRE, PROTAGONIST, AUDIENCE, LENGTH and EXISTING_MATERIAL for structure. Build a separate craft template renderer with explicit inputs. Preserve the contest renderer’s exclusions. Remove setup instructions for creating files, installing skills and reading links from runtime prompts.

**Python compatibility was inspected.** The guide returns a dictionary with a draft field and calls extract_status. The script returns a string and defines extract_status_update. The guide’s example loop would fail against that script. The script mixes check answers with prose and critique with revised text. It truncates cards at 6,000 characters and revised prose at 5,000, so the ending can disappear from the update. Parsing JSON alone does not validate its meaning.

If retained for offline experiments, configure credentials through the environment, validate the provider and model before use, enforce episode bounds in code, and handle incomplete responses and retries. Use structured outputs with separate prose, findings and proposed facts. Process the full approved text in scenes with stable source references. Reject unknown IDs, invalid fields and unsupported changes. A retry must never append the draft twice. The browser should continue to work without a model credential.

## Proposed pilot

1. **Plan.** Extend the [scene plan](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/shapes.mjs#L12-L31) with viewpoint, goal, complication, turn, intended hook and optional progression. Preview the proposed brief and let the writer edit it.
2. **Draft.** Send only the approved brief for one episode to the chosen co-writer. Keep the original draft available. Offer a read-aloud check and an estimated duration using the writer’s preferred narration pace.
3. **Review.** Show four categories in one review panel: continuity, character dialogue, prose and structure. Start with one structured response and measure whether separate passes improve detection. Merge findings before posting because each post replaces the episode review. Keep deterministic checks active. Treat style preferences as advice. Limit optional revision rounds to two before returning control.
4. **Confirm story changes.** Extract from the text the writer approved. Each suggestion needs an episode ID, source revision, supporting passage, affected character or thread ID, old value and proposed value. Allow accept, edit or reject per item. Example: “Ana learns the vault code in scene 3” changes Ana’s knowledge only. It does not grant that knowledge to the whole cast.
5. **Persist and recover.** First pilot with manual entry in STATE. Before automated writes, add a validated approval path with stale-write refusal and duplicate protection. Respect [ledger limits](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/packet.mjs#L9-L16) of six state rows and three new threads per episode, 400 and 200 across the series. Surface overflow. Do not drop accepted facts silently. Test backup, migration, restore and reconnect before rollout.

## Evidence required for expansion

- Use five synthetic or writer-approved episodes. Include a secret, a mistaken belief, a thread that closes, a changed ending and two characters with similar speech. Record false positives, missed contradictions, accepted edits, revision time and cost per episode.
- Require zero silent manuscript replacements, zero stale approvals, zero unapproved facts committed and zero future facts in the prior-knowledge section. Verify that a rejected change survives neither reload nor reconnect as approved state.
- Extend the [existing evaluation harness](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/app/lib/eval/score.mjs) with 10–20 labeled episodes. Compare a single critique with split passes using the same inputs. Measure speaker attribution, grounded corrections and false positives separately.
- Start with exact IDs, timeline filters and local text search. If 20 representative questions expose missed evidence, compare hybrid retrieval with that baseline. Add reranking or graph infrastructure only when measured gains justify the added maintenance. Any index must be rebuildable from approved records.
- Keep multi-series indexing behind WL-05 project isolation. Preserve WL-01 conflict recovery and WL-02 reliable saves before bulk drafting. WL-04 governs published totals independently of story approval.

## Scope and local test evidence

The eight named files were reviewed as proposals. No embedded setup instructions were followed. The Python script, external model services, third-party benchmarks, pricing and live browser integration were not tested. The isolated review timing check used GitHub main. The following targeted Node suites ran on the local working copy, each with exit code 0. These are existing tests, not coverage of the proposed pilot.

```text
packet 55 passed, 0 failed
prompts 31 passed, 0 failed
gate 64 passed, 0 failed
eval/eval 158 passed, 0 failed
series-doc 103 passed, 0 failed
brief-card 74 passed, 0 failed
backup 60 passed, 0 failed
eval/style-gate 23 passed, 0 failed
```

Before merging, follow [CONTRIBUTING.md](https://github.com/alimam38/writers-lounge/blob/365776e80796c8faf54b6b8bfd8f61e79afac646/CONTRIBUTING.md) for fresh full checks, a plan for new functionality, migration safety, independent review and recorded browser and connector rehearsals.
