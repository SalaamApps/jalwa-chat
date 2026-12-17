import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { newEmail, signInWithCode, signUpWithWorkspace } from './signUp.ts'

test.describe('polls', () => {
  test('should ask the room to vote, flag it for who hasn’t, and count who has', async ({ page, openOtherPerson }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'polls')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Year 7' })
    const pupilEmail = newEmail('voter')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: pupilEmail, roomIds: [room.id] })
    const pupil = await openOtherPerson()
    await pupil.goto('/sign-in')
    await signInWithCode(pupil, pupilEmail)
    await pupil.getByRole('button', { name: 'Join workspace' }).click()
    await expect(pupil).toHaveURL(/\/w\/[^/]+/)

    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await page.getByRole('button', { name: 'Add' }).click()
    await page.getByRole('menuitem', { name: 'Poll' }).click()
    await page.getByLabel('Question').fill('Which trip?')
    await page.getByLabel('Answer 1').fill('Museum')
    await page.getByLabel('Answer 2').fill('Zoo')
    await page.getByRole('switch', { name: /Ask people to vote/ }).click()
    // Asking chosen people needs someone chosen
    await page.getByRole('switch', { name: 'Everyone in the room' }).click()
    await page.getByRole('button', { name: 'Send poll' }).click()
    await expect(page.getByRole('dialog')).toContainText('Pick who it asks.')
    await page.getByRole('switch', { name: 'Everyone in the room' }).click()
    await page.getByRole('button', { name: 'Send poll' }).click()

    const card = page.getByTestId('message').filter({ hasText: 'Which trip?' }).first()
    await expect(card).toContainText('0 of 1 voted')
    await card.getByRole('button', { name: 'See votes' }).click()
    await expect(page.getByRole('region', { name: 'Not voted yet' }).getByRole('listitem')).toHaveCount(1)
    await page.keyboard.press('Escape')

    // The pupil's room is flagged, and the poll says it asks them, until they vote
    const pupilRoom = pupil.getByRole('link', { name: /Year 7/ })
    await expect(pupilRoom.getByLabel('Task to do')).toBeVisible()
    await pupil.goto(`/w/${workspaceId}/rooms/${room.id}`)
    const pupilCard = pupil.getByTestId('message').filter({ hasText: 'Which trip?' }).first()
    await expect(pupilCard).toContainText('You’re asked to vote')
    await pupilCard.getByRole('button', { name: /Zoo/ }).click()
    await expect(pupilCard).not.toContainText('You’re asked to vote')
    await expect(pupilRoom.getByLabel('Task to do')).toHaveCount(0)

    await expect(card).toContainText('1 of 1 voted')
  })
})
