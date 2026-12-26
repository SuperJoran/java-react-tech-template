#!/bin/sh
# Claude Code Stop hook: formats and checks the Java code when Claude finishes a turn. On a failure, exit code 2 sends
# the output back to Claude, which then continues to fix it.
set -eu
max_attempts=3

input=$(cat)

# In a worktree CLAUDE_PROJECT_DIR still points to the original checkout, so prefer the repository Claude works in.
root=$(git rev-parse --show-toplevel 2>/dev/null || true)
if [ ! -x "$root/scripts/check-java.sh" ]; then
  root=$CLAUDE_PROJECT_DIR
fi
cd "$root"

# stop_hook_active is true when Claude is already continuing because of this hook. Count those attempts, because
# Claude Code's own limit resets on every tool call and so never ends a failing fix loop.
attempts_file=$(git rev-parse --git-path check-java-attempts)
attempts=0
case $input in
  *'"stop_hook_active":true'* | *'"stop_hook_active": true'*)
    attempts=$(cat "$attempts_file" 2>/dev/null || echo 0)
    ;;
esac

if output=$(scripts/check-java.sh --fix 2>&1); then
  rm -f "$attempts_file"
  exit 0
fi

if [ "$attempts" -ge "$max_attempts" ]; then
  rm -f "$attempts_file"
  echo '{"systemMessage": "The Java checks still fail after '"$max_attempts"' attempts. Run scripts/check-java.sh to see why."}'
  exit 0
fi
echo $((attempts + 1)) >"$attempts_file"

{
  echo "The Java checks fail. Fix the code; do not weaken or skip a check."
  echo "If the cause is the environment (no JDK, no network), do not work around it: tell the user."
  echo
  echo "$output"
} >&2
exit 2
