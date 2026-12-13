import { expect, type Page, test } from '@playwright/test'

import { signUpWithWorkspace } from './signUp.ts'

const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`

// Calls the backend as the account open in the page, to set up what a flow starts from
const apiOf = async (page: Page, apiUrl: string) => {
  const token = await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('jalwa.accounts') ?? '{}') as {
      accounts: { userId: string; token: string }[]
      activeUserId: string
    }
    return list.accounts.find((account) => account.userId === list.activeUserId)?.token ?? ''
  })
  return async <Result>(method: 'GET' | 'POST', path: string, body?: unknown) => {
    const response = await page.request.fetch(`${apiUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      data: body,
    })
    expect(response.ok(), `${method} ${path}`).toBe(true)
    return (await response.json()) as Result
  }
}

const workspaceIdOf = (page: Page) => /\/w\/([^/]+)/.exec(page.url())?.[1] ?? ''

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

    await page.goto(`/w/${workspaceId}/manage/people`)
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
  })
})
