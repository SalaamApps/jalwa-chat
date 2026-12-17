import { expect, type Page } from '@playwright/test'

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000'
const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025'

// An address no earlier run used, so each flow starts as a new person
export const newEmail = (name: string) => `web-${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@jalwa.test`

// Up to 10 s, as the email queue is slower while every flow signs people up at once
const CODE_WAIT_ATTEMPTS = 40

// Only the code's email, as an invite to the same address can land after it
export const codeSentTo = async (email: string, subject = 'sign-in code') => {
  for (let attempt = 0; attempt < CODE_WAIT_ATTEMPTS; attempt++) {
    const search = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email} subject:"${subject}"`)}&limit=1`,
    )
    const { messages } = (await search.json()) as { messages: { Snippet: string }[] }
    const code = /\b(\d{6})\b/.exec(messages[0]?.Snippet ?? '')?.[1]
    if (code) return code
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`No ${subject} email reached ${email}`)
}

// Signs in on the page shown, with the code Mailpit caught
export const signInWithCode = async (page: Page, email: string) => {
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Email me a code' }).click()
  await expect(page.getByLabel('Code')).toBeVisible()
  await page.getByLabel('Code').fill(await codeSentTo(email))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

// From the start page, an organisation of their own, opening its first workspace
export const createOrganisation = async (page: Page, email: string, workspaceName = 'Staff') => {
  const handle = email.split('@')[0]?.replace(/[^a-z0-9-]/g, '-') ?? 'school'
  await page.getByLabel('Organisation name').fill(`${handle} school`)
  await page.getByLabel('Handle').fill(handle.slice(0, 40))
  await page.getByLabel('First workspace').fill(workspaceName)
  await page.getByRole('button', { name: 'Create organisation' }).click()
  await expect(page).toHaveURL(/\/w\/[^/]+$/)
}

// A new person with an organisation of their own, on its first workspace
export const signUpWithWorkspace = async (page: Page, name: string, workspaceName = 'Staff') => {
  const email = newEmail(name)
  await page.goto('/sign-in')
  await signInWithCode(page, email)
  await expect(page).toHaveURL(/\/start$/)
  await createOrganisation(page, email, workspaceName)
  return { email, apiUrl: API_URL }
}
