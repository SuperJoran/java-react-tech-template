import { randomUUID } from 'node:crypto'
import { expect, expectAccessible, test } from '../fixtures'

test('the pages without data are accessible', async ({ page }) => {
  await page.goto('/products/new')
  await expect(page.getByRole('heading', { name: 'New product' })).toBeVisible()
  await expectAccessible(page)

  await page.goto('/no-such-page')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await expectAccessible(page)

  await page.goto(`/products/${randomUUID()}`)
  await expect(page.getByRole('alert')).toBeVisible()
  await expectAccessible(page)
})

test('the pages with a product and an order are accessible', async ({ page, request }) => {
  const productName = `E2E accessible ${randomUUID()}`
  const created = await request.post('/api/products', { data: { name: productName, price: 12.5, stock: 1 } })
  expect(created.status()).toBe(201)

  await page.goto('/products')
  const productLink = page.getByRole('link', { name: productName })
  await expect(async () => {
    await page.getByRole('button', { name: 'Refresh' }).click()
    await expect(productLink).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 10_000 })
  await expectAccessible(page)

  await productLink.click()
  await expect(page.getByRole('heading', { name: productName })).toBeVisible()
  await expectAccessible(page)

  await page.getByLabel('Quantity').fill('2')
  await page.getByRole('button', { name: 'Place order' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expectAccessible(page)

  await page.getByLabel('Quantity').fill('1')
  const orderPlaced = page.getByRole('status')
  await expect(async () => {
    await page.getByRole('button', { name: 'Place order' }).click()
    await expect(orderPlaced.or(page.getByRole('alert'))).toBeVisible()
    expect(await orderPlaced.isVisible()).toBe(true)
  }).toPass({ timeout: 10_000 })
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Orders' }).click()
  await expect(async () => {
    await page.getByRole('button', { name: 'Refresh' }).click()
    await expect(page.getByRole('link', { name: productName })).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 10_000 })
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Products' }).click()
  await expect(page.getByRole('row', { name: productName }).getByRole('cell').nth(2)).toHaveText('0')
  await expectAccessible(page)
})
