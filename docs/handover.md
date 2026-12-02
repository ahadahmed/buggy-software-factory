# Handover: buggy-software-factory

Last updated: 2026-12-02, at `master` 0da9287 (PR #75). Read this first, then `AGENTS.md` and `README.md`.

## Where things stand
- A Next.js 16.5 job tracker: five-column board, add, edit, delete, move by drag or menu, status filter, CSV export, follow-up date with an overdue badge. Data is in `localStorage` (schema version 2) behind the async `CardStore` in `lib/storage`.
- Tests: `npm test` passed 381 tests in 23 files after `npm ci`; lint passed. `e2e/board.spec.ts` lists 11 Playwright tests.
- The repository is public. The GitHub project board (project 3) is private.
- The production URL redirects to Vercel login, and so did the one deployment URL checked. Production was not checked while logged in.

## Merged
| Area | Issues | PRs |
|---|---|---|
| Setup, base app, workflow, logs | #1 to #4, #7, #9 to #11, #13, #21 | #22 to #34 |
| Card features and end-to-end tests | #5, #6, #8, #38 | #35 to #37, #39 |
| Feature runs | #14, #15, #16 | #40 to #42 |
| Plugin | #12 | #58 |
| Reviewer evaluation and fix plan | for #57 (still open) | #61 |
| Audit fixes | #43 to #49, #51 to #53, #55, #56, #59, #60 | #62 to #74 (#59 with #48 in #74) |
| Flaky focus test | none | #75 |

#50 needed no code: the user turned on `repository_dispatch` events in Vercel. #54 (this file and the README) closes with its own PR.

## Open issues
- #17: move storage to Turso with Drizzle. Decided with it: Vercel login only (#18), a second database for previews, end-to-end tests never against production, and an import button for existing browser cards.
- #19: README, resume wording and public-repo decision. **The user's decision.** The repo is already public; the issue also asks for a history check for secrets and personal data.
- #20: backlog. Each item gets its own issue before work starts.
- #57: record of reviewer results. Its card is in Todo.
- #17 database variables: production reads `APPLICATION_TRACKER_TURSO_*`, previews read `APPLICATION_TRACKER_PREVIEW_DATABASE_TURSO_*`, chosen by `VERCEL_ENV`, with no fallback from preview to production. Local runs and tests use a file.
- #77: end-to-end runs stalled for minutes when package downloads were slow in `playwright install --with-deps`. The fix (no `--with-deps`, 10 minute job timeout) closes with its own PR.

Run `gh issue list` for anything newer.

## CI, tests and guards
- `.github/workflows/ci.yml` runs on pull requests and pushes to `master`. Its job `checks` runs lint, type check, tests and build.
- Ruleset `protect-master`: pull request required (0 approvals), `checks` required, no force push or deletion, no bypass actors.
- `.github/workflows/e2e.yml` starts from Vercel `repository_dispatch` events (`vercel.deployment.success`), or by hand with a URL. It uses the `VERCEL_AUTOMATION_BYPASS_SECRET` repository secret. It is not a required check. Its job times out after 10 minutes. It installs Chromium without `--with-deps`, so it relies on the libraries on the runner image (#77).
- The test hook runs `npm test` in the checkout or worktree that holds the edited file.
- Reviewer Bash guard (`reviewer-bash-guard.mjs`, in `.claude/hooks/` and the plugin): the reviewer may run only one `git status`, `git diff` or `git log` per call. Seen refusing live in a headless run; untrusted folders and a marketplace install were not tried.
- The reviewer instructions changed in #48 and **have not been replayed** on the #5 and #16 changes. A changed agent definition loads in a new session. Criteria: [reviewer-evaluation.md](reviewer-evaluation.md).

## Working rules (agreed with the user)
- One issue per branch and PR, named `issue-<n>-<short-name>`, each in its own worktree (`../bsf-issue-<n>`). PR body contains `Closes #<n>`. Work in the worktree by full path; do not use EnterWorktree.
- Move the board card to In Progress when work starts and to Done when its PR merges. The user prefers dragging on the board; verify with `gh`, and use `gh` if the drag fails.
- Every PR updates `docs/miss-log.md`, `docs/learning-log.md` and [fix-plan.md](fix-plan.md).
- Merge flow, done by Claude when checks pass: rebase onto `master`, squash-merge, remove the worktree, delete the local branch, `git worktree prune`, pull `master`, move the card.
- After merging, check the `master` CI run and the Vercel build. A pass on the pull request is not enough.
- Claude merges its own PRs and continues without stopping, unless something needs the user.
- Writing work (docs, logs, PR text) goes to a Haiku subagent at low effort; check its output. Code, tests and workflow files stay on the main model.
- Temporary files go to the session scratchpad, not `/tmp`.
- Check a URL before saying access is protected.
- **Never change Vercel settings or account access from Claude.**
- **Never commit secrets.** Keep `.env*.local` and `local.db` out of git.

## Not verified or still open
- The #77 change to `e2e.yml`: Chromium has not been launched on a runner without `--with-deps`.
- The `feature-workflow` skill triggering on differently worded requests: no recorded test.
- The `next-devtools` MCP server has not been started at the pinned 0.4.2.
- `next-dev-loop` needs `agent-browser`, which is not installed. The feature-workflow skill uses the browser tests instead.
- The plugin reviewer guard with a marketplace install; the test hook with older git.
- The overdue badge in a tab left visible over midnight; touch devices.
- Unreadable stored data is kept, but the app has no way to recover it.
- The board, scratchpad and URL-check rules above are not yet in `AGENTS.md`.
- Time per feature is not measured. Don't invent numbers.

## Gotchas
- `vitest.config.mts` is used, not `.ts`, because the project is not `"type": "module"`.
- Vitest globals are off, so Testing Library needs `afterEach(cleanup)` in `vitest.setup.ts`.
- Vitest 5 needs `@types/node` ^22.
- Focus tests must wait for focus: one passed on the PR and failed on `master`, likely for that reason (not reproduced; PR #75).
- The auto-mode permission check can block `git` and `gh` writes. Retry once, then ask the user. Do not work around it.

## How to start the next session
1. Read this file, `AGENTS.md`, and the last rows of `docs/miss-log.md`.
2. Check the board: `gh project item-list 3 --owner ahadahmed --limit 100` (the default limit cuts the list off).
3. Check `git worktree list`, `gh pr list` and `gh run list --branch master`.
4. Ask the user which open issue to take. #17 waits for #76, which also changes `lib/storage`.
