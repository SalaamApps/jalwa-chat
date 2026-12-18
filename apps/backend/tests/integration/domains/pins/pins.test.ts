import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import pinMessage from '../../../../src/domains/pins/pinMessage.ts'
import unpinMessage from '../../../../src/domains/pins/unpinMessage.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import InvalidIdError from '../../../../src/errors/InvalidIdError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import readAuditEvents from '../../../harness/readAuditEvents.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const member = await addTestWorkspaceMember(testDatabase.db, {
    organisationId: organisation.id,
    workspaceId: workspace.id,
  })
  const room = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [member.userId],
  })
  const jane = await loadActor(testDatabase.db, member.userId)
  const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
  const readPins = () =>
    testDatabase.db.selectFrom('sync.message_pin').select('message_id').where('room_id', '=', room.id).execute()
  return { ownerActor, jane, room, message, readPins }
}

describe('pinMessage', () => {
  it('should let an admin pin a message once, however many times it is sent', async () => {
    const { ownerActor, message, readPins } = await setUp()
    const id = makeKeyedId('message_pin', message.id)

    await run((trx) => pinMessage(trx, ownerActor, { id, messageId: message.id }))
    await run((trx) => pinMessage(trx, ownerActor, { id, messageId: message.id }))

    expect(await readPins()).toEqual([{ message_id: message.id }])
  })

  it('should refuse a member', async () => {
    const { jane, message } = await setUp()

    await expect(
      run((trx) => pinMessage(trx, jane, { id: makeKeyedId('message_pin', message.id), messageId: message.id })),
    ).rejects.toThrow(ForbiddenError)
  })

  it('should refuse an id not made from the message', async () => {
    const { ownerActor, message } = await setUp()

    await expect(
      run((trx) => pinMessage(trx, ownerActor, { id: crypto.randomUUID(), messageId: message.id })),
    ).rejects.toThrow(InvalidIdError)
  })
})

describe('unpinMessage', () => {
  it('should unpin, and change nothing when not pinned', async () => {
    const { ownerActor, message, readPins } = await setUp()
    await run((trx) =>
      pinMessage(trx, ownerActor, { id: makeKeyedId('message_pin', message.id), messageId: message.id }),
    )

    await run((trx) => unpinMessage(trx, ownerActor, { messageId: message.id }))
    await run((trx) => unpinMessage(trx, ownerActor, { messageId: message.id }))

    expect(await readPins()).toEqual([])
  })

  it('should log each pin and unpin once, however many times either is sent', async () => {
    const { ownerActor, message } = await setUp()
    const pin = () =>
      run((trx) => pinMessage(trx, ownerActor, { id: makeKeyedId('message_pin', message.id), messageId: message.id }))
    const unpin = () => run((trx) => unpinMessage(trx, ownerActor, { messageId: message.id }))

    await pin()
    await pin()
    await unpin()
    await unpin()

    const events = await readAuditEvents(testDatabase.db, message.id)
    expect(events.map((event) => event.action)).toEqual(['message.pin', 'message.unpin'])
  })
})

describe('deleting a pinned message', () => {
  it('should remove its pin', async () => {
    const { ownerActor, message, readPins } = await setUp()
    await run((trx) =>
      pinMessage(trx, ownerActor, { id: makeKeyedId('message_pin', message.id), messageId: message.id }),
    )

    await run((trx) => deleteMessage(trx, ownerActor, { messageId: message.id }))

    expect(await readPins()).toEqual([])
  })
})
