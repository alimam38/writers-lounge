# CLAUDE.md

<!-- handoff:learnings:begin -->
## Session Learnings (auto-updated by handoff)

### Implicit Rules
- Repo C:\Users\alima\Code\writers-lounge is the real A6 home (Next.js 15.5.29 static export, output:export, trailingSlash). Dropbox 'Craft Anything\Writer's Lounge' + C:\Users\alima\Projects\writers-lounge are OTHER copies — canonical-copy unresolved; A6 all in Code. Session env working dir flipped to Dropbox writing-studio (single-HTML studio, DIFFERENT artifact) — do NOT build A6 there
- Scripts in root package.json: build, serve, start, mcp, lint:prose, test:mcp, test:gate, test:map, test:scaffold, test:eval, test:style, test:pack, test:packet, test:store, test:backup, test:series, test:contest, test:schedule; NO dev script (.claude/launch.json runs npx next dev -p 3000); all run from ROOT not app/ (test:mcp = node mcp/test.mjs, test:gate = node app/lib/gate.test.mjs)
- test:mcp count is machine-conditional: 151 with non-loopback IPv4, 150 without (one SKIP; one more SKIP where the account can create files in a denied folder, e.g. root); 14 MCP tools incl. list_episodes, set_current_episode, list_restore_points and restore_series; with more than one episode every write tool needs episode (id or 1-based n) and refuses without it; series.json holds episodes[] + currentEpisodeId (pure rules in mcp/series-file.mjs, flat file migrated once with series.pre-migration-<ts>.json) (dry run, then confirm RESTORE at expected_version; pure rules in mcp/restore.mjs; runbook docs/operations/recovery.md)
- No em-dashes in UI copy; CSS tokens on :root; no innerHTML (JSX/createElement only)
- External-facing name = Aliman Neal in full
- Connector FNV-1a fingerprint (editor must match byte-for-byte): h=0x811c9dc5; for charCode: h=Math.imul(h^c,0x01000193); return h>>>0. Vectors: ''=0x811c9dc5, 'foobar'=0xbf9cf968
- localStorage keys: the registry is KEYS in app/lib/store-core.mjs, and every write goes through app/store.js (write returns false, never throws). Keys: storyline-series (schema 2: {schema, episodes:[{id,title,text,status:{status,publishedAt},plan,beat,arc,aiReview,createdAt,updatedAt}], currentEpisodeId, migratedAt}; n = index+1, never stored; app/lib/series-doc.mjs), storyline-notes, storyline-settings, storyline-ownership, storyline-storyboard, storyline-storyboard-prev, storyline-bible, storyline-ledger (STATE rows: {states, threads}, durable; app/lib/packet.mjs), storyline-draft-request, storyline-voice, storyline-recent-chats, storyline-demo-user, storyline-assistant-link, storyline-link-sync, storyline-link-url (tests only: a loopback /series address for the link), storyline-laser-seen, storyline-tip-seen. Legacy, read only for one release (migrated into storyline-series on first load, never written): storyline-episode-1(+-title/-status), storyline-plan, storyline-episodes, storyline-ai-review-status, storyline-ai-sanctioned-hash. Editor route /create/episode/?n=<number>; the link syncs every episode by id (pure merge rules in app/lib/link-merge.mjs, tested in test:series). Backups (dashboard, schema 2) hold the durable ones
- Connector link: http://127.0.0.1:4723/series, x-storyline:1 header, localhost-only; MCP stdio via node mcp/storyline-mcp.mjs; STORYLINE_DATA env overrides data dir (default ~/.storyline)
- e2e harness exists at scratchpad/harness/serve.mjs (serves out/ on 3111, link 4723, control /tool on 4724) — reusable for future browser verification
- Orchestration (fable-baton): delegate search->scout, edit/test->executor, verify->verifier; design/judgment/safety-critical stays with main Opus; executors did excellent mutation + e2e testing this session

### Key Decisions
- Decision: Route A connector-driven — Reason: browser is static export, cannot call a model; co-writer drives MCP connector, studio renders/gates what returns
- Decision: honesty rules enforced in connector not copy (post_review forces status:open, rejects unsourced tier2/tier3, stamps by/at/baseVersion/reviewedLen/reviewedHash, rejects dup ids per tier, browser can never write aiReview) — Reason: thesis requires AI output be ungameable, not trusted to behave
- Decision: persisted human-status merge, localStorage storyline-ai-review-status keyed <tier>:<id>, sig=tier2 wrong|right|why / tier3 line|why, only handler-settable status restores — Reason: writer Fix/Keep/Route must survive re-post AND reload while connector review always reads all-open; whitelist stops corrupt status becoming silent gate bypass; also closes old re-block-on-reload gap
- Decision: staleness = page FNV-1a fingerprint vs connector stamp; stale blocks hard gate like not-reviewed — Reason: review run on older draft must not look current (unverifiable stays flagged)
- Decision: stop connector hardening at protocol-reachable crashes, DECLINE deep-nesting-on-hand-corrupted-file + EPIPE — Reason: not reachable by any request/message; fixing = gold-plating
- Decision: fixItem refuses to mark fixed if span absent from draft — Reason: blocking item must not clear gate without a real change
- Decision: deterministic-floor coexistence + authority-gate semantics deferred to governance thread, flagged to user not silently settled — Reason: thesis calls, user's to make

<!-- handoff:learnings:end -->
