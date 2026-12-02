# buggy-software-factory

A small job tracker built with Next.js and deployed on Vercel. The app is the test target. The real subject is the **Claude Code workflow** used to build it: a skill, a reviewer subagent, a test hook and a plugin that package them.

Status: planning is done and the work is split into GitHub issues. No application code exists yet. Start at step 01 below.

## Goals

1. Build a working job tracker, kept deliberately small.
2. Show an AI-native development workflow in Claude Code: a feature request goes in, and a tested, reviewed change comes out.
3. Keep an honest record of what the workflow got wrong (`docs/miss-log.md`), so the README and resume claims are backed by real numbers.
4. Package the workflow as a plugin that installs in a clean project.

Non-goals: login, multi-user support, email integration. Anything that does not serve goals 1 to 4 goes to the backlog.

## The app

- A kanban board with five columns: Saved, Applied, Interview, Offer, Rejected.
- A card holds company, role, posting link and notes. Cards can be added, edited, deleted and moved between columns by drag and drop or a menu.
- Data starts in browser `localStorage` behind one async storage module. A later step moves it to a hosted SQLite database (Turso with Drizzle ORM), called from Next.js server actions only.
- Features added through the workflow: status filter, CSV export, follow-up date with an overdue badge.

## Stack

| Area | Choice |
|---|---|
| Framework | Next.js 16.3 or later, App Router, TypeScript |
| Styling | Tailwind CSS |
| Tests | Vitest and React Testing Library |
| Hosting | Vercel (preview deploy on every branch push) |
| Database (later) | Turso (libSQL, SQLite-compatible) with Drizzle ORM |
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
- **Test hook:** runs after each edit and blocks when tests fail.
- **Reviewer subagent:** reads the diff with a few read-only tools and reports real problems only.
- **Miss log:** record every time the skill did not trigger, the reviewer missed or invented something, or the hook blocked wrongly.

## Build order

One GitHub issue per row. The number in each issue title is its place in this order. Work top to bottom and do one issue at a time.

| Step | Issue | Stage |
|---|---|---|
| 01 | [#1 Scaffold the Next.js app and deploy it to Vercel](../../issues/1) | 1 Setup |
| 02 | [#2 Set up Vitest and React Testing Library](../../issues/2) | 1 Setup |
| 03 | [#3 Write CLAUDE.md with the repo's conventions](../../issues/3) | 1 Setup |
| 04 | [#21 Connect the Next.js MCP server and bundled docs for agents](../../issues/21) | 1 Setup |
| 05 | [#7 Storage module with an async interface and localStorage adapter](../../issues/7) | 2 Base app |
| 06 | [#4 Kanban board with five columns](../../issues/4) | 2 Base app |
| 07 | [#5 Add, edit and delete a card](../../issues/5) | 2 Base app |
| 08 | [#6 Move a card between columns](../../issues/6) | 2 Base app |
| 09 | [#8 Empty states and a responsive layout](../../issues/8) | 2 Base app |
| 10 | [#9 Skill: turn a feature request into plan, code and tests](../../issues/9) | 3 Workflow |
| 11 | [#10 Reviewer subagent that reads the diff](../../issues/10) | 3 Workflow |
| 12 | [#11 Test hook that blocks when tests fail](../../issues/11) | 3 Workflow |
| 13 | [#13 Keep a miss log for every workflow failure](../../issues/13) | 3 Workflow |
| 14 | [#14 Run 1: status filter](../../issues/14) | 4 Feature runs |
| 15 | [#15 Run 2: CSV export](../../issues/15) | 4 Feature runs |
| 16 | [#16 Run 3: follow-up date and overdue badge](../../issues/16) | 4 Feature runs |
| 17 | [#12 Package the skill, subagent and hook as a plugin](../../issues/12) | 3 Workflow |
| 18 | [#18 Decide the access model for the shared database](../../issues/18) | 5 Decisions and release |
| 19 | [#17 Run 4: move storage to Turso (libSQL) with Drizzle](../../issues/17) | 4 Feature runs |
| 20 | [#19 README, resume wording and public-repo decision](../../issues/19) | 5 Decisions and release |
| 21 | [#20 Backlog: search, CSV import, JSON backup and restore, timeline, stats](../../issues/20) | 6 Backlog |

Steps 01 to 09 are built by hand with Claude Code's help. The skill, reviewer and hook (10 to 12) exist so that steps 14 to 16 and 19 can run through the full workflow.

The same issues are on a private GitHub project board (Todo, In Progress, Done), sorted by title so the cards follow this order.

## Start working with Claude Code

Prerequisites: Git, a current LTS Node.js, a Vercel account, and [Claude Code](https://code.claude.com/docs) installed and signed in.

```bash
git clone https://github.com/ahadahmed/buggy-software-factory.git
cd buggy-software-factory
claude
```

First prompt, for step 01:

> Read the README and issue #1. Scaffold the Next.js app in this repo as the issue describes. Use Next.js 16.3 or later with TypeScript, Tailwind and the App Router. Do not start any other issue.

Then for each later step:

1. Open the issue and ask Claude Code to work on that one issue. Point it at the issue number and the "Done when" section.
2. Work on a branch named `issue-<number>-<short-name>` and open a pull request into `master`. Merging a pull request that says `Closes #<number>` moves the card to Done.
3. Check the Vercel preview by hand before merging.
4. After steps 10 to 12 exist, start feature requests with a plain sentence and let the skill take over.

Once the app is scaffolded (step 01), do step 04 straight away so the agent can read runtime errors and the version-matched docs. In short:

- Next.js 16.3 or later puts the managed `AGENTS.md` block in the project. Keep this repo's own rules in `AGENTS.md` outside that block, and make `CLAUDE.md` contain `@AGENTS.md`.
- Add the Next.js MCP server to `.mcp.json`:

```json
{
  "mcpServers": {
    "next-devtools": {
      "command": "npx",
      "args": ["-y", "next-devtools-mcp@latest"]
    }
  }
}
```

- Install the runtime skill: `npx skills add vercel/next.js --skill next-dev-loop`.
- Full notes are in the first comment on issue #21.

## Working rules

- One issue per branch and per pull request.
- Every feature ships with tests, passes `npm test` and `npm run lint`, and works in the Vercel preview.
- All data access goes through `lib/storage`. Components never call `localStorage` or the database directly.
- Knowledge about Next.js comes from the bundled docs in `node_modules/next/dist/docs/`, not from memory. Skills are for workflows.
- Do not commit secrets. Keep `.env*.local` and `local.db` out of git.

## Open decisions

- Access model before the shared database goes live (issue #18): a single-user passcode, or a read-only demo with seeded fake data. A shared database means anyone with the URL sees the same cards.
- Whether this repo becomes public, and whether the app shows real applications (issue #19). Check the git history for secrets and personal data before making it public.

## Resume wording

Fill in only after the workflow has run, and only with numbers from `docs/miss-log.md`:

> Software Factory: agentic development workflow built with Claude Code (skill, reviewer subagent, test hook, plugin); [N] features shipped to a Vercel app, [N] issues caught by the reviewer.

Leave out any number you did not measure.
