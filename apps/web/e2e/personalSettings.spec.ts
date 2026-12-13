import { expect, test } from '@playwright/test'

import { workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

test.describe('personal settings', () => {
  test('should change the profile, notifications and quick reactions, and keep them after a reload', async ({
    page,
  }) => {
    await signUpWithWorkspace(page, 'personal')
    const workspaceId = workspaceIdOf(page)
    await page.getByRole('button', { name: /^Staff/ }).click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    await expect(page).toHaveURL(`/w/${workspaceId}/settings`)

    await page.getByRole('button', { name: /^Profile/ }).click()
    await page.getByRole('textbox', { name: 'Full name' }).fill('Amina Rahman')
    await page.getByRole('textbox', { name: 'Title' }).fill('Year 4 teacher')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('settings-name')).toHaveText('Amina Rahman')
    await expect(page.getByRole('button', { name: /^Profile/ })).toContainText('Amina Rahman · Year 4 teacher')

    await page.getByRole('combobox', { name: 'Notify me about' }).click()
    await page.getByRole('option', { name: 'Mentions only' }).click()
    await expect(page.getByRole('combobox', { name: 'Quiet until' })).toHaveCount(0)
    await page.getByRole('combobox', { name: 'Quiet from' }).click()
    await page.getByRole('option', { name: '22:00' }).click()
    await expect(page.getByRole('combobox', { name: 'Quiet until' })).toContainText('07:00')

    await page.getByRole('button', { name: /^Quick reactions/ }).click()
    await page.getByRole('textbox', { name: 'Add a reaction' }).fill('🙏 thanks')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('button', { name: 'Move 🙏 up' }).click()
    await page.getByRole('button', { name: 'Remove 👀' }).click()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('button', { name: /^Quick reactions/ })).toContainText('👍 ❤️ 😂 🎉 🙏')

    await page.reload()
    await expect(page.getByRole('combobox', { name: 'Notify me about' })).toContainText('Mentions only')
    await expect(page.getByRole('combobox', { name: 'Quiet from' })).toContainText('22:00')
    await expect(page.getByRole('button', { name: /^Quick reactions/ })).toContainText('👍 ❤️ 😂 🎉 🙏')

    await page.getByRole('button', { name: /^Hidden people/ }).click()
    await expect(page.getByText('You haven’t hidden anyone.', { exact: false })).toBeVisible()
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Sign out on other devices' }).click()
    await page.getByRole('button', { name: 'Sign out', exact: true }).last().click()
    await expect(page.getByText('Signed out everywhere else')).toBeVisible()
  })
})
