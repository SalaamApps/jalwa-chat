import { readFile } from 'node:fs/promises'

import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { signUpWithWorkspace } from './signUp.ts'

// A datetime-local value some days ahead, at a set hour
const daysAhead = (days: number, hour: number) => {
  const day = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T${pad(hour)}:00`
}

test.describe('events', () => {
  test('should send an event, add it to a calendar, change it, cancel it and put it back on', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'events')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, {
      name: 'Year 9',
    })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)

    // It asks for a title and a start before it sends
    await page.getByRole('button', { name: 'Add' }).click()
    await page.getByRole('menuitem', { name: 'Event' }).click()
    await page.getByRole('button', { name: 'Send event' }).click()
    await expect(page.getByRole('dialog')).toContainText('Choose when it starts.')
    await page.getByLabel('What', { exact: true }).fill('Parents’ evening')
    await page.getByLabel('Starts', { exact: true }).fill(daysAhead(3, 18))
    await page.getByLabel('Where (optional)').fill('School hall')
    await page.getByRole('button', { name: 'Send event' }).click()

    const card = page.getByRole('group', { name: 'Event: Parents’ evening' })
    await expect(card).toContainText('School hall')
    await expect(card).toContainText('Reminds everyone 1 day before and 1 hour before')
    await expect(page.getByRole('link', { name: /^Year 9/ })).toContainText('Event: Parents’ evening')

    // Add to calendar saves a calendar file
    const downloading = page.waitForEvent('download')
    await card.getByRole('button', { name: 'Add to calendar' }).click()
    const download = await downloading
    // WebKit on Linux puts an underscore for the space
    expect(download.suggestedFilename()).toMatch(/^Parents[ _]evening\.ics$/)
    const ics = await readFile(await download.path(), 'utf8')
    expect(ics).toContain('SUMMARY:Parents’ evening')
    expect(ics).toContain('LOCATION:School hall')

    await card.getByRole('button', { name: 'Change' }).click()
    await page.getByLabel('Where (optional)').fill('Main hall')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(card).toContainText('Main hall')

    await card.getByRole('button', { name: 'Cancel event' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel it' }).click()
    await expect(card).toContainText('Event, cancelled')
    await expect(card.getByRole('button', { name: 'Add to calendar' })).toBeHidden()

    await card.getByRole('button', { name: 'Put it back on' }).click()
    await expect(card.getByRole('button', { name: 'Add to calendar' })).toBeVisible()

    // It stays after a reload, as synced
    await page.reload()
    await expect(page.getByRole('group', { name: 'Event: Parents’ evening' })).toContainText('Main hall')
  })
})
