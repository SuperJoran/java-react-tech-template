#!/bin/sh
# Runs every Java check that needs no Docker: Spotless, Checkstyle and the plain tests (*Test), which include ArchUnit and
# Spring Modulith. The *Tests classes start Spring and need Docker: ./mvnw verify runs those.
#
#   scripts/check-java.sh         check only (git pre-push hook)
#   scripts/check-java.sh --fix   format first (Claude Code Stop hook)
#
# Checks the working tree, uncommitted changes included. Skips when backend/ and api/ are the same as on the
# default branch of origin, or as in the last successful run.
set -eu
cd "$(dirname "$0")/.."

goals="test"
if [ "${1:-}" = "--fix" ]; then
  goals="spotless:apply test"
fi

hashes_of() {
  git rev-parse --verify --quiet "$1:backend" && git rev-parse --verify --quiet "$1:api"
}

# Hashes the working tree through a temporary index, so the real index stays untouched.
hashes_of_working_tree() {
  index=$(mktemp)
  cp "$(git rev-parse --git-path index)" "$index" &&
    GIT_INDEX_FILE=$index git add --all -- backend api 2>/dev/null &&
    tree=$(GIT_INDEX_FILE=$index git write-tree 2>/dev/null) &&
    hashes_of "$tree"
  status=$?
  rm -f "$index"
  return $status
}

passed=$(git rev-parse --git-path check-java-passed)
current=$(hashes_of_working_tree || true)
if [ -n "$current" ]; then
  if [ "$current" = "$(hashes_of origin/HEAD || true)" ] || [ "$current" = "$(cat "$passed" 2>/dev/null || true)" ]; then
    echo "Java checks skipped: backend/ and api/ are unchanged."
    exit 0
  fi
fi

log=$(mktemp)
trap 'rm -f "$log"' EXIT
# shellcheck disable=SC2086 # goals is a list
if ! (cd backend && ./mvnw -B -q $goals "-Dtest=*Test" -DtrimStackTrace=true) >"$log" 2>&1; then
  tail -n 80 "$log"
  exit 1
fi

# Hash again: --fix may have formatted files.
hashes_of_working_tree >"$passed" || rm -f "$passed"
