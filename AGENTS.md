# AGENTS.md

A full-stack web application: a Spring Boot backend and a React frontend that share one OpenAPI contract.

<!-- template:start -->
This is a **template repo**: keep it free of business logic. `scripts/init-template.sh` renames it in a new project, so when you add the
name of the template or its package in a new spelling, extend the list in that script.
<!-- template:end -->

- **Before you change or review code**, read [`CODING_STANDARDS.md`](CODING_STANDARDS.md): contract-first workflow, modules and events,
  database, tests, frontend. When a request conflicts with it, say so.
- **To run the application**, see [`README.md`](README.md).

## Done

A change is done when the checks for the parts you touched are green:

| Touched | Run |
|---|---|
| `backend/` | `./mvnw verify` in `backend/` (needs Docker) |
| `backend/src/main/java`, logic | also `scripts/mutation-test.sh`, once, after `verify` is green. Follow the `mutation-testing` skill and report what you left open |
| `frontend/` | `npm run lint && npm test -- --run --coverage && npm run build && npm run budget` in `frontend/` |
| `api/`, `Dockerfile`, `compose.yaml` | the backend and frontend rows, then `docker compose --profile app up --build --detach --wait` |
| `e2e/`, or a user flow | with that stack running: `npm run lint && npm run typecheck && npm test` in `e2e/` |

`scripts/check-java.sh --fix` and `scripts/check-frontend.sh --fix` format the code and run every check that needs no Docker and no build.
They run by themselves when Claude Code finishes a turn and, without `--fix`, before a `git push`. Other agents run them by hand.

## Guardrails

When a check fails, fix the code. Changing a check, its configuration or a hook needs the user's approval: make that change with the Edit
or Write tool, so that the hook can ask for it, and always push with the hooks on.

Keep these lists up to date:

- a new source or test directory: `sonar-project.properties`;
- a new check that needs no Docker: `scripts/check-java.sh` (runs every `*Test` class) or `scripts/check-frontend.sh` (one `start` line per check);
- a new, renamed or removed file that defines a check: `.claude/hooks/ask-guardrail-change.sh`.

## Git

- Work on a branch (`feature/...`, `fix/...`, `chore/...`).
- Use Conventional Commits, with one logical change per commit.
- Commit or push only when asked.
