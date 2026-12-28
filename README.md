# Java Tech Stack

A full-stack web application: a Spring Boot backend and a React frontend that share one OpenAPI contract and ship as a single Docker image.

<!-- template:start -->
## Using this template

1. Create a repository with **Use this template** on GitHub.
2. In the new repository, open **Actions → Initialize project → Run workflow**, and fill in the base package (`com.acme.webshop`) and the
   name of the application (`Web Shop`). The workflow renames the project, runs the checks that need no Docker, and pushes the result to
   the branch you ran it on. That commit also deletes the workflow, its script and this section.
3. Pull, and start with [Getting started](#getting-started).

If your organization doesn't let workflows push to that branch, run `scripts/init-template.sh com.acme.webshop "Web Shop"` in a clone instead,
followed by `scripts/check-java.sh --fix` and `scripts/check-frontend.sh --fix`, and commit the result.

The application starts almost empty: one operation, `GET /api/app-info`, shows the way from the contract to the page. Keep it or replace it.
<!-- template:end -->

| Folder | What it is |
|---|---|
| `api/` | The OpenAPI contract, from which both sides generate their API types |
| `backend/` | Java 25, Spring Boot 4, Spring Modulith, PostgreSQL |
| `frontend/` | React 19, TypeScript, Vite |
| `e2e/` | Playwright tests against the full stack |

## Getting started

You need Docker (running), JDK 25, and Node.js 24+ with npm 11.16+.

Once per clone:

```bash
git config core.hooksPath .githooks   # checks your code before every push
npm --prefix frontend ci
npm --prefix e2e ci
```

Then start the backend and the frontend, each in its own terminal:

```bash
cd backend && ./mvnw spring-boot:run  # http://localhost:8080, also starts PostgreSQL
cd frontend && npm run dev            # http://localhost:5173, open this one
```

Put demo data for local development in `backend/src/main/resources/db/demo-data/R__demo_data.sql`. `docker compose down -v` resets the database.

To start `TechStackApplication` from IntelliJ, use the Spring profile `local` and run a Maven build first.

## Running the Docker image

```bash
docker compose --profile app up --build
```

- Application: http://localhost:8080
- API documentation: http://localhost:8080/swagger-ui/index.html
- Health: http://localhost:8080/actuator/health

Outside Docker Compose, set `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME` and `SPRING_DATASOURCE_PASSWORD`.
Leave out the `local` profile in production: it loads the demo data.

## Testing

```bash
cd backend && ./mvnw verify           # backend, with a real PostgreSQL in Docker
cd frontend && npm test               # frontend, in watch mode
```

The end-to-end tests need the full stack to be running:

```bash
docker compose --profile app up --build --detach --wait
cd e2e
npx playwright install chromium       # once
npm test                              # add -- --ui for the interactive mode
```

Set `E2E_BASE_URL` to test another address, such as `http://localhost:5173`.

## How it works

The backend is one application, split into modules that each own their data. A module publishes events about its changes, and other modules
listen to them. Because events are processed after the fact, a change can take a moment to show up in another module.

A new API operation starts in `api/openapi.yaml`. The build then generates a Java interface for the backend to implement and the
TypeScript types for the frontend. [`CODING_STANDARDS.md`](CODING_STANDARDS.md) explains this workflow and the other conventions.

## Agent skills

[APM](https://microsoft.github.io/apm/) manages the third-party skills for coding agents: `apm.yml` lists them and `apm.lock.yaml` pins them.
The installed files in `.claude/skills/` are committed, so you only need APM (`brew install apm`) to change them:

```bash
apm install <owner>/<repo>#<tag> --skill <name>   # add a skill
apm install --frozen                              # restore the locked versions
apm audit --ci                                    # check for local edits
```

To update a skill, change its `ref` in `apm.yml` and run `apm install`. Don't edit an installed skill by hand. The project's own skills
are in the same folder and APM leaves them alone.

## Continuous integration

CI runs on GitHub Actions and sends the code to [SonarQube Cloud](https://sonarcloud.io/project/overview?id=SuperJoran_java-tech-template).
It skips that step until you set it up:

1. Import the repository at https://sonarcloud.io and turn off Automatic Analysis (Administration → Analysis Method).
2. Check that `sonar.organization` and `sonar.projectKey` in `sonar-project.properties` match the project.
3. Add the token as a repository secret: `gh secret set SONAR_TOKEN`.
