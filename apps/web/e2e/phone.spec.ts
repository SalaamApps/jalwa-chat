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
    const details = page.getByRole('complementary', { name: 'Room details' })
    await expect(details).toBeFocused()
    // The room behind can't be reached with the keyboard
    await expect(page.locator('[inert]')).toHaveCount(1)
    await page.getByRole('button', { name: 'Close the room details' }).click()
    await expect(page.locator('[inert]')).toHaveCount(0)
    await page.getByRole('link', { name: 'All rooms' }).click()
    await expect(rooms).toBeVisible()

    await page.goto(`/w/${workspaceId}/saved`)
    await expect(rooms).toBeHidden()
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Tasks' }).click()
    await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Menu' })).toBeHidden()
    await expect(page.locator('main')).toBeFocused()

    // A link to the page already open still closes the menu
    const menu = page.getByRole('dialog', { name: 'Menu' })
    await page.getByRole('button', { name: 'Menu' }).click()
    await menu.getByRole('link', { name: 'Tasks' }).click()
    await expect(menu).toBeHidden()
    await expect(page.getByRole('button', { name: 'Menu' })).toBeFocused()

    // Widened past phone size, the sidebar shows beside the page and a menu left open goes
    await page.getByRole('button', { name: 'Menu' }).click()
    await expect(menu).toBeVisible()
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(menu).toBeHidden()
    await expect(rooms).toBeVisible()
    await page.getByRole('link', { name: 'Saved' }).click()
    await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })

    // A room that isn't on the device still leads back
    await page.goto(`/w/${workspaceId}/rooms/00000000-0000-4000-8000-000000000000`)
    await page.getByRole('link', { name: 'All rooms' }).click()
    await expect(rooms).toBeVisible()

    await page.goto(`/w/${workspaceId}/manage/people`)
    const row = page.getByRole('row', { name: /web-phone/ })
    await expect(row).toContainText('Owner')
    await expect(page.getByRole('columnheader', { name: 'Role' })).toBeHidden()
  })
})
