import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import chooseOwnPassword from '../../../../src/domains/accounts/chooseOwnPassword.ts'
import hashSecret from '../../../../src/domains/accounts/hashSecret.ts'
import signInWithPassword from '../../../../src/domains/accounts/signInWithPassword.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import resetManagedPassword from '../../../../src/domains/members/resetManagedPassword.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InvalidCredentialsError from '../../../../src/errors/InvalidCredentialsError.ts'
import SameAsSlipPasswordError from '../../../../src/errors/SameAsSlipPasswordError.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const { userId, slip } = await run((trx) =>
    createManagedAccount(trx, ownerActor, { workspaceId: workspace.id, name: 'Ali Khan', username: 'ali' }),
  )
  const signIn = async (password: string) => {
    const { token } = await signInWithPassword(testDatabase.db, {
      handle: slip.organisation,
      username: 'ali',
      password,
    })
    return testDatabase.db
      .selectFrom('app.session')
      .select('id')
      .where('token_hash', '=', hashSecret(token))
      .executeTakeFirstOrThrow()
  }
  const mustChange = async () =>
    (
      await testDatabase.db
        .selectFrom('app.password_credential')
        .select('must_change')
        .where('user_id', '=', userId)
        .executeTakeFirstOrThrow()
    ).must_change
  return { organisation, ownerActor, userId, slip, signIn, mustChange }
}

describe('chooseOwnPassword', () => {
  it('should replace the slip password once, keep this session and sign out the others', async () => {
    const { userId, slip, signIn, mustChange } = await setUp()
    const other = await signIn(slip.password)
    const current = await signIn(slip.password)

    expect(await mustChange()).toBe(true)

    await run((trx) => chooseOwnPassword(trx, { userId, sessionId: current.id, password: 'blue-kite-42' }))

    expect(await mustChange()).toBe(false)
    const sessions = await testDatabase.db
      .selectFrom('app.session')
      .select(['id', 'revoked_at'])
      .where('user_id', '=', userId)
      .execute()
    expect(sessions.find((session) => session.id === current.id)?.revoked_at).toBeNull()
    expect(sessions.find((session) => session.id === other.id)?.revoked_at).not.toBeNull()
    await expect(signIn(slip.password)).rejects.toThrow(InvalidCredentialsError)
    await expect(signIn('blue-kite-42')).resolves.toBeTruthy()
    // Chosen once, it can't be changed this way again
    await expect(
      run((trx) => chooseOwnPassword(trx, { userId, sessionId: current.id, password: 'green-kite-42' })),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should refuse the password on the slip', async () => {
    const { userId, slip, signIn } = await setUp()
    const session = await signIn(slip.password)

    await expect(
      run((trx) => chooseOwnPassword(trx, { userId, sessionId: session.id, password: slip.password })),
    ).rejects.toThrow(SameAsSlipPasswordError)
  })

  it('should ask for a new one again after an admin resets it', async () => {
    const { organisation, ownerActor, userId, slip, signIn, mustChange } = await setUp()
    const session = await signIn(slip.password)
    await run((trx) => chooseOwnPassword(trx, { userId, sessionId: session.id, password: 'blue-kite-42' }))

    await run((trx) => resetManagedPassword(trx, ownerActor, { organisationId: organisation.id, userId }))

    expect(await mustChange()).toBe(true)
  })
})
