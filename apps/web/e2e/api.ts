import { expect, type Page } from '@playwright/test'

// Calls the backend as the account open in the page, to set up what a flow starts from
export const apiOf = async (page: Page, apiUrl: string) => {
  const token = await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('jalwa.accounts') ?? '{}') as {
      accounts: { userId: string; token: string }[]
      activeUserId: string
    }
    return list.accounts.find((account) => account.userId === list.activeUserId)?.token ?? ''
  })
  return async <Result>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) => {
    const response = await page.request.fetch(`${apiUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      data: body,
    })
    expect(response.ok(), `${method} ${path}`).toBe(true)
    return (response.status() === 204 ? null : await response.json()) as Result
  }
}

export const workspaceIdOf = (page: Page) => /\/w\/([^/]+)/.exec(page.url())?.[1] ?? ''
