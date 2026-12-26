import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test('a new product can be ordered and shows up in the orders', async ({ page }) => {
  // Unique name: the test creates its own data, so it can run repeatedly against the same database.
  const productName = `E2E product ${randomUUID()}`

  await page.goto('/')
  await page.getByRole('link', { name: 'New product' }).click()
  await page.getByLabel('Name').fill(productName)
  await page.getByLabel('Price').fill('12.50')
  await page.getByLabel('Stock').fill('10')
  await page.getByRole('button', { name: 'Create product' }).click()

  await expect(page.getByRole('heading', { name: productName })).toBeVisible()
  await expect(page.getByTestId('stock')).toHaveText('10')

  // Reads and cross-module data are eventually consistent (see CODING_STANDARDS.md), so the steps below retry.
  // `orders` may process ProductCreated later than the storefront; until then placing an order answers 404.
  const orderPlaced = page.getByRole('status')
  await expect(async () => {
    await page.getByLabel('Quantity').fill('3')
    await page.getByRole('button', { name: 'Place order' }).click()
    await expect(orderPlaced.or(page.getByRole('alert'))).toBeVisible()
    expect(await orderPlaced.isVisible()).toBe(true)
  }).toPass({ timeout: 10_000 })
  await expect(orderPlaced).toHaveText('Order placed. Total: 37.50')

  await expect(async () => {
    await page.reload()
    await expect(page.getByTestId('stock')).toHaveText('7', { timeout: 1_000 })
  }).toPass({ timeout: 10_000 })

  await page.getByRole('link', { name: 'Orders' }).click()
  const orderRow = page.getByRole('row').filter({ hasText: productName })
  await expect(async () => {
    await page.getByRole('button', { name: 'Refresh' }).click()
    await expect(orderRow.getByRole('cell').nth(2)).toHaveText('3', { timeout: 1_000 })
  }).toPass({ timeout: 10_000 })
  await expect(orderRow.getByRole('cell').nth(3)).toHaveText('37.50')
})
