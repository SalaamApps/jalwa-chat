import { WorkspaceRole } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import forwardMessage from '../../../../src/domains/forwarding/forwardMessage.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import editMessage from '../../../../src/domains/messages/editMessage.ts'
import openSupportConversation from '../../../../src/domains/support/openSupportConversation.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

const readMentions = (messageId: string) =>
  testDatabase.db
    .selectFrom('app.mention')
    .select(['user_id', 'important'])
    .where('message_id', '=', messageId)
    .orderBy('user_id')
    .execute()

describe('mentions', () => {
  it('should record everyone once for an @important from an admin', async () => {
    const { ownerActor, room, jane } = await setUpRoomWithMembers(testDatabase.db)

    const message = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: `<!important> Trip forms due, <@${jane.userId}>`,
    })

    expect(message.content).toBe(`<!important> Trip forms due, <@${jane.userId}>`)
    expect(await readMentions(message.id)).toEqual([{ user_id: null, important: true }])
  })

  it('should turn @all from a member into text, and record only people in the room', async () => {
    const { room, jane, sam, olly } = await setUpRoomWithMembers(testDatabase.db)

    const message = await postTestMessage(testDatabase.db, jane, {
      roomId: room.id,
      content: `<!all> <@${sam.userId}> <@${olly.userId}> <@${jane.userId}>`,
    })

    expect(message.content).toBe(`@all <@${sam.userId}> <@${olly.userId}> <@${jane.userId}>`)
    expect(await readMentions(message.id)).toEqual([{ user_id: sam.userId, important: false }])
  })

  it('should record any admin named in a support conversation, though not in the room, and nobody else outside it', async () => {
    const { organisation, workspace, room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const ali = await addTestWorkspaceMember(testDatabase.db, {
      organisationId: organisation.id,
      workspaceId: workspace.id,
      role: WorkspaceRole.admin,
    })
    const support = await run((trx) => openSupportConversation(trx, jane, { workspaceId: workspace.id }))
    const currentJane = await loadActor(testDatabase.db, jane.userId)

    const inSupport = await postTestMessage(testDatabase.db, currentJane, {
      roomId: support.id,
      content: `<@${ali.userId}> <@${sam.userId}>`,
    })
    const inRoom = await postTestMessage(testDatabase.db, currentJane, { roomId: room.id, content: `<@${ali.userId}>` })

    expect(await readMentions(inSupport.id)).toEqual([{ user_id: ali.userId, important: false }])
    expect(await readMentions(inRoom.id)).toEqual([])
  })

  it('should record mentions again on an edit, and drop them on a delete', async () => {
    const { room, jane, sam } = await setUpRoomWithMembers(testDatabase.db)
    const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Hello' })
    const editedAt = new Date()

    await run((trx) =>
      editMessage(trx, jane, { messageId: message.id, content: `Hello <@${sam.userId}>`, editedAt, editBaseAt: null }),
    )
    expect(await readMentions(message.id)).toEqual([{ user_id: sam.userId, important: false }])

    await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))
    expect(await readMentions(message.id)).toEqual([])
  })

  it('should forward a copy that mentions nobody', async () => {
    const { ownerActor, workspace, room, jane } = await setUpRoomWithMembers(testDatabase.db)
    const other = await createTestRoom(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      memberUserIds: [jane.userId],
    })
    const source = await postTestMessage(testDatabase.db, ownerActor, {
      roomId: room.id,
      content: `<!all> see <@${jane.userId}>`,
    })

    const copy = await run((trx) =>
      forwardMessage(trx, ownerActor, {
        messageId: crypto.randomUUID(),
        forwardId: crypto.randomUUID(),
        sourceMessageId: source.id,
        roomId: other.id,
        clientCreatedAt: new Date(),
      }),
    )

    const copyId = copy.message_id
    const stored = await testDatabase.db
      .selectFrom('sync.message')
      .select('content')
      .where('id', '=', copyId)
      .executeTakeFirstOrThrow()
    expect(stored.content).toBe(`@all see <@${jane.userId}>`)
    expect(await readMentions(copyId)).toEqual([])
  })
})
