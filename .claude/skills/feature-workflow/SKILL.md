---
name: feature-workflow
description: Use when the user asks for a new feature, change, or bug fix in this Next.js app, for example "add a status filter", "let me export cards to CSV", "fix the card form". Plans the change, writes tests first, implements it, and verifies it at runtime.
---

# Feature workflow

Follow these steps in order. Do not skip one because it looks small.

## 1. Read the rules

- Read `AGENTS.md` (the repo conventions) and the GitHub issue if one is named.
- Note the rules that apply: data access only through `lib/storage`, every feature ships with tests, one issue per branch.

## 2. Plan

- Write a plan of at most ten lines: what changes, which files, which tests.
- Show the plan to the user before editing. Wait for a go-ahead only if the request is unclear; otherwise continue.

## 3. Read the Next.js guide

- Before writing Next.js code, read the matching guide in `node_modules/next/dist/docs/`. For example, read `app/getting-started/server-and-client-components.md` before adding `"use client"`.
- Do not rely on memory for Next.js APIs.

## 4. Tests first

- Write the failing tests next to the file they cover (`*.test.ts` or `*.test.tsx`).
- Run `npm test` and confirm the new tests fail for the right reason.

## 5. Implement

- Keep components in `components/`, routes in `app/`, and data access in `lib/storage/`.
- Components never call `localStorage` or the database directly.

## 6. Verify

- Run `npm test` until it passes.
- Run `npm run lint`.
- Check the running app: run `npm run test:e2e` with `BASE_URL` unset. It builds the app, serves it locally and fails on page or console errors. It covers only the flows in `e2e/`, so add it to `e2e/board.spec.ts`, where the error checks are when the change affects what the user sees or does.
- Run `npm run build` before finishing.

## 7. Report

- Summarise what changed in a few lines, with the commands that passed.
- If anything went wrong along the way (the skill steps were skipped, a test blocked a correct change, a check missed a problem), add a line to `docs/miss-log.md`.
