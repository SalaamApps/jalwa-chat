import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { newEmail, signInWithCode, signUpWithWorkspace } from './signUp.ts'

test.describe('support', () => {
  test('should offer every admin to mention in a support conversation, though none has answered yet', async ({
    page,
    openOtherPerson,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'support-mention')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    await api('PUT', '/me/profile', { name: 'Hana Qureshi' })
    const memberEmail = newEmail('support-member')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: memberEmail })

    const member = await openOtherPerson()
    await member.goto('/sign-in')
    await signInWithCode(member, memberEmail)
    await member.getByRole('button', { name: 'Join workspace' }).click()
    await member.getByRole('button', { name: 'Message the admins' }).click()
    const field = member.getByRole('textbox', { name: /^Message / })
    await field.fill('Can you help? @Han')
    await member
      .getByRole('listbox', { name: 'People' })
      .getByRole('option', { name: /Hana Qureshi/ })
      .click()
    await expect(field).toHaveValue('Can you help? @Hana Qureshi ')
    await field.press('Enter')

    await expect(member.getByTestId('message').filter({ hasText: 'Can you help?' })).toContainText('@Hana Qureshi')
  })
})
