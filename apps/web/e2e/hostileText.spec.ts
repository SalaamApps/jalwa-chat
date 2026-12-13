import { expect, test } from '@playwright/test'

import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

// What people write is shown as text, never as the page's own HTML, and only web addresses become links
const SCRIPTS = [
  '<img src=x onerror="window.__ran=true">',
  '<script>window.__ran=true</script>',
  'javascript:window.__ran=true',
  'https://example.com/"><b onmouseover="window.__ran=true">bold</b>',
]

test.describe('text from people', () => {
  test('should show markup in messages, file names and room names as written, running none of it', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'hostile')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const roomName = '<img src=x onerror="window.__ran=true">'
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, {
      name: roomName,
    })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await expect(page.getByRole('heading', { name: roomName })).toBeVisible()

    const composer = page.getByLabel(`Message ${roomName}`)
    for (const text of SCRIPTS) {
      await composer.fill(text)
      await composer.press('Enter')
    }
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles([
        { name: '<img src=x onerror="window.__ran=true">.txt', mimeType: 'text/html', buffer: Buffer.from('<script>') },
      ])
    await page.getByRole('button', { name: 'Send', exact: true }).click()

    const messages = page.getByTestId('room-messages')
    for (const text of SCRIPTS) await expect(messages.getByText(text, { exact: false }).first()).toBeVisible()
    await expect(messages.getByText('<img src=x onerror="window.__ran=true">.txt')).toBeVisible()
    await expect(page.locator('main img[src="x"], main script, main b[onmouseover]')).toHaveCount(0)

    // Only the web address is a link, and it opens apart from this page
    const links = messages.getByRole('link')
    await expect(links).toHaveCount(1)
    await expect(links).toHaveAttribute('href', 'https://example.com/"><b')
    await expect(links).toHaveAttribute('target', '_blank')
    await expect(links).toHaveAttribute('rel', 'noopener noreferrer')

    expect(await page.evaluate(() => (window as { __ran?: boolean }).__ran)).toBeUndefined()
  })
})
