import type { Page } from '@playwright/test'

import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

const bubble = (page: Page, text: string) => page.getByTestId('message').filter({ hasText: text }).first()

const chooseAction = async (page: Page, text: string, action: string) => {
  await bubble(page, text).hover()
  await bubble(page, text).getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: action, exact: true }).click()
}

test.describe('saved messages', () => {
  test('should list reminders by day and saved messages, tick one off, unsave one and open one', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'saved')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Maths' })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    for (const text of ['Mark the quizzes', 'Fractions worksheet', 'Times tables']) {
      await page.getByLabel('Message Maths').fill(text)
      await page.getByLabel('Message Maths').press('Enter')
      await expect(bubble(page, text)).toBeVisible()
    }
    await chooseAction(page, 'Mark the quizzes', 'Remind me')
    await page.getByRole('button', { name: 'In an hour' }).click()
    await page.getByRole('button', { name: 'Set reminder' }).click()
    await chooseAction(page, 'Fractions worksheet', 'Save')
    await chooseAction(page, 'Times tables', 'Save')

    await page.getByRole('link', { name: 'Saved' }).click()
    const list = page.getByRole('tabpanel')
    // "In an hour" lands tomorrow after 23:00
    await expect(list.getByText(/^(Today|Tomorrow)$/)).toBeVisible()
    await expect(list.getByRole('button', { name: /^Maths.*Mark the quizzes/ })).toBeVisible()
    const tick = page.getByRole('checkbox', { name: 'Done: Mark the quizzes' })
    await tick.click()
    await expect(tick).toBeChecked()
    // Ticking off offers Undo for a few seconds, in place of asking first
    await expect(page.getByText('Marked done.')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(tick).not.toBeChecked()
    await tick.click()
    await expect(list.getByText('Done', { exact: true })).toBeVisible()
    await expect(tick).toBeChecked()

    await page.getByRole('tab', { name: 'Saved' }).click()
    await expect(list.getByRole('button', { name: /^Maths.*Fractions worksheet/ })).toBeVisible()
    await list.getByRole('button', { name: /^Maths.*Times tables/ }).hover()
    await page.getByRole('button', { name: 'More for Times tables' }).click()
    await page.getByRole('menuitem', { name: 'Unsave' }).click()
    await expect(list.getByRole('button', { name: /^Maths.*Times tables/ })).toHaveCount(0)
    // Undo puts it back in its place, the latest saved first
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(list.getByRole('button', { name: /^Maths/ }).first()).toContainText('Times tables')
    await expect(page.getByText('Unsaved.')).toBeHidden({ timeout: 8000 })

    await list.getByRole('button', { name: /^Maths.*Fractions worksheet/ }).click()
    await expect(page).toHaveURL(new RegExp(`/rooms/${room.id}\\?message=`))
  })
})
