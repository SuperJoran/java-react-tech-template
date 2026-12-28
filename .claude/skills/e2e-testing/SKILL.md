---
name: e2e-testing
description: How to write and debug the Playwright tests in e2e/. Use when adding or changing an e2e test, when a new page or user flow may need one, or when an e2e test fails or is flaky.
---

# End-to-end tests

Scope, data, accessibility and eventual consistency rules are in the End-to-end tests section of
[`CODING_STANDARDS.md`](../../../CODING_STANDARDS.md). This skill covers how to apply them.

## Steps

1. **Choose the place.**

   | Change | Test |
   |---|---|
   | A new main user flow, or a new step in one | A spec per flow, or extend the spec of that flow |
   | A new page, or a new state of a page (error, empty, success) | A scan in `accessibility.spec.ts` |
   | Validation, an error message, formatting, an edge case | A component or backend test, not `e2e/` |

2. **Write the test.** The flow under test goes through the UI. Data that the flow only needs may be created with `request.post`, with an
   assertion on the status. Give every record a `randomUUID()` in its name and find rows by that name, never by position or count.
3. **Wait for every effect that crosses a module**, see below. Done when each assertion after a command is either on the
   response of that command or inside a retry.
4. **Rebuild the stack, then run.** The tests run against the built image, so without a rebuild they test the old code.
   The commands are in the README. For a quick loop on frontend code, run them against the dev server with `E2E_BASE_URL=http://localhost:5173`;
   finish with a run against the image.
5. **Prove that it is stable:** `npx playwright test <file> --repeat-each=10`. Every run has to pass.

## Waiting

`expect(locator)` retries on the page as it is. That is enough when the page updates itself. When the page has to fetch again,
put the action that fetches in the retry too, with a short timeout inside, so that one attempt does not use up all the time:

```ts
await expect(async () => {
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(row).toBeVisible({ timeout: 1_000 })
}).toPass({ timeout: 10_000 })
```

Always give `toPass` a timeout: by default it retries until the whole test times out, and the error then says less.

**A command in a retry can run twice.** Placing an order again after a slow success creates a second order. Wait for either
outcome first, and only repeat after a failure:

```ts
await expect(async () => {
  await page.getByRole('button', { name: 'Place order' }).click()
  await expect(orderPlaced.or(page.getByRole('alert'))).toBeVisible()
  expect(await orderPlaced.isVisible()).toBe(true)
}).toPass({ timeout: 10_000 })
```

This works only if the page clears the previous message when the user submits; otherwise the check sees the old one.

## When a test fails

| Symptom | Look at |
|---|---|
| `the browser reported errors during the test` | `pageGuard` in `fixtures.ts` saw an uncaught error, a `console.error` or a 5xx, even though the steps passed. It is a bug in the application: fix it there |
| An element is not found | The trace: `npx playwright show-trace <path in the output>`. An element without a role or label is often an accessibility problem in the page; use `getByTestId` only for a value without a role, like the stock |
| A timeout inside `toPass` | `docker compose --profile app logs app`: a failing event listener never makes the read model catch up, and a longer timeout only hides it |
| It fails only sometimes | Reproduce with `--repeat-each=20`. Usual causes: an effect that is not retried, a command that ran twice, or a row that is not unique |
| It fails only in CI | The `playwright-report` artifact and the compose logs of the `docker` job. CI retries once, so a test reported as flaky there is a failure to fix |

`fixtures.ts` and `playwright.config.ts` are guardrails: raising a timeout, adding retries or widening `expectedClientError` needs the
user's approval.
