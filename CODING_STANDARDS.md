# Coding standards

Rules for all code in this repository. The examples come from an imaginary web shop: `catalog` creates products,
`orders` takes orders and keeps the stock, and `storefront` answers the reads.

Rules that an automated check enforces are not repeated here; the failure messages say what to do instead. The checks are Spotless,
Checkstyle, `ArchitectureTest`, `ModularityTest` and `DatabaseSchemaTests` for the backend, and those in `scripts/check-frontend.sh` and CI
for the frontend, the contract and `e2e/`. Fix the code instead of weakening a check.
When you add a deterministic check for a rule in this file, remove the rule here.

## Contract first (REPR)

The contract is the source of truth. Never hand-write API DTOs or hand-edit generated code.

1. **Contract.** Edit `api/openapi.yaml`, then run `npm run contract` in `frontend/`. It lints the contract.
2. **Backend.** `./mvnw compile` generates `XxxApi` in `be.superjoran.techstack.api` and the models in `be.superjoran.techstack.api.model` (under `target/generated-sources`). Implement each operation in its own class, in the module that owns it. Endpoints stay thin: map API models to a command or query of the module and back.
3. **Frontend.** `npm run generate` updates `src/api/schema.d.ts`. It runs automatically before dev, build and test, and the file is git-ignored.

## Backend

### Modules

- **What a module is.** Spring Modulith modules are the direct subpackages of `be.superjoran.techstack`: `api` (generated, OPEN), `system`
  (tells which application is running) and your own. Add a new module to `ModularityTest`.
- **Package layout.** Business logic lives in `internal`, endpoints in `web`, the domain events the module publishes in `events`,
  and the reads it offers to other modules in `queries`.
- **Module boundaries.** Native SQL never touches another module's tables; `ArchitectureTest` only checks the entities.
  The only parts of a module others may use are its `events` and `queries` packages, each exposed as a named interface
  (`@NamedInterface("events")` or `@NamedInterface("queries")` in its `package-info.java`). Add `queries` only when another module needs it.
- **No bidirectional flows.** Dependencies between modules point one way, and both events and queries count: when `orders` calls the queries of `catalog`,
  `catalog` cannot listen to the events of `orders`. When two modules would need each other, split the responsibilities.
  One way is to split write from read: the modules that own the data handle the commands, and a separate read module (such as `storefront`) combines their events into read models for the queries.
