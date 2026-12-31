import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import createSession from '../../../../src/domains/accounts/createSession.ts'
import deleteAccount from '../../../../src/domains/accounts/deleteAccount.ts'
import findSessionByToken from '../../../../src/domains/accounts/findSessionByToken.ts'
import createManagedAccount from '../../../../src/domains/members/createManagedAccount.ts'
import linkAccount from '../../../../src/domains/members/linkAccount.ts'
import addOwner from '../../../../src/domains/organisations/addOwner.ts'
import setSupportPushes from '../../../../src/domains/workspaces/setSupportPushes.ts'
import LastOwnerError from '../../../../src/errors/LastOwnerError.ts'
import ManagedAccountError from '../../../../src/errors/ManagedAccountError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import readRoomState from '../../../harness/readRoomState.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

describe('deleteAccount', () => {
  it('should take the person out of everything, end their sessions and remove their name, keeping their messages', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })
    const actor = await loadActor(testDatabase.db, member.userId)
    const message = await postTestMessage(testDatabase.db, actor, { roomId: room.id, content: 'Goodbye' })
    const token = await createSession(testDatabase.db, member.userId)

    await run((trx) => deleteAccount(trx, actor))

    const user = await testDatabase.db
      .selectFrom('app.user')
      .selectAll()
      .where('id', '=', member.userId)
      .executeTakeFirstOrThrow()
    expect(user).toMatchObject({ email: null, name: null })
    expect(user.deleted_at).toBeInstanceOf(Date)
    expect(await findSessionByToken(testDatabase.db, token)).toBeNull()
    expect((await loadActor(testDatabase.db, member.userId)).organisations.size).toBe(0)
    const state = await readRoomState(testDatabase.db, room.id)
    expect(state.members.find((row) => row.user_id === member.userId)).toMatchObject({ name: null })
    expect(state.leftMemberIds).toContain(member.userId)
    const kept = await testDatabase.db
      .selectFrom('sync.message')
      .select('content')
      .where('id', '=', message.id)
      .executeTakeFirstOrThrow()
    expect(kept.content).toBe('Goodbye')
  })

  it('should delete an admin whose support pushes are off', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const admin = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    await run((trx) =>
      setSupportPushes(trx, ownerActor, { workspaceId: workspace.id, userId: admin.userId, on: false }),
    )

    await run((trx) => deleteAccount(trx, admin.actor))

    const rows = await testDatabase.db
      .selectFrom('app.support_push_off')
      .select('user_id')
      .where('user_id', '=', admin.userId)
      .execute()
    expect(rows).toEqual([])
  })

  it('should take a main account linked accounts out of its rooms', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const pupil = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const parent = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [pupil.userId],
    })
    await run((trx) =>
      linkAccount(trx, ownerActor, {
        workspaceId: workspace.id,
        linkedUserId: pupil.userId,
        mainUserId: parent.userId,
      }),
    )

    await run(async (trx) => deleteAccount(trx, await loadActor(trx, parent.userId)))

    expect((await readRoomState(testDatabase.db, room.id)).activeMemberIds).not.toContain(pupil.userId)
  })

  it('should refuse the last owner of an organisation, and allow an owner once another exists', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)

    await expect(run((trx) => deleteAccount(trx, ownerActor))).rejects.toThrow(LastOwnerError)

    const second = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await run((trx) => addOwner(trx, ownerActor, { organisationId: organisation.id, userId: second.userId }))
    await run(async (trx) => deleteAccount(trx, await loadActor(trx, ownerActor.userId)))

    const deleted = await testDatabase.db
      .selectFrom('app.user')
      .select('deleted_at')
      .where('id', '=', ownerActor.userId)
      .executeTakeFirstOrThrow()
    expect(deleted.deleted_at).toBeInstanceOf(Date)
  })

  it('should refuse a managed account', async () => {
    const { workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const { userId } = await run((trx) =>
      createManagedAccount(trx, ownerActor, { workspaceId: workspace.id, name: 'Pupil', username: 'pupil' }),
    )

    await expect(run(async (trx) => deleteAccount(trx, await loadActor(trx, userId)))).rejects.toThrow(
      ManagedAccountError,
    )
  })

  it('should free the email address for a new account', async () => {
    const { organisation, workspace } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const { email } = await testDatabase.db
      .selectFrom('app.user')
      .select('email')
      .where('id', '=', member.userId)
      .executeTakeFirstOrThrow()

    await run(async (trx) => deleteAccount(trx, await loadActor(trx, member.userId)))

    await expect(testDatabase.db.insertInto('app.user').values({ email }).execute()).resolves.toBeDefined()
  })
})
