# Coding standards

Rules for all code in this repository. The `catalog`/`orders` domain is sample code that demonstrates these rules.

The rules in `ArchitectureTest` (`backend/src/test`), `frontend/.dependency-cruiser.mjs`, `frontend/architecture.test.ts` and
`frontend/contract-rules.mjs` apply as well and are not repeated here; their failure messages say what to do instead.
When you add a deterministic check for a rule in this file, remove the rule here.

## Comments

No comments in Java, TypeScript, JavaScript and CSS: no doc comments, no block comments and no line comments, in production code, tests and
configuration. Make the code explain itself through names, and put design rationale in this file. Checkstyle and
`frontend/architecture.test.ts` enforce the rule, which also makes it impossible to switch off a check with a comment.
Comments are allowed in the other files, such as YAML, SQL, shell scripts, JSON with comments and the Dockerfile.

## Contract first (REPR)

The contract is the source of truth. Never hand-write API DTOs or hand-edit generated code.

1. **Contract.** Edit `api/openapi.yaml`, then run `npm run contract` in `frontend/`. Redocly lints it with the rules in `redocly.yaml` and
   `frontend/contract-rules.mjs`; the messages say what to do. An operation shares no schemas with other operations, except enums and other simple types.
   For example, `placeOrder` has the tag `PlaceOrder`, the schemas `PlaceOrderRequest`, `PlaceOrderResponse` and, for list entries, `PlaceOrderItem`,
   and answers every error with `Problem`.
2. **Backend.** `./mvnw compile` generates `XxxApi` in `be.superjoran.techstack.api` and the models in `be.superjoran.techstack.api.model` (under `target/generated-sources`). Implement each operation in its own class, in the module that owns it. Endpoints stay thin: map API models to a command or query of the module and back.
3. **Frontend.** `npm run generate` updates `src/api/schema.d.ts`. It runs automatically before dev, build and test, and the file is git-ignored. Add one function per operation in `src/api/endpoints/xxx.ts`, where `xxx` is the `operationId`, and export it from `src/api/index.ts`.

## Backend

### Modules

- **What a module is.** Spring Modulith modules are the direct subpackages of `be.superjoran.techstack`: `catalog`, `orders`, `storefront` and `api` (`api` is OPEN).
- **Package layout.** Business logic lives in `internal`, endpoints in `web`, and the domain events the module publishes in `events`.
- **Module boundaries.** A module never calls another module's beans, services or repositories, and never reads another module's tables.
  The only part of a module others may use is its `events` package, exposed as a named interface (`@NamedInterface("events")` in its `package-info.java`).
