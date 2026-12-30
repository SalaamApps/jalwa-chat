import { expect, test } from './test.ts'
import { signUpWithWorkspace } from './signUp.ts'

test.describe('workspace settings', () => {
  test('should rename the workspace, change its time zone, and start with quiet hours at night', async ({ page }) => {
    const { email } = await signUpWithWorkspace(page, 'settings')
    await expect(page.getByRole('button', { name: 'Message the admins' })).toBeVisible()
    await page.getByRole('link', { name: 'Manage' }).click()
    await page.getByRole('link', { name: 'Workspace settings', exact: true }).click()

    await page.getByLabel('Workspace name').fill('North site')
    await page.getByLabel('Time zone').click()
    await page.getByRole('option', { name: 'Asia/Karachi' }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Saved.')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Manage' })).toContainText('North site')

    // A new workspace is quiet at night
    await expect(page.getByLabel('From')).toHaveValue('22:00')
    await page.getByLabel('From').fill('21:00')
    await page.getByLabel('Until').fill('07:00')
    await page.getByRole('button', { name: 'Save quiet hours' }).click()
    await expect(page.getByText('No pushes from 21:00 until 07:00, Asia/Karachi time')).toBeVisible()

    await page.reload()
    await expect(page.getByLabel('From')).toHaveValue('21:00')
    await page.getByRole('button', { name: 'Turn off' }).click()
    await expect(page.getByText(/^Off\. Set them/)).toBeVisible()

    // Turned off, nobody can start a conversation with the admins, the admins included
    const messageAdmins = page.getByLabel('People can message the admins')
    await expect(messageAdmins).toBeChecked()
    await messageAdmins.click()
    await expect(messageAdmins).not.toBeChecked()
    await page.getByRole('link', { name: 'Chat', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Message the admins' })).toHaveCount(0)
    await page.getByRole('link', { name: 'Manage' }).click()
    await page.getByRole('link', { name: 'Workspace settings', exact: true }).click()

    // The only admin gets support notifications, and can't turn them off with nobody else to get them
    const supportPushes = page.getByRole('switch', { name: email })
    await expect(supportPushes).toBeChecked()
    await expect(supportPushes).toBeDisabled()

    await expect(page.getByLabel('Admins’ devices hold every room')).toBeChecked()
    await expect(page.getByRole('heading', { name: 'Delete the workspace' })).toBeVisible()
  })
})
