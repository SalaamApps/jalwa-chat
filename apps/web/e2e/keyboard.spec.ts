import { expect, test } from '@playwright/test'

import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

test.describe('the keyboard', () => {
  test('should jump to a room by name and move between rooms', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'keys')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    for (const name of ['Art', 'Biology', 'Chemistry']) {
      await api('POST', `/workspaces/${workspaceId}/rooms`, { name })
    }
    await page.goto(`/w/${workspaceId}`)
    await expect(page.getByRole('navigation', { name: 'Rooms' }).getByText('Chemistry')).toBeVisible()

    await page.keyboard.press('ControlOrMeta+k')
    // Only names match, never the ids that tell rooms apart, which every dash would
    await page.getByPlaceholder('Jump to a room').fill('-')
    await expect(page.getByRole('option')).toHaveText([/^Search everything/])
    await page.getByPlaceholder('Jump to a room').fill('bio')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Biology' })).toBeVisible()

    // The room below Biology in the sidebar, then back up
    const order = await page
      .getByRole('navigation', { name: 'Rooms' })
      .locator('a[href*="/rooms/"] .truncate.text-sm')
      .allInnerTexts()
    const index = order.indexOf('Biology')
    await page.keyboard.press('Alt+ArrowDown')
    await expect(page.getByRole('heading', { name: order[index + 1] ?? '' })).toBeVisible()
    await page.keyboard.press('Alt+ArrowUp')
    await expect(page.getByRole('heading', { name: 'Biology' })).toBeVisible()

    // What is typed can be searched for everywhere
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByPlaceholder('Jump to a room').fill('homework')
    await page.getByRole('option', { name: /Search everything for “homework”/ }).click()
    await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('homework')
  })
})
