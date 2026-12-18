import { MemberStatus, WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import hashSecret from '../../../../src/domains/accounts/hashSecret.ts'
import signInWithPassword from '../../../../src/domains/accounts/signInWithPassword.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import resetManagedPassword from '../../../../src/domains/members/resetManagedPassword.ts'
import updateManagedProfile from '../../../../src/domains/members/updateManagedProfile.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InvalidCredentialsError from '../../../../src/errors/InvalidCredentialsError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import TooManyRequestsError from '../../../../src/errors/TooManyRequestsError.ts'
import UsernameTakenError from '../../../../src/errors/UsernameTakenError.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const created = await createTestOrganisation(testDatabase.db)
  const createAccount = (username: string, roomIds: string[] = []) =>
    run((trx) =>
      createManagedAccount(trx, created.ownerActor, {
        workspaceId: created.workspace.id,
        name: 'Ali Khan',
        username,
        roomIds,
      }),
    )
  return { ...created, createAccount }
}

describe('createManagedAccount', () => {
  it('should make an account that signs in with the slip', async () => {
    const { createAccount } = await setUp()

    const { userId, slip } = await createAccount('ali.khan')

    expect(slip.password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{2}$/)
    const { token, userId: signedInUserId } = await signInWithPassword(testDatabase.db, {
      handle: slip.organisation,
      username: 'Ali.Khan',
      password: slip.password,
    })
    expect(signedInUserId).toBe(userId)
    expect(token).toBeTruthy()
  })

  it('should store a hash of the password, never the password', async () => {
    const { createAccount } = await setUp()

    const { userId, slip } = await createAccount('hashed')

    const credential = await testDatabase.db
      .selectFrom('app.password_credential')
      .select('password_hash')
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow()
    expect(credential.password_hash).toMatch(/^\$argon2id\$/)
    expect(credential.password_hash).not.toContain(slip.password)
  })

  it('should mark the organisation membership as managed, with the username', async () => {
    const { organisation, createAccount } = await setUp()

    const { userId } = await createAccount('marked')

    const membership = await testDatabase.db
      .selectFrom('sync.organisation_member')
      .select(['managed', 'username'])
      .where('organisation_id', '=', organisation.id)
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow()
    expect(membership).toEqual({ managed: true, username: 'marked' })
  })

  it('should add the account to the rooms given', async () => {
    const { workspace, ownerActor, createAccount } = await setUp()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })

    const { userId } = await createAccount('in-room', [room.id])

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).toContain(userId)
  })

  it('should refuse a room from another workspace', async () => {
    const { createAccount } = await setUp()
    const other = await createTestOrganisation(testDatabase.db)
    const otherRoom = await createTestRoom(testDatabase.db, other.ownerActor, { workspaceId: other.workspace.id })

    await expect(createAccount('foreign-room', [otherRoom.id])).rejects.toThrow(NotFoundError)
  })

  it('should refuse a username someone in the organisation has', async () => {
    const { createAccount } = await setUp()
    await createAccount('taken')

    await expect(createAccount('Taken')).rejects.toThrow(UsernameTakenError)
  })

  it('should give a username to one of two requests that race for it', async () => {
    const { createAccount } = await setUp()

    const results = await Promise.allSettled([createAccount('racing'), createAccount('racing')])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((result) => result.status === 'rejected')?.reason).toBeInstanceOf(UsernameTakenError)
  })

  it('should allow the same username in another organisation', async () => {
    const first = await setUp()
    const second = await setUp()
    await first.createAccount('shared-name')

    await expect(second.createAccount('shared-name')).resolves.toBeDefined()
  })

  it('should refuse a workspace member', async () => {
    const { organisation, workspace } = await setUp()
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })

    await expect(
      run((trx) => createManagedAccount(trx, member.actor, { workspaceId: workspace.id, name: 'X', username: 'nope' })),
    ).rejects.toThrow(ForbiddenError)
  })
})

describe('signInWithPassword', () => {
  it('should give the same error for a wrong password, a wrong username and a wrong organisation', async () => {
    const { createAccount } = await setUp()
    const { slip } = await createAccount('same-error')

    const attempts = [
      { handle: slip.organisation, username: slip.username, password: 'wrong' },
      { handle: slip.organisation, username: 'nobody', password: slip.password },
      { handle: 'no-such-organisation', username: slip.username, password: slip.password },
    ]

    for (const attempt of attempts) {
      await expect(signInWithPassword(testDatabase.db, attempt)).rejects.toThrow(InvalidCredentialsError)
    }
  })

  it('should refuse a suspended account', async () => {
    const { createAccount, organisation } = await setUp()
    const { userId, slip } = await createAccount('suspended')
    await testDatabase.db
      .updateTable('sync.organisation_member')
      .set({ status: MemberStatus.suspended })
      .where('organisation_id', '=', organisation.id)
      .where('user_id', '=', userId)
      .execute()

    await expect(
      signInWithPassword(testDatabase.db, {
        handle: slip.organisation,
        username: slip.username,
        password: slip.password,
      }),
    ).rejects.toThrow(InvalidCredentialsError)
  })

  it('should stop guessing at one account after ten attempts', async () => {
    const { createAccount } = await setUp()
    const { slip } = await createAccount('guessed')

    for (let index = 0; index < 10; index++) {
      await signInWithPassword(testDatabase.db, {
        handle: slip.organisation,
        username: slip.username,
        password: 'wrong',
      }).catch(() => undefined)
    }

    await expect(
      signInWithPassword(testDatabase.db, {
        handle: slip.organisation,
        username: slip.username,
        password: slip.password,
      }),
    ).rejects.toThrow(TooManyRequestsError)
  })

  it('should sign in with a password Maktab Chat hashed, and store it as argon2id from then on', async () => {
    const { createAccount } = await setUp()
    const { userId, slip } = await createAccount('from-maktab')
    // Made by Maktab Chat's hashPassword for the password below
    await testDatabase.db
      .updateTable('app.password_credential')
      .set({ password_hash: 'scrypt$32768$8$3$TCcXKA9fqOQvX6t0koQJ8g==$704uWa4v8MnG5ECE3bnggAndsgnnFGC4XP4KqcrSJks=' })
      .where('user_id', '=', userId)
      .execute()
    const signIn = (password: string) =>
      signInWithPassword(testDatabase.db, { handle: slip.organisation, username: slip.username, password })

    await expect(signIn('kq7m-x3dr-pX')).rejects.toThrow(InvalidCredentialsError)
    await expect(signIn('kq7m-x3dr-ph')).resolves.toMatchObject({ userId })

    const credential = await testDatabase.db
      .selectFrom('app.password_credential')
      .select('password_hash')
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow()
    expect(credential.password_hash).toMatch(/^\$argon2id\$/)
    await expect(signIn('kq7m-x3dr-ph')).resolves.toMatchObject({ userId })
  })
})

