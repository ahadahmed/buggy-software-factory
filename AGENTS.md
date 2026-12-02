<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Repo conventions

Start a new session by reading `docs/handover.md`: current state, open items, and how to start.

- Stack: Next.js 16 App Router with TypeScript, Tailwind CSS, Vitest with React Testing Library, deployed on Vercel.
- Folders:
  - `app/` for routes and layout.
  - `components/` for shared UI.
  - `lib/storage/` for all data access.
  - `test/` for test setup and cross-cutting tests.
  - Unit tests sit next to the file they test, named `*.test.ts` or `*.test.tsx`.
- Naming:
  - Components: PascalCase.
  - Files: kebab-case.
  - Functions: camelCase.
  - Types: PascalCase.
- Commands:
  - `npm run dev`
  - `npm test` (runs once, no watch)
  - `npm run test:watch`
  - `npm run lint`
  - `npm run build`
- Rules:
  - All data access goes through `lib/storage`. Components never call `localStorage` or the database directly.
  - Every feature ships with tests.
  - Keep `.env*.local` and `local.db` out of git. Never commit secrets.
- Next.js APIs: read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code. Do not rely on memory.
- Workflow:
  - One GitHub issue per branch and per pull request, named `issue-<number>-<short-name>`.
  - Each issue gets its own git worktree.
  - Open the PR into `master` with `Closes #<number>` in the body.
  - Before merging: rebase onto `master`, squash and merge, then check the Vercel build on `master`.
  - Reply on the PR with a one-line answer if a reviewer asked a question.
  - After the merge: run `git worktree remove`, delete the local branch, and run `git worktree prune`.
