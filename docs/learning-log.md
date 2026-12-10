# Learning log

## Numbers per feature

| Issue | Time spent | Iterations until tests pass | Reviewer findings (real / false) | Manual fixes |
|---|---|---|---|---|
| #77 | not measured | all passed (the workflow change has not run on a runner) | not run (workflow file only) | 0 |
| #54 | not measured | all passed (docs only) | not run (docs only) | 0 |
| #48 | not measured | all passed | 1 real / 0 false (version bump; plus a process note) | 0 |
| #60 | not measured | all passed first time | 0 | 0 |
| #55 | not measured | all passed | not run (small deletions, checked by hand: 1 problem found) | 0 |
| #47 | not measured | all passed after review fix | 1 real / 0 false (self-graded) | 0 |
| #46 | not measured | 1 unexplained failure of 2 tests in one run before review; all passed after | 4 real / 0 false (self-graded) | 0 |
| #51 | not measured | all passed | not run (workflow file only) | 0 |
| #49 | not measured | all passed first time | 0 | 0 |
| #43 | not measured | all passed after review fixes | 2 real / 0 false (plus a docs note) | 0 |
| #56 | not measured | all passed | 1 real / 0 false (wording) | 0 |
| #53 | not measured | all passed first time | 0 | 0 |
| #52 | not measured | all passed; no review changes to code | 1 real / 0 false (README) | 0 |
| #45 | not measured | 1 (122 unit and 10 browser tests passed after first implementation; 126 after the review fixes) | 5 real / 0 false (self-graded; one left to #43) | 0 |
| #44 | not measured | 1 (109 tests passed after first implementation; 117 after the review fixes) | 5 real / 0 false (self-graded) | 0 |
| #12 | not measured | 1 (94 tests passed after first implementation; 98 after the review fixes) | 7 real / 0 false (6 fixed, 1 partly: #59) | 0 |
| #16 | not measured | 2 (one existing schema test needed the new field; then 89 passed; 90 after the review fix) | 1 real / 0 false (plus 2 minor notes) | 0 |
| #15 | not measured | 1 (79 unit tests and 8 end-to-end tests passed after first implementation) | 1 real / 0 false | 0 |
| #14 | not measured | not recorded (71 unit tests passed before review; 73 after the review fixes) | 2 real / 0 false | 0 |
| #38 | not measured | 1 (6 end-to-end tests passed first time) | 1 real / 0 false | 0 |
| #8 | not measured | 1 (55 tests passed after first implementation; review fixes passed 58) | 4 real / 0 false | 0 |
| #6 | not measured | 1 (50 tests passed after first implementation; rework after review passed 52) | 3 real / 0 false | 0 |
| #5 | not measured | 1 (38 tests passed first time after implementing; 2 more went red then green for the review fixes) | 2 real / 0 false | 0 |
| #2 | not measured | 2 (first install failed on peer dependency; second succeeded) | not run | 1 (the peer-dependency bump) |
| #4 | not measured | 2 test failures before passing | not run | 2 (cleanup, aria name) |
| #7 | not measured | 1 test failure before passing (version-0 migration returned a value for a string input) | not run | 1 (migration guard) |
| #10 | not measured | not applicable | 1 real / 0 false (on a planted flaw only) | 0 |
| #11 | not measured | 1 (hook checked with a deliberately broken test) | not applicable | 0 |
| #1 | not measured | 1 (lint and build passed first time) | not run | 1 (package name renamed from app-tmp) |
| #3 | not measured | 1 (tests, lint and build passed first time) | not run | 0 |
| #9 | not measured | 1 (tests, lint and build passed first time) | not run | 0 |
| #21 | not measured | 1 (tests, lint and build passed first time) | not run | 0 |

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

