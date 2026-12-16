import { expect, test } from './test.ts'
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

  test('should edit the newest of the person’s messages with ↑ in an empty composer', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'arrow')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, {
      name: 'Form 8C',
    })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const composer = page.getByLabel('Message Form 8C')
    for (const text of ['Homework is page 12', 'Homework is page 14']) {
      await composer.fill(text)
      await composer.press('Enter')
    }
    await expect(page.getByTestId('message').filter({ hasText: 'page 14' })).toBeVisible()

    // Something written stays, and ↑ only moves in it
    await composer.fill('Half a thought')
    await composer.press('ArrowUp')
    await expect(page.getByText('Editing your message')).toBeHidden()
    await composer.fill('')

    await composer.press('ArrowUp')
    await expect(page.getByText('Editing your message')).toBeVisible()
    await expect(composer).toHaveValue('Homework is page 14')
    await composer.press('Escape')
    await expect(composer).toHaveValue('')

    await composer.press('ArrowUp')
    await composer.fill('Homework is page 16')
    await composer.press('Enter')
    await expect(page.getByTestId('message').filter({ hasText: 'page 16' })).toContainText('edited')
    await expect(page.getByTestId('message').filter({ hasText: 'page 12' })).not.toContainText('edited')

    // In a thread, its own composer edits the newest reply, and the room's stays as it was
    const thread = page.getByRole('complementary', { name: 'Thread' })
    const root = page.getByTestId('message').filter({ hasText: 'page 16' })
    await root.hover()
    await root.getByRole('button', { name: 'Reply in thread' }).click()
    const reply = thread.getByLabel('Reply in the thread')
    for (const text of ['Due Friday', 'Due Monday']) {
      await reply.fill(text)
      await reply.press('Enter')
    }
    await expect(thread.getByTestId('message').filter({ hasText: 'Due Monday' })).toBeVisible()
    await reply.press('ArrowUp')
    await expect(reply).toHaveValue('Due Monday')
    await expect(composer).toHaveValue('')
    await reply.fill('Due Tuesday')
    await reply.press('Enter')
    await expect(thread.getByTestId('message').filter({ hasText: 'Due Tuesday' })).toContainText('edited')
  })

  test('should reach a message’s actions and act on them with keys alone', async ({ page, browserName }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'tabbing')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, {
      name: 'Form 9A',
    })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const composer = page.getByLabel('Message Form 9A')
    await composer.fill('Trip forms by Friday')
    await composer.press('Enter')

    // Shift+Tab from the composer walks back into the messages, showing a message's toolbar as it gets focus. Safari's
    // Tab skips buttons unless Option is held, or the Mac is set to move to every control
    const back = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab'
    const more = page.getByTestId('message').getByRole('button', { name: 'More actions' })
    for (let presses = 0; presses < 30; presses++) {
      if (await more.evaluate((button) => button === document.activeElement)) break
      await page.keyboard.press(back)
    }
    await expect(more).toBeFocused()
    await expect(more).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    // Typing an item's first letters moves to it
    await page.keyboard.type('Pin')
    await expect(page.getByRole('menuitem', { name: 'Pin', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('room-pinned-bar')).toContainText('Trip forms by Friday')
  })
})
