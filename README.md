# buggy-software-factory

A small job tracker built with Next.js and deployed on Vercel. The app is the test target. The real subject is the **Claude Code workflow** used to build it: a skill, a reviewer subagent, a test hook and a plugin that package them.

Status: the app, the workflow, the plugin and the audit fixes in [docs/fix-plan.md](docs/fix-plan.md) are merged, and cards are in a shared Turso database. Open work is in the [issues](../../issues), including the card timeline (#86) and the reviewer record (#57). The app is deployed on Vercel behind Vercel login, so there is no public demo. Session handover: [docs/handover.md](docs/handover.md).

- [Install the plugin](#claude-code-plugin)
- [Run the app](#run-the-app)
- [The workflow](#the-workflow-every-feature-follows) and [how it has performed](#how-it-has-performed)
- [Miss log](#miss-log) and [what was learned](#what-was-learned)

## Goals

1. Build a working job tracker, kept deliberately small.
2. Show an AI-native development workflow in Claude Code: a feature request goes in, and a tested, reviewed change comes out.
3. Keep an honest record of what the workflow got wrong (`docs/miss-log.md`), so the README and resume claims are backed by real numbers.
4. Package the workflow as a plugin that installs in a clean project.

Non-goals: login, multi-user support, email integration. Anything that does not serve goals 1 to 4 goes to the backlog.

## Claude Code plugin

`plugins/feature-workflow/` packages the feature-workflow skill, a reviewer agent that is instructed not to edit, and two hooks. You need [Claude Code](https://code.claude.com/docs), Git, `bash` and Node, and a project with an `npm test` script. Inside Claude Code, in your project:

```
/plugin marketplace add ahadahmed/buggy-software-factory
/plugin install feature-workflow@buggy-software-factory
```

Restart Claude Code, then ask for a change in a plain sentence, for example "add a status filter". Name the `feature-workflow` skill if it does not start: automatic triggering has not been tested.

- **Skill:** plan, read the docs, tests first, implement, verify, review, report.
- **Test hook:** runs your `npm test` after source and JSON edits, in the git worktree that holds the file.
- **Reviewer guard:** a hook meant to limit the reviewer's shell to `git status`, `git diff` and `git log`. It was checked with `--plugin-dir`; in one later replay of this repo's reviewer a `find` command still ran, cause not verified.

Checked on 2026-12-03 with the command-line equivalents (`claude plugin marketplace add`, `claude plugin install`) and an empty configuration directory: version 1.2.0 installed with 1 skill, 1 agent and 2 hooks. The hooks and agents of a marketplace install have not been tried in a live session.

The plugin copies are generic. The ones in `.claude/` hold this app's own rules, so installing the plugin in this repo would run the tests twice.

## Run the app

Prerequisites: Git and Node.js (CI uses 22).

```bash
git clone https://github.com/ahadahmed/buggy-software-factory.git
cd buggy-software-factory
npm ci
npm run dev
```

Open http://localhost:3000. No account or environment variable is needed: a local run uses the file `local.db`, created and migrated on first use. `npm test` and `npm run lint` run the checks.

To deploy your own copy on Vercel, create two Turso databases, one for Production and one for Preview, set the four variables listed under [Database](#database), and turn on deployment protection before putting real data in it (see [Access model](#access-model-and-public-repository)).

## The app

- A kanban board with five columns: Saved, Applied, Interview, Offer, Rejected.
- A card holds company, role, posting link, notes and an optional follow-up date. Cards can be added, edited, deleted and moved between columns by drag and drop or a menu.
- Cards are in a shared SQLite database (Turso with Drizzle ORM), so every browser sees the same board. Changes go through Next.js server actions and reads through GET route handlers, all in `lib/storage`. Cards that earlier versions kept in a browser's `localStorage` can be imported once into an empty board, or downloaded from that browser as a backup file; the browser's copy is left as it is.
- Features added through the workflow: status filter, CSV export, follow-up date with an overdue badge, JSON backup and restore, a stats header, search by company or role, CSV import, a status history per card in its edit dialog.

## Stack

| Area | Choice |
|---|---|
| Framework | Next.js 16.5 (App Router), React 19, TypeScript |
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
- **Reviewer subagent:** reads the diff and new files and is asked to report real problems only. A hook is meant to limit its shell to `git status`, `git diff` and `git log` (one [open exception](docs/reviewer-evaluation.md#replay-result-2026-12-02)).
- **Miss log:** record every time the skill did not trigger, the reviewer missed or invented something, or the hook blocked wrongly.

## How it has performed

Counted on 2026-12-03 at commit `3e5f1c2`. Features merged after that are not included.

**10 features** went through the workflow: merged pull requests that add something a user of the app can see or do, built with the skill and given to the reviewer. Setup, end-to-end tests (#38), the plugin (#12), and audit fixes are not counted. Merged pull requests are listed by `gh pr list --state merged --limit 100`.

| Issue | Feature | PR | Reviewer findings fixed |
|---|---|---|---|
| #5 | Add, edit and delete a card | #35 | 2 |
| #6 | Move a card between columns | #36 | 3 |
| #8 | Empty states and responsive layout | #37 | 4 |
| #14 | Status filter | #40 | 2 |
| #15 | CSV export | #41 | 1 |
| #16 | Follow-up date and overdue badge | #42 | 1 |
| #76 | JSON backup and restore | #82 | 5 |
| #87 | Stats header | #88 | 0 |
| #84 | Search by company or role | #89 | 1 |
| #17 | Shared board in a database, with import of browser cards | #90 | 3 |
| **Total** | | | **22** |

How the findings were counted: the "real" number in the table at the top of [docs/learning-log.md](docs/learning-log.md) for #5 to #16, and that file's entries for #76, #87, #84 and #17.

- The grading is the workflow's own, not independent.
- For #16 the lower figure is used: [the evaluation](docs/reviewer-evaluation.md) counts 3, including two minor notes.
- For #76 the learning log says five; the miss log names only some of them, and records that the reviewer's git access was refused, so it read files and never saw the diff.
- The skill was not always followed: for example, the red test step was skipped on #6 and no plan was written on #87.
- The reviewer also missed defects. A later full-repo audit found five in changes it had been given and had not raised (#44, #45, #47, #49, #60). After its instructions changed, one replay run each on the #5 and #16 changes reported #45, #47, #49 and #60. That is a very small, self-scored sample with other limits, listed in [the evaluation](docs/reviewer-evaluation.md#replay-result-2026-12-02).
- Time per feature was not measured.

## Miss log

[docs/miss-log.md](docs/miss-log.md) has one row per problem recorded while building: what happened, the cause, the fix and what changed in the workflow. Some rows are setup or environment problems and say so. Examples:

- The test hook ran in the main checkout, so it never tested the worktree being edited (#5, fixed in #44).
- The reviewer's git-only tool list was not enforced (#12, a hook added in #46).
- A fix was logged as done without searching for the wording it was meant to remove (#59).
- A test passed on the pull request and failed on `master` (#48).
- A second browser context in an end-to-end test failed only against the deployment (#76).

## What was learned

Taken from [docs/learning-log.md](docs/learning-log.md):

- Test the step that fails, not only the first one: second storage calls, the step after a recovery, invalid input.
- Test focus and loading states with the first tests.
- Ask the reviewer about failure cases in the request, and prove each fix with a test or search before logging it.
- Name the required steps in a delegation prompt; naming the skill alone did not get a plan written.
- What made independent work possible: a handover file, repo rules in `AGENTS.md`, a stated merge flow and short corrections when a step was missed.

## Build order

This was the planned order. The number in each issue title is its place in it. Steps 01 to 19 are done; step 20 (#19) covers this README and the release decision, and step 21 (#20) is the backlog. A later audit added more issues, tracked in [docs/fix-plan.md](docs/fix-plan.md).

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

These issues are also on a private GitHub project board (Todo, In Progress, Done), sorted by title so the planned cards follow this order.

## Start working with Claude Code

To work on this repo itself. Prerequisites: Git, Node.js (CI uses 22), Google Chrome for local end-to-end tests, and [Claude Code](https://code.claude.com/docs) installed and signed in.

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

## Access model and public repository

Decided on 2026-12-02 (#18): Vercel login is the only gate. The app has no passcode or accounts, and one shared database means everyone who gets past that login sees and can change the same cards. Keep Vercel deployment protection on; turning it off, or handing out the automation bypass secret or a share link, exposes the data. Previews and end-to-end tests use a separate database from production.

Decided on 2026-12-03 (#19): the repository stays public, as it currently is.

- Real application data lives only in the database behind Vercel login, not in this repository. Do not commit database files, exports or backups.
- The author email in past commit metadata is public and stays unchanged; history is not rewritten.
- A history check on 2026-12-03 found no credentials. Local paths removed from current files remain in earlier commits. GitHub secret scanning is off.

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

## Resume wording

> Software Factory: agentic development workflow built with Claude Code (skill, reviewer subagent, test hook, plugin); 10 features shipped to a Vercel app, with 22 problems found by the reviewer subagent in them and fixed (self-graded).

The counting is in [How it has performed](#how-it-has-performed). Leave out any number you did not measure.

## Tracking what you learn

Two files, both started in step 10 and updated at the end of every feature:

- `docs/miss-log.md`: one row per failure of the workflow (skill did not trigger, reviewer missed or invented a problem, hook blocked wrongly, Claude ignored `CLAUDE.md`). Columns: date, issue, what happened, cause, fix, was it fixed in the skill, subagent or hook.
- `docs/learning-log.md`: one entry per feature, five lines: what I asked for, what Claude did, what I had to correct, what I changed in the workflow because of it, what I would do differently.

Keep numbers per feature in a small table at the top of the learning log: time spent, iterations before tests passed, reviewer findings (real and false), manual fixes. Record them while you work, not afterwards.

Resume story, in this order: the problem (agent output was inconsistent), the system (skill, reviewer, hook, plugin), the evidence (numbers from the logs, before and after a workflow change), and one concrete failure you found and fixed. A named failure with a fix is more credible than a count of features shipped.

## End-to-end tests

- `npm run test:e2e` builds the app and tests it locally in the installed Chrome. Leave `BASE_URL` unset.
- To test a preview deployment, set `VERCEL_AUTOMATION_BYPASS_SECRET` (Vercel: Settings, Deployment Protection, Protection Bypass for Automation) in `.env.local`, then run `BASE_URL=<preview deployment URL> npm run test:e2e`.
- Never against production: the tests first ask the deployment which database it uses (`/api/database`) and stop unless it is the preview database. On a deployment they use cards with their own names, delete them afterwards, and skip the local-only tests: those that replace the whole board, need it empty or open the database directly, and the long CSV file.
- `.github/workflows/e2e.yml` starts when Vercel sends a `repository_dispatch` event (`vercel.deployment.success`) for a preview deployment, or by hand with a preview deployment URL. It needs the same secret as a GitHub repository secret, the Vercel Git integration, and `repository_dispatch` events turned on in Vercel. It is not a required check.

