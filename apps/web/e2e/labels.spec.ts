import { expect, test } from '@playwright/test'

import { signUpWithWorkspace } from './signUp.ts'

test.describe('labels', () => {
  test('should make a group and a label in it, change the label, then archive it', async ({ page }) => {
    await signUpWithWorkspace(page, 'labels')
    const dialog = page.getByRole('dialog')
    await page.getByRole('link', { name: 'Manage' }).click()
    await page.getByRole('link', { name: 'Labels', exact: true }).click()

    await page.getByRole('button', { name: 'New group' }).click()
    await dialog.getByLabel('Name', { exact: true }).fill('Year group')
    await dialog.getByLabel('For').click()
    await page.getByRole('option', { name: 'People' }).click()
    await dialog.getByLabel('Each one has').click()
    await page.getByRole('option', { name: 'One at most' }).click()
    await dialog.getByRole('button', { name: 'Make group' }).click()
    await expect(page.getByRole('heading', { name: 'Year group' })).toBeVisible()
    await expect(page.getByText('For people, who have one at most.')).toBeVisible()

    await page.getByRole('button', { name: 'New label' }).click()
    await dialog.getByLabel('Name', { exact: true }).fill('Year 7')
    await dialog.getByLabel('Group').click()
    await page.getByRole('option', { name: 'Year group' }).click()
    await dialog.getByRole('radio', { name: 'Green' }).click()
    await dialog.getByRole('button', { name: 'Make label' }).click()
    await expect(page.getByRole('button', { name: /Year 7/ })).toBeVisible()

    await page.getByRole('button', { name: /Year 7/ }).click()
    await dialog.getByLabel('Name', { exact: true }).fill('Year Seven')
    await dialog.getByLabel('Who sees it').click()
    await page.getByRole('option', { name: 'Admins only' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('button', { name: /Year Seven\s*Admins only/ })).toBeVisible()

    await page.getByRole('button', { name: /Year Seven/ }).click()
    await dialog.getByRole('button', { name: 'Archive' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Archive label' }).click()
    await expect(page.getByRole('heading', { name: 'Archived labels' })).toBeVisible()
    await expect(page.getByText('No labels in this group yet.')).toBeVisible()
  })
})
