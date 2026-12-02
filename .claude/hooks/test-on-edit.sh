#!/usr/bin/env bash
# PostToolUse hook for Edit|Write. Runs `npm test` when a source or test file
# changed. On failure, prints the test output to stderr and exits 2 so Claude
# sees the failure and fixes it.
set -uo pipefail

input="$(cat)"
file="$(printf '%s' "$input" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("file_path",""))' 2>/dev/null)"

case "$file" in
  *.ts|*.tsx|*.js|*.jsx|*.mts|*.mjs|*.css) ;;
  *) exit 0 ;;
esac

cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0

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
