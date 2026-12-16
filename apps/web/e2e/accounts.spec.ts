import type { Page } from '@playwright/test'

import { expect, test } from './test.ts'
import { createOrganisation, newEmail, signInWithCode, signUpWithWorkspace } from './signUp.ts'

const PASSCODE = '482913'

const fillPasscode = async (page: Page, passcode: string) => {
  await page.getByLabel('Passcode', { exact: true }).fill(passcode)
  await page.getByLabel('Passcode again').fill(passcode)
}

const openAccountMenu = async (page: Page, workspaceName: string) => {
  await page.getByRole('button', { name: new RegExp(workspaceName) }).click()
}

test.describe('accounts on a shared computer', () => {
  test('should lock the first account when a second is added, and open it again only with its passcode', async ({
    page,
    request,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'first', 'Maths')
    await openAccountMenu(page, 'Maths')
    await page.getByRole('menuitem', { name: 'Add an account' }).click()

    await expect(page.getByLabel(/Lock .* with a passcode/)).toBeChecked()
    await fillPasscode(page, PASSCODE)
    await page.getByRole('button', { name: 'Continue' }).click()

    const second = newEmail('second')
    await signInWithCode(page, second)
    await page.getByLabel(/Lock .* with a passcode/).uncheck()
    await page.getByRole('button', { name: 'Done' }).click()
    await createOrganisation(page, second, 'Science')

    // The first account's token alone, as anyone at the computer could read it, opens nothing
    const firstToken = await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('jalwa.accounts') ?? '{}') as { accounts: { token: string }[] }
      return list.accounts[0]?.token
    })
    expect((await request.get(`${apiUrl}/me`, { headers: { Authorization: `Bearer ${firstToken}` } })).status()).toBe(
      423,
    )

    await openAccountMenu(page, 'Science')
    await page.getByRole('menuitem', { name: /web-first/ }).click()
    await expect(page.getByRole('button', { name: 'Unlock' })).toBeVisible()
    await page.getByLabel('Passcode').fill('000000')
    await page.getByRole('button', { name: 'Unlock' }).click()
    await expect(page.getByRole('alert')).toHaveText('That passcode is wrong.')

    await page.getByLabel('Passcode').fill(PASSCODE)
    await page.getByRole('button', { name: 'Unlock' }).click()
    await expect(page.getByRole('button', { name: /Maths/ })).toBeVisible()
  })

  test('should share an unlock with a new tab, and lock every tab on Lock now', async ({ page, context }) => {
    await signUpWithWorkspace(page, 'tabs', 'Staff')
    await openAccountMenu(page, 'Staff')
    await page.getByRole('menuitem', { name: 'Lock with a passcode…' }).click()
    await fillPasscode(page, PASSCODE)
    await page.getByRole('button', { name: 'Save' }).click()

    const other = await context.newPage()
    await other.goto(page.url())
    await expect(other.getByRole('navigation', { name: 'Rooms' })).toBeVisible()

    await openAccountMenu(page, 'Staff')
    await page.getByRole('menuitem', { name: 'Lock now' }).click()
    await expect(page.getByRole('button', { name: 'Unlock' })).toBeVisible()
    await expect(other.getByRole('button', { name: 'Unlock' })).toBeVisible()

    // Unlocking in one tab opens the other too
    await other.getByLabel('Passcode').fill(PASSCODE)
    await other.getByRole('button', { name: 'Unlock' }).click()
    await expect(page.getByRole('navigation', { name: 'Rooms' })).toBeVisible()
  })

  test('should lock after 5 minutes without a key press or click', async ({ page }) => {
    await page.clock.install()
    await signUpWithWorkspace(page, 'idle', 'Staff')
    await openAccountMenu(page, 'Staff')
    await page.getByRole('menuitem', { name: 'Lock with a passcode…' }).click()
    await fillPasscode(page, PASSCODE)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('navigation', { name: 'Rooms' })).toBeVisible()

    await page.clock.fastForward('04:00')
    await expect(page.getByRole('navigation', { name: 'Rooms' })).toBeVisible()
    await page.clock.fastForward('02:00')
    await expect(page.getByRole('button', { name: 'Unlock' })).toBeVisible()
  })

  test('should sign out a locked account whose passcode is forgotten, opening the next', async ({ page }) => {
    await signUpWithWorkspace(page, 'forgot', 'Forgotten')
    await openAccountMenu(page, 'Forgotten')
    await page.getByRole('menuitem', { name: 'Add an account' }).click()
    await fillPasscode(page, PASSCODE)
    await page.getByRole('button', { name: 'Continue' }).click()
    const next = newEmail('next')
    await signInWithCode(page, next)
    await page.getByLabel(/Lock .* with a passcode/).uncheck()
    await page.getByRole('button', { name: 'Done' }).click()
    await createOrganisation(page, next, 'Next')

    await openAccountMenu(page, 'Next')
    await page.getByRole('menuitem', { name: /web-forgot/ }).click()
    await page.getByRole('button', { name: 'Sign out of this account' }).click()

    await expect(page.getByRole('button', { name: /Next/ })).toBeVisible()
    await openAccountMenu(page, 'Next')
    await expect(page.getByRole('menuitem', { name: /web-forgot/ })).toHaveCount(0)
  })
})
