#!/usr/bin/env bash
# PostToolUse hook for Edit|Write. Runs `npm test` when a source, test or JSON
# file changed, in the checkout that holds the file: the project folder, or the
# same folder in one of its git worktrees. On failure, prints the test output to
# stderr and exits 2 so Claude sees the failure and fixes it. Does nothing for
# files outside the project's repository, or without an npm test script.
set -uo pipefail

# Exit 1 shows the message without blocking.
command -v node >/dev/null || { echo "test hook: node not found, tests not run." >&2; exit 1; }

input="$(cat)"
file="$(printf '%s' "$input" | node -e 'console.log(JSON.parse(require("fs").readFileSync(0,"utf8")).tool_input?.file_path ?? "")' 2>/dev/null)"

case "$file" in
  *.ts|*.tsx|*.js|*.jsx|*.mts|*.mjs|*.cts|*.cjs|*.css|*.json) ;;
  *) exit 0 ;;
esac

unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR
dir="$(cd "$(dirname "$file")" 2>/dev/null && pwd -P)" || exit 0
project="$(cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null && pwd -P)" || exit 0

# The shared .git folder, which is the same for every worktree of a repository.
# Resolved with cd, because older git has no option for absolute paths.
common() {
  (cd "$1" 2>/dev/null && d="$(git rev-parse --git-common-dir 2>/dev/null)" && cd "$d" && pwd -P)
}

# Find the checkout of the project's repository that holds the file, stepping
# out of any repository nested inside it.
repo="$(common "$project")"
top=""
at="$dir"
while [ -n "$repo" ]; do
  found="$(git -C "$at" rev-parse --show-toplevel 2>/dev/null)" || break
  if [ "$(common "$found")" = "$repo" ]; then
    top="$found"
    break
  fi
  at="$(dirname "$found")"
done

if [ -n "$top" ]; then
  root="$top/$(git -C "$project" rev-parse --show-prefix)"
else
  # Not the project's repository: run only for files inside the project folder.
  case "$dir/" in
    "$project"/*) root="$project" ;;
    *) exit 0 ;;
  esac
fi

cd "$root" 2>/dev/null || { echo "Could not run the tests: $root does not exist." >&2; exit 2; }
[ -f package.json ] || exit 0
node -e 'JSON.parse(require("fs").readFileSync("package.json", "utf8"))' 2>/dev/null ||
  { echo "$PWD/package.json is not valid JSON." >&2; exit 2; }
# `npm init` writes a placeholder script that always fails, so skip that too.
node -e 'const t = require("./package.json").scripts?.test; process.exit(t && !t.includes("no test specified") ? 0 : 1)' 2>/dev/null || exit 0

output="$(npm test --silent 2>&1)"
status=$?
if [ "$status" -ne 0 ]; then
  {
    echo "npm test failed in $PWD after editing $file. Fix the failing tests before continuing."
    echo "If a command was not found, run npm ci in that folder."
    echo "$output" | tail -80
  } >&2
  exit 2
fi
exit 0