- **Dependencies point one way.** The module dependencies form a directed acyclic graph: `storefront → orders → catalog` (and `storefront → catalog`).
  - A module depends on another one by listening to that module's events; the publisher knows nothing about its listeners.
  - Bidirectional flows are not allowed, also not through events ("A reacts to B's events and B to A's"). Split the responsibilities instead, so that the data flows one way.
    The usual split is write versus read: the modules that own the data handle the commands, and a separate read module (here `storefront`) combines their events into read models for the queries.
  - Shared kernels (a common module with everybody's events) are not used: an event belongs to the module that publishes it.
- **Verification.** `ModularityTest` must stay green: a plain `verify()` (no cycles, only named interfaces of other modules) plus a check of the expected dependency direction.
  It writes docs to `target/spring-modulith-docs`.

### CQRS and domain events

- **Commands and queries are separate.**
  - **Commands** change state and return at most an id or a result value. They are handled by a `@Transactional` command handler or service method
    in the module that owns the data (`catalog`: CreateProduct; `orders`: PlaceOrder).
  - **Queries** never change state. They read from the module's own tables or read model and return records/DTOs.
    In the sample all queries (ListProducts, GetProduct, ListOrders) are served by `storefront`, the read side, from its own read models.
  - Every endpoint maps to exactly one command or one query.
  - Reads are eventually consistent with the writes: right after a command the read side may not show its effect yet (for example a 404 on GetProduct right after CreateProduct).
    Tests wait for it with Awaitility; the frontend retries briefly where the user would otherwise see it.
- **Modules talk to each other only through domain events.**
  - An event describes something that happened, in the past tense (`ProductCreated`, `OrderPlaced`, `StockChanged`). It carries only ids and values, no entities.
  - Events live in the module that publishes them, in `<module>.events` (`catalog.events`, `orders.events`), exposed as `@NamedInterface("events")`.
    A listener depends on the publisher, never the other way around, so the dependency direction follows the flow of the events.
  - An event carries everything its consumers need (for example `OrderPlaced` includes the product name and the total), so consumers never have to ask the publisher.
- **Data from another module.** A module that needs it keeps its own copy in its own schema, updated from that module's events. It does not query the other module synchronously. Accept that this copy is eventually consistent.
  - `orders` takes a new product with its initial stock from `ProductCreated` into `orders.product_stock`, and owns the stock from then on.
  - `storefront` combines `ProductCreated`, `StockChanged` and `OrderPlaced` into its read models `storefront.product` and `storefront.purchase_order`.
- **Invariants stay within one transaction of the owning module.** A rule like "never sell more than is in stock" is checked and enforced in the command that changes the data,
  not across modules: PlaceOrder locks the `orders.product_stock` row, checks and lowers the stock, and stores the order in one transaction.
- **Outbox pattern (Spring Modulith event publication registry).**
  - Publish with `ApplicationEventPublisher` inside the command's transaction. The registry (`public.event_publication`) stores the event in the same transaction, which makes it the transactional outbox. An event is never lost and never published for a rolled-back change.
  - Listeners run asynchronously, after commit and in their own transaction. They must be idempotent, because an event can be delivered more than once (for example on resubmission after a failure). Events can also arrive out of order. The sample shows two techniques, both as a single conditional SQL statement so that concurrent deliveries are safe as well:
    - insert keyed by the event's id and do nothing when it is already there (`INSERT ... ON CONFLICT (id) DO NOTHING`): `ProductCreated` into `orders.product_stock` and `storefront.product`, `OrderPlaced` into `storefront.purchase_order`;
    - send the aggregate's version along and only apply a higher one (`UPDATE ... WHERE version < :version`): `StockChanged` into `storefront.product`.
      An event that overtook the one creating the row (a `StockChanged` before its `ProductCreated`) fails, so its publication stays incomplete and can be resubmitted.
  - Completed publications are deleted (`completion-mode: delete`). Incomplete ones stay in the registry and can be resubmitted.
  - If an event has to leave the application (Kafka, AMQP, ...), use Spring Modulith event externalization (`@Externalized`) on top of the same registry. Never send to a broker directly from a transaction.

### Persistence

- **OSIV is off** (`spring.jpa.open-in-view=false`). Build the result inside the transaction and return records/DTOs.
- **Schema changes go through Flyway.** Hibernate only validates (`ddl-auto: validate`).

### Errors

Errors are RFC 9457 `ProblemDetail`. Map domain exceptions to 400/404/409, not 500.

### Formatting

Spotless owns the layout of all Java code in `src/main/java` and `src/test/java`: google-java-format (AOSP style, 4 spaces, 120 columns)
plus a fixed import order. Don't format by hand: run `./mvnw spotless:apply`. `spotless:check` runs in the `validate` phase and fails
the build on any difference. Generated sources are not checked. `.editorconfig` sets the basics (encoding, line endings, indentation)
for every file type.

### Checkstyle

Checkstyle (`backend/checkstyle.xml`) runs in Maven's `validate` phase, so `./mvnw compile`, `test` and `verify` all fail on a
violation before anything is compiled. `./mvnw validate` runs only the checks. It covers `src/main/java` and `src/test/java`;
generated sources are not checked. Fix the code instead of weakening a rule. Besides comments, it forbids:

- **Imports:** unused, redundant and star imports; `java.util.Date` and `Calendar` (use `java.time`); `java.util.logging` (use SLF4J);
  Lombok; JUnit 4 (use JUnit Jupiter); Jupiter's `Assertions` (use AssertJ).
- **Exceptions:** catching `Exception`, `RuntimeException`, `Error` or `Throwable`; declaring `throws` for the last three; empty `catch` blocks.
- **Likely bugs:** comparing strings with `==`; `equals` without `hashCode` or the reverse; a `switch` statement without `default`
  (not needed for switch expressions and pattern switches, where the compiler checks exhaustiveness); fall-through; assignments inside expressions;
  changing a loop variable in the loop body.
- **Calls:** `System.out` and `System.err`; `printStackTrace`; `Thread.sleep`; `Instant.now()` without a `Clock` (use `Instant.now(clock)`, or a fixed `Instant` in tests).
- **Switching off guardrails:** `@SuppressWarnings` and `@Disabled`.
- **Statements:** `if`, `else` and loops without braces; more than one statement per line.
- **Complexity and size:** cyclomatic complexity above 10; NPath complexity above 200; methods over 40 lines; files over 300 lines;
  lines over 120 characters (Spotless does not wrap long strings and text blocks); more than 7 parameters; an `if` nested more than one level deep; nested `try` blocks.
- **Naming:** names that break the standard Java conventions. Constants are `UPPER_SNAKE_CASE`, loggers included (`LOG`).
- **Encapsulation and injection:** `public` and `protected` fields, except `static final` constants (package-private is allowed);
  `@Autowired` in `src/main/java` (use constructor injection; tests may use it).

### Tests

- **Libraries:** JUnit 5, AssertJ, `MockMvcTester`, Awaitility.
- **Names:** `XxxTest` is a plain JUnit test without Spring or Docker, and also runs in `scripts/check-java.sh`. `XxxTests` starts Spring.
  Test pure logic with an `XxxTest`.
- **Spring tests** use `@Import(TestcontainersConfiguration.class)`, which provides one shared Postgres container.
- **Event flows** are tested per module with `@ApplicationModuleTest` + `Scenario`: publish or trigger the event, then assert the effect.
- **Data:** tests create their own data and never depend on demo data.

### Dependencies

Versions come from the Spring Boot and Spring Modulith BOMs. Don't change versions, the parent or the BOMs as a side effect.

## Database

- **Schemas.** Each module has its own PostgreSQL schema (`catalog`, `orders`, `storefront`).
  - `public` only holds infrastructure: `flyway_schema_history` and Spring Modulith's `event_publication(_archive)`.
  - No foreign keys across schemas. `DatabaseSchemaTests` enforces this, so update it when you add a module or table.
- **Name every constraint and index explicitly.** Never let PostgreSQL generate a name. Use lowercase snake_case with the table name in it:

  | Kind | Name | Example |
  |---|---|---|
  | Primary key | `pk_<table>` | `pk_product` |
  | Foreign key | `fk_<table>_<referenced_table>` | `fk_purchase_order_product_stock` |
  | Unique | `uq_<table>_<columns>` | `uq_product_name` |
  | Check | `ck_<table>_<rule>` | `ck_product_stock_stock_not_negative` |
  | Index | `ix_<table>_<columns>` | `ix_purchase_order_placed_at` |

  - Declare keys as table constraints (`CONSTRAINT pk_product PRIMARY KEY (id)`), not inline (`id UUID PRIMARY KEY`).
  - `NOT NULL` may stay inline.
  - This also applies to infrastructure tables in `public` (for example `pk_event_publication`), except Flyway's `flyway_schema_history`.
  - `DatabaseSchemaTests` checks every constraint and index name in `catalog`, `orders`, `storefront` and `public`.
- **Migrations.** They live flat in `backend/src/main/resources/db/migration/` with the next free zero-padded version and a double underscore, for example `V004__add_order_status.sql`.
  - A new module's first migration creates its schema (`CREATE SCHEMA IF NOT EXISTS ...`).
  - Never edit a migration that has already been released; add a new one.
- **Demo data.** It lives in `db/demo-data/R__demo_data.sql` (repeatable, idempotent) and only loads with the Spring profile `local`.
  - The `local` profile is active for `spring-boot:run`, `TestTechStackApplication` and the compose `app` service.
  - Production (no profile) gets no demo data.
- **Dev config.**
  - `spring-boot-docker-compose` is an optional, dev-only dependency and is not packaged in the jar.
  - The compose file path in `application-local.yml` is Maven-filtered (`@project.basedir@`), so don't replace it with a relative path.

## Frontend

- **API calls:** `client.ts` looks up `globalThis.fetch` on every call, so that tests can stub it. Errors surface as `ApiError` carrying the `Problem`; show its `detail` to the user.
- **Same-origin requests** (`baseUrl: ''`): in production Spring Boot serves the build from `classpath:/static`, with an SPA fallback to `index.html`.
- **Reads:** load data with `useAsync(load)`. `load` must be stable (an endpoint function or a `useCallback`), because a new function starts a new load.
  While `reload` runs, the previous data stays visible.
- **Eventual consistency:** only wait where the user just changed something.
  - After CreateProduct, `NewProductPage` passes `justCreated` in the navigation state, and the detail page retries a 404 for a few seconds
    (`retryWhileNotFound`). A deep link or an unknown id shows its 404 at once.
  - After PlaceOrder, the detail page loads the product again after a short delay, because the stock arrives through an event.
- **Layout:** pages in `src/pages`, reusable parts in `src/components`.
  `App` holds only the routes; `main.tsx` and the tests each provide their own router.
- **Styling:** plain CSS in `src/index.css`, with the colors as custom properties in `:root`. Write class names as literals in `className`
  (a condition or a template with literals is fine), so that `css-classes.test.ts` can compare them with the CSS. The test knows that React Router sets `active`.
- **Runtime packages** need approval from the user; the `approved-packages` rule in `.dependency-cruiser.mjs` holds the list.
- **Tests** describe what the user sees. Page tests start the whole app with `renderAt(path)` from `src/test/renderAt.tsx`.
  - `mockFetch(on('GET /api/products', { status: 200, body: { products: [] } }))` from `src/test/mockFetch.ts` stubs the backend. The route, status and body
    are typed from the contract. Pass a function for a reply that changes, waits or throws (a network error). `client.ts` exports the contract's types as `ApiPaths` for it.
    TypeScript does not report an extra field in the body that a function returns; everything else it does.
    A route without a stub answers 500, so that a missing stub fails.
  - `src/test/setup.ts` makes `Request` accept relative URLs, as browsers do and Node.js does not, so that production code can keep `baseUrl: ''`.
  - Tests run in the time zone Europe/Brussels (`vite.config.ts`), on every machine. It differs from UTC, so that a missing conversion to local time shows.
  - `npm test -- --run --coverage`, as in CI, fails below the thresholds in `vite.config.ts`. Raise coverage with a test of behaviour, not by lowering a threshold.
- **Formatting:** oxfmt owns the layout of `frontend/` and `e2e/`, except Markdown and generated files (120 columns, no semicolons, single quotes).
  Don't format by hand: run `npm run format` in `frontend/`, which also covers `e2e/`. The options are in `.oxfmtrc.json`; `.editorconfig` sets the basics.
  oxfmt is still 0.x, so its version is pinned exactly.
- **Checks:** `scripts/check-frontend.sh` runs them all. Fix the code instead of weakening a rule.
  - `npm run lint` (oxlint, also in `e2e/`) checks the types as well. Its rules are in `.oxlintrc.json` and are not repeated here; the messages say what to do instead.
    Warnings fail, and an `.oxlintrc.json` in a subdirectory is ignored.
  - oxlint checks types with TypeScript 7, `npm run build` with 5.9. When they disagree, the build decides.
  - `npm run architecture` (dependency-cruiser) checks the imports, `npm run dead-code` (Knip) finds unused files, exports and packages,
    `npm run styles` (Stylelint) checks the CSS.
    The architecture test and the CSS class test run with the other tests.
  - `npm run budget`, after `npm run build`, fails when the JavaScript is larger than the budget in `bundle-budget.mjs`. Only CI runs it.
  - A test fails without an assertion, and when something writes to `console.error` or `console.warn` (React reports `act()`, `key`
    and DOM mistakes there). Spy on `console` in the test itself only when that output is the expected behaviour.

### npm packages

`.npmrc` in `frontend/` and `e2e/` sets the rules; keep the two files the same.

- **Only versions of at least 7 days old, from the npm registry.** Don't ask for a newer version explicitly (`npm install x@1.2.3`):
  npm can then hang for minutes instead of failing. Leave the version out, or wait.
  Only for an urgent security fix: add the package to `min-release-age-exclude` in `.npmrc`, and remove it a week later.
- **Install scripts don't run unless we allow them.** `npm install` fails on a package with an install script until `allowScripts` in `package.json`
  says `true` or `false`. Choose `false` when the package works without it, as for `fsevents`, which ships its binary.
- **Dependabot** (`.github/dependabot.yml`) proposes updates weekly. TypeScript stays on 5.9.
  It never proposes a new major Node, Java or PostgreSQL, and skips the `maven` image, because its tag hides the Java version. Do those by hand.

## End-to-end tests

- **Scope.** `e2e/tests/*.spec.ts` covers only the main user flows across the whole stack. Details and edge cases belong in the backend and component tests.
- **Data:** tests create their own data with unique names and never depend on demo data or an empty database.
- **Browser errors:** import `test` and `expect` from `e2e/fixtures.ts`. Every test then fails on an uncaught error, a `console.error` or a 5xx response.
  A 4xx response is allowed, because the frontend expects some, such as the 404 right after CreateProduct.
- **Accessibility:** `accessibility.spec.ts` scans every page with axe. Add a new page or state to it; fix a violation instead of disabling the rule.
- **Eventual consistency:** wait with retrying assertions (`expect(...).toPass()`).
  This also applies to commands on data from another module: PlaceOrder answers 404 until `orders` has processed `ProductCreated`.
