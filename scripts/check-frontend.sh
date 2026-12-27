#!/bin/sh
# Runs every frontend check that needs no Docker and no build, in parallel, and shows all failures together.
#
#   scripts/check-frontend.sh         check only (git pre-push hook)
#   scripts/check-frontend.sh --fix   format first (Claude Code Stop hook)
#
# Checks the working tree, uncommitted changes included. Skips when everything in $inputs is the same as on the default
# branch of origin, or as in the last successful run.
set -eu
cd "$(dirname "$0")/.."

case ${1:-} in
  '' | --fix) ;;
  *)
    echo "Usage: scripts/check-frontend.sh [--fix]" >&2
    exit 2
    ;;
esac

inputs="frontend e2e api redocly.yaml .oxfmtrc.json .editorconfig scripts/check-frontend.sh"

hashes_of() {
  for path in $inputs; do
    git rev-parse --verify --quiet "$1:$path" || return 1
  done
}

# Hashes the working tree through a temporary index, so the real index stays untouched.
# shellcheck disable=SC2086 # inputs is a list
hashes_of_working_tree() {
  index=$(mktemp)
  cp "$(git rev-parse --git-path index)" "$index" &&
    GIT_INDEX_FILE=$index git add --all -- $inputs 2>/dev/null &&
    tree=$(GIT_INDEX_FILE=$index git write-tree 2>/dev/null) &&
    hashes_of "$tree"
  status=$?
  rm -f "$index"
  return $status
}

passed=$(git rev-parse --git-path check-frontend-passed)
current=$(hashes_of_working_tree || true)
if [ -n "$current" ]; then
  if [ "$current" = "$(hashes_of origin/HEAD || true)" ] || [ "$current" = "$(cat "$passed" 2>/dev/null || true)" ]; then
    echo "Frontend checks skipped: frontend/, e2e/ and api/ are unchanged."
    exit 0
  fi
fi

require_node() {
  if ! command -v node >/dev/null; then
    echo "Node.js is not on the PATH. Install the version in frontend/package.json (engines.node)."
    exit 1
  fi
  node -e '
    const wanted = require("./frontend/package.json").engines.node
    if (parseInt(process.versions.node) < parseInt(wanted.replace(/\D+/, ""))) {
      console.log(`Node.js ${process.versions.node} is too old: the frontend needs ${wanted}. Used: ${process.execPath}`)
      process.exit(1)
    }'
}

# Compares the installed packages with the lockfile, so that a new or updated package gives a clear message.
require_packages() {
  node -e '
    const { existsSync, readFileSync } = require("node:fs")
    const dir = process.argv[1]
    const packages = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).packages : {})
    const installed = packages(`${dir}/node_modules/.package-lock.json`)
    const outdated = Object.entries(packages(`${dir}/package-lock.json`)).filter(
      ([path, { version, optional, devOptional }]) =>
        path && !optional && !devOptional && installed[path]?.version !== version,
    )
    if (outdated.length > 0) {
      console.log(`${dir}/node_modules does not match package-lock.json. Run: cd ${dir} && npm ci`)
      process.exit(1)
    }' "$1"
}

require_node
require_packages frontend
require_packages e2e

logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT

if [ "${1:-}" = "--fix" ] && ! (cd frontend && npm run format) >"$logs/format" 2>&1; then
  echo "== format failed (frontend/ and e2e/)"
  tail -n 80 "$logs/format"
  exit 1
fi

if ! (cd frontend && npm run generate) >"$logs/generate" 2>&1; then
  echo "== generate failed (frontend/)"
  tail -n 80 "$logs/generate"
  exit 1
fi

checks=""
# start <name> <directory> <command...>: runs a check in the background.
start() {
  name=$1
  dir=$2
  shift 2
  (cd "$dir" && exec "$@") >"$logs/$name" 2>&1 &
  checks="$checks $name:$dir:$!"
}

# --ignore-scripts skips the pre scripts: `generate` ran above, and must not rewrite the types while other checks read them.
start format frontend npm run format:check
start lint frontend npm run --ignore-scripts lint
start architecture frontend npm run --ignore-scripts architecture
# Knip otherwise reserves about 6 GB at once, which fails on a small machine or container.
start dead-code frontend env KNIP_DISABLE_RAW_TRANSFER=1 npm run --ignore-scripts dead-code
start contract frontend npm run contract
start styles frontend npm run styles
start e2e-lint e2e npm run lint
start tests frontend npx --no vitest -- run

failed=false
for check in $checks; do
  if ! wait "${check##*:}"; then
    failed=true
    name=${check%%:*}
    dir=${check#*:}
    echo "== $name failed (${dir%:*}/)"
    tail -n 80 "$logs/$name"
  fi
done
if [ "$failed" = true ]; then
  exit 1
fi

# Hash again: --fix may have formatted files.
hashes_of_working_tree >"$passed" || rm -f "$passed"
