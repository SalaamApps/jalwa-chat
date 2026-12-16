import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

const PASSCODE = '482913'

// WCAG 2.2 at level AA, which takes in A and the earlier versions
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const PAGES = [
  '',
  'search',
  'tasks',
  'saved',
  'scheduled',
  'settings',
  'manage/people',
  'manage/rooms',
  'manage/activity',
  'manage/labels',
  'manage/import',
  'manage/archive',
  'manage/settings',
  'manage/organisation',
  'manage/reports',
]

// What axe finds, one line each, so a failure says which rule and where without opening the report
// An open menu or dialog hides the page from screen readers and keeps focus inside itself. axe sees the page's
// controls under that hiding but not the trap that keeps Tab from them, so the rule is left out while one is open
const problemsOf = async (page: Page, { isTrappingFocus = false } = {}) => {
  // A menu or dialog fading in has pale colours until it settles
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== 'running'))
  const axe = new AxeBuilder({ page }).withTags(WCAG_TAGS)
  if (isTrappingFocus) axe.disableRules(['aria-hidden-focus'])
  const { violations } = await axe.analyze()
  return violations.flatMap((violation) =>
    violation.nodes.map((node) => `${violation.id}: ${node.target.join(' ')} (${node.failureSummary ?? ''})`),
  )
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`accessibility in ${colorScheme} mode`, () => {
    test.use({ colorScheme })

    test('should pass axe on every page, and in a room with its details open', async ({ page }) => {
      test.setTimeout(120_000)
      const { apiUrl } = await signUpWithWorkspace(page, `axe-${colorScheme}`)
      const api = await apiOf(page, apiUrl)
      const workspaceId = workspaceIdOf(page)
      const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, {
        name: 'Year 9 history',
      })

      const problems: string[] = []
      for (const path of PAGES) {
        await page.goto(`/w/${workspaceId}/${path}`)
        await expect(page.getByRole('main')).toBeVisible()
        // Checked once loaded, not while placeholders stand in
        await expect(page.locator('[data-slot=skeleton]')).toHaveCount(0)
        problems.push(...(await problemsOf(page)).map((problem) => `/${path} ${problem}`))
      }

      await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
      const composer = page.getByLabel('Message Year 9 history')
      await composer.fill('Read *chapter 3* for #homework https://example.com')
      await composer.press('Enter')
      await expect(page.getByTestId('message')).toBeVisible()
      problems.push(...(await problemsOf(page)).map((problem) => `room ${problem}`))
      await page.getByRole('button', { name: 'Room details' }).click()
      await expect(page.getByRole('complementary', { name: 'Room details' })).toBeVisible()
      problems.push(...(await problemsOf(page)).map((problem) => `room details ${problem}`))

      // A message's menu, and the person's own page as an admin opens it
      await page.getByRole('button', { name: 'Close the room details' }).click()
      await page.getByTestId('message').hover()
      await page.getByTestId('message').getByRole('button', { name: 'More actions' }).click()
      await expect(page.getByRole('menu')).toBeVisible()
      problems.push(...(await problemsOf(page, { isTrappingFocus: true })).map((problem) => `message menu ${problem}`))
      await page.keyboard.press('Escape')
      await page.goto(`/w/${workspaceId}/manage/people`)
      await page.getByRole('link', { name: /web-axe/ }).click()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('[data-slot=skeleton]')).toHaveCount(0)
      problems.push(...(await problemsOf(page)).map((problem) => `person ${problem}`))

      expect(problems).toEqual([])
    })

    test('should pass axe signing in, in a dialog and a menu, and on the lock screen', async ({ page }) => {
      const problems: string[] = []
      await page.goto('/sign-in')
      await expect(page.locator('form')).toBeVisible()
      problems.push(...(await problemsOf(page)).map((problem) => `sign-in ${problem}`))

      await signUpWithWorkspace(page, `axe-lock-${colorScheme}`, 'Staff')
      await page.getByRole('button', { name: 'New room' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      problems.push(...(await problemsOf(page, { isTrappingFocus: true })).map((problem) => `new room ${problem}`))
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: /Staff/ }).click()
      await expect(page.getByRole('menu')).toBeVisible()
      problems.push(...(await problemsOf(page, { isTrappingFocus: true })).map((problem) => `account menu ${problem}`))

      await page.getByRole('menuitem', { name: 'Lock with a passcode…' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      problems.push(
        ...(await problemsOf(page, { isTrappingFocus: true })).map((problem) => `passcode dialog ${problem}`),
      )
      await page.getByLabel('Passcode', { exact: true }).fill(PASSCODE)
      await page.getByLabel('Passcode again').fill(PASSCODE)
      await page.getByRole('button', { name: 'Save' }).click()

      await page.getByRole('button', { name: /Staff/ }).click()
      await page.getByRole('menuitem', { name: 'Lock now' }).click()
      await expect(page.getByRole('button', { name: 'Unlock' })).toBeVisible()
      problems.push(...(await problemsOf(page)).map((problem) => `lock screen ${problem}`))

      expect(problems).toEqual([])
    })
  })
}
