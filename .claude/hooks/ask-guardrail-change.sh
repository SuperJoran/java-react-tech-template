#!/bin/sh
# Claude Code PreToolUse hook for Edit and Write: asks the user before Claude changes a file that defines a check.
# It does not see changes through Bash. Update the list when you add, rename or remove such a file.
set -eu

# A quote inside a JSON string is escaped, so this only finds the real key. Windows paths have (escaped) backslashes.
path=$(sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1 | tr -s '\\' '/')

case $path in
  */.claude/settings.json | */.claude/settings.local.json | */.claude/hooks/* | */.githooks/* | */.github/*) ;;
  */scripts/check-*.sh | */sonar-project.properties | */.editorconfig) ;;
  */.oxfmtrc.json | */.oxlintrc.json | */redocly.yaml | */.redocly.lint-ignore.yaml) ;;
  */backend/pom.xml | */backend/checkstyle.xml) ;;
  */ArchitectureTest.java | */ModularityTest.java | */DatabaseSchemaTests.java) ;;
  */frontend/package.json | */frontend/.npmrc | */frontend/tsconfig*.json | */frontend/vite.config.ts) ;;
  */frontend/.dependency-cruiser.mjs | */frontend/knip.json | */frontend/stylelint.config.mjs) ;;
  */frontend/architecture.test.ts | */frontend/css-classes.test.ts | */frontend/contract-rules*) ;;
  */frontend/bundle-budget.mjs | */frontend/src/test/setup.ts) ;;
  */e2e/package.json | */e2e/.npmrc | */e2e/tsconfig.json | */e2e/playwright.config.ts | */e2e/fixtures.ts) ;;
  *) exit 0 ;;
esac

cat <<'JSON'
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"This file defines a guardrail (a check, its configuration or a hook). Approve only if this change is intended and does not weaken a check to make the code pass."}}
JSON
