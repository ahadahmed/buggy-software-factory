# Miss log

One row per workflow failure. Fill in while it happens.

| Date | Issue | What happened | Cause | Fix | Changed in (skill / subagent / hook / CLAUDE.md) |
|---|---|---|---|---|---|
| 2026-12-02 | #2 | Installing Vitest failed with an npm peer-dependency error. Vitest 5 needs @types/node 22 or newer. The project had 20. | Version mismatch between Vitest's peer dependency and the project's @types/node. | Bumped @types/node to ^22 (types only). | none (setup issue, not a workflow failure) |
| 2026-12-02 | #4 | Board test found the same column twice across tests. | Testing Library does not clean up automatically when Vitest globals are off. | Added afterEach cleanup to vitest.setup.ts. | CLAUDE.md (note the setup rule). Not yet, pending issue #3 follow-up. |
| 2026-12-02 | #4 | A test could not find a region by name because the accessible name included the card count. | aria-labelledby used the heading text, which contains the count. | Used aria-label with the status name. | none |
| 2026-12-02 | #10 | The reviewer test run had no Glob or Grep tool, so it could not open node_modules/next/dist/docs. | The test agent's tool set differed from the real reviewer's tool list. | Recorded here. The real subagent needs a fresh session to confirm the tools. | subagent (verify tool list) |
