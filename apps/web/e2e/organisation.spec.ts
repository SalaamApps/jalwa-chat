import { expect, test } from '@playwright/test'

import { signUpWithWorkspace } from './signUp.ts'

test.describe('organisation', () => {
  test('should make a workspace, block words, shorten the archive and warn before a new handle', async ({ page }) => {
    await signUpWithWorkspace(page, 'organisation')
    await page.getByRole('link', { name: 'Manage' }).click()
    await page.getByRole('link', { name: 'Organisation', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Owners' })).toBeVisible()

    await page.getByRole('button', { name: 'New workspace' }).click()
    await page.getByRole('dialog').getByLabel('Name').fill('Juniors')
    await page.getByRole('button', { name: 'Make workspace' }).click()
    await expect(page.getByRole('link', { name: 'Juniors' })).toBeVisible()

    await page.getByLabel('Words to block').fill('rude, silly')
    await page.getByRole('button', { name: 'Block' }).click()
    await expect(page.getByRole('button', { name: 'Stop blocking rude' })).toBeVisible()
    await page.getByRole('button', { name: 'Stop blocking rude' }).click()
    await expect(page.getByRole('button', { name: 'Stop blocking rude' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Stop blocking silly' })).toBeVisible()

    await page.getByLabel('Keep for').click()
    await page.getByRole('option', { name: '90 days' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('removed within the hour')
    await page.getByRole('button', { name: 'Keep for less' }).click()
    await expect(page.getByLabel('Keep for')).toHaveText('90 days')

    await page.getByLabel('Handle').fill('renamed-school')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('alertdialog')).toContainText('stops working')
    await page.getByRole('button', { name: 'Cancel' }).click()

    await page.getByRole('link', { name: 'Reported messages', exact: true }).click()
    await expect(page.getByText('Nothing reported.')).toBeVisible()
  })
})
