import { expect, test } from '@playwright/test'

// Playwright's own WebKit profile, which keeps no files, as Safari's private windows don't
test.describe('a private window', () => {
  test('should ask for a normal window before signing in', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'Only WebKit keeps no files in a throwaway profile')
    await page.goto('/sign-in')
    await expect(page.getByRole('heading', { name: 'Open Jalwa in a normal window' })).toBeVisible()
    await expect(page.getByLabel('Email')).toHaveCount(0)
  })
})
