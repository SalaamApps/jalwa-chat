import { expect, test } from '@playwright/test'

import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

test.describe('a phone-sized screen', () => {
  test('should stack the room list and a room, and open the sidebar from a menu elsewhere', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'phone')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    await api('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Year 4 maths' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/w/${workspaceId}`)

    // The rooms are the workspace's first page, with nothing beside them
    const rooms = page.getByRole('navigation', { name: 'Rooms' })
    await rooms.getByRole('link', { name: /Year 4 maths/ }).click()
    await expect(page.getByRole('heading', { name: 'Year 4 maths' })).toBeVisible()
    await expect(rooms).toBeHidden()

    // The details cover the room, and close back to it
    await page.getByRole('button', { name: 'Room details' }).click()
    await expect(page.getByRole('complementary', { name: 'Room details' })).toBeVisible()
    await page.getByRole('button', { name: 'Close the room details' }).click()
    await page.getByRole('link', { name: 'All rooms' }).click()
    await expect(rooms).toBeVisible()

    await page.goto(`/w/${workspaceId}/saved`)
    await expect(rooms).toBeHidden()
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Tasks' }).click()
    await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Menu' })).toBeHidden()

    await page.goto(`/w/${workspaceId}/manage/people`)
    const row = page.getByRole('row', { name: /web-phone/ })
    await expect(row).toContainText('Owner')
    await expect(page.getByRole('columnheader', { name: 'Role' })).toBeHidden()
  })
})
