import createApp from '../../src/http/app.ts'
import createPowerSyncTokens from '../../src/infra/powersync/createPowerSyncTokens.ts'
import runJobs from '../../src/jobs/runJobs.ts'
import loadConfig from '../../src/loadConfig.ts'
import createRecordingMailer from './createRecordingMailer.ts'
import createTestStorage from './createTestStorage.ts'
import type { TestDatabase } from './setupTestDatabase.ts'
import { TEST_POWERSYNC_PRIVATE_KEY } from './testPowerSyncKey.ts'
import { TEST_SECRET_KEY } from './testSecretKey.ts'
import createTypingHub from '../../src/typing/createTypingHub.ts'
import createRecordingPushSender from './createRecordingPushSender.ts'

const TEST_SETTINGS = {
  NODE_ENV: 'test',
  SECRET_KEY: TEST_SECRET_KEY,
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'Jalwa <test@example.com>',
  S3_BUCKET: 'unused-in-tests',
  S3_ACCESS_KEY_ID: 'unused',
  S3_SECRET_ACCESS_KEY: 'unused',
  POWERSYNC_URL: 'http://localhost:8080',
}

type RequestOptions = {
  body?: unknown
  token?: string
  headers?: Record<string, string>
}

type CreateTestAppOptions = {
  settings?: Record<string, string>
}

/**
 * Builds the HTTP app over the test file's database, with a mailer that keeps emails in memory. Requests go through
 * `app.request()`, so no port is opened.
 */
const createTestApp = (testDatabase: TestDatabase, { settings = {} }: CreateTestAppOptions = {}) => {
  const config = loadConfig({ ...TEST_SETTINGS, DATABASE_URL: testDatabase.url, ...settings })
  const mailer = createRecordingMailer()
  const storage = createTestStorage()
  const powerSyncTokens = createPowerSyncTokens({ privateKey: TEST_POWERSYNC_PRIVATE_KEY, audience: 'powersync' })
  const typingHub = createTypingHub(testDatabase.db)
  const app = createApp({ config, db: testDatabase.db, mailer, storage, powerSyncTokens, typingHub })

  const request = (method: string, path: string, { body, token, headers = {} }: RequestOptions = {}) => {
    const allHeaders: Record<string, string> = { 'Content-Type': 'application/json', ...headers }
    if (token) allHeaders.Authorization = `Bearer ${token}`
    return app.request(path, {
      method,
      headers: allHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  // Goes through the same two requests the app makes, and returns the session token
  const signIn = async (email: string): Promise<string> => {
    await request('POST', '/auth/sign-in-code', { body: { email } })
    const code = mailer.findLastTo(email)?.text.slice(-6)

    const response = await request('POST', '/auth/sign-in', { body: { email, code } })
    if (response.status !== 200) throw new Error(`Signing in as ${email} failed with ${response.status}`)

    const { token } = (await response.json()) as { token: string }
    return token
  }

  // Runs every job that is due, as the worker would, until none is left
  const runDueJobs = async () => {
    const context = { db: testDatabase.db, mailer, storage, push: createRecordingPushSender().push }
    for (const lane of ['urgent', 'bulk'] as const) {
      while ((await runJobs(context, { lane, limit: 50 })) > 0) {
        // Keep going until the lane is empty
      }
    }
  }

  return { app, mailer, storage, request, signIn, runDueJobs }
}

export default createTestApp
