import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { codeSentTo, newEmail, signInWithCode, signUpWithWorkspace } from './signUp.ts'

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

  test('should sort the room list by name, kept after a reload', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'sorting')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    // Art has the older message, so by recent activity Zoo trip comes first
    for (const name of ['Art', 'Zoo trip']) {
      const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name })
      await api('POST', `/rooms/${room.id}/messages`, { content: `Hello from ${name}` })
    }
    const nav = page.getByRole('navigation', { name: 'Rooms' })
    const positionOf = async (name: string) =>
      (await nav.locator('a[href*="/rooms/"] .truncate.text-sm').allInnerTexts()).indexOf(name)
    await page.goto(`/w/${workspaceId}/settings`)
    await expect(nav.getByText('Zoo trip', { exact: true })).toBeVisible()
    await expect.poll(async () => (await positionOf('Zoo trip')) < (await positionOf('Art'))).toBe(true)

    await page.getByRole('combobox', { name: 'Sort rooms' }).click()
    await page.getByRole('option', { name: 'Name, A to Z' }).click()
    await expect.poll(async () => (await positionOf('Art')) < (await positionOf('Zoo trip'))).toBe(true)

    await page.reload()
    await expect(page.getByRole('combobox', { name: 'Sort rooms' })).toContainText('Name, A to Z')
    await expect.poll(async () => (await positionOf('Art')) < (await positionOf('Zoo trip'))).toBe(true)
  })

  test('should delete an account only with a code from its email, and keep it when they sign in again', async ({
    page,
    openOtherPerson,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'deleting-owner')
    const api = await apiOf(page, apiUrl)
    const email = newEmail('deleting')
    await api('POST', `/workspaces/${workspaceIdOf(page)}/invites`, { email })
    const leaver = await openOtherPerson()
    await leaver.goto('/sign-in')
    await signInWithCode(leaver, email)
    await leaver.getByRole('button', { name: 'Join workspace' }).click()
    await expect(leaver).toHaveURL(/\/w\/[^/]+/)
    await leaver.goto(`/w/${workspaceIdOf(leaver)}/settings`)

    await leaver.getByRole('button', { name: 'Delete your account' }).click()
    const dialog = leaver.getByRole('dialog', { name: 'Delete your account?' })
    await expect(dialog).toContainText('in 30 days')
    await dialog.getByRole('button', { name: 'Email me a code' }).click()
    await dialog.getByLabel('Code').fill(await codeSentTo(email, 'Confirm deleting'))
    await dialog.getByRole('button', { name: 'Delete my account' }).click()
    await expect(leaver).toHaveURL(/\/sign-in/)

    await signInWithCode(leaver, email)
    await expect(leaver.getByRole('heading', { name: 'Your account will be deleted' })).toBeVisible()
    await leaver.getByRole('button', { name: 'Keep my account' }).click()
    await expect(leaver).toHaveURL(/\/w\/[^/]+/)
  })
})
