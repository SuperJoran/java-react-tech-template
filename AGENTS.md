# AGENTS.md

This is a **template repo**: the `catalog`/`orders` domain is
sample code showing the patterns, not a product. Follow the patterns; don't fix the sample's business logic unless asked.
See `README.md` for the human-oriented overview.

## Stack

| Part | Tech |
|---|---|
| Contract | `api/openapi.yaml` (OpenAPI 3.0), shared by backend and frontend |
| Backend | `backend/`: Java 25, Spring Boot 4.2, Spring Modulith 2.2, Spring Data JPA, Flyway, PostgreSQL 18, openapi-generator-maven-plugin (`spring`, `interfaceOnly`) |
| Frontend | `frontend/`: React 19, Vite, TypeScript (strict, pinned to 5.9 for openapi-typescript), openapi-typescript + openapi-fetch, react-router, Vitest, oxlint |
| End-to-end | `e2e/`: Playwright (TypeScript, Chromium) against the full stack |
| Runtime | `Dockerfile` (node → maven → JRE), `compose.yaml` (Postgres; the app under profile `app`) |

Docker must be running: local dev, the full stack and the backend tests all need it.
`frontend/` and `e2e/` need Node.js 24+ and npm 11.16+; `npm ci` refuses older versions.

## Commands

```bash
# local guardrails (from the root)
git config core.hooksPath .githooks # once per clone: enables the pre-push hook
scripts/check-java.sh --fix         # format + all Java checks that need no Docker
scripts/check-frontend.sh --fix     # format + all frontend checks that need no Docker and no build

# backend (from backend/)
./mvnw spotless:apply               # format the Java code; run it before you finish a change
./mvnw verify                       # build + all tests (Testcontainers Postgres)
./mvnw test -Dtest=EndpointTests    # one test class
../scripts/mutation-test.sh         # mutation testing of the changed classes (Docker; minutes)
./mvnw spring-boot:run              # :8080, profile local, starts Postgres from ../compose.yaml

# frontend (from frontend/)
npm ci
npm run format                      # format frontend/ and e2e/; run it before you finish a change
npm run lint && npm test -- --run && npm run build
npm run dev                         # :5173, proxies /api, /actuator, /openapi.yaml to :8080

# full stack (from the root)
docker compose --profile app up --build
docker compose down -v              # reset the dev database

# end-to-end (from e2e/, with the full stack running)
npm ci && npx playwright install chromium
npm run lint && npm run typecheck && npm test # E2E_BASE_URL overrides http://localhost:8080
```

A change is done when `./mvnw verify` (backend) and `npm run lint && npm test -- --run && npm run build` (frontend)
are green for the parts you touched. For changes to `Dockerfile`, `compose.yaml` or the contract, also check
`docker compose --profile app up --build` and `/actuator/health`. For changes to a user flow or to `e2e/`, also run the
end-to-end tests.

When you changed logic in `backend/src/main/java`, also run `scripts/mutation-test.sh` once, after `./mvnw verify` is green.
It shows which changes to your new code no test would notice. Follow the `mutation-testing` skill
(`.claude/skills/mutation-testing/SKILL.md`) for what it reports, and mention what you left open and why. It is information, not a gate.

CI (`.github/workflows/build.yml`) runs the same backend and frontend checks plus `npm audit`, a budget for the size of the JavaScript
and zizmor (security of the workflows), builds the Docker image and runs the
end-to-end tests against it, on every push to `main` and on every pull request. Its `sonar` job then sends the code and the
test coverage to SonarQube Cloud (`sonar-project.properties`) and fails when the quality gate fails. When you add a source or
test directory, add it to `sonar-project.properties`.

`scripts/check-java.sh` (Spotless, Checkstyle and every `*Test` class, such as `ArchitectureTest` and `ModularityTest`) and `scripts/check-frontend.sh` (oxfmt and
oxlint with types in `frontend/` and `e2e/`, dependency-cruiser, Knip, Redocly for `api/`, Stylelint, Vitest) also run in two hooks: when Claude Code finishes a turn (`.claude/settings.json`) and before a `git push`
(`.githooks/pre-push`). Never bypass them with `--no-verify`. They don't replace `./mvnw verify` and `npm run build`. When you add
a check or test class that needs no Docker, make sure the script runs it: `check-frontend.sh` has one `start` line per check.
The frontend checks need the Node version from `frontend/package.json` and an up-to-date `npm ci` in both `frontend/` and `e2e/`.

Another hook, `.claude/hooks/ask-guardrail-change.sh`, asks the user before Claude Code edits a file that defines a check (configuration,
architecture tests, hooks, workflows). It only sees the Edit and Write tools: don't change such a file through Bash to avoid the question.
When you add, rename or remove such a file, update the list in the hook.

## Coding standards

**Read and follow [`CODING_STANDARDS.md`](CODING_STANDARDS.md) before you change code.** It covers:
- the ban on comments in Java, TypeScript and CSS;
- the contract-first REPR workflow;
- module boundaries, CQRS and inter-module communication through domain events with the outbox pattern;
- persistence (OSIV off), errors and tests;
- database schemas, constraint naming and migrations;
- the frontend.

When a request conflicts with it, point that out instead of silently deviating.

## Git

- `main` is the default branch. Work on a branch (`feature/...`, `fix/...`), not directly on `main`.
- Conventional Commits (`feat:`, `fix:`, `chore:`, ...), one logical change per commit.
- Commit or push only when asked.
- Never commit generated or build output:
  - `target/`, `dist/`, `node_modules/`, `frontend/coverage/`;
  - `e2e/playwright-report/`, `e2e/test-results/`;
  - `frontend/src/api/schema.d.ts`;
  - `backend/src/main/resources/static/`, which the Docker build fills.
