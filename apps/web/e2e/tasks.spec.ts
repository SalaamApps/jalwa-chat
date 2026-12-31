import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { newEmail, signInWithCode, signUpWithWorkspace } from './signUp.ts'

test.describe('tasks', () => {
  test('should list a task asked of someone, tick it off there, and count it for who sent it', async ({
    page,
    openOtherPerson,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'tasks')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Year 8' })
    const pupilEmail = newEmail('pupil')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: pupilEmail, roomIds: [room.id] })
    const pupil = await openOtherPerson()
    await pupil.goto('/sign-in')
    await signInWithCode(pupil, pupilEmail)
    await pupil.getByRole('button', { name: 'Join workspace' }).click()
    await expect(pupil).toHaveURL(/\/w\/[^/]+/)

    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await page.getByRole('button', { name: 'Add' }).click()
    await page.getByRole('menuitem', { name: 'Task' }).click()
    await page.getByLabel('What to do').fill('Read chapter 3')
    await page.getByRole('button', { name: 'Send task' }).click()
    await expect(page.getByTestId('message').filter({ hasText: 'Read chapter 3' })).toBeVisible()

    // A flag on the room says a task waits there, until it's done
    const pupilRoom = pupil.getByRole('link', { name: /Year 8/ })
    await expect(pupilRoom.getByLabel('Task to do')).toBeVisible()
    await pupil.getByRole('link', { name: 'Tasks' }).click()
    await expect(pupil.getByText('To do', { exact: true })).toBeVisible()
    await pupil.getByRole('checkbox', { name: 'Done: Read chapter 3' }).click()
    await expect(pupil.getByRole('listitem').filter({ hasText: /^Done$/ })).toBeVisible()
    await expect(pupil.getByRole('checkbox', { name: 'Done: Read chapter 3' })).toBeChecked()
    await expect(pupilRoom.getByLabel('Task to do')).toHaveCount(0)

    await page.getByRole('link', { name: 'Tasks' }).click()
    // What the teacher set is on its own tab, apart from what is set for them
    await page.getByRole('tab', { name: 'Set by you' }).click()
    await expect(page.getByText('Open', { exact: true })).toBeVisible()
    await expect(page.getByRole('listitem').filter({ hasText: 'Read chapter 3' })).toContainText('1 of 1 done')
    await page.getByRole('button', { name: /Read chapter 3/ }).click()
    await expect(page).toHaveURL(new RegExp(`/rooms/${room.id}\\?message=`))

    // In the room, the pupil's tick is filled and says a second click takes it back
    await pupil.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const tick = pupil.getByTestId('message').getByRole('checkbox', { name: 'Mark as done' })
    await expect(tick).toBeChecked()
    await expect(tick).toContainText('Click again to undo')
    await tick.click()
    await expect(tick).not.toBeChecked()
    await expect(tick).toHaveText('Mark as done')
  })

  test('should hand in work by sending it, take it back, list the task as open and withdraw it', async ({
    page,
    openOtherPerson,
  }) => {
    // Two people's browsers, each change going up from one and down to the other
    test.slow()
    const { apiUrl } = await signUpWithWorkspace(page, 'hand-in')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Art' })
    const pupilEmail = newEmail('artist')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: pupilEmail, roomIds: [room.id] })
    const pupil = await openOtherPerson()
    await pupil.goto('/sign-in')
    await signInWithCode(pupil, pupilEmail)
    await pupil.getByRole('button', { name: 'Join workspace' }).click()
    await expect(pupil).toHaveURL(/\/w\/[^/]+/)

    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await page.getByRole('button', { name: 'Add' }).click()
    await page.getByRole('menuitem', { name: 'Task' }).click()
    await page.getByLabel('What to do').fill('Draw a bowl of fruit')
    await page.getByRole('switch', { name: 'People hand something in' }).click()
    await page.getByRole('button', { name: 'Send task' }).click()

    await pupil.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await pupil
      .getByTestId('message')
      .filter({ hasText: 'Draw a bowl of fruit' })
      .getByRole('button', { name: 'Hand in' })
      .click()
    const thread = pupil.getByRole('complementary', { name: 'Thread' })
    await expect(thread.getByText('Send your work below to hand it in.')).toBeVisible()
    await thread.getByLabel('Reply in the thread').fill('Here are my apples')
    await thread.getByLabel('Reply in the thread').press('Enter')
    await expect(thread.getByRole('button', { name: 'Take it back' })).toBeVisible()
    await expect(page.getByTestId('message').filter({ hasText: 'Draw a bowl of fruit' })).toContainText(
      '1 of 1 handed in',
      { timeout: 15_000 },
    )

    await thread.getByRole('button', { name: 'Take it back' }).click()
    await expect(thread.getByText('Send your work below to hand it in.')).toBeVisible()
    await expect(page.getByTestId('message').filter({ hasText: 'Draw a bowl of fruit' })).toContainText(
      '0 of 1 handed in',
      { timeout: 15_000 },
    )

    // Assignments have their own tab, apart from tasks that are ticked
    await pupil.getByRole('link', { name: 'Tasks' }).click()
    await expect(pupil.getByText('No tasks', { exact: true })).toBeVisible()
    await pupil.getByRole('tab', { name: 'Assignments' }).click()
    await expect(pupil.getByText('To hand in', { exact: true })).toBeVisible()
    await expect(pupil.getByRole('listitem').filter({ hasText: 'Draw a bowl of fruit' })).toBeVisible()

    // The room lists the task as open until whoever set it withdraws it by deleting it
    await page.getByRole('button', { name: 'Room details' }).click()
    const details = page.getByRole('complementary', { name: 'Room details' })
    await expect(details.getByRole('button', { name: /Open tasks/ })).toContainText('1 open')
    await details.getByRole('button', { name: /Open tasks/ }).click()
    await expect(page.getByRole('button', { name: /Draw a bowl of fruit/ })).toContainText('Hand in')
    const task = page.getByTestId('message').filter({ hasText: 'Draw a bowl of fruit' })
    await task.hover()
    await task.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
    await expect(page.getByRole('alertdialog')).toContainText('Withdraw this task?')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByText('No tasks are open.')).toBeVisible()
    // Withdrawn, it leaves the pupil's assignments
    await expect(pupil.getByRole('listitem').filter({ hasText: 'Draw a bowl of fruit' })).toHaveCount(0, {
      timeout: 15_000,
    })
    await expect(pupil.getByText('No assignments', { exact: true })).toBeVisible()
  })

  test("should make a task from someone's message, quoting it and naming who it's for", async ({
    page,
    openOtherPerson,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'tasks-from')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Year 9' })
    const pupilEmail = newEmail('reader')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: pupilEmail, roomIds: [room.id] })
    const pupil = await openOtherPerson()
    await pupil.goto('/sign-in')
    await signInWithCode(pupil, pupilEmail)
    await pupil.getByRole('button', { name: 'Join workspace' }).click()
    await expect(pupil).toHaveURL(/\/w\/[^/]+/)
    await pupil.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await pupil.getByLabel('Message Year 9').fill('Here is my reading of page 4')
    await pupil.getByLabel('Message Year 9').press('Enter')

    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const theirs = page.getByTestId('message').filter({ hasText: 'Here is my reading of page 4' }).first()
    await theirs.hover()
    await theirs.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'Make a task' }).click()
    const dialog = page.getByRole('dialog', { name: 'Make a task' })
    await expect(dialog.getByLabel('Made from')).toContainText('Here is my reading of page 4')
    await dialog.getByLabel('What to do').fill('Listen and give feedback')
    await dialog.getByRole('switch', { name: 'Everyone in the room' }).click()
    // You come first, then the pupil
    await dialog.getByRole('checkbox').nth(1).click()
    await dialog.getByRole('button', { name: 'Send task' }).click()

    const task = page.getByTestId('message').filter({ hasText: 'Listen and give feedback' })
    await expect(task).toContainText('Here is my reading of page 4')
    await expect(task).toContainText(/Task\s*for /)
    await expect(pupil.getByTestId('message').filter({ hasText: 'Listen and give feedback' })).toContainText('for you')
  })

  test('should make a task from the composer while replying, quoting the message it answers', async ({
    page,
    openOtherPerson,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'tasks-reply')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Year 9' })
    const pupilEmail = newEmail('heater')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: pupilEmail, roomIds: [room.id] })
    const pupil = await openOtherPerson()
    await pupil.goto('/sign-in')
    await signInWithCode(pupil, pupilEmail)
    await pupil.getByRole('button', { name: 'Join workspace' }).click()
    await expect(pupil).toHaveURL(/\/w\/[^/]+/)
    await pupil.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await pupil.getByLabel('Message Year 9').fill('Can you bring a heater')
    await pupil.getByLabel('Message Year 9').press('Enter')

    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const theirs = page.getByTestId('message').filter({ hasText: 'Can you bring a heater' }).first()
    await theirs.hover()
    await theirs.getByRole('button', { name: 'Reply', exact: true }).click()
    // Cancelled, the composer still replies
    await page.getByRole('button', { name: 'Add' }).click()
    await page.getByRole('menuitem', { name: 'Task' }).click()
    await page.getByRole('dialog', { name: 'Make a task' }).getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByText('Replying to')).toBeVisible()
    await page.getByRole('button', { name: 'Add' }).click()
    await page.getByRole('menuitem', { name: 'Task' }).click()
    const dialog = page.getByRole('dialog', { name: 'Make a task' })
    await expect(dialog.getByLabel('Made from')).toContainText('Can you bring a heater')
    await dialog.getByLabel('What to do').fill('Bring the heater on Monday')
    await dialog.getByRole('button', { name: 'Send task' }).click()

    await expect(page.getByTestId('message').filter({ hasText: 'Bring the heater on Monday' })).toContainText(
      'Can you bring a heater',
    )
    await expect(page.getByText('Replying to')).toHaveCount(0)
  })
})
