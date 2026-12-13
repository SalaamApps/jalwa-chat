import { expect, test } from '@playwright/test'

import { signUpWithWorkspace } from './signUp.ts'

const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`

const csvFile = (lines: string[]) => ({
  name: 'pupils.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from(lines.join('\n')),
})

test.describe('import', () => {
  test('should list the lines to fix first, then bring everyone in and hand over their slips once', async ({
    page,
  }) => {
    await signUpWithWorkspace(page, 'import')
    await page.goto(`${page.url()}/manage/import`)
    const first = `kid${unique()}`
    const second = `kid${unique()}`

    await page
      .locator('input[type=file]')
      .setInputFiles(csvFile(['name,username,labels', `Ali Khan,${first},`, `Bea Lowe,${second},No such label`]))
    await expect(page.getByText('1 line to fix')).toBeVisible()
    await expect(page.getByRole('row').nth(1)).toContainText('A label is not one for people here.')
    await expect(page.getByRole('button', { name: 'Bring in 2 people' })).toBeDisabled()

    await page
      .locator('input[type=file]')
      .setInputFiles(csvFile(['name,username', `Ali Khan,${first}`, `Bea Lowe,${second}`]))
    await expect(page.getByText('2 new accounts')).toBeVisible()
    await page.getByRole('button', { name: 'Bring in 2 people' }).click()

    await expect(page.getByRole('heading', { name: '2 sign-in slips' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('dialog')).toContainText(first)
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: 'Close', exact: true }).click()

    await expect(page.getByRole('status')).toHaveText('Done: 2 brought in.')
    await expect(page.getByRole('heading', { name: 'Past imports' })).toBeVisible()
    await expect(page.getByRole('row', { name: /2 brought in/ })).toBeVisible()
  })
})