describe('resetManagedPassword', () => {
  it('should give a new password, refuse the old one and sign the account out everywhere', async () => {
    const { organisation, ownerActor, createAccount } = await setUp()
    const { userId, slip } = await createAccount('reset')
    const { token } = await signInWithPassword(testDatabase.db, {
      handle: slip.organisation,
      username: slip.username,
      password: slip.password,
    })

    const { slip: newSlip } = await run((trx) =>
      resetManagedPassword(trx, ownerActor, { organisationId: organisation.id, userId }),
    )

    await expect(
      signInWithPassword(testDatabase.db, {
        handle: slip.organisation,
        username: slip.username,
        password: slip.password,
      }),
    ).rejects.toThrow(InvalidCredentialsError)
    await expect(
      signInWithPassword(testDatabase.db, {
        handle: newSlip.organisation,
        username: newSlip.username,
        password: newSlip.password,
      }),
    ).resolves.toBeDefined()
    const session = await testDatabase.db
      .selectFrom('app.session')
      .select('revoked_at')
      .where('token_hash', '=', hashSecret(token))
      .executeTakeFirstOrThrow()
    expect(session.revoked_at).not.toBeNull()
  })

  it('should refuse an admin of a workspace the account is not in', async () => {
    const { organisation, ownerActor, createAccount } = await setUp()
    const { userId } = await createAccount('elsewhere')
    const otherWorkspace = await testDatabase.db
      .insertInto('app.workspace')
      .values({ organisation_id: organisation.id, name: 'Other', time_zone: 'UTC' })
      .returning('id')
      .executeTakeFirstOrThrow()
    const otherAdmin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: otherWorkspace.id,
      role: WorkspaceRole.admin,
    })
    expect(ownerActor).toBeDefined()

    await expect(
      run((trx) => resetManagedPassword(trx, otherAdmin.actor, { organisationId: organisation.id, userId })),
    ).rejects.toThrow(ForbiddenError)
  })
})

describe('updateManagedProfile', () => {
  it('should change the name others see in every room, and record who changed it', async () => {
    const { organisation, workspace, ownerActor, createAccount } = await setUp()
    const room = await createTestRoom(testDatabase.db, ownerActor, { workspaceId: workspace.id })
    const { userId } = await createAccount('renamed', [room.id])

    await run((trx) =>
      updateManagedProfile(trx, ownerActor, {
        organisationId: organisation.id,
        userId,
        name: 'Ali Raza',
        title: 'Year 5',
      }),
    )

    const memberRow = await testDatabase.db
      .selectFrom('sync.room_member')
      .select(['name', 'title'])
      .where('room_id', '=', room.id)
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow()
    const audit = await testDatabase.db
      .selectFrom('app.audit_event')
      .select('actor_user_id')
      .where('action', '=', 'member.update_profile')
      .where('subject_id', '=', userId)
      .executeTakeFirstOrThrow()
    expect(memberRow).toEqual({ name: 'Ali Raza', title: 'Year 5' })
    expect(audit.actor_user_id).toBe(ownerActor.userId)
  })

  it('should refuse an admin of a workspace the account is not in', async () => {
    const { organisation, createAccount } = await setUp()
    const { userId } = await createAccount('elsewhere-name')
    const otherWorkspace = await testDatabase.db
      .insertInto('app.workspace')
      .values({ organisation_id: organisation.id, name: 'Other', time_zone: 'UTC' })
      .returning('id')
      .executeTakeFirstOrThrow()
    const otherAdmin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: otherWorkspace.id,
      role: WorkspaceRole.admin,
    })

    await expect(
      run((trx) =>
        updateManagedProfile(trx, otherAdmin.actor, { organisationId: organisation.id, userId, name: 'Someone' }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should not rename an account the organisation does not manage', async () => {
    const { organisation, workspace, ownerActor } = await setUp()
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })

    await expect(
      run((trx) =>
        updateManagedProfile(trx, ownerActor, { organisationId: organisation.id, userId: member.userId, name: 'X' }),
      ),
    ).rejects.toThrow(NotFoundError)
  })
})
