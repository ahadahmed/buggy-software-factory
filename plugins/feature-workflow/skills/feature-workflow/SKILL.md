---
name: feature-workflow
description: Use when the user asks for a new feature, change, or bug fix, for example "add a status filter", "let me export to CSV", "fix the form". Plans the change, writes tests first, implements it, and verifies it.
---

# Feature workflow

Follow these steps in order. Do not skip one because it looks small.

## 1. Read the rules

- Read `AGENTS.md` and `CLAUDE.md` if they exist, and the issue if one is named.

## 2. Plan

- Write a plan of at most ten lines: what changes, which files, which tests.
- Show the plan to the user before editing. Wait for a go-ahead only if the request is unclear; otherwise continue.

## 3. Read the docs

- Before using a framework API, read the documentation for the installed version. Do not rely on memory.

## 4. Tests first

- Write the failing tests, following the project's layout.
- Run the tests and confirm the new ones fail for the right reason.

## 5. Implement

- Follow the project's folder and data access conventions.

## 6. Verify

- Run the tests until they pass, then the project's lint and build commands if it has them.
- Check the running app when there is one.
- Ask the `reviewer` agent to review the change, including new (untracked) files. Give it the worktree path if you work in one.

## 7. Report

- Summarise what changed in a few lines, with the commands that passed.
- Say what went wrong or was not checked.
