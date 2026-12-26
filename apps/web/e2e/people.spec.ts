import { expect, test } from './test.ts'
import { apiOf, workspaceIdOf } from './api.ts'
import { newEmail, signInWithCode, signUpWithWorkspace } from './signUp.ts'

const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`

test.describe('people', () => {
  test('should make a managed account, show its slip once, and change it on its own page', async ({ page }) => {
    await signUpWithWorkspace(page, 'people')
    await page.getByRole('link', { name: 'Manage' }).click()
    await expect(page).toHaveURL(/\/manage\/people$/)

    await page.getByRole('button', { name: 'New managed account' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Sam Carter')
    await page.getByLabel('Username').fill(`sam${unique()}`)
    await page.getByRole('button', { name: 'Make the account' }).click()
    await expect(page.getByRole('heading', { name: 'Sign-in slip' })).toBeVisible()
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Sign-in slip' })).toHaveCount(0)

    await page.getByLabel('Search people').fill('nobody by this name')
    await expect(page.getByText('Nobody matches.')).toBeVisible()
    await expect(page).toHaveURL(/q=nobody/)
    await page.getByRole('button', { name: 'Clear filters' }).click()

    await page.getByRole('link', { name: 'Sam Carter' }).click()
    await expect(page.getByRole('heading', { name: 'Sam Carter' })).toBeVisible()
    await page.getByRole('button', { name: 'Change name and title' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Samuel Carter')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'Samuel Carter' })).toBeVisible()

    await page.getByRole('button', { name: 'Suspend' }).click()
    await expect(page.getByRole('alertdialog')).toContainText('They’re signed out')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Suspend' }).click()
    await expect(page.getByRole('button', { name: 'Let back in' })).toBeVisible()
    await expect(page.getByText(/suspended/)).toBeVisible()
  })

  test('should let an admin set the name and title of someone who signs in with an email', async ({
    page,
    openOtherPerson,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'naming')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const colleagueEmail = newEmail('auntie')
    await api('POST', `/workspaces/${workspaceId}/invites`, { email: colleagueEmail, roomIds: [] })
    const colleague = await openOtherPerson()
    await colleague.goto('/sign-in')
    await signInWithCode(colleague, colleagueEmail)
    await colleague.getByRole('button', { name: 'Join workspace' }).click()
    await expect(colleague).toHaveURL(/\/w\/[^/]+/)

    await page.goto(`/w/${workspaceId}/manage/people`)
    await page.getByRole('link', { name: colleagueEmail }).click()
    await page.getByRole('button', { name: 'Change name and title' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Sara Ahmed')
    await page.getByLabel('Goes by').fill('Auntie Umm Yusuf')
    await page.getByRole('textbox', { name: 'Title' }).fill('Safeguarding lead')
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(page.getByText('Sara Ahmed · goes by Auntie Umm Yusuf · Safeguarding lead')).toBeVisible()
  })

  test('should invite several people pasted at once, and keep back an address that cannot be one', async ({ page }) => {
    await signUpWithWorkspace(page, 'invites')
    await page.getByRole('link', { name: 'Manage' }).click()
    await page.getByRole('button', { name: 'Invite', exact: true }).click()

    const first = newEmail('parent-one')
    const second = newEmail('parent-two')
    await page.getByLabel('Emails').fill(`Parent One <${first}>, ${second}; someone@school`)
    await page.getByRole('button', { name: 'Send 2 invites' }).click()
    await expect(page.getByRole('dialog')).toContainText('Check someone@school')

    await page.getByLabel('Emails').fill(`Parent One <${first}>, ${second}`)
    await page.getByRole('button', { name: 'Send 2 invites' }).click()

    await expect(page.getByRole('heading', { name: 'Waiting invites · 2' })).toBeVisible()
    await expect(page.getByText(first)).toBeVisible()
    await expect(page.getByText(second)).toBeVisible()
  })

  test('should ask someone signing in with a slip to choose their own password first', async ({
    page,
    openOtherPerson,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'slip')
    const api = await apiOf(page, apiUrl)
    const { slip } = await api<{ slip: { organisation: string; username: string; password: string } }>(
      'POST',
      `/workspaces/${workspaceIdOf(page)}/managed-accounts`,
      { name: 'Ali Khan', username: `ali${unique()}` },
    )
    const pupil = await openOtherPerson()
    await pupil.goto('/sign-in')
    await pupil.getByRole('button', { name: 'Sign in with a username and password' }).click()
    await pupil.getByLabel('Organisation handle').fill(slip.organisation)
    await pupil.getByLabel('Username').fill(slip.username)
    await pupil.getByLabel('Password').fill(slip.password)
    await pupil.getByLabel('Password').press('Enter')

    await expect(pupil.getByRole('heading', { name: 'Choose your password' })).toBeVisible()
    await pupil.getByLabel('New password').fill(slip.password)
    await pupil.getByLabel('Type it again').fill(slip.password)
    await pupil.getByRole('button', { name: 'Save password' }).click()
    await expect(pupil.getByRole('alert')).toContainText('different from the one on your sign-in slip')

    await pupil.getByLabel('New password').fill('blue-kite-42')
    await pupil.getByLabel('Type it again').fill('blue-kite-42')
    await pupil.getByRole('button', { name: 'Save password' }).click()
    await expect(pupil.getByRole('heading', { name: 'Choose your password' })).toHaveCount(0)
    await expect(pupil).toHaveURL(/\/w\/[^/]+/)
  })

  test('should make a managed account an admin from the role dialog, then give it an email it signs in with', async ({
    page,
    openOtherPerson,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'managed-admin')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { userId } = await api<{ userId: string }>('POST', `/workspaces/${workspaceId}/managed-accounts`, {
      name: 'Bilal Teacher',
      username: `bilal${unique()}`,
    })

    await page.goto(`/w/${workspaceId}/manage/people/${userId}`)
    await page.getByRole('button', { name: 'Change role…' }).click()
    const roleDialog = page.getByRole('dialog', { name: 'Change Bilal Teacher’s role' })
    await expect(roleDialog.getByRole('radio', { name: /Standard user/ })).toBeChecked()
    await roleDialog.getByRole('radio', { name: /Admin/ }).click()
    // Their password changes, as other admins could have known the old one
    await expect(roleDialog.getByText('Their password changes too, so you get a new slip to give them.')).toBeVisible()
    await roleDialog.getByRole('button', { name: 'Change role' }).click()
    await expect(page.getByRole('heading', { name: 'Sign-in slip' })).toBeVisible()
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Close' }).click()
    await expect(page.getByText(/^Admin · managed account/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Make owner' })).toHaveCount(0)

    const email = newEmail('bilal')
    await page.getByRole('button', { name: 'Add an email address' }).click()
    await page.getByRole('textbox', { name: 'Email address' }).fill(email)
    await page.getByRole('dialog').getByRole('button', { name: 'Add email address' }).click()
    await expect(page.getByText(email)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Managed account' })).toHaveCount(0)

    const teacher = await openOtherPerson()
    await teacher.goto('/sign-in')
    await signInWithCode(teacher, email)
    await expect(teacher).toHaveURL(new RegExp(`/w/${workspaceId}`))
  })

  test('should open someone’s status from a room they are in, with what may stop them getting messages', async ({
    page,
  }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'status')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { room } = await api<{ room: { id: string } }>('POST', `/workspaces/${workspaceId}/rooms`, { name: 'Year 4' })
    await api('POST', `/workspaces/${workspaceId}/managed-accounts`, {
      name: 'Omar Siddiqui',
      username: `omar${unique()}`,
      roomIds: [room.id],
    })

    await page.goto(`/w/${workspaceId}/rooms/${room.id}`)
    await page.getByRole('button', { name: 'Room details' }).click()
    await page.getByRole('button', { name: 'Change Omar Siddiqui' }).click()
    await page.getByRole('menuitem', { name: 'See their status' }).click()

    await expect(page.getByRole('heading', { name: 'Omar Siddiqui' })).toBeVisible()
    const checks = page.getByRole('list', { name: 'Checks' })
    await expect(checks).toContainText('Has the app')
    await expect(checks).toContainText('Hasn’t signed in to the app on a phone')
  })

  test('should give a label to several people at once, filter by it, and reset their passwords', async ({ page }) => {
    const { apiUrl } = await signUpWithWorkspace(page, 'bulk')
    const api = await apiOf(page, apiUrl)
    const workspaceId = workspaceIdOf(page)
    const { workspaces } = await api<{ workspaces: { id: string; organisation_id: string }[] }>('GET', '/me')
    const organisationId = workspaces.find((workspace) => workspace.id === workspaceId)?.organisation_id
    await api('POST', '/labels', { organisationId, workspaceId, appliesTo: 'people', name: 'Trips' })
    for (const name of ['Ann Archer', 'Ben Bright']) {
      await api('POST', `/workspaces/${workspaceId}/managed-accounts`, { name, username: `u${unique()}` })
    }

    await page.getByRole('link', { name: 'Manage' }).click()
    await page.getByLabel('Select Ann Archer').click()
    await page.getByLabel('Select Ben Bright').click()
    await expect(page.getByRole('toolbar', { name: 'Selected people' })).toContainText('2 selected')
    await page.getByRole('button', { name: 'Change labels and rooms' }).click()

    await page.getByRole('group', { name: 'Give labels' }).getByRole('button', { name: 'Add a label' }).click()
    await page.getByRole('option', { name: 'Trips' }).click()
    await expect(page.getByRole('status')).toHaveText('Doesn’t change anyone’s rooms.')
    await page.getByRole('button', { name: 'Change 2 people' }).click()

    await page.getByLabel('Filter by label').click()
    await page.getByRole('option', { name: 'Trips' }).click()
    await expect(page).toHaveURL(/label=/)
    // The change runs in a job, which the table reads again after
    await expect(page.getByRole('link', { name: 'Ann Archer' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('link', { name: 'Ben Bright' })).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(3)

    // Both are managed accounts, so the bar offers new passwords, each on a slip
    await page.getByLabel('Select everyone shown').click()
    await page.getByRole('button', { name: 'Reset 2 passwords' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reset passwords' }).click()
    await expect(page.getByRole('heading', { name: '2 sign-in slips' })).toBeVisible()

    // The passwords show only here, so going back asks first
    await page.goBack()
    await expect(page.getByRole('alertdialog')).toContainText('Leave without the slips?')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('heading', { name: '2 sign-in slips' })).toBeVisible()
    await expect(page).toHaveURL(/\/manage\/people/)
  })
})
