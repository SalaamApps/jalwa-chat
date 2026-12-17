import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

test.describe('rooms, activity and the archive', () => {
  test('should make a room from the rooms table, then show it there and in the activity log', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'rooms')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { workspaces } = await api<{ workspaces: { id: string; organisation_id: string }[] }>('GET', '/me')
    const organisationId = workspaces.find((workspace) => workspace.id === workspaceId)?.organisation_id
    await api('POST', '/labels', { organisationId, workspaceId, appliesTo: 'rooms', name: 'Notices' })
    await api('POST', `/workspaces/${workspaceId}/managed-accounts`, {
      name: 'Ben Bright',
      username: `u${Date.now().toString(36)}`,
    })
    await page.getByRole('link', { name: 'Manage' }).click()
    await page.getByRole('link', { name: 'Rooms', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Rooms' })).toBeVisible()

    await page.getByRole('button', { name: 'New room' }).click()
    await page.getByLabel('Room name').fill('Year 7 notices')
    await page.getByRole('radio', { name: 'Room admins only' }).check()
    await page.getByLabel('Add people').fill('ben')
    await page.getByRole('button', { name: 'Add Ben Bright' }).click()
    await expect(page.getByRole('list', { name: 'People added' })).toContainText('Ben Bright')
    await page.getByRole('checkbox', { name: 'Notices' }).check()
    await page.getByRole('button', { name: 'Create room' }).click()
    await expect(page).toHaveURL(/\/rooms\/[^/]+$/)

    await page.goBack()
    const row = page.getByRole('row', { name: /Year 7 notices/ })
    await expect(row).toContainText('Admins')
    await expect(row).toContainText('Notices')
    await expect(row.getByRole('cell').nth(1)).toHaveText('2')
    await expect(row).toContainText('None yet')
    await page.getByLabel('Search rooms').fill('nothing like it')
    await expect(page.getByText('No room has that name.')).toBeVisible()

    await page.getByRole('link', { name: 'Activity', exact: true }).click()
    await expect(page.getByText(/made the room Year 7 notices/)).toBeVisible()
  })
  test('should show what a deleted message said in the archive, filtered by its room', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'archive')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const roomIdOf = async (name: string) => {
      const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name })
      return room.id
    }
    const notices = await roomIdOf('Notices')
    const trips = await roomIdOf('Trips')
    for (const [roomId, content] of [
      [notices, 'Sports day moves to Friday'],
      [trips, 'Bring a packed lunch'],
    ]) {
      const { message } = await api<{ message: { id: string } }>('POST', `/rooms/${roomId}/messages`, { content })
      await api('DELETE', `/messages/${message.id}`)
    }

    await page.getByRole('link', { name: 'Manage' }).click()
    await page.getByRole('link', { name: 'Archive', exact: true }).click()
    await expect(page.getByText('Sports day moves to Friday')).toBeVisible()
    await expect(page.getByText('Bring a packed lunch')).toBeVisible()

    await page.getByLabel('Room').click()
    await page.getByRole('option', { name: 'Trips' }).click()
    await expect(page.getByText('Bring a packed lunch')).toBeVisible()
    await expect(page.getByText('Sports day moves to Friday')).toHaveCount(0)
  })
})
