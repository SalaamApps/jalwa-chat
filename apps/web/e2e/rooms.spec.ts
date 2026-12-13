import { expect, test } from '@playwright/test'

import { signUpWithWorkspace } from './signUp.ts'

test.describe('rooms and activity', () => {
  test('should make a room from the rooms table, then show it there and in the activity log', async ({ page }) => {
    await signUpWithWorkspace(page, 'rooms')
    await page.getByRole('link', { name: 'Manage' }).click()
    await page.getByRole('link', { name: 'Rooms' }).click()
    await expect(page.getByRole('heading', { name: 'Rooms' })).toBeVisible()

    await page.getByRole('button', { name: 'New room' }).click()
    await page.getByLabel('Room name').fill('Year 7 notices')
    await page.getByLabel('Who can post').selectOption({ label: 'Room admins only' })
    await page.getByRole('button', { name: 'Create room' }).click()
    await expect(page).toHaveURL(/\/rooms\/[^/]+$/)

    await page.goBack()
    const row = page.getByRole('row', { name: /Year 7 notices/ })
    await expect(row).toContainText('Admins')
    await expect(row).toContainText('None yet')
    await page.getByLabel('Search rooms').fill('nothing like it')
    await expect(page.getByText('No room has that name.')).toBeVisible()

    await page.getByRole('link', { name: 'Activity' }).click()
    await expect(page.getByText(/made the room Year 7 notices/)).toBeVisible()
  })
})
