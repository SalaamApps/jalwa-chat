import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { MessageRevisionReason } from '@jalwa/shared/messages'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { describe, expect, it } from 'vitest'

import requestFileUpload from '../../../../src/domains/files/requestFileUpload.ts'
import removeMessages from '../../../../src/domains/messages/removeMessages.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import createTestDevice, { put, remove } from '../../../harness/crudEntries.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()
const storage = createTestStorage()

const setUp = async () => {
  const context = await setUpRoomWithMembers(testDatabase.db)
  const janeDevice = createTestDevice(testDatabase, context.jane, { storage })
  const samDevice = createTestDevice(testDatabase, context.sam, { storage })

  const uploadedFile = async (actor: Actor) => {
    const fileId = crypto.randomUUID()
    const { uploadUrl } = await testDatabase.db.transaction().execute((trx) =>
      requestFileUpload(trx, actor, storage, {
        fileId,
        organisationId: context.organisation.id,
        contentType: 'audio/aac',
        sizeBytes: 5,
      }),
    )
    await fetch(uploadUrl, { method: 'PUT', body: 'audio', headers: { 'content-type': 'audio/aac' } })
    return fileId
  }

  const message = (id: string, extra: Record<string, unknown> = {}) =>
    put('message', id, { room_id: context.room.id, content: '', client_created_at: new Date().toISOString(), ...extra })

  const audio = async (messageId: string, { kind = 'audio', position = 0 } = {}) =>
    put('attachment', crypto.randomUUID(), {
      message_id: messageId,
      stored_file_id: await uploadedFile(context.jane),
      position,
      kind,
      name: 'Voice note.aac',
    })

  // Jane's voice note, or another file, answering a message
  const janeReplies = async (replyToMessageId: string, kind = 'audio') => {
    const messageId = crypto.randomUUID()
    await janeDevice.send([
      message(messageId, { reply_to_message_id: replyToMessageId }),
      await audio(messageId, { kind }),
    ])
    return messageId
  }

  const waiting = () =>
    testDatabase.db
      .selectFrom('sync.unheard_voice_note')
      .select(['user_id', 'message_id', 'room_id'])
      .where('room_id', '=', context.room.id)
      .execute()

  return { ...context, janeDevice, samDevice, message, audio, janeReplies, waiting }
}

describe('unheard voice notes', () => {
  it('should keep a voice note replying to someone waiting for them until they play it', async () => {
    const { room, sam, samDevice, message, janeReplies, waiting } = await setUp()
    const samsMessageId = crypto.randomUUID()
    await samDevice.send([message(samsMessageId, { content: 'Can you explain question 2?' })])

    const noteId = await janeReplies(samsMessageId)

    expect(await waiting()).toEqual([{ user_id: sam.userId, message_id: noteId, room_id: room.id }])
    await samDevice.send([remove('unheard_voice_note', makeKeyedId('unheard_voice_note', sam.userId, noteId))])
    expect(await waiting()).toEqual([])
  })

  it('should keep nothing waiting for a reply to one of their own messages, or a reply that is not audio', async () => {
    const { janeDevice, samDevice, message, janeReplies, waiting } = await setUp()
    const janesMessageId = crypto.randomUUID()
    const samsMessageId = crypto.randomUUID()
    await janeDevice.send([message(janesMessageId, { content: 'Homework is on page 4' })])
    await samDevice.send([message(samsMessageId, { content: 'Thanks' })])

    await janeReplies(janesMessageId)
    await janeReplies(samsMessageId, 'file')

    expect(await waiting()).toEqual([])
  })

  it('should let only the person a note waits for take it away, and never add one from a device', async () => {
    const { sam, janeDevice, samDevice, message, janeReplies, waiting } = await setUp()
    const samsMessageId = crypto.randomUUID()
    await samDevice.send([message(samsMessageId, { content: 'Question' })])
    const noteId = await janeReplies(samsMessageId)
    const id = makeKeyedId('unheard_voice_note', sam.userId, noteId)

    await janeDevice.send([remove('unheard_voice_note', id), put('unheard_voice_note', crypto.randomUUID(), {})])

    expect(await waiting()).toHaveLength(1)
    expect(
      (await janeDevice.readRejections()).map((rejection) => [rejection.operation, rejection.reason_code]),
    ).toEqual([
      ['DELETE', 'not_allowed'],
      ['PUT', 'not_allowed'],
    ])
  })

  it('should not bring a note back once played when a second audio file of it arrives later', async () => {
    const { sam, janeDevice, samDevice, message, audio, janeReplies, waiting } = await setUp()
    const samsMessageId = crypto.randomUUID()
    await samDevice.send([message(samsMessageId, { content: 'Question' })])
    const noteId = await janeReplies(samsMessageId)
    await samDevice.send([remove('unheard_voice_note', makeKeyedId('unheard_voice_note', sam.userId, noteId))])

    await janeDevice.send([await audio(noteId, { position: 1 })])

    expect(await waiting()).toEqual([])
  })

  it('should go with its message when the message is removed outright', async () => {
    const { samDevice, message, janeReplies, waiting } = await setUp()
    const samsMessageId = crypto.randomUUID()
    await samDevice.send([message(samsMessageId, { content: 'Question' })])
    const noteId = await janeReplies(samsMessageId)

    await testDatabase.db.transaction().execute(async (trx) => {
      const notes = await trx.selectFrom('sync.message').selectAll().where('id', '=', noteId).execute()
      await removeMessages(trx, notes, { reason: MessageRevisionReason.expired })
    })

    expect(await waiting()).toEqual([])
  })
})
