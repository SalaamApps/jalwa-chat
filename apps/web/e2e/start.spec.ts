import { expect, test } from '@playwright/test'

import { newEmail, signInWithCode } from './signUp.ts'

test.describe('start', () => {
  test('should ask a new person their name, and suggest a handle from the organisation’s name', async ({ page }) => {
    await page.goto('/sign-in')
    await signInWithCode(page, newEmail('start'))
    await expect(page).toHaveURL(/\/start$/)
    await expect(page.getByText('No invites waiting.', { exact: false })).toBeVisible()

    await page.getByLabel('Your name').fill('Amina Rahman')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome, Amina Rahman' })).toBeVisible()
    await expect(page.getByLabel('Your name')).toHaveCount(0)

    await page.getByLabel('Organisation name').fill('St Mary’s School')
    await expect(page.getByLabel('Handle')).toHaveValue('st-marys-school')
    await page.getByLabel('Handle').fill('st-marys')
    await page.getByLabel('Organisation name').fill('St Mary’s Primary')
    await expect(page.getByLabel('Handle')).toHaveValue('st-marys')
  })
})
