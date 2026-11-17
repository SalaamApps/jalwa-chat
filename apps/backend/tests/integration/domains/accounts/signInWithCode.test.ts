import { describe, expect, it } from 'vitest'

import hashSecret from '../../../../src/domains/accounts/hashSecret.ts'
import requestSignInCode from '../../../../src/domains/accounts/requestSignInCode.ts'
import signInWithCode from '../../../../src/domains/accounts/signInWithCode.ts'
import InvalidSignInCodeError from '../../../../src/errors/InvalidSignInCodeError.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const requestCode = async (email: string): Promise<string> => {
  const mailer = createRecordingMailer()
  await requestSignInCode(testDatabase.db, mailer, { email })
  return mailer.findLastTo(email)?.text.slice(-6) ?? ''
}

const wrongCodeFor = (code: string): string => (code === '000000' ? '000001' : '000000')

describe('signInWithCode', () => {
  it('should make an account and a session on the first sign-in', async () => {
    const code = await requestCode('new@example.com')

    const { token, user } = await signInWithCode(testDatabase.db, { email: 'new@example.com', code })

    expect(user.email).toBe('new@example.com')
    const session = await testDatabase.db
      .selectFrom('app.session')
      .selectAll()
      .where('token_hash', '=', hashSecret(token))
      .executeTakeFirstOrThrow()
    expect(session.user_id).toBe(user.id)
  })

  it('should sign in to the same account the second time', async () => {
    const first = await signInWithCode(testDatabase.db, {
      email: 'again@example.com',
      code: await requestCode('again@example.com'),
    })

    const second = await signInWithCode(testDatabase.db, {
      email: 'AGAIN@example.com',
      code: await requestCode('again@example.com'),
    })

    expect(second.user.id).toBe(first.user.id)
    expect(second.token).not.toBe(first.token)
  })

  it('should refuse a wrong code', async () => {
    const code = await requestCode('wrong@example.com')

    await expect(
      signInWithCode(testDatabase.db, { email: 'wrong@example.com', code: wrongCodeFor(code) }),
    ).rejects.toThrow(InvalidSignInCodeError)
  })

  it('should refuse an address that never asked for a code', async () => {
    await expect(signInWithCode(testDatabase.db, { email: 'never@example.com', code: '123456' })).rejects.toThrow(
      InvalidSignInCodeError,
    )
  })

  it('should refuse a code used once already', async () => {
    const code = await requestCode('reuse@example.com')
    await signInWithCode(testDatabase.db, { email: 'reuse@example.com', code })

    await expect(signInWithCode(testDatabase.db, { email: 'reuse@example.com', code })).rejects.toThrow(
      InvalidSignInCodeError,
    )
  })

  it('should give one session when the same code is sent twice at once', async () => {
    const code = await requestCode('race@example.com')

    const results = await Promise.allSettled([
      signInWithCode(testDatabase.db, { email: 'race@example.com', code }),
      signInWithCode(testDatabase.db, { email: 'race@example.com', code }),
    ])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  })

  it('should refuse an expired code', async () => {
    const code = await requestCode('expired@example.com')
    await testDatabase.db
      .updateTable('app.sign_in_code')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where('email', '=', 'expired@example.com')
      .execute()

    await expect(signInWithCode(testDatabase.db, { email: 'expired@example.com', code })).rejects.toThrow(
      InvalidSignInCodeError,
    )
  })

  it('should refuse an older code once a newer one was sent', async () => {
    const olderCode = await requestCode('newer@example.com')
    const newerCode = await requestCode('newer@example.com')
    if (olderCode === newerCode) return

    await expect(signInWithCode(testDatabase.db, { email: 'newer@example.com', code: olderCode })).rejects.toThrow(
      InvalidSignInCodeError,
    )
  })

  it('should refuse even the right code after five wrong guesses', async () => {
    const code = await requestCode('guessing@example.com')
    for (let index = 0; index < 5; index++) {
      await signInWithCode(testDatabase.db, { email: 'guessing@example.com', code: wrongCodeFor(code) }).catch(
        () => undefined,
      )
    }

    await expect(signInWithCode(testDatabase.db, { email: 'guessing@example.com', code })).rejects.toThrow(
      InvalidSignInCodeError,
    )
  })

  it('should refuse a deleted account', async () => {
    const { user } = await signInWithCode(testDatabase.db, {
      email: 'deleted@example.com',
      code: await requestCode('deleted@example.com'),
    })
    await testDatabase.db.updateTable('app.user').set({ deleted_at: new Date() }).where('id', '=', user.id).execute()

    await expect(
      signInWithCode(testDatabase.db, { email: 'deleted@example.com', code: await requestCode('deleted@example.com') }),
    ).rejects.toThrow(InvalidSignInCodeError)
  })
})
