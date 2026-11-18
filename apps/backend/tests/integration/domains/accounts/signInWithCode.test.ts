import { afterEach, describe, expect, it, vi } from 'vitest'

import hashSecret from '../../../../src/domains/accounts/hashSecret.ts'
import requestSignInCode from '../../../../src/domains/accounts/requestSignInCode.ts'
import signInWithCode from '../../../../src/domains/accounts/signInWithCode.ts'
import InvalidSignInCodeError from '../../../../src/errors/InvalidSignInCodeError.ts'
import TooManyRequestsError from '../../../../src/errors/TooManyRequestsError.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'
import { TEST_SECRET_KEY } from '../../../harness/testSecretKey.ts'

const testDatabase = setupTestDatabase()

const requestCode = async (email: string): Promise<string> => {
  const mailer = createRecordingMailer()
  await requestSignInCode(testDatabase.db, mailer, { email, secretKey: TEST_SECRET_KEY })
  return mailer.findLastTo(email)?.text.slice(-6) ?? ''
}

const signIn = (email: string, code: string) =>
  signInWithCode(testDatabase.db, { email, code, secretKey: TEST_SECRET_KEY })

afterEach(() => {
  vi.useRealTimers()
})

const wrongCodeFor = (code: string): string => (code === '000000' ? '000001' : '000000')

describe('signInWithCode', () => {
  it('should make an account and a session on the first sign-in', async () => {
    const code = await requestCode('new@example.com')

    const { token, user } = await signIn('new@example.com', code)

    expect(user.email).toBe('new@example.com')
    const session = await testDatabase.db
      .selectFrom('app.session')
      .selectAll()
      .where('token_hash', '=', hashSecret(token))
      .executeTakeFirstOrThrow()
    expect(session.user_id).toBe(user.id)
  })

  it('should sign in to the same account the second time', async () => {
    const first = await signIn('again@example.com', await requestCode('again@example.com'))

    const second = await signIn('AGAIN@example.com', await requestCode('again@example.com'))

    expect(second.user.id).toBe(first.user.id)
    expect(second.token).not.toBe(first.token)
  })

  it('should refuse a wrong code', async () => {
    const code = await requestCode('wrong@example.com')

    await expect(signIn('wrong@example.com', wrongCodeFor(code))).rejects.toThrow(InvalidSignInCodeError)
  })

  it('should refuse an address that never asked for a code', async () => {
    await expect(signIn('never@example.com', '123456')).rejects.toThrow(InvalidSignInCodeError)
  })

  it('should refuse a code used once already', async () => {
    const code = await requestCode('reuse@example.com')
    await signIn('reuse@example.com', code)

    await expect(signIn('reuse@example.com', code)).rejects.toThrow(InvalidSignInCodeError)
  })

  it('should give one session when the same code is sent twice at once', async () => {
    const code = await requestCode('race@example.com')

    const results = await Promise.allSettled([signIn('race@example.com', code), signIn('race@example.com', code)])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  })

  it('should refuse an expired code', async () => {
    const code = await requestCode('expired@example.com')
    await testDatabase.db
      .updateTable('app.sign_in_code')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where('email', '=', 'expired@example.com')
      .execute()

    await expect(signIn('expired@example.com', code)).rejects.toThrow(InvalidSignInCodeError)
  })

  it('should keep an earlier code working after a newer one is sent, so someone else cannot cancel it', async () => {
    const earlierCode = await requestCode('earlier@example.com')
    await requestCode('earlier@example.com')

    const { user } = await signIn('earlier@example.com', earlierCode)

    expect(user.email).toBe('earlier@example.com')
  })

  it('should refuse a code sent to another address', async () => {
    const code = await requestCode('owner-of-code@example.com')
    await requestCode('someone-else@example.com')

    await expect(signIn('someone-else@example.com', code)).rejects.toThrow(InvalidSignInCodeError)
  })

  it('should refuse even the right code after ten attempts at one address', async () => {
    const code = await requestCode('guessing@example.com')
    for (let index = 0; index < 10; index++) {
      await signIn('guessing@example.com', wrongCodeFor(code)).catch(() => undefined)
    }

    await expect(signIn('guessing@example.com', code)).rejects.toThrow(TooManyRequestsError)
  })

  it('should refuse even the right code after thirty attempts at one address in a day', async () => {
    const startOfDay = new Date()
    startOfDay.setUTCHours(1, 0, 0, 0)
    for (let window = 0; window < 3; window++) {
      vi.setSystemTime(startOfDay.getTime() + window * 15 * 60 * 1000)
      for (let index = 0; index < 10; index++) {
        await signIn('patient-guessing@example.com', '000000').catch(() => undefined)
      }
    }

    vi.setSystemTime(startOfDay.getTime() + 3 * 15 * 60 * 1000)
    const code = await requestCode('patient-guessing@example.com')

    await expect(signIn('patient-guessing@example.com', code)).rejects.toThrow(TooManyRequestsError)
  })

  it('should check no more than ten of many guesses sent at once', async () => {
    const code = await requestCode('parallel@example.com')

    const results = await Promise.allSettled(
      Array.from({ length: 30 }, () => signIn('parallel@example.com', wrongCodeFor(code))),
    )

    const checked = results.filter(
      (result) => result.status === 'rejected' && result.reason instanceof InvalidSignInCodeError,
    )
    expect(checked).toHaveLength(10)
  })

  it('should not store anything that reveals the code without the secret key', async () => {
    const code = await requestCode('hmac@example.com')

    const row = await testDatabase.db
      .selectFrom('app.sign_in_code')
      .select('code_hash')
      .where('email', '=', 'hmac@example.com')
      .executeTakeFirstOrThrow()

    expect(row.code_hash).not.toBe(hashSecret(`hmac@example.com:${code}`))
  })

  it('should refuse a deleted account', async () => {
    const { user } = await signIn('deleted@example.com', await requestCode('deleted@example.com'))
    await testDatabase.db.updateTable('app.user').set({ deleted_at: new Date() }).where('id', '=', user.id).execute()

    await expect(signIn('deleted@example.com', await requestCode('deleted@example.com'))).rejects.toThrow(
      InvalidSignInCodeError,
    )
  })
})
