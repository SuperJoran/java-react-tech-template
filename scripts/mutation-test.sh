#!/bin/sh
# Mutation testing of the backend with PIT: changes the code on purpose and reports which changes no test notices.
# Needs Docker, like the tests it runs. Survivors are information, so they don't fail the script.
#
#   scripts/mutation-test.sh                  classes changed since origin/HEAD, reports only the changed lines
#   scripts/mutation-test.sh MyClass...       these classes, reports every line
#   scripts/mutation-test.sh --all            the whole backend
#
# Includes uncommitted and untracked files. MUTATION_THREADS (default 4) sets the number of parallel JVMs; each one
# starts its own Spring contexts and PostgreSQL container.
set -eu
cd "$(dirname "$0")/.."

sources=backend/src/main/java
report=backend/target/pit-reports/mutations.xml
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
: >"$work/diff"

# Diffs the working tree through a temporary index, so that new files count and the real index stays untouched.
diff_with_main() {
  base=$(git merge-base HEAD origin/HEAD) || {
    echo "origin/HEAD is unknown. Run: git remote set-head origin --auto" >&2
    exit 1
  }
  cp "$(git rev-parse --git-path index)" "$work/index"
  GIT_INDEX_FILE="$work/index" git add --all -- "$sources"
  GIT_INDEX_FILE="$work/index" git diff --cached --unified=0 --no-color --no-ext-diff --diff-filter=d "$base" -- "$sources"
}

scope=all
case ${1:-} in
  '')
    scope=changed
    diff_with_main >"$work/diff"
    sed -n 's|^+++ b/||p' "$work/diff" >"$work/files"
    ;;
  --all) find "$sources" -name '*.java' >"$work/files" ;;
  -*)
    echo "Usage: scripts/mutation-test.sh [--all | <class name>...]" >&2
    exit 2
    ;;
  *)
    for name in "$@"; do
      found=$(find "$sources" -name "$name.java")
      if [ -z "$found" ]; then
        echo "No class $name in $sources." >&2
        exit 2
      fi
      echo "$found"
    done >"$work/files"
    ;;
esac

# a/b/C.java -> a.b.C,a.b.C$* (the class and its nested classes)
classes=$(sed -n -e '/package-info\.java$/d' -e "s|^$sources/||" -e 's|/|.|g' -e 's|^\(.*\)\.java$|\1,\1$*|p' "$work/files" | paste -s -d , -)
if [ -z "$classes" ]; then
  echo "Nothing to mutate: no changed classes in $sources."
  exit 0
fi

rm -f "$report"
if ! (cd backend && ./mvnw -B -Djacoco.skip=true -DtargetClasses="$classes" -Dthreads="${MUTATION_THREADS:-4}" \
  test-compile org.pitest:pitest-maven:mutationCoverage) >"$work/log" 2>&1; then
  tail -n 80 "$work/log"
  echo "PIT did not finish. Every test must pass before you run it: ./mvnw verify" >&2
  exit 1
fi
if grep -q '>> 0 tests examined' "$work/log"; then
  echo "PIT found no tests: check the pitest-junit5-plugin version against the JUnit version." >&2
  exit 1
fi
if [ ! -f "$report" ]; then
  echo "Nothing to mutate: these classes contain no code that PIT changes."
  exit 0
fi

# PIT writes one <mutation> per line.
awk -v scope="$scope" -v sources="$sources" '
  function tag(name, rest) {
    rest = $0
    if (!sub(".*<" name ">", "", rest)) return ""
    sub("</" name ">.*", "", rest)
    gsub(/&lt;/, "<", rest); gsub(/&gt;/, ">", rest); gsub(/&quot;/, "\"", rest); gsub(/&apos;/, "\047", rest); gsub(/&amp;/, "\\&", rest)
    return rest
  }
  function attribute(name, rest) {
    rest = $0
    sub(".*" name "=\047", "", rest)
    sub("\047.*", "", rest)
    return rest
  }
  function source_line(path, number, text, i) {
    for (i = 1; i <= number; i++) if ((getline text < path) <= 0) text = ""
    close(path)
    sub(/^[ \t]+/, "", text)
    return text
  }
  # The diff: remembers every added or changed line.
  input == "diff" && /^\+\+\+ b\// { path = substr($0, 7); next }
  input == "diff" && /^@@ / {
    split($3, hunk, ",")
    first = substr(hunk[1], 2) + 0
    count = (hunk[2] == "") ? 1 : hunk[2] + 0
    for (i = first; i < first + count; i++) changed[path ":" i] = 1
    next
  }
  # The report.
  input == "report" && /<mutation / {
    status = attribute("status")
    path = tag("mutatedClass")
    sub(/\$.*/, "", path)
    gsub(/\./, "/", path)
    path = sources "/" path ".java"
    line = tag("lineNumber") + 0
    noticed = (status == "KILLED" || status == "NON_VIABLE")
    if (scope == "changed" && !((path ":" line) in changed)) {
      if (!noticed) outside++
      next
    }
    total++
    if (noticed) { killed++; next }
    open++
    description = tag("description")
    sub(/ for [^ ]*::[^ ]*$/, "", description)
    survivors[open] = sprintf("%-11s %s:%d\n            %s, tests run: %d\n            > %s", status, path, line, description, attribute("numberOfTestsRun"), source_line(path, line))
  }
  END {
    printf "%d mutants %s: %d killed, %d not killed.\n", total, (scope == "changed" ? "on the changed lines" : "in these classes"), killed, open
    for (i = 1; i <= open; i++) print survivors[i]
    if (outside) printf "%d more not killed in the changed classes, outside the changed lines. To see them, pass the class name.\n", outside
  }
' input=diff "$work/diff" input=report "$report"
echo "Full report: backend/target/pit-reports/index.html"
