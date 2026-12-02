#!/usr/bin/env bash
# PostToolUse hook for Edit|Write. Runs `npm test` when a source or test file
# changed. On failure, prints the test output to stderr and exits 2 so Claude
# sees the failure and fixes it. Does nothing without an npm test script.
set -uo pipefail

input="$(cat)"
file="$(printf '%s' "$input" | node -e 'console.log(JSON.parse(require("fs").readFileSync(0,"utf8")).tool_input?.file_path ?? "")' 2>/dev/null)"

case "$file" in
  *.ts|*.tsx|*.js|*.jsx|*.mts|*.mjs|*.cts|*.cjs|*.css) ;;
  *) exit 0 ;;
esac

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
# `npm init` writes a placeholder script that always fails, so skip that too.
node -e 'const t = require("./package.json").scripts?.test; process.exit(t && !t.includes("no test specified") ? 0 : 1)' 2>/dev/null || exit 0

output="$(npm test --silent 2>&1)"
status=$?
if [ "$status" -ne 0 ]; then
  {
    echo "npm test failed after editing $file. Fix the failing tests before continuing."
    echo "$output" | tail -80
  } >&2
  exit 2
fi
exit 0
