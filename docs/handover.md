# Handover: buggy-software-factory

Last updated: 2026-12-03, at `master` 46f099a (PR #90). Read this first, then `AGENTS.md` and `README.md`.

## Where things stand
- A Next.js 16.5 job tracker: five-column board, add, edit, delete, move, status filter, search, stats header, CSV export, JSON backup and restore, follow-up date with an overdue badge.
- Cards are in Turso (libSQL) through Drizzle, behind `lib/storage`. Production and Preview use separate databases chosen by `VERCEL_ENV`; local runs and tests use a file. Vercel database branching is off.
- Access: Vercel login only (#18).
- The build runs additive-only migrations after `next build`.
- Tests at #90: `npm test` passed 644 in 36 files; 17 local end-to-end tests; 14 passed and 3 skipped on the preview. Production was opened once and showed an empty board.
- The repository is public. The project board (project 3) is private.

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
- #85: CSV import. #86: card timeline. Both were waiting for #17 and can start.
- #19: README, resume wording and public-repo decision. Decided (2026-12-03): the repository stays public as it is; real application data lives only in the database behind Vercel login; the author email in past commit metadata is public and unchanged. The history check found no credentials; local paths remain in earlier commits. GitHub secret scanning is off. A reader following only the README has not been tried.
- #20: backlog parent; its items are now #76, #84 to #87.
- #57: record of reviewer results.

Run `gh issue list` for anything newer.

## CI, tests and guards
- `.github/workflows/ci.yml` runs on pull requests and pushes to `master`. Its job `checks` runs lint, type check, tests and build.
- Ruleset `protect-master`: pull request required (0 approvals), `checks` required, no force push or deletion, no bypass actors.
- `.github/workflows/e2e.yml` starts from Vercel `repository_dispatch` events (`vercel.deployment.success`), or by hand with a URL. It runs only for preview deployments, or by hand, and the tests stop unless the app reports the preview database. It uses the `VERCEL_AUTOMATION_BYPASS_SECRET` repository secret. It is not a required check. Its job times out after 10 minutes. It installs Chromium without `--with-deps`, so it relies on the libraries on the runner image (#77).
- The test hook runs `npm test` in the checkout or worktree that holds the edited file.
- Reviewer Bash guard (`reviewer-bash-guard.mjs`, in `.claude/hooks/` and the plugin): the reviewer may run only one `git status`, `git diff` or `git log` per call. It runs only in trusted folders: in a never-trusted folder the hook is skipped and other read-only commands run. A marketplace install was not tried.
- The updated reviewer was replayed once on the #5 and #16 changes. `git -C` needs approval, so a review of a sibling worktree may not see the diff. A changed agent definition loads in a new session. Results and criteria: [reviewer-evaluation.md](reviewer-evaluation.md).

## Working rules (agreed with the user)
- One issue per branch and PR, named `issue-<n>-<short-name>`, each in its own worktree (`../bsf-issue-<n>`). PR body contains `Closes #<n>`. Work in the worktree by full path; do not use EnterWorktree.
- Move the board card to In Progress when work starts and to Done when its PR merges. The user prefers dragging on the board; verify with `gh`, and use `gh` if the drag fails.
- Every PR updates `docs/miss-log.md`, `docs/learning-log.md` and [fix-plan.md](fix-plan.md).
- Merge flow, done by Claude when checks pass: rebase onto `master`, squash-merge, remove the worktree, delete the local branch, `git worktree prune`, pull `master`, move the card.
- After merging, check the `master` CI run and the Vercel build. A pass on the pull request is not enough.
- Claude merges its own PRs and continues without stopping, unless something needs the user.
- Writing work (docs, logs, PR text) goes to a Haiku subagent at low effort; check its output. Code, tests and workflow files stay on the main model.
- Temporary files go to the session scratchpad, not `/tmp`.
- A subagent that starts a server uses a random port in 25000 to 25050 (`E2E_PORT` for end-to-end tests), stops it when done, and the caller checks that nothing is left listening.
- Check a URL before saying access is protected.
- **Never change Vercel settings or account access from Claude.**
- **No email addresses, personal information or local home paths in any file in the repo** (user instruction, 2026-12-03). `example.com` test addresses are fine.
- **Never commit secrets.** Keep `.env*.local` and `local.db` out of git.

## Not verified or still open
- Existing browser cards reach the database only when the user clicks Import in the live app.
- `vercel env pull` may write `VERCEL_ENV` into `.env.local`, which would point `npm run dev` at a real database.
- The `feature-workflow` skill triggering on differently worded requests: no recorded test.
- The `next-devtools` MCP server has not been started at the pinned 0.4.2.
- `next-dev-loop` needs `agent-browser`, which is not installed. The feature-workflow skill uses the browser tests instead.
- The plugin reviewer guard with a marketplace install; the test hook with older git.
- The overdue badge in a tab left visible over midnight; touch devices.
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
4. Ask the user which open issue to take. 
