import type { Page } from '@playwright/test'

import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

const send = async (page: Page, room: string, text: string) => {
  await page.getByLabel(`Message ${room}`).fill(text)
  await page.getByLabel(`Message ${room}`).press('Enter')
  await expect(page.getByTestId('message').filter({ hasText: text }).first()).toBeVisible()
}

test.describe('search', () => {
  test('should find rooms, messages and files, filter them and open a message where it was sent', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'search')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, {
      name: 'Geography',
    })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await send(page, 'Geography', 'Volcano trip on Friday')
    await send(page, 'Geography', 'Bring a #packed lunch')
    await page
      .locator('input[type=file]')
      .setInputFiles([{ name: 'volcano-map.txt', mimeType: 'text/plain', buffer: Buffer.from('A map') }])
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(page.getByTestId('message').getByRole('button', { name: /volcano-map\.txt/ })).toBeVisible()

    await page.getByRole('link', { name: 'Search' }).first().click()
    const results = page.getByRole('main')
    await page.getByRole('searchbox', { name: 'Search' }).fill('volc')
    await expect(page.getByRole('button', { name: /Geography, You: Volcano trip on Friday/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /volcano-map\.txt/ })).toBeVisible()
    await expect(page).toHaveURL(/q=volc/)
    await expect(page.getByRole('tab', { name: 'Messages 1' })).toBeVisible()

    await page.getByRole('tab', { name: /^Files/ }).click()
    await expect(page.getByRole('button', { name: /Volcano trip/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /volcano-map\.txt/ })).toBeVisible()
    await page.getByRole('tab', { name: 'All' }).click()

    await page.getByRole('button', { name: /Geography, You: Volcano trip on Friday/ }).click()
    await expect(page).toHaveURL(new RegExp(`/rooms/${room.id}\\?message=`))

    // A tag searches for itself in its room
    await page.getByTestId('message').getByRole('button', { name: '#packed' }).click()
    await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('#packed')
    await expect(page.getByText('In Geography')).toBeVisible()
    await expect(page.getByRole('button', { name: /Bring a #packed lunch/ })).toBeVisible()
    await page.getByRole('button', { name: 'Take off In Geography' }).click()
    await expect(page.getByRole('button', { name: /Bring a #packed lunch/ })).toBeVisible()

    await page.getByRole('searchbox', { name: 'Search' }).fill('geog')
    await expect(results.getByRole('button', { name: 'Geography', exact: true })).toBeVisible()

    // With nothing typed, the tags in use, each a search for itself
    await page.getByRole('searchbox', { name: 'Search' }).fill('')
    await page.getByRole('list', { name: 'Tags' }).getByRole('button', { name: '#packed' }).click()
    await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('#packed')
    await expect(page.getByRole('button', { name: /Bring a #packed lunch/ })).toBeVisible()

    // A shortcut is a filter, with nothing typed
    await page.getByRole('searchbox', { name: 'Search' }).fill('')
    await page.getByRole('button', { name: 'Files', exact: true }).click()
    await expect(page.getByRole('button', { name: /volcano-map\.txt/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Take off Files' })).toBeVisible()
  })
})
