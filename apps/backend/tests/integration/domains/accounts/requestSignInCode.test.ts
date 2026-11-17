import { describe, expect, it } from 'vitest'

import requestSignInCode from '../../../../src/domains/accounts/requestSignInCode.ts'
import TooManyRequestsError from '../../../../src/errors/TooManyRequestsError.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'
import { TEST_SECRET_KEY } from '../../../harness/testSecretKey.ts'

const testDatabase = setupTestDatabase()

describe('requestSignInCode', () => {
  it('should email a six-digit code', async () => {
    const mailer = createRecordingMailer()

    await requestSignInCode(testDatabase.db, mailer, { email: 'code@example.com', secretKey: TEST_SECRET_KEY })

    expect(mailer.findLastTo('code@example.com')?.text).toMatch(/^Your code is \d{6}$/)
  })

  it('should store only a hash of the code', async () => {
    const mailer = createRecordingMailer()
    await requestSignInCode(testDatabase.db, mailer, { email: 'hash@example.com', secretKey: TEST_SECRET_KEY })
    const code = mailer.findLastTo('hash@example.com')?.text.slice(-6) ?? ''

    const row = await testDatabase.db
      .selectFrom('app.sign_in_code')
      .selectAll()
      .where('email', '=', 'hash@example.com')
      .executeTakeFirstOrThrow()

    expect(row.code_hash).not.toContain(code)
    expect(row.code_hash).toHaveLength(64)
  })

  it('should treat addresses that differ only in case and spaces as one', async () => {
    const mailer = createRecordingMailer()

    await requestSignInCode(testDatabase.db, mailer, { email: '  Mixed.Case@Example.com ', secretKey: TEST_SECRET_KEY })

    expect(mailer.findLastTo('mixed.case@example.com')).toBeDefined()
  })

  it('should refuse a sixth request for the same address within 15 minutes', async () => {
    const mailer = createRecordingMailer()

    for (let index = 0; index < 5; index++) {
      await requestSignInCode(testDatabase.db, mailer, { email: 'limited@example.com', secretKey: TEST_SECRET_KEY })
    }

    await expect(
      requestSignInCode(testDatabase.db, mailer, { email: 'Limited@example.com', secretKey: TEST_SECRET_KEY }),
    ).rejects.toThrow(TooManyRequestsError)
    expect(mailer.sent).toHaveLength(5)
  })
})
