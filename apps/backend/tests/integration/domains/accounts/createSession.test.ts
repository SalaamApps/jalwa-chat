import { describe, expect, it } from 'vitest'

import createSession from '../../../../src/domains/accounts/createSession.ts'
import removeRoomMember from '../../../../src/domains/rooms/removeRoomMember.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const readSignIn = async (userId: string, roomId: string) => {
  const user = await testDatabase.db
    .selectFrom('app.user')
    .select('first_signed_in_at')
    .where('id', '=', userId)
    .executeTakeFirstOrThrow()
  const member = await testDatabase.db
    .selectFrom('sync.room_member')
    .select('has_signed_in')
    .where('room_id', '=', roomId)
    .where('user_id', '=', userId)
    .executeTakeFirstOrThrow()
  return { firstSignedInAt: user.first_signed_in_at, hasSignedIn: member.has_signed_in }
}

describe('createSession', () => {
  it('should mark a person as signed in in their rooms on their first sign-in only', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })
    expect(await readSignIn(member.userId, room.id)).toEqual({ firstSignedInAt: null, hasSignedIn: false })

    await createSession(testDatabase.db, member.userId)
    const first = await readSignIn(member.userId, room.id)
    await createSession(testDatabase.db, member.userId)

    expect(first.hasSignedIn).toBe(true)
    expect(first.firstSignedInAt).toBeInstanceOf(Date)
    expect(await readSignIn(member.userId, room.id)).toEqual(first)
  })

  it('should mark someone who signed in already as signed in when they join a room', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    await createSession(testDatabase.db, member.userId)

    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })

    expect((await readSignIn(member.userId, room.id)).hasSignedIn).toBe(true)
  })

  it('should leave the rows of rooms they have left alone', async () => {
    const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
    const member = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
    })
    const room = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [member.userId],
    })
    await testDatabase.db
      .transaction()
      .execute((trx) => removeRoomMember(trx, ownerActor, { roomId: room.id, userId: member.userId }))

    await createSession(testDatabase.db, member.userId)

    expect((await readSignIn(member.userId, room.id)).hasSignedIn).toBe(false)
  })
})
