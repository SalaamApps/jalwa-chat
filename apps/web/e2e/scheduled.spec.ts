import { expect, test } from '@playwright/test'

import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

test.describe('scheduled messages', () => {
  test('should list a scheduled message, change its text and time, cancel one and send one now', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'scheduled')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Maths' })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    for (const text of ['Bring a calculator', 'Quiz on Friday']) {
      await page.getByLabel('Message Maths').fill(text)
      await page.getByRole('button', { name: 'Add' }).click()
      await page.getByRole('menuitem', { name: 'Schedule message' }).click()
      await page.getByRole('button', { name: 'Tomorrow, 09:00' }).click()
      await page.getByRole('button', { name: 'Schedule', exact: true }).click()
    }

    await page.getByRole('link', { name: 'Scheduled' }).click()
    const list = page.getByRole('list')
    await expect(list.getByText('Bring a calculator')).toBeVisible()
    await expect(list.getByText(/^Sends tomorrow at 09:00 · Maths/).first()).toBeVisible()

    await page.getByRole('button', { name: 'More for Bring a calculator' }).click()
    await page.getByRole('menuitem', { name: 'Change the message' }).click()
    await expect(page.getByRole('textbox', { name: 'Message' })).toHaveValue('Bring a calculator')
    await page.getByRole('textbox', { name: 'Message' }).fill('Bring a calculator and a ruler')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(list.getByText('Bring a calculator and a ruler')).toBeVisible()

    const when = list
      .getByRole('listitem')
      .filter({ hasText: 'ruler' })
      .getByText(/^Sends /)
    const before = await when.textContent()
    await page.getByRole('button', { name: 'More for Bring a calculator and a ruler' }).click()
    await page.getByRole('menuitem', { name: 'Change the time' }).click()
    await page.getByRole('button', { name: 'In an hour' }).click()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(when).not.toHaveText(before ?? '')

    await page.getByRole('button', { name: 'More for Quiz on Friday' }).click()
    await page.getByRole('menuitem', { name: 'Don’t send it' }).click()
    await page.getByRole('button', { name: 'Don’t send it' }).click()
    await expect(list.getByText('Quiz on Friday')).toHaveCount(0)

    await page.getByRole('button', { name: 'More for Bring a calculator and a ruler' }).click()
    await page.getByRole('menuitem', { name: 'Send now' }).click()
    await expect(page.getByText('Nothing waiting to send')).toBeVisible({ timeout: 30_000 })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await expect(page.getByTestId('message').filter({ hasText: 'Bring a calculator and a ruler' })).toBeVisible({
      timeout: 30_000,
    })
  })
})
