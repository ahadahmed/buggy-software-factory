# Learning log

## Numbers per feature

| Issue | Time spent | Iterations until tests pass | Reviewer findings (real / false) | Manual fixes |
|---|---|---|---|---|
| #2 | not measured | 2 (first install failed on peer dependency; second succeeded) | not run | 1 (the peer-dependency bump) |
| #4 | not measured | 2 test failures before passing | not run | 2 (cleanup, aria name) |
| #7 | not measured | 1 test failure before passing (version-0 migration returned a value for a string input) | not run | 1 (migration guard) |
| #10 | not measured | not applicable | 1 real / 0 false (on a planted flaw only) | 0 |
| #11 | not measured | 1 (hook checked with a deliberately broken test) | not applicable | 0 |

## Entries

One entry per feature, five lines.

### #2 Vitest setup
- Asked for: not recorded
- Claude did: Set up Vitest and bumped @types/node to ^22 to fix the peer-dependency error.
- I had to correct: Vitest 5 needs @types/node 22 or newer. The project had 20.
- Changed in the workflow because of it: nothing yet
- Would do differently: not recorded

### #4 Board tests
- Asked for: not recorded
- Claude did: Added board tests and afterEach cleanup in vitest.setup.ts. Used aria-label with the status name for the region.
- I had to correct: Testing Library did not clean up automatically. The accessible name included the card count.
- Changed in the workflow because of it: nothing yet (CLAUDE.md change not yet, pending issue #3 follow-up)
- Would do differently: not recorded

### #7 Version-0 migration
- Asked for: not recorded
- Claude did: Added a version-0 migration with a migration guard.
- I had to correct: The version-0 migration returned a value for a string input.
- Changed in the workflow because of it: nothing yet
- Would do differently: not recorded

### #10 Reviewer subagent test
- Asked for: not recorded
- Claude did: Ran a reviewer subagent test against a planted flaw. Found 1 real finding and 0 false findings.
- I had to correct: The test run had no Glob or Grep tool, so it could not open node_modules/next/dist/docs.
- Changed in the workflow because of it: Subagent tool list to be verified in a fresh session.
- Would do differently: not recorded

### #11 Test hook
- Asked for: not recorded
- Claude did: Added a test hook that blocks when tests fail.
- I had to correct: nothing noted
- Changed in the workflow because of it: nothing yet
- Would do differently: not recorded

### #<issue> <title>
- Asked for:
- Claude did:
- I had to correct:
- Changed in the workflow because of it:
- Would do differently:
