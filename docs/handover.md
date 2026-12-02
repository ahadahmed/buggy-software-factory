# Handover: buggy-software-factory

Last updated: 2026-12-02. Read this first, then `AGENTS.md` and `README.md`.

## Where things stand
- Stages 1 to 3 of the build order are done: issues #1 to #4, #7, #9 to #11, #13 and #21. Stage 4 (feature runs) has not started.
- The app is a Next.js 16.5 job tracker. It has a five-column kanban board (Saved, Applied, Interview, Offer, Rejected), a localStorage storage module behind an async `CardStore`, and tests (19 passing).
- Vercel production and preview are deployed and protected. Both URLs redirect to Vercel login. The user confirmed the setting: Deployment Protection, Vercel Authentication, "All Deployments".
- No PRs are open. All work is merged into `master`.

## Merged PRs
| PR | Issue | What |
|---|---|---|
| #22 | #1 | Next.js scaffold |
| #23 | #2 | Vitest and React Testing Library (`vitest.config.mts`, `@types/node` ^22) |
| #24 | none | README: merge flow and worktree rule |
| #25 | #3 | `AGENTS.md` repo conventions, `CLAUDE.md` with `@AGENTS.md` |
| #26 | #21 | `.mcp.json` for next-devtools, `next-dev-loop` skill in `.agents/` with symlink in `.claude/skills/` |
| #27 | #7 | `lib/storage`: `CardStore`, versioned localStorage adapter, migrations |
| #28 | #4 | Kanban board, client loader, `getCardStore()`, `afterEach` cleanup in `vitest.setup.ts` |
| #29 | #9 | `.claude/skills/feature-workflow/SKILL.md` |
| #30 | #10 | `.claude/agents/reviewer.md`, read-only |
| #31 | #11 | `.claude/settings.json` and `.claude/hooks/test-on-edit.sh` |
| #32 | #13 | First miss-log and learning-log entries |
| #33 | none | Miss and learning log update |

## Project board (GitHub project 3, `buggy-software-factory`)
- Done: #1, #2, #3, #4, #7, #13.
- In Progress: #9, #10, #11, #21. Each still has a check that needs a fresh Claude Code session (see Open items).
- Todo: #5, #6, #8, #12, #14 to #20. Backlog #20 is a placeholder.
- The user's rule: a card moves to In Progress when work starts and to Done when its PR merges. Finished issues stay Done.

## Working rules (agreed with the user)
- One issue per branch and PR, named `issue-<n>-<short-name>`. PR body contains `Closes #<n>`.
- Use a separate git worktree per issue, under `/Users/ahad/workspace/bsf-issue-<n>`.
- Merge flow, done by Claude when checks pass: rebase onto `master`, squash-merge, remove the worktree, delete the local branch, `git worktree prune`, pull `master`, and move the board card.
- The user asked Claude to merge its own PRs and continue without stopping, unless something needs the user's attention.
- Writing work (docs, logs, PR text) goes to a Haiku subagent at low effort. Code, tests and workflow files stay on the main model.
- Every issue's PR also updates `docs/miss-log.md` and `docs/learning-log.md`.
- Never change Vercel settings or account access from Claude. The Vercel connector is not authorized for this account scope.

## Open items

Since this file was written, a full-repo audit opened #43 to #60. Work them in the order in [fix-plan.md](fix-plan.md). See [reviewer-evaluation.md](reviewer-evaluation.md). The rest of this file is out of date (#54).

1. **Fresh-session checks (needed before #9, #10, #11, #21 can move to Done):**
   - #9: the `feature-workflow` skill triggers on three differently worded feature requests.
   - #10: the `reviewer` agent appears as a subagent type and returns `No issues found.` or real findings without editing files. The earlier test used a general-purpose agent, which had no Glob or Grep.
   - #11: the hook runs after a real Edit and blocks a broken test.
   - #21: `next-devtools` MCP connects, and `get_errors` and `get_routes` work with `npm run dev`. `next-dev-loop` also needs `agent-browser` >= 0.31.1, which is not installed.
2. **Vercel production check:** the user should confirm the board renders when logged in on `https://buggy-software-factory.vercel.app/`. Claude only checked the redirect, not the page.
3. **Rules not yet written to `AGENTS.md`:** the board rule, the scratchpad rule (temporary files go to the session scratchpad, not `/tmp`), and "verify URLs before saying access is protected".
4. **Stage 4 next:** #5 (add, edit and delete a card), then #6 (move a card), #8 (empty states and responsive layout), #14 (status filter), #15 (CSV export), #16 (follow-up date and overdue badge). Each runs through `feature-workflow`, the reviewer and the hook.
5. **Later:** #12 (plugin packaging), #18 (access model, a user decision), #17 (move to Turso), #19 (README and resume), #20 (backlog).

## Known limits
- Time per feature is not measured. The learning log says "not measured". Don't invent numbers for the resume line.
- `gh pr list` search can lag on GitHub. Use `gh pr view <n>` or the direct PR link.
- Haiku subagents and the Vercel connector need the same care as any other tool: check the output before committing it.

## Gotchas found so far
- `vitest.config.mts` is used, not `.ts`, because the project is not `"type": "module"`.
- Vitest globals are off, so Testing Library needs `afterEach(cleanup)` in `vitest.setup.ts`.
- Vitest 5 needs `@types/node` ^22.
- `create-next-app` writes its own README. Keep the project README in the repo root.
- The auto-mode permission check can block `git` and `gh` writes. Retry once, then ask the user. Do not work around it.

## How to start the next session
1. Read this file, `AGENTS.md`, and `docs/miss-log.md` (last rows).
2. Check the board: `gh project item-list 3 --owner ahadahmed`.
3. Check worktrees: `git worktree list`. Remove any left over from merged PRs.
4. Start Stage 4 with #5 unless the user says otherwise.