- **No shared kernels.** Shared kernels (a common module with everybody's events) are not used: an event belongs to the module that publishes it.

### CQRS and domain events

- **Commands and queries are separate.**
  - **Commands** change state and return at most a public id or a result value. They are handled by a `@Transactional` command handler or service method
    in the module that owns the data (`catalog`: CreateProduct; `orders`: PlaceOrder).
  - **Queries** never change state. They read from the module's own tables or read model, or call the `queries` of another module, and return records/DTOs.
  - Every endpoint maps to exactly one command or one query.
  - Reads from a copy fed by events are eventually consistent with the writes: right after a command the read side may not show its effect yet (for example a 404 on GetProduct right after CreateProduct).
    Tests wait for it with Awaitility; the frontend retries briefly where the user would otherwise see it.
- **Between modules: events for changes, direct calls for reads.** A module never changes another module's state through a direct call;
  it publishes an event, and the other module changes its own state.
- **Domain events.**
  - An event describes something that happened, in the past tense (`ProductCreated`, `OrderPlaced`, `StockChanged`). It carries only ids and values, no entities.
  - Events live in the module that publishes them, in `<module>.events` (`catalog.events`, `orders.events`), exposed as `@NamedInterface("events")`.
  - An event carries everything its consumers need (for example `OrderPlaced` includes the product name and the total), so consumers never have to ask the publisher.
- **Data from another module.** Call the other module's `queries` by default. For example:

  ```java
  // catalog.queries: the interface and its result; catalog.internal implements it
  public interface ProductLookup {
      Optional<ProductSummary> findProduct(UUID id);
  }

  public record ProductSummary(UUID id, String name) {}
  ```

  In an `@ApplicationModuleTest` of the calling module, replace the interface with a `@MockitoBean`.
- **A copy of another module's data.** Keep one, in the module's own schema and updated from the other module's events, only when the module joins, filters or sorts on the data,
  enforces an invariant with it, or has to work independently of the other module. Accept that this copy is eventually consistent. For example:
  - `orders` takes a new product with its initial stock from `ProductCreated` into `orders.product_stock`, and owns the stock from then on.
  - `storefront` combines `ProductCreated`, `StockChanged` and `OrderPlaced` into its read models `storefront.product` and `storefront.purchase_order`.
- **Invariants stay within one transaction of the owning module.** A rule like "never sell more than is in stock" is checked and enforced in the command that changes the data,
  not across modules: PlaceOrder locks the `orders.product_stock` row, checks and lowers the stock, and stores the order in one transaction.
- **Outbox pattern (Spring Modulith event publication registry).**
  - Publish with `ApplicationEventPublisher` inside the command's transaction. The registry (`public.event_publication`) stores the event in the same transaction, which makes it the transactional outbox. An event is never lost and never published for a rolled-back change.
  - Listeners must be idempotent, because an event can be delivered more than once (for example on resubmission after a failure). Events can also arrive out of order. Use one of two techniques, both as a single conditional SQL statement so that concurrent deliveries are safe as well:
    - insert keyed by the event's id and do nothing when it is already there (`INSERT ... ON CONFLICT (public_id) DO NOTHING`): `ProductCreated` into `orders.product_stock` and `storefront.product`, `OrderPlaced` into `storefront.purchase_order`;
    - send the aggregate's version along and only apply a higher one (`UPDATE ... WHERE version < :version`): `StockChanged` into `storefront.product`.
      An event that overtook the one creating the row (a `StockChanged` before its `ProductCreated`) fails, so its publication stays incomplete and can be resubmitted.
  - Completed publications are deleted (`completion-mode: delete`). Incomplete ones stay in the registry and can be resubmitted.
  - If an event has to leave the application (Kafka, AMQP, ...), use Spring Modulith event externalization (`@Externalized`) on top of the same registry. Never send to a broker directly from a transaction.

### Persistence

- **OSIV is off** (`spring.jpa.open-in-view=false`).
- **Schema changes go through Flyway.** Hibernate only validates (`ddl-auto: validate`).
- **Two ids.** An entity has a primary key for the database, and a public id for everyone else:

  | | Primary key | Public id |
  |---|---|---|
  | Entity | `Long id`, from a sequence | `UUID publicId`, set in Java |
  | Table | `id BIGINT` | `public_id UUID` |
  | Used in | foreign keys and joins inside the module | the contract, events, queries, and results of commands |

  ```java
  @Id
  @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "product_seq")
  @SequenceGenerator(name = "product_seq", schema = "catalog", sequenceName = "product_seq", allocationSize = 50)
  private Long id;

  @Column(nullable = false, updatable = false)
  private UUID publicId = UUID.randomUUID();
  ```

  ```sql
  CREATE SEQUENCE catalog.product_seq INCREMENT BY 50;
  CREATE TABLE catalog.product
  (
      id        BIGINT NOT NULL,
      public_id UUID   NOT NULL,
      CONSTRAINT pk_product PRIMARY KEY (id),
      CONSTRAINT uq_product_public_id UNIQUE (public_id)
  );
  ```

  - Outside the module the public id is simply called `id` or `productId`. Endpoints and listeners look an entity up with `findByPublicId`.
  - A copy of another module's data has its own primary key, and takes the `public_id` of the original.
    A column that refers to another module's data without a copy is called `<name>_public_id`.
  - An entity that nobody outside the module refers to, such as an order line, needs no public id.
  - Native SQL that inserts a row takes the id from `nextval('catalog.product_seq')`.
  - Never sort on a primary key or give it a meaning: it has gaps, and is not in order of creation.

### Errors

Errors are RFC 9457 `ProblemDetail`. Map domain exceptions to 400/404/409, not 500.

### Tests

- **Libraries:** `MockMvcTester` for endpoints, Awaitility for waiting.
- **Names:** `XxxTest` is a plain JUnit test without Spring or Docker, and also runs in `scripts/check-java.sh`. `XxxTests` starts Spring.
  Test pure logic with an `XxxTest`.
- **Spring tests** use `@Import(TestcontainersConfiguration.class)`, which provides one shared Postgres container.
- **Event flows** are tested per module with `@ApplicationModuleTest` + `Scenario`: publish or trigger the event, then assert the effect.
- **Data:** tests create their own data and never depend on demo data.

### Dependencies

Versions come from the Spring Boot and Spring Modulith BOMs. Don't change versions, the parent or the BOMs as a side effect.

## Database

- **Schemas.** `public` only holds infrastructure: `flyway_schema_history` and Spring Modulith's `event_publication(_archive)`.
  When you add a module, add its schema to `CHECKED_SCHEMAS` in `DatabaseSchemaTests`; otherwise its names are not checked.
- **Constraints and indexes.** After the prefix and table name, `uq_` and `ix_` names list the columns (`uq_product_name`), and `ck_` names state
  the rule (`ck_product_stock_stock_not_negative`).
  - Declare keys as table constraints (`CONSTRAINT pk_product PRIMARY KEY (id)`), not inline (`id BIGINT PRIMARY KEY`).
- **Migrations.** They live flat in `backend/src/main/resources/db/migration/` with the next free zero-padded version and a double underscore, for example `V004__add_order_status.sql`.
  - A new module's first migration creates its schema (`CREATE SCHEMA IF NOT EXISTS ...`).
  - Never edit a migration that has already been released; add a new one.
- **Demo data.** It lives in `db/demo-data/R__demo_data.sql` (repeatable, idempotent).
  - The `local` profile is active for `spring-boot:run`, `TestTechStackApplication` and the compose `app` service.
- **Dev config.**
  - `spring-boot-docker-compose` is an optional, dev-only dependency and is not packaged in the jar.
  - The compose file path in `application-local.yml` is Maven-filtered (`@project.basedir@`), so don't replace it with a relative path.

## Frontend

- **API calls:** `client.ts` looks up `globalThis.fetch` on every call, so that tests can stub it. Errors surface as `ApiError` carrying the `Problem`; show its `detail` to the user.
- **Same-origin requests** (`baseUrl: ''`): in production Spring Boot serves the build from `classpath:/static`, with an SPA fallback to `index.html`.
- **Reads:** load data with `useAsync(load)`. `load` must be stable (an endpoint function or a `useCallback`), because a new function starts a new load.
  While `reload` runs, the previous data stays visible.
- **Eventual consistency:** only wait where the user just changed something.
  - After CreateProduct, the form passes `justCreated` in the navigation state, and the detail page retries a 404 for a few seconds.
    A deep link or an unknown id shows its 404 at once.
  - After PlaceOrder, the detail page loads the product again after a short delay, because the stock arrives through an event.
- **Layout:** pages in `src/pages`, reusable parts in `src/components`.
  `App` holds only the routes; `main.tsx` and the tests each provide their own router.
- **Styling:** plain CSS in `src/index.css`.
- **Tests** describe what the user sees. Page tests start the whole app with `renderAt(path)` from `src/test/renderAt.tsx`.
  - `mockFetch(on('GET /api/app-info', { status: 200, body: { name: 'my-app' } }))` from `src/test/mockFetch.ts` stubs the backend. The route, status and body
    are typed from the contract. Pass a function for a reply that changes, waits or throws (a network error). `client.ts` exports the contract's types as `ApiPaths` for it.
    TypeScript does not report an extra field in the body that a function returns; everything else it does.
    A route without a stub answers 500, so that a missing stub fails.
  - `src/test/setup.ts` makes `Request` accept relative URLs, as browsers do and Node.js does not, so that production code can keep `baseUrl: ''`.
  - Tests run in the time zone Europe/Brussels (`vite.config.ts`), on every machine. It differs from UTC, so that a missing conversion to local time shows.
  - Raise coverage with a test of behaviour, not by lowering a threshold.
- **Tool versions:** oxfmt is still 0.x, so its version is pinned exactly. oxlint checks types with TypeScript 7, `npm run build` with 5.9.
  When they disagree, the build decides.

### npm packages

`.npmrc` in `frontend/` and `e2e/` sets the rules; keep the two files the same.

- **Versions younger than 7 days.** Don't ask for one explicitly (`npm install x@1.2.3`):
  npm can then hang for minutes instead of failing. Leave the version out, or wait.
  Only for an urgent security fix: add the package to `min-release-age-exclude` in `.npmrc`, and remove it a week later.
- **Install scripts.** In `allowScripts` in `package.json`, choose `false` when the package works without it, as for `fsevents`, which ships its binary.
- **Dependabot** (`.github/dependabot.yml`) proposes updates weekly. TypeScript stays on 5.9.
  It never proposes a new major Node, Java or PostgreSQL, and skips the `maven` image, because its tag hides the Java version. Do those by hand.

## End-to-end tests

- **Scope.** `e2e/tests/*.spec.ts` covers only the main user flows across the whole stack. Details and edge cases belong in the backend and component tests.
- **Data:** tests create their own data with unique names and never depend on demo data or an empty database.
- **Accessibility:** `accessibility.spec.ts` scans every page with axe. Add a new page or state to it; fix a violation instead of disabling the rule.
- **Eventual consistency:** wait with retrying assertions (`expect(...).toPass()`).
  This also applies to commands on data from another module: PlaceOrder answers 404 until `orders` has processed `ProductCreated`.
