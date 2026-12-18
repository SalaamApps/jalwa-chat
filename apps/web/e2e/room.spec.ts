import type { Page } from '@playwright/test'

import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { newEmail, signInWithCode, signUpWithWorkspace } from './signUp.ts'

const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`

const messages = (page: Page) => page.getByTestId('room-messages')
const bubble = (page: Page, text: string) => page.getByTestId('message').filter({ hasText: text }).first()

// The menu of one message, opened from its toolbar
const chooseAction = async (page: Page, text: string, action: string) => {
  await bubble(page, text).hover()
  await bubble(page, text).getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: action, exact: true }).click()
}

test.describe('a room', () => {
  test('should send, edit, quote, react to, pin and delete messages, and keep a draft', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'chat')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, {
      name: 'Form 7B',
    })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const composer = page.getByLabel('Message Form 7B')

    await composer.fill('Hello class')
    await composer.press('Enter')
    await expect(bubble(page, 'Hello class')).toBeVisible()
    await expect(composer).toHaveValue('')

    // Shift+Enter starts a new line in the same message
    await composer.fill('Line one')
    await composer.press('Shift+Enter')
    await composer.pressSequentially('Line two')
    await composer.press('Enter')
    await expect(bubble(page, 'Line one')).toContainText('Line two')

    await chooseAction(page, 'Hello class', 'Edit')
    await expect(page.getByText('Editing your message')).toBeVisible()
    await composer.fill('Hello everyone')
    await composer.press('Enter')
    await expect(bubble(page, 'Hello everyone')).toContainText('edited')

    await bubble(page, 'Hello everyone').hover()
    await bubble(page, 'Hello everyone').getByRole('button', { name: 'Reply', exact: true }).click()
    await expect(page.getByText('Replying to')).toBeVisible()
    await composer.fill('Glad you are here')
    await composer.press('Enter')
    await expect(bubble(page, 'Glad you are here')).toContainText('Hello everyone')

    await bubble(page, 'Hello everyone').hover()
    await bubble(page, 'Hello everyone').getByRole('button', { name: 'React with 👍' }).click()
    await expect(bubble(page, 'Hello everyone').getByRole('button', { name: /👍\s*1/ })).toBeVisible()

    await chooseAction(page, 'Hello everyone', 'Pin')
    await expect(page.getByTestId('room-pinned-bar')).toContainText('Hello everyone')

    await chooseAction(page, 'Line one', 'Delete')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(messages(page).getByText('This message was deleted.')).toBeVisible()

    // What is left unsent stays for next time
    await composer.fill('Unsent words')
    await page.waitForTimeout(600)
    await page.getByRole('link', { name: 'Manage' }).click()
    await page.goBack()
    await expect(page.getByLabel('Message Form 7B')).toHaveValue('Unsent words')
  })

  test('should forward a message, and several selected together in order', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'forward')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Staff' })
    const { room: notices } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, {
      name: 'Notices',
    })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const composer = page.getByLabel('Message Staff')
    for (const text of ['Trip on Friday', 'Bring a packed lunch', 'Back by four']) {
      await composer.fill(text)
      await composer.press('Enter')
      await expect(bubble(page, text).getByLabel('Sent')).toBeVisible()
    }

    await chooseAction(page, 'Back by four', 'Forward')
    await page.getByRole('dialog').getByText('Notices').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Forward', exact: true }).click()
    await expect(page.getByText('Forwarded.')).toBeVisible()

    // Picked newest first, forwarded oldest first
    await chooseAction(page, 'Bring a packed lunch', 'Select')
    await expect(page.getByRole('status').getByText('1 selected')).toBeVisible()
    await page.getByRole('checkbox', { name: /Trip on Friday/ }).click()
    await expect(page.getByRole('status').getByText('2 selected')).toBeVisible()
    await page.getByRole('button', { name: 'Forward', exact: true }).click()
    await expect(page.getByRole('dialog').getByText('Forward 2 messages to')).toBeVisible()
    await page.getByRole('dialog').getByText('Notices').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Forward', exact: true }).click()
    await expect(page.getByLabel('Stop selecting')).toBeHidden()

    await page.goto(`/w/${workspaceId}/rooms/${notices.id}`)
    await expect(page.getByTestId('message')).toHaveText([/Back by four/, /Trip on Friday/, /Bring a packed lunch/])
    await expect(bubble(page, 'Trip on Friday')).toContainText('Forwarded from')
  })

  test('should fade a message until it is sent', async ({ page, context }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'offline')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Trip' })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await expect(page.getByLabel('Message Trip')).toBeVisible()

    await context.setOffline(true)
    await page.getByLabel('Message Trip').fill('Coach leaves at eight')
    await page.getByLabel('Message Trip').press('Enter')
    await expect(bubble(page, 'Coach leaves at eight').getByLabel('Sending')).toBeVisible()
    await expect(bubble(page, 'Coach leaves at eight').locator('.border-dashed')).toHaveCount(1)

    await context.setOffline(false)
    await expect(bubble(page, 'Coach leaves at eight').getByLabel('Sent')).toBeVisible({ timeout: 15_000 })
    await expect(bubble(page, 'Coach leaves at eight').locator('.border-dashed')).toHaveCount(0)
  })

  test('should carry a list on to the next line, end it on an empty item, and show bullets', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'lists')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Trip' })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const composer = page.getByLabel('Message Trip')

    await composer.pressSequentially('Bring:')
    await composer.press('Shift+Enter')
    await composer.pressSequentially('- Coats')
    await composer.press('Shift+Enter')
    await expect(composer).toHaveValue('Bring:\n- Coats\n- ')
    await composer.pressSequentially('Hats')
    await expect(composer).toHaveValue('Bring:\n- Coats\n- Hats')
    await composer.press('Shift+Enter')
    await expect(composer).toHaveValue('Bring:\n- Coats\n- Hats\n- ')
    await composer.press('Shift+Enter')
    await expect(composer).toHaveValue('Bring:\n- Coats\n- Hats\n')
    await composer.pressSequentially('Thanks')
    await composer.press('Enter')
    await expect(bubble(page, 'Thanks')).toContainText('• Coats\n• Hats\nThanks')
  })

  test('should add an emoji from the picker where the cursor is', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'emoji')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Art' })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const composer = page.getByLabel('Message Art')

    await composer.fill('Well done!')
    await composer.press('ArrowLeft')
    await page.getByRole('button', { name: 'Emoji', exact: true }).click()
    await page.getByLabel('Search emoji').fill('thumbs up')
    await page.getByRole('button', { name: '👍', exact: true }).click()
    await expect(composer).toHaveValue('Well done👍!')
    await composer.press('Enter')
    await expect(bubble(page, 'Well done👍!')).toBeVisible()
  })

  test('should offer to call, WhatsApp or copy a phone number in a message', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'phone')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Office' })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const composer = page.getByLabel('Message Office')

    await composer.fill('Ring +44 7700 900123 or 07700 900456 by 2026-12-20')
    await composer.press('Enter')
    await bubble(page, 'Ring').getByRole('button', { name: '+44 7700 900123' }).click()
    await expect(page.getByRole('menuitem', { name: 'Call' })).toHaveAttribute('href', 'tel:+447700900123')
    await expect(page.getByRole('menuitem', { name: 'Open in WhatsApp' })).toHaveAttribute(
      'href',
      'https://wa.me/447700900123',
    )
    await page.keyboard.press('Escape')
    await bubble(page, 'Ring').getByRole('button', { name: '07700 900456' }).click()
    await expect(page.getByRole('menuitem', { name: 'Call' })).toHaveAttribute('href', 'tel:07700900456')
    await expect(page.getByRole('menuitem', { name: 'Open in WhatsApp' })).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(bubble(page, 'Ring').getByRole('button', { name: /2026/ })).toHaveCount(0)
  })

  test('should send files and a poll, see who voted, and open a photo in the viewer', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'files')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Art' })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)

    // A one-pixel PNG
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    )
    await page.locator('input[type=file]').setInputFiles([
      { name: 'sketch.png', mimeType: 'image/png', buffer: png },
      { name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from('Draw a tree') },
    ])
    await expect(page.getByRole('list', { name: 'Files to send' }).getByRole('listitem')).toHaveCount(2)
    await page.getByLabel('Message Art').fill('Homework')
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(bubble(page, 'Homework').getByRole('button', { name: /brief\.txt/ })).toBeVisible()

    await bubble(page, 'Homework').getByRole('button', { name: 'Open sketch.png' }).click()
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'sketch.png' })).toBeVisible()
    await page.keyboard.press('Escape')

    // A photo in a thread opens too, though its reply isn't one of the room's own messages
    await bubble(page, 'Homework').hover()
    await bubble(page, 'Homework').getByRole('button', { name: 'Reply in thread' }).click()
    await page
      .locator('input[type=file]')
      .last()
      .setInputFiles([{ name: 'leaf.png', mimeType: 'image/png', buffer: png }])
    await page.getByLabel('Reply in the thread').fill('A leaf')
    await page.getByLabel('Reply in the thread').press('Enter')
    await page.getByRole('button', { name: 'Open leaf.png' }).click()
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'leaf.png' })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Add' }).click()
    await page.getByRole('menuitem', { name: 'Poll' }).click()
    await page.getByLabel('Question').fill('Which colour?')
    await page.getByLabel('Answer 1').fill('Green')
    await page.getByLabel('Answer 2').fill('Blue')
    await page.getByRole('button', { name: 'Send poll' }).click()
    await bubble(page, 'Which colour?').getByRole('button', { name: /Green/ }).click()
    await expect(bubble(page, 'Which colour?')).toContainText('1 vote')
    await bubble(page, 'Which colour?').getByRole('button', { name: 'See votes' }).click()
    await expect(page.getByRole('region', { name: 'Green' }).getByRole('listitem')).toHaveText(['You'])
    await expect(page.getByRole('region', { name: 'Blue' })).toContainText('Blue · 0 votes')
  })

  test('should crop, draw on and blur a photo before sending it, with undo', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'photo-editor')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Trips' })
    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 400
      canvas.height = 200
      const context = canvas.getContext('2d')
      if (context) {
        // The left quarter is see-through, to turn white rather than black
        context.fillStyle = '#4dabf7'
        context.fillRect(100, 0, 300, 200)
      }
      return canvas.toDataURL('image/png').split(',')[1] ?? ''
    })
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles([{ name: 'coach.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }])

    await page.getByRole('button', { name: 'Edit coach.png' }).click()
    const editor = page.getByRole('dialog', { name: 'Edit photo' })
    const photo = editor.getByLabel('Photo to edit')
    const box = await photo.boundingBox()
    if (!box) throw new Error('The photo to edit has no size')
    const drag = async (from: [number, number], to: [number, number]) => {
      await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1])
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 5 })
      await page.mouse.up()
    }
    await drag([0.1, 0.1], [0.6, 0.9])
    await editor.getByRole('button', { name: 'Pen' }).click()
    await drag([0.2, 0.2], [0.4, 0.5])
    await editor.getByRole('button', { name: 'Blur' }).click()
    await drag([0.3, 0.3], [0.5, 0.6])
    await editor.getByRole('button', { name: 'Undo' }).click()
    await editor.getByRole('button', { name: 'Done' }).click()
    await expect(editor).toHaveCount(0)

    // Cropped to about half the width, and a JPEG now
    const edited = page.getByRole('list', { name: 'Files to send' }).getByRole('img', { name: 'coach.jpg' })
    const widthOf = () => edited.evaluate((image: HTMLImageElement) => image.naturalWidth)
    await expect.poll(widthOf).toBeGreaterThan(180)
    expect(await widthOf()).toBeLessThan(220)
    const colours = await edited.evaluate((image: HTMLImageElement) => {
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) return { red: 0, black: 0, white: 0 }
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      const counts = { red: 0, black: 0, white: 0 }
      for (let index = 0; index < data.length; index += 4) {
        const [red = 0, green = 0, blue = 0] = data.subarray(index, index + 3)
        if (red > 180 && green < 90 && blue < 90) counts.red++
        if (red < 30 && green < 30 && blue < 30) counts.black++
        if (red > 230 && green > 230 && blue > 230) counts.white++
      }
      return counts
    })
    // The pen line is in it, and the see-through part is white
    expect(colours.red).toBeGreaterThan(50)
    expect(colours.white).toBeGreaterThan(1000)
    expect(colours.black).toBe(0)
    await page.getByLabel('Message Trips').fill('Our coach')
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(bubble(page, 'Our coach').getByRole('button', { name: 'Open coach.jpg' })).toBeVisible()
  })

  test('should grey out who never signed in, tick a message once read, mark it unread, show replies in a thread, say who deleted it, and acknowledge an important one', async ({
    page,
    openOtherPerson,
  }) => {
    // Two people's browsers, each change going up from one and down to the other
    test.slow()
    const { apiUrl } = await signUpWithWorkspace(page, 'teacher')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, {
      name: 'Staff room',
    })
    const pupilEmail = newEmail('colleague')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: pupilEmail, roomIds: [room.id] })
    await api('POST', `/workspaces/${workspaceId}/managed-accounts`, {
      name: 'Nadia Noor',
      username: `u${unique()}`,
      roomIds: [room.id],
    })

    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await page.getByLabel('Message Staff room').fill('Meeting at four')
    await page.getByLabel('Message Staff room').press('Enter')
    await expect(bubble(page, 'Meeting at four').getByLabel('Sent')).toBeVisible()

    // Someone who has never signed in is greyed out on their own
    await chooseAction(page, 'Meeting at four', 'Message info')
    await expect(page.getByTestId('info-never-signed-in')).toContainText('Nadia Noor')
    await expect(page.getByTestId('info-waiting')).toHaveCount(0)
    await page.keyboard.press('Escape')

    const colleague = await openOtherPerson()
    await colleague.goto('/sign-in')
    await signInWithCode(colleague, pupilEmail)
    await colleague.getByRole('button', { name: 'Join workspace' }).click()
    await expect(colleague).toHaveURL(/\/w\/[^/]+/)

    // A message that reaches the colleague's browser, unread, is delivered to everyone who has signed in
    await expect(colleague.getByRole('link', { name: /Staff room/ })).toBeVisible()
    await page.getByLabel('Message Staff room').fill('Bring your laptops')
    await page.getByLabel('Message Staff room').press('Enter')
    await expect(colleague.getByRole('link', { name: /Bring your laptops/ })).toBeVisible()
    await chooseAction(page, 'Bring your laptops', 'Message info')
    await expect(page.getByTestId('info-delivered').getByRole('listitem')).toHaveCount(1, { timeout: 15_000 })
    await expect(page.getByTestId('info-waiting')).toHaveCount(0)
    // Someone who hasn't read it yet can be nudged, once in a while
    await page
      .getByTestId('info-delivered')
      .getByRole('button', { name: /^Nudge / })
      .click()
    await expect(page.getByTestId('info-delivered')).toContainText('Nudged')
    await page.keyboard.press('Escape')

    await colleague.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await expect(bubble(colleague, 'Meeting at four')).toBeVisible()

    // Read by the colleague, though not by the account that has never signed in
    // The read goes up from one browser and down to the other, which takes longer on a busy machine
    await expect(bubble(page, 'Meeting at four').getByLabel('Read by some')).toBeVisible({ timeout: 15_000 })

    // Marked unread, the room gets a dot and opens at the message next time, which clears the dot
    await chooseAction(colleague, 'Meeting at four', 'Mark as unread')
    await expect(colleague.getByText('Marked unread from here.')).toBeVisible()
    await expect(colleague.getByRole('img', { name: 'Marked unread' })).toBeVisible()
    await colleague.reload()
    await expect(colleague.getByTestId('room-new-messages')).toBeVisible()
    await expect(colleague.getByRole('img', { name: 'Marked unread' })).toHaveCount(0)

    await bubble(colleague, 'Meeting at four').hover()
    await bubble(colleague, 'Meeting at four').getByRole('button', { name: 'Reply in thread' }).click()
    await colleague.getByLabel('Reply in the thread').fill('I will be there')
    await colleague.getByLabel('Reply in the thread').press('Enter')
    await expect(colleague.getByRole('complementary', { name: 'Thread' }).getByText('I will be there')).toBeVisible()

    await bubble(page, 'Meeting at four').getByRole('button', { name: '1 reply' }).click()
    await expect(page.getByRole('complementary', { name: 'Thread' }).getByText('I will be there')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('complementary', { name: 'Thread' })).toHaveCount(0)

    // An admin deleting someone else's message says so to both
    await colleague.getByLabel('Message Staff room').fill('Running late')
    await colleague.getByLabel('Message Staff room').press('Enter')

    // A name opens who they are; only the admin sees when they last opened Jalwa
    await bubble(page, 'Running late')
      .getByRole('button', { name: /^About / })
      .first()
      .click({ timeout: 15_000 })
    await expect(page.getByTestId('person-card')).toContainText('In the room since')
    await expect(page.getByTestId('person-last-seen')).toHaveText('Hasn’t signed in to the app on a phone')
    await expect(page.getByTestId('person-card').getByRole('link', { name: 'See their status' })).toBeVisible()
    await page.keyboard.press('Escape')
    await bubble(colleague, 'Meeting at four')
      .getByRole('button', { name: /^About / })
      .first()
      .click()
    await expect(colleague.getByTestId('person-card')).toContainText('Runs the workspace')
    await expect(colleague.getByTestId('person-card').getByRole('link', { name: 'See their status' })).toHaveCount(0)
    await colleague.keyboard.press('Escape')

    await chooseAction(page, 'Running late', 'Delete')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(messages(page).getByText('This message was deleted by you.')).toBeVisible()
    await expect(messages(colleague).getByText(/This message was deleted by (?!you)\S/)).toBeVisible({
      timeout: 15_000,
    })

    // An important message asks to be acknowledged, and its sender sees who has
    await api('POST', `/rooms/${room.id}/messages`, { content: '<!important> Coats on for the walk' })
    await bubble(colleague, 'Coats on for the walk').getByRole('button', { name: 'Acknowledge' }).click()
    await expect(bubble(colleague, 'Coats on for the walk')).toContainText('You acknowledged this')
    await bubble(page, 'Coats on for the walk').getByRole('button', { name: '1 of 2 acknowledged' }).click({
      timeout: 15_000,
    })
    await expect(page.getByTestId('info-acknowledged')).toContainText('Acknowledged by 1')
    await expect(page.getByTestId('info-never-signed-in')).toContainText('Nadia Noor')
  })

  test('should change a room and who is in it from its details, then leave it', async ({ page, openOtherPerson }) => {
    // Two people's browsers, each change going up from one and down to the other
    test.slow()
    const { apiUrl } = await signUpWithWorkspace(page, 'details')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Year 9' })
    const colleagueEmail = newEmail('helper')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: colleagueEmail })
    const colleague = await openOtherPerson()
    await colleague.goto('/sign-in')
    await signInWithCode(colleague, colleagueEmail)
    await colleague.getByRole('button', { name: 'Join workspace' }).click()
    await expect(colleague).toHaveURL(/\/w\/[^/]+/)
    const invitedEmail = newEmail('invited')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: invitedEmail, roomIds: [room.id] })

    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await page.getByLabel('Message Year 9').fill('Trip on Friday')
    await page.getByLabel('Message Year 9').press('Enter')
    await chooseAction(page, 'Trip on Friday', 'Pin')
    await page.getByRole('button', { name: 'Room details' }).click()
    const details = page.getByRole('complementary', { name: 'Room details' })
    await expect(details.getByTestId('details-made')).toHaveText(/^Made on \d+ \w+ \d{4} by /)
    await expect(details.getByRole('heading', { name: 'Invited, not joined yet' })).toBeVisible()
    await expect(details.getByText(invitedEmail)).toBeVisible()

    await details.getByRole('button', { name: /Name and description/ }).click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Year 9 Science')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(details.getByTestId('details-name')).toHaveText('Year 9 Science')

    await details.getByRole('combobox', { name: 'Mute' }).click()
    await page.getByRole('option', { name: 'For 1 hour' }).click()
    await expect(details.getByRole('combobox', { name: 'Mute' })).toContainText('Muted until')

    await details.getByRole('combobox', { name: 'Who can post' }).click()
    await page.getByRole('option', { name: 'Room admins only' }).click()
    const hideMembers = details.getByRole('switch', { name: 'Hide members from each other' })
    await hideMembers.click()
    await expect(hideMembers).toBeChecked()
    await details.getByRole('combobox', { name: 'Who can post' }).click()
    await page.getByRole('option', { name: 'Everyone in it' }).click()
    await expect(hideMembers).toHaveCount(0)

    await details.getByRole('button', { name: /Pinned messages/ }).click()
    await expect(details.getByRole('button', { name: 'Trip on Friday' })).toBeVisible()
    await details.getByRole('button', { name: 'Back to the room details' }).click()

    await details.getByRole('button', { name: 'Add people' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^Add / }).click()
    await page.keyboard.press('Escape')
    await expect(details.getByRole('heading', { name: '2 members' })).toBeVisible()
    const member = details.getByRole('button', { name: /^Change / })
    await expect(member).toContainText('Added')

    await member.click()
    await page.getByRole('menuitem', { name: 'Make room admin' }).click()
    await expect(member).toContainText('Room admin')

    // Taken out without trace, the room loses the line saying they joined, and gets none saying they left
    // The lines saying the room's maker and the person added joined
    const joinedLines = page.getByTestId('room-messages').getByText(/ joined$/)
    await expect(joinedLines).toHaveCount(2)
    await member.click()
    await page.getByRole('menuitem', { name: 'Remove without trace' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()
    await expect(details.getByRole('heading', { name: '1 member' })).toBeVisible()
    await expect(joinedLines).toHaveCount(1)
    await expect(page.getByTestId('room-messages').getByText(/ left$/)).toHaveCount(0)

    await details.getByRole('button', { name: 'Leave room' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click()
    await expect(page).toHaveURL(new RegExp(`/w/${workspaceId}$`))
  })
})
