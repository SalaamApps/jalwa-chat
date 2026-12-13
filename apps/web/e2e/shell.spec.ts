import { expect, type Page, test } from '@playwright/test'

import { newEmail, signInWithCode, signUpWithWorkspace } from './signUp.ts'

// The accounts' databases in the browser's private file system
const databaseFilesOf = (page: Page) =>
  page.evaluate(async () => {
    const names = []
    for await (const name of (await navigator.storage.getDirectory()).keys()) {
      if (/^jalwa-.+\.sqlite$/.test(name)) names.push(name)
    }
    return names
  })

// The start of a database file, which a plain SQLite file begins with "SQLite format 3"
const databaseHeaderOf = (page: Page, name: string) =>
  page.evaluate(async (fileName) => {
    const file = await (await (await navigator.storage.getDirectory()).getFileHandle(fileName)).getFile()
    return { size: file.size, header: new TextDecoder().decode(await file.slice(0, 15).arrayBuffer()) }
  }, name)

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

  test('should sign out every tab', async ({ page, context }) => {
    await signUpWithWorkspace(page, 'signout')
    const other = await context.newPage()
    await other.goto(page.url())
    await expect(other.getByRole('navigation', { name: 'Rooms' })).toBeVisible()

    await page.getByRole('button', { name: /Staff/ }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()

    await expect(page).toHaveURL('/sign-in')
    await expect(other).toHaveURL('/sign-in')
    expect(await page.evaluate(() => localStorage.getItem('jalwa.accounts'))).toBe(
      '{"accounts":[],"activeUserId":null}',
    )
  })

  test('should encrypt the database the browser keeps, and delete it on signing out', async ({ page }) => {
    await signUpWithWorkspace(page, 'cleared')
    await page.getByRole('button', { name: 'New room' }).click()
    await page.getByLabel('Room name').fill('Kept room')
    await page.getByRole('button', { name: 'Create room' }).click()
    await expect(page.getByRole('navigation', { name: 'Rooms' }).getByRole('link', { name: /Kept room/ })).toBeVisible()
    const files = await databaseFilesOf(page)
    expect(files).toHaveLength(1)
    const { size, header } = await databaseHeaderOf(page, files[0] ?? '')
    expect(size).toBeGreaterThan(0)
    expect(header).not.toBe('SQLite format 3')

    await page.goto(page.url().replace(/\/rooms\/.*$/, '/settings'))
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(page).toHaveURL('/sign-in')

    await expect.poll(() => databaseFilesOf(page)).toEqual([])
  })
})
