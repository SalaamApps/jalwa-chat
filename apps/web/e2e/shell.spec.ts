import { expect, test } from '@playwright/test'

import { newEmail, signInWithCode, signUpWithWorkspace } from './signUp.ts'

test.describe('shell', () => {
  test('should send a signed-out link to sign-in, and on to it after', async ({ page }) => {
    await page.goto('/start?from=link')
    await expect(page).toHaveURL('/sign-in?redirect=%2Fstart%3Ffrom%3Dlink')

    await signInWithCode(page, newEmail('redirect'))
    await expect(page).toHaveURL('/start?from=link')
  })

  test('should open a new room at its own address, which survives a reload', async ({ page }) => {
    await signUpWithWorkspace(page, 'rooms')
    await expect(page.getByText('Pick a room on the left')).toBeVisible()

    await page.getByRole('button', { name: 'New room' }).click()
    await page.getByLabel('Room name').fill('Year 7 maths')
    await page.getByRole('button', { name: 'Create room' }).click()
    await expect(page).toHaveURL(/\/rooms\/[^/]+$/)
    const roomLink = page.getByRole('navigation', { name: 'Rooms' }).getByRole('link', { name: /Year 7 maths/ })
    await expect(roomLink).toHaveAttribute('data-status', 'active')

    await page.reload()
    await expect(roomLink).toHaveAttribute('data-status', 'active')
  })

  test('should show a page for an address that is nothing', async ({ page }) => {
    await page.goto('/nothing-here')
    await expect(page.getByText("There's nothing at this address")).toBeVisible()
  })

  test('should sign out every tab, and delete what the browser kept', async ({ page, context }) => {
    await signUpWithWorkspace(page, 'signout')
    const other = await context.newPage()
    await other.goto(page.url())
    await expect(other.getByRole('navigation', { name: 'Rooms' })).toBeVisible()

    await page.getByRole('button', { name: /Staff/ }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()

    await expect(page).toHaveURL(/\/sign-in/)
    await expect(other).toHaveURL(/\/sign-in/)
    expect(await page.evaluate(() => localStorage.getItem('jalwa.session'))).toBeNull()
  })
})
