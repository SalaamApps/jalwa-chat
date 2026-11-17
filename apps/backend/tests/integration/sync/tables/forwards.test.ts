import { describe, expect, it } from 'vitest'

import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestDevice, { put } from '../../../harness/crudEntries.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const setUp = async () => {
  const context = await setUpRoomWithMembers(testDatabase.db)
  const target = await createTestRoom(testDatabase.db, context.ownerActor, {
    workspaceId: context.workspace.id,
    memberUserIds: [context.jane.userId],
    name: 'Parents',
  })
  const { default: loadActor } = await import('../../../../src/permissions/loadActor.ts')
  const jane = await loadActor(testDatabase.db, context.jane.userId)
  const janeDevice = createTestDevice(testDatabase, jane)
  const originalId = crypto.randomUUID()
  await createTestDevice(testDatabase, context.ownerActor).send([
    put('message', originalId, {
      room_id: context.room.id,
      content: 'Trip on Friday',
      client_created_at: new Date().toISOString(),
    }),
  ])

  const forwardTransaction = (content = 'Trip on Friday', copyId = crypto.randomUUID()) => [
    put('message', copyId, { room_id: target.id, content, client_created_at: new Date().toISOString() }),
    put('message_forward', crypto.randomUUID(), { message_id: copyId, original_message_id: originalId }),
  ]

  return { ...context, target, janeDevice, originalId, forwardTransaction }
}

describe('forward uploads', () => {
  it('should forward with a copy and a forward row in one transaction', async () => {
    const { ownerActor, target, janeDevice, originalId, forwardTransaction } = await setUp()
    const copyId = crypto.randomUUID()

    const result = await janeDevice.send(forwardTransaction('Trip on Friday', copyId))

    expect(result.applied).toBe(1)
    const forward = await testDatabase.db
      .selectFrom('sync.message_forward')
      .selectAll()
      .where('message_id', '=', copyId)
      .executeTakeFirstOrThrow()
    expect(forward).toMatchObject({
      room_id: target.id,
      original_message_id: originalId,
      original_author_user_id: ownerActor.userId,
    })
  })

  it('should reject a copy whose text was changed, as a forged forward', async () => {
    const { janeDevice, forwardTransaction } = await setUp()

    await janeDevice.send(forwardTransaction('Trip cancelled'))

    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'forward_mismatch',
      'forward_mismatch',
    ])
  })

  it('should reject a forward row without its copy in the same transaction', async () => {
    const { janeDevice, originalId } = await setUp()

    await janeDevice.send([
      put('message_forward', crypto.randomUUID(), { message_id: crypto.randomUUID(), original_message_id: originalId }),
    ])

    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['parent_missing'])
  })

  it('should reject forwarding into another organisation', async () => {
    const { ownerActor, originalId } = await setUp()
    const other = await createTestOrganisation(testDatabase.db, { ownerUserId: ownerActor.userId })
    const { default: loadActor } = await import('../../../../src/permissions/loadActor.ts')
    const owner = await loadActor(testDatabase.db, ownerActor.userId)
    const elsewhere = await createTestRoom(testDatabase.db, owner, { workspaceId: other.workspace.id })
    const ownerDevice = createTestDevice(testDatabase, owner)
    const copyId = crypto.randomUUID()

    await ownerDevice.send([
      put('message', copyId, {
        room_id: elsewhere.id,
        content: 'Trip on Friday',
        client_created_at: new Date().toISOString(),
      }),
      put('message_forward', crypto.randomUUID(), { message_id: copyId, original_message_id: originalId }),
    ])

    expect((await ownerDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'forward_not_allowed',
      'forward_not_allowed',
    ])
  })
})
