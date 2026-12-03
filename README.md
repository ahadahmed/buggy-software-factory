# buggy-software-factory

A small job tracker built with Next.js and deployed on Vercel. The app is the test target. The real subject is the **Claude Code workflow** used to build it: a skill, a reviewer subagent, a test hook and a plugin that package them.

Status: the base app, the workflow, the first three feature runs, the plugin and most of the audit fixes are merged. Cards are now in a shared Turso database. Still open: the README and release decisions (#19), the backlog (#20), and the reviewer record (#57). The app is deployed on Vercel; the production URL is behind Vercel login. Session handover: [docs/handover.md](docs/handover.md).

## Goals

1. Build a working job tracker, kept deliberately small.
2. Show an AI-native development workflow in Claude Code: a feature request goes in, and a tested, reviewed change comes out.
3. Keep an honest record of what the workflow got wrong (`docs/miss-log.md`), so the README and resume claims are backed by real numbers.
4. Package the workflow as a plugin that installs in a clean project.

Non-goals: login, multi-user support, email integration. Anything that does not serve goals 1 to 4 goes to the backlog.

## The app

- A kanban board with five columns: Saved, Applied, Interview, Offer, Rejected.
- A card holds company, role, posting link, notes and an optional follow-up date. Cards can be added, edited, deleted and moved between columns by drag and drop or a menu.
- Cards are in a shared SQLite database (Turso with Drizzle ORM), so every browser sees the same board. Changes go through Next.js server actions and reads through GET route handlers, all in `lib/storage`. Cards that earlier versions kept in a browser's `localStorage` can be imported once into an empty board, or downloaded from that browser as a backup file; the browser's copy is left as it is.
- Features added through the workflow: status filter, CSV export, follow-up date with an overdue badge, JSON backup and restore, a stats header, search by company or role.

## Stack

| Area | Choice |
|---|---|
| Framework | Next.js 16.5, App Router, TypeScript |
| Styling | Tailwind CSS |
| Tests | Vitest and React Testing Library; Playwright end to end |
| CI | GitHub Actions |
| Hosting | Vercel (preview deploy on every branch push) |
| Database | Turso (libSQL, SQLite-compatible) with Drizzle ORM |
| Agent tooling | Claude Code, Next.js MCP server (`next-devtools-mcp`) |

## The workflow every feature follows

```mermaid
flowchart LR
  A[1 Feature request] --> B[2 Skill: plan, tests, code]
  B --> C[3 Test hook: npm test]
  C -->|fails| B
  C -->|passes| D[4 Reviewer subagent]
  D -->|problems found| B
  D -->|clean| E[5 Commit and push branch]
  E --> F[6 Vercel preview: check by hand]
  F --> G[7 Log every miss]
```

- **Skill:** turns a feature request into a short plan, then tests and code in this repo's style.
- **Test hook:** runs after each edit, in the checkout that holds the edited file (worktrees included), and blocks when tests fail.
- **Reviewer subagent:** reads the diff and reports real problems only. A hook limits its shell to `git status`, `git diff` and `git log`. See [how it has performed](docs/reviewer-evaluation.md).
- **Miss log:** record every time the skill did not trigger, the reviewer missed or invented something, or the hook blocked wrongly.

## Build order

This was the planned order. The number in each issue title is its place in it. Steps 01 to 19 are done; steps 20 and 21 (#19, #20) are open. A later audit added more issues, tracked in [docs/fix-plan.md](docs/fix-plan.md).

| Step | Issue | Stage |
|---|---|---|
| 01 | [#1 Scaffold the Next.js app and deploy it to Vercel](../../issues/1) | 1 Setup |
| 02 | [#2 Set up Vitest and React Testing Library](../../issues/2) | 1 Setup |
| 03 | [#3 Write CLAUDE.md with the repo's conventions](../../issues/3) | 1 Setup |
| 04 | [#21 Connect the Next.js MCP server and bundled docs for agents](../../issues/21) | 1 Setup |
| 05 | [#7 Storage module with an async interface and localStorage adapter](../../issues/7) | 2 Base app |
| 06 | [#4 Kanban board with five columns](../../issues/4) | 2 Base app |
| 07 | [#9 Skill: turn a feature request into plan, code and tests](../../issues/9) | 3 Workflow |
| 08 | [#10 Reviewer subagent that reads the diff](../../issues/10) | 3 Workflow |
| 09 | [#11 Test hook that blocks when tests fail](../../issues/11) | 3 Workflow |
| 10 | [#13 Keep a miss log and a learning log for every workflow run](../../issues/13) | 3 Workflow |
| 11 | [#5 Add, edit and delete a card (first feature through the workflow)](../../issues/5) | 4 Feature runs |
| 12 | [#6 Move a card between columns](../../issues/6) | 4 Feature runs |
| 13 | [#8 Empty states and a responsive layout](../../issues/8) | 4 Feature runs |
| 14 | [#14 Run 1: status filter](../../issues/14) | 4 Feature runs |
| 15 | [#15 Run 2: CSV export](../../issues/15) | 4 Feature runs |
| 16 | [#16 Run 3: follow-up date and overdue badge](../../issues/16) | 4 Feature runs |
| 17 | [#12 Package the skill, subagent and hook as a plugin](../../issues/12) | 5 Decisions and release |
| 18 | [#18 Decide the access model for the shared database](../../issues/18) | 5 Decisions and release |
| 19 | [#17 Run 4: move storage to Turso (libSQL) with Drizzle](../../issues/17) | 4 Feature runs |
| 20 | [#19 README, resume wording and public-repo decision](../../issues/19) | 5 Decisions and release |
| 21 | [#20 Backlog: search, CSV import, JSON backup and restore, card timeline, stats](../../issues/20) | 6 Backlog |

Steps 01 to 06 are built by hand with Claude Code's help. Step 05 and 06 give the workflow real code to be written against. Steps 07 to 10 build the workflow and the logs. From step 11 on, every feature goes through the full workflow, so the logs have data from the first feature.

The same issues are on a private GitHub project board (Todo, In Progress, Done), sorted by title so the planned cards follow this order.

## Start working with Claude Code

Prerequisites: Git, Node.js (CI uses 22), Google Chrome for local end-to-end tests, and [Claude Code](https://code.claude.com/docs) installed and signed in.

```bash
git clone https://github.com/ahadahmed/buggy-software-factory.git
cd buggy-software-factory
npm ci
claude
```

First prompt:

> Read docs/handover.md and AGENTS.md. Tell me the current state and the open items.

Then for each issue:

1. Ask Claude Code to work on that one issue. Point it at the issue number and its "Done when" section, if it has one.
2. Work in a separate git worktree, on a branch named `issue-<number>-<short-name>`, and open a pull request into `master` with `Closes #<number>`.
3. Check the Vercel preview by hand before merging.
4. Start feature requests with a plain sentence so the feature-workflow skill can take over. Automatic triggering has not been tested; name the skill if it does not start.

`.mcp.json` adds the Next.js MCP server (`next-devtools-mcp@0.4.2`). Setup notes are in the first comment on issue #21.

## Working rules

- One issue per branch and per pull request.
- Every feature ships with tests, passes `npm test` and `npm run lint`, and works in the Vercel preview.
- `master` takes changes only through pull requests, and the `checks` job in `.github/workflows/ci.yml` must pass (ruleset `protect-master`). It runs lint, type check, unit tests and build.
- All data access goes through `lib/storage`. Components never call `localStorage` or the database directly.
- Knowledge about Next.js comes from the bundled docs in `node_modules/next/dist/docs/`, not from memory. Skills are for workflows.
- Do not commit secrets. Keep `.env*.local` and `local.db` out of git.
- Merge flow for every pull request: rebase the branch onto `master`, squash and merge, then check the Vercel build and the CI run on `master`. Reply on the PR with a one-line answer if a reviewer asked a question.
- Each issue uses its own git worktree and branch. Once its pull request is merged, remove the worktree (`git worktree remove <path>`), delete the local branch, and run `git worktree prune`.

## Access model

Decided on 2026-12-02 (#18): Vercel login is the only gate. The app has no passcode or accounts, and one shared database means everyone who gets past that login sees and can change the same cards. Keep Vercel deployment protection on; turning it off, or handing out the automation bypass secret or a share link, exposes the data. Previews and end-to-end tests use a separate database from production.

## Database

- `VERCEL_ENV` alone picks the database (`lib/storage/db/target.mjs`):
  - `production`: `APPLICATION_TRACKER_TURSO_DATABASE_URL` and `APPLICATION_TRACKER_TURSO_AUTH_TOKEN`.
  - `preview`: `APPLICATION_TRACKER_PREVIEW_DATABASE_TURSO_DATABASE_URL` and `APPLICATION_TRACKER_PREVIEW_DATABASE_TURSO_AUTH_TOKEN`. It never falls back to the production variables.
  - A missing variable there stops the build and fails every request.
  - Anything else (local runs, tests, CI) uses the file `local.db`, or `LOCAL_DATABASE_FILE`, and ignores the remote variables. `npm run test:e2e` uses `local-e2e.db`.
- Migrations are SQL files in `drizzle/`. Change `lib/storage/db/schema.ts`, run `npm run db:generate`, and commit the result.
- `npm run build` runs `next build`, then `scripts/migrate.mjs` on the database picked above. On Vercel, that is when a production build writes to the production database, and a preview build to the preview database, before the new deployment takes traffic. It writes only when a migration is pending. A local file is also migrated when the app first uses it.
- Migrations may only add (tables, columns, indexes, triggers, `INSERT`). The script and a unit test refuse `DROP`, `DELETE`, `UPDATE`, `RENAME` and anything else. A change that needs a table rebuild has to be split into additive steps by hand.
- Field lengths (for example 500 characters for company and role, 20,000 for notes) are set once in `lib/card-schema.ts`, for the form and the server.
- Every change is conditional on what the board showed, so a stale view, in this or another browser, is refused instead of overwriting a newer change. Boards check for changes every 5 seconds while visible, and on focus.

## Open decisions

- Issue #19 covers the public-repo decision and the resume wording. The repository is currently public. The issue asks for a check of the history for secrets and personal data, and is still open.
- Whether the app shows real applications.

## Resume wording

Fill in only after the workflow has run, and only with numbers from `docs/miss-log.md`:

> Software Factory: agentic development workflow built with Claude Code (skill, reviewer subagent, test hook, plugin); [N] features shipped to a Vercel app, [N] issues caught by the reviewer.

Leave out any number you did not measure.

## Tracking what you learn

Two files, both started in step 10 and updated at the end of every feature:

- `docs/miss-log.md`: one row per failure of the workflow (skill did not trigger, reviewer missed or invented a problem, hook blocked wrongly, Claude ignored `CLAUDE.md`). Columns: date, issue, what happened, cause, fix, was it fixed in the skill, subagent or hook.
- `docs/learning-log.md`: one entry per feature, five lines: what I asked for, what Claude did, what I had to correct, what I changed in the workflow because of it, what I would do differently.

Keep numbers per feature in a small table at the top of the learning log: time spent, iterations before tests passed, reviewer findings (real and false), manual fixes. Record them while you work, not afterwards.

Resume story, in this order: the problem (agent output was inconsistent), the system (skill, reviewer, hook, plugin), the evidence (numbers from the logs, before and after a workflow change), and one concrete failure you found and fixed. A named failure with a fix is more credible than a count of features shipped.

## End-to-end tests

- `npm run test:e2e` builds the app and tests it locally in the installed Chrome. Leave `BASE_URL` unset.
- To test a preview deployment, set `VERCEL_AUTOMATION_BYPASS_SECRET` (Vercel: Settings, Deployment Protection, Protection Bypass for Automation) in `.env.local`, then run `BASE_URL=<preview deployment URL> npm run test:e2e`.
- Never against production: the tests first ask the deployment which database it uses (`/api/database`) and stop unless it is the preview database. On a deployment they use cards with their own names, delete them afterwards, and skip the tests that replace the whole board (restore, reset, import).
- `.github/workflows/e2e.yml` starts when Vercel sends a `repository_dispatch` event (`vercel.deployment.success`) for a preview deployment, or by hand with a preview deployment URL. It needs the same secret as a GitHub repository secret, the Vercel Git integration, and `repository_dispatch` events turned on in Vercel. It is not a required check.

## Claude Code plugin

`plugins/feature-workflow/` packages the feature-workflow skill, a reviewer agent that is instructed not to edit, and a hook that runs `npm test` after source and JSON edits, in the git worktree that holds the file. The hook runs your project's test script, and needs `bash` and Node. A hook limits the reviewer's shell to `git status`, `git diff` and `git log`; this was checked with `--plugin-dir`, not with a marketplace install. The reviewer instructions changed in #48 and have not yet been replayed on earlier changes. In another project:

```
/plugin marketplace add ahadahmed/buggy-software-factory
/plugin install feature-workflow@buggy-software-factory
```

The plugin copies are generic. The ones in `.claude/` hold this app's own rules, so installing the plugin in this repo would run the tests twice.