### #1 Scaffold
- Asked for: the Next.js app, deployed on Vercel.
- Claude did: created the app in a worktree, moved it into the repo root, added local.db to .gitignore, and opened PR #22.
- I had to correct: the Vercel import and preview check were left to the user. The package name said app-tmp.
- Changed in the workflow because of it: merge flow and worktree cleanup added to AGENTS.md (#3). Cleanup of #1 and #2 done only when asked.
- Would do differently: remove worktrees and move the board card as part of the same step.

### #3 CLAUDE.md and repo conventions
- Asked for: CLAUDE.md with the repo conventions, plus the merge and worktree rules.
- Claude did: a Haiku subagent wrote the Repo conventions section in AGENTS.md and CLAUDE.md. Claude checked that no managed lines were removed, ran checks, opened PR #25, and merged it.
- I had to correct: nothing noted.
- Changed in the workflow because of it: merge flow, worktree rule, and board rule still pending in AGENTS.md.
- Would do differently: add the board rule and temp-file rule in the same PR.

### #9 feature-workflow skill
- Asked for: a skill that plans, writes tests first, implements, and verifies.
- Claude did: wrote .claude/skills/feature-workflow/SKILL.md, checked the frontmatter, ran checks, opened PR #29, and merged it.
- I had to correct: triggering on three feature requests was not tested. It needs a fresh session.
- Changed in the workflow because of it: nothing yet.
- Would do differently: test triggering before merging.

### #21 MCP server and next-dev-loop
- Asked for: the Next.js MCP server and the bundled-docs setup.
- Claude did: added .mcp.json, installed next-dev-loop into .agents/ with a symlink in .claude/skills/, and opened PR #26, which was merged.
- I had to correct: the fresh-session check and agent-browser are not done.
- Changed in the workflow because of it: nothing yet.
- Would do differently: read the skill before installing it.

### #1 Vercel deploy and access protection
- Asked for: the app deployed on Vercel with production and preview URLs, and the public access closed for testing.
- Claude did: read GitHub deployments and Vercel scope (no deployments found; connector returned 403). Gave the user the import and protection steps. Verified both URLs with curl after the user changed the setting.
- I had to correct: the plan claimed protection before it was checked. Production stayed public until the user chose "All Deployments".
- Changed in the workflow because of it: nothing yet (rule pending: verify URLs before saying access is protected).
- Would do differently: check each URL after a settings change, before saying it is done.

### #5 Add, edit and delete a card
- Asked for: a card dialog for create and edit, zod validation with inline errors, delete confirmation, new cards in Saved.
- Claude did: wrote tests first, implemented it, ran 42 tests, lint, build, and a headless Chrome add/edit/delete check; the reviewer subagent ran. First feature run through feature-workflow (invoked by name, so triggering is still untested). Time not measured.
- I had to correct: nothing noted from the user; the reviewer found the focus problems.
- Changed in the workflow because of it: nothing yet.
- Would do differently: test focus behaviour with the first tests; check that the hook runs in the worktree.

### #6 Move a card between columns
- Asked for: drag and drop with @dnd-kit/core plus a "Move to..." menu, both calling moveCard.
- Claude did: implemented both; ran 52 tests, lint, build, and a headless Chrome drag and menu check with reload; reviewer ran.
- I had to correct: the user asked that board cards be moved by dragging on the board.
- Changed in the workflow because of it: nothing in the repo yet.
- Would do differently: run new tests before implementing; avoid select as an action menu.

### #8 Empty states and a responsive layout
- Asked for: empty column text, first-run call to action, snap scrolling on small screens, no page overflow at 375px and 1280px.
- Claude did: implemented it; 58 tests, lint, build; headless Chrome measured no page overflow at 375px and 1280px (before the review fixes); reviewer ran.
- I had to correct: nothing noted from the user on the feature.
- Changed in the workflow because of it: nothing yet.
- Would do differently: test loading and focus states from the start.

### #38 End-to-end tests with Playwright
- Asked for: tests that can run after each deployment.
- Claude did: 6 browser tests, config, npm run test:e2e, GitHub Actions workflow, README note; reviewer ran.
- I had to correct: nothing noted from the user.
- Changed in the workflow because of it: added end-to-end tests.
- Would do differently: check where a secret is sent before writing the config.

### #14 Filter the board by status
- Asked for: a status filter kept in the URL.
- Claude did: added lib/filter-cards.ts, a "Show" select (all, active, or one status; active hides Rejected) that writes ?status=, and unit and end-to-end tests. The reviewer found two problems; both got a failing test and a fix. 73 unit tests, lint and 7 Playwright tests passed.
- I had to correct: asked for this log to be written before the work continued.
- Changed in the workflow because of it: nothing yet.
- Would do differently: write the log entry as part of each feature, before pausing.

### #15 CSV export
- Asked for: all cards, with status, as a CSV file that opens correctly in a spreadsheet.
- Claude did: added lib/csv.ts (quoting, formula-injection guard, UTF-8 byte order mark) and an Export CSV button. Tests check the downloaded bytes; the file was not opened in a spreadsheet app.
- I had to correct: asked why a permission prompt still appeared after the restart (EnterWorktree on a sibling folder).
- Changed in the workflow because of it: no more EnterWorktree; work in the new folder by full path.
- Would do differently: test the filtered case with the first export tests.

### #16 Follow-up date and overdue badge
- Asked for: an optional follow-up date, a schema bump with a migration, and an overdue badge for active cards.
- Claude did: added the field, version 2 migration, date input, badge, and a CSV column. 90 unit tests, lint and 10 Playwright tests passed.
- I had to correct: nothing from the user. The reviewer found that a half-typed date was silently saved as empty.
- Changed in the workflow because of it: nothing yet.
- Would do differently: test invalid input for every new input type.

### #12 Plugin packaging
- Asked for: the skill, reviewer and hook as a plugin that installs into a clean project.
- Claude did: added plugins/feature-workflow/, a marketplace file and hook tests. Installed it into an empty folder with a separate config directory; the inventory listed 1 skill, 1 agent, 1 hook. Not tried in a live session.
- I had to correct: nothing from the user. The reviewer found seven problems, including a hook that would fail every edit in a fresh npm project.
- Changed in the workflow because of it: the pieces can be installed elsewhere.
- Would do differently: test the hook against a freshly initialised project from the start.

### #57 Reviewer evaluation
- Asked for: why the reviewer missed what the ponytail audit found, how it can improve, evaluation criteria, and a fix order.
- Claude did: sorted the 16 issues by whether the reviewer had seen the code; wrote docs/reviewer-evaluation.md and docs/fix-plan.md.
- I had to correct: an earlier claim that the plugin wording was fixed was false.
- Changed in the workflow because of it: nothing yet; planned in #46 and #48.
- Would do differently: prove each reviewer fix with a test or search before logging it.

### #44 Test hook in worktrees
- Asked for: the hook must test the checkout that holds the edited file.
- Claude did: rewrote both hook copies to be identical, added tests with real git worktrees, and ran the hook against a broken test in a worktree.
- I had to correct: nothing from the user. The reviewer, asked about failure cases, found older git, broken package.json, nested repositories and silent skips.
- Changed in the workflow because of it: the hook tests worktrees and JSON edits.
- Would do differently: ask the failure-case questions in the first review request every time.

### #45 Show storage errors
- Asked for: tell the user when loading or saving fails, including data from a newer version.
- Claude did: added an alert for load, save, delete and move failures; a failed save keeps the form and its input.
- I had to correct: the user asked that the docs be kept up to date, including the fix plan.
- Changed in the workflow because of it: the fix plan is updated in each issue's pull request.
- Would do differently: test the second step failing, not only the first.

### #52 Pin the next-devtools MCP server
- Asked for: issue #52 (from the audit).
- Claude did: Pinned next-devtools-mcp to 0.4.2 with a test.

### #53 Set the page title and description
- Asked for: issue #53 (from the audit).
- Claude did: Set the page title and description, with a test.

### #56 Check the running app with the browser tests
- Asked for: issue #56 (from the audit).
- Claude did: Step 6 of the feature-workflow skill now runs the browser tests.

### #43 Never overwrite unreadable stored data
- Asked for: issue #43 (from the audit).
- Claude did: Unreadable stored data is never overwritten; invalid and duplicate-id entries are kept in storage and counted on screen.

### #49 Move focus to Add card after a delete
- Asked for: issue #49 (from the audit).
- Claude did: After a delete, keyboard focus moves to Add card.

### #51 Check pull requests in CI
- Asked for: issue #51 (from the audit).
- Claude did: Added a CI workflow: lint, type check, tests and build on pull requests and master.

### #46 Restrict the reviewer's Bash with a hook
- Asked for: issue #46 (from the audit).
- Claude did: A hook limits the reviewer agent's Bash to git status, diff and log, in both copies.

### #47 Keep changes made in other tabs
- Asked for: issue #47 (from the audit).
- Claude did: Edits save only changed fields and never recreate a deleted card; the board follows changes from other tabs.

### #55 Small cleanups
- Asked for: issue #55 (from the audit).
- Claude did: Removed the unused mono font, CardStore.getCard and the setup smoke test.

### #60 Refresh the overdue date when the tab is shown
- Asked for: issue #60 (from the audit).
- Claude did: The Overdue badge updates when a tab becomes visible again.

### #48 Make the reviewer follow new files and failure paths
- Asked for: issue #48 (from the audit).
- Claude did: The reviewer reads new files, follows failure paths and says what it did not check. Also fixes the plugin wording (#59).

### #54 Update the README and handover
- Asked for: issue #54 (from the audit).
- Claude did: Rewrote the handover and updated the README to the current state, checked against git, GitHub and a test run.

### #77 Slow end-to-end runs
- Asked for: stop end-to-end runs stalling for minutes in `npx playwright install --with-deps chromium`.
- Claude did: dropped `--with-deps` and set a 10 minute job timeout, after apt logs from both runner image versions showed every Chromium library already installed (some were only upgraded) and only fonts newly added.
- I had to correct: nothing noted
- Changed in the workflow because of it: `e2e.yml` no longer runs apt and has a time limit.
- Would do differently: not recorded

## Session record up to 2026-12-02

- Merged: #5 (PR #35), #6 (PR #36), #8 (PR #37), #38 (PR #39). Board cards moved to Done.
- Later the same day: #14 (PR #40), #15 (PR #41), #16 (PR #42) merged, then #12.
- Waiting on the user: #17 (Turso), #18 (access model).
- Setup changes: workspace permission rules (repo-local, then user-level), Vercel bypass secret in .env.local and GitHub secrets (set by the user), Claude in Chrome loaded by restarting with claude --chrome.
- Open: the end-to-end workflow did not start by itself after the #38 deployment (cause unknown); the test hook runs in the main checkout, not the worktree; docs/handover.md is out of date; touch devices are untested.

## Steering prompts for independent work

Recorded 2026-12-02. These are the user's prompts from one session, quoted as typed, with what each one changed.

| Prompt | What it changed |
|---|---|
| "Read docs/handover.md, AGENTS.md and the last rows of docs/miss-log.md. Check the GitHub project board and git worktree list. Then start issue #5 with the feature-workflow skill, following the merge flow in the handover." | Started from written state, a named skill and a defined finish. |
| "don't ask me for permission, i'm afk" | Continue without stopping for routine decisions. |
| "I'm AFK, go full auto on issues  through merge, following the handover flow." | Implement, review, merge and clean up issue after issue. |
| "you didn't move the issue to in progress on github board before starting work, do it now" | Board move became a separate, verified step. |
| "[Image #1] in kanban board it's still in todo column, next time update it by dragging from board" | Saved as a preference. Browser tools were not available, so cards were moved with gh. |
| "[production URL], how can we connect playright or browser extension or plugins or  something so that you can test after each deployment" | Led to issue #38, Playwright tests against the deployment. |
| "yes, create the issue and write the Playwright tests" | One-line approval of a proposed plan. |
| "set root permission [workspace folder] so that next time you don't have to ask for permission during creating/deleting new workspace" | Permission rules for the workspace folder, so fewer prompts. |
| "yes but compact and restart first" | State saved to memory before the context was cleared. |
| "continue, but before continue write down docs/learning-log what we did" | Log written before more work. |
| "why you still asking for permission after restart" (with a screenshot) | Stopped using EnterWorktree, which always prompts for a folder outside .claude/worktrees/. |

What made this work: a handover file, repo rules in AGENTS.md, a stated merge flow, and short corrections when a step was missed. The permission rules needed a second pass: the first version was set only in the repo and did not cover file edits.

## Playwright setup (facts)

Facts that can be claimed:
- 6 end-to-end tests added in #38 (add, edit, delete, validation, menu move, drag, layout at 375px and 1280px). #14 adds a 7th for the filter.
- The 6 tests from #38 passed against the protected Vercel production deployment, from a local machine and from a manually started GitHub Actions run.
- The deployment bypass secret is sent once and traded for a cookie, so it does not reach other origins.
- Not working yet: the automatic run after a deployment. Time saved was not measured.

`playwright.config.ts`:

```ts
import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// With BASE_URL the tests run against a deployment. Without it they build the
// app and run it locally.
const baseURL = process.env.BASE_URL;
const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

if (baseURL && !secret) {
  throw new Error(
    "VERCEL_AUTOMATION_BYPASS_SECRET is required to test a deployment.",
  );
}

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: baseURL ?? "http://localhost:3200",
    // Locally use the installed Chrome. CI installs Playwright's Chromium.
    channel: process.env.CI ? undefined : "chrome",
  },
  webServer: baseURL
    ? undefined
    : {
        command: "npm run build && npm run start -- --port 3200",
        url: "http://localhost:3200",
        timeout: 180_000,
      },
});
```

## Entry template

### #<issue> <title>
- Asked for:
- Claude did:
- I had to correct:
- Changed in the workflow because of it:
- Would do differently:

## #76 JSON backup and restore (2026-12-03)

- Asked for: delegate to sub-agents, with model and effort set by difficulty.
- Claude did: Opus at high effort built it, because a bad restore destroys data; the reviewer checked it; the same agent fixed five findings.
- I had to correct: nothing from the user.
- Changed in the workflow because of it: nothing yet; the reviewer's refused git access is logged.
- Would do differently: ask for a test of the step after each recovery in the first prompt.

## #87 Stats header (2026-12-03)

- Asked for: split the #20 backlog and delegate the next independent task.
- Claude did: Sonnet at medium effort built it; the reviewer found no code defects.
- I had to correct: nothing from the user.
- Changed in the workflow because of it: nothing.
- Would do differently: have the building agent write the short plan the skill asks for; it skipped it and read the Next.js guide late.

## #84 Search (2026-12-03)

- Asked for: delegate the next independent task.
- Claude did: Sonnet at medium effort built it; the reviewer found one problem and the same agent fixed it.
- I had to correct: nothing from the user.
- Changed in the workflow because of it: the prompt now asks for the plan and the Next.js guide before code, which it did.
- Would do differently: ask what happens to a card on every action, not only on add.

## #17 Turso storage (2026-12-03)

- Asked for: move storage to Turso; delegate with model and effort by difficulty.
- Claude did: asked the access, test-data and old-card questions first; Opus at high effort built it, rebased it, and fixed three review findings.
- I had to correct: nothing; the user set up both databases, and Vercel branching had to be turned off after a preview failed to provision.
- Changed in the workflow because of it: none.
- Would do differently: check the integration's environments and branching options before the first push after adding a database.

## #19 README and public-repo decision (2026-12-03)

- Asked for: README, wording from traceable numbers, record the public-repo decision, no personal data in files.
- Claude did: rewrote the stale README parts, counted 10 features and 22 reviewer findings, redacted two quoted prompts above, and installed the plugin into an empty configuration directory.
- I had to correct: asked that no email or personal information go into any document in the repo.
- Changed in the workflow because of it: the handover now carries that rule.
- Would do differently: record each feature's reviewer count in the table as it merges; the later ones are only in prose.

## #85 CSV import (2026-12-03)

- Asked for: build with a sub-agent, then complete the remaining tasks.
- Claude did: Sonnet at high effort built it, resumed after a usage limit, and fixed four review findings.
- I had to correct: nothing from the user.
- Changed in the workflow because of it: none.
- Would do differently: ask for a pending state on every slow step in the first prompt.

## #86 Card timeline (2026-12-03)

- Asked for: complete the remaining tasks with sub-agents.
- Claude did: Opus at high effort built it; the review found three problems; the version bump was removed so old deployments keep working.
- I had to correct: nothing from the user.
- Changed in the workflow because of it: none.
- Would do differently: require in the first prompt that a migration keeps the previous deployment working.

## #97 Near-copies (2026-12-03)

- Asked for: delegate the new audit issues that do not depend on each other.
- Claude did: Sonnet at low effort; half of the issue was already done by #86.
- I had to correct: nothing from the user.
- Changed in the workflow because of it: none.
- Would do differently: check an audit issue against the latest master before assigning it.
## #96 Size limit message (2026-12-03)

- Asked for: delegate the audit issues; random server ports, stopped afterwards.
- Claude did: Sonnet at medium effort; most claims were already fixed by #86.
- I had to correct: the user asked for separate ports so parallel agents stop blocking each other.
- Changed in the workflow because of it: `E2E_PORT` and a port rule.
- Would do differently: follow the next action each error message suggests, in a test.

## #95 Double save (2026-12-03)

- Asked for: delegate the audit issues.
- Claude did: Sonnet at medium effort; two review rounds widened the fix to late answers.
- I had to correct: nothing from the user.
- Changed in the workflow because of it: none.
- Would do differently: ask what happens when the answer arrives after the user has moved on.

## #98 Double move (2026-12-03)

- Asked for: delegate the audit issues, one after another where they depend.
- Claude did: Sonnet at medium effort, resumed after a usage limit; reused the #95 guard.
- I had to correct: nothing from the user.
- Changed in the workflow because of it: none.
- Would do differently: test two actions overlapping in the first pass.

## #106 Move errors (2026-12-03)

- Asked for: build the follow-up from the #98 review.
- Claude did: Sonnet at medium effort; review findings fixed; a flaky test traced to its cause and fixed.
- I had to correct: nothing from the user.
- Changed in the workflow because of it: none.
- Would do differently: chase a flaky test the first time it fails.

## #109 Remove personal career wording (2026-12-10)

- Asked for: find and remove text written for the author's own job search, since the repository is public.
- Claude did: searched tracked files, branches, history and GitHub titles; removed the README section and reworded the learning log.
- I had to correct: the fix sat committed but unpushed in a worktree; the user found the section still in the README.
- Changed in the workflow because of it: none.
- Would do differently: keep personal-use notes out of the public repository from the start, and open the PR in the same session.
