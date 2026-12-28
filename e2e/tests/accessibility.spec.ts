import { expect, expectAccessible, test } from '../fixtures'

test('the pages are accessible', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Connected to java-tech-stack.')).toBeVisible()
  await expectAccessible(page)

  await page.goto('/no-such-page')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await expectAccessible(page)
})
