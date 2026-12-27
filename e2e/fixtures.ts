import { AxeBuilder } from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

const expectedClientError = /^Failed to load resource: the server responded with a status of 4\d\d/

export const test = base.extend<{ pageGuard: undefined }>({
  pageGuard: [
    async ({ context }, use) => {
      const problems: string[] = []
      context.on('weberror', (webError) => {
        problems.push(`uncaught error: ${webError.error().message}`)
      })
      context.on('console', (message) => {
        if (message.type() === 'error' && !expectedClientError.test(message.text())) {
          problems.push(`console.error: ${message.text()}`)
        }
      })
      context.on('response', (response) => {
        if (response.status() >= 500) {
          problems.push(`${response.status()}: ${response.request().method()} ${response.url()}`)
        }
      })

      await use(undefined)

      expect(problems, 'the browser reported errors during the test').toEqual([])
    },
    { auto: true },
  ],
})

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(
    violations.map(
      ({ id, help, nodes }) => `${id}: ${help} (${nodes.map(({ target }) => target.join(' ')).join(', ')})`,
    ),
    `accessibility violations on ${page.url()}`,
  ).toEqual([])
}

export { expect } from '@playwright/test'
