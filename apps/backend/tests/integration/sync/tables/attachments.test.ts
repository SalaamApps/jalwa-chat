import { describe, expect, it } from 'vitest'

import requestFileUpload from '../../../../src/domains/files/requestFileUpload.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import createTestDevice, { patch, put } from '../../../harness/crudEntries.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()
const storage = createTestStorage()

const setUp = async () => {
  const context = await setUpRoomWithMembers(testDatabase.db)
  const janeDevice = createTestDevice(testDatabase, context.jane, { storage })

  const askForUpload = async (body = 'photo bytes') => {
    const fileId = crypto.randomUUID()
    const { uploadUrl } = await testDatabase.db.transaction().execute((trx) =>
      requestFileUpload(trx, context.jane, storage, {
        fileId,
        organisationId: context.organisation.id,
        contentType: 'image/jpeg',
        sizeBytes: body.length,
      }),
    )
    return {
      fileId,
      upload: () => fetch(uploadUrl, { method: 'PUT', body, headers: { 'content-type': 'image/jpeg' } }),
    }
  }

  const messageWithFile = (fileId: string, messageId = crypto.randomUUID(), attachmentId = crypto.randomUUID()) => [
    put('message', messageId, { room_id: context.room.id, content: '', client_created_at: new Date().toISOString() }),
    put('attachment', attachmentId, {
      message_id: messageId,
      stored_file_id: fileId,
      position: 0,
      kind: 'image',
      name: 'photo.jpg',
      width: 1600,
      height: 1200,
    }),
  ]

  return { ...context, janeDevice, askForUpload, messageWithFile }
}

describe('attachment uploads', () => {
  it('should add a message and its file in one transaction', async () => {
    const { janeDevice, askForUpload, messageWithFile } = await setUp()
    const { fileId, upload } = await askForUpload()
    await upload()
    const messageId = crypto.randomUUID()

    const result = await janeDevice.send(messageWithFile(fileId, messageId))

    expect(result.applied).toBe(1)
    const attachment = await testDatabase.db
      .selectFrom('sync.attachment')
      .selectAll()
      .where('message_id', '=', messageId)
      .executeTakeFirstOrThrow()
    expect(attachment).toMatchObject({
      stored_file_id: fileId,
      kind: 'image',
      width: 1600,
      content_type: 'image/jpeg',
      size_bytes: 11,
    })
  })

  it('should fail the request while the file is still uploading, then apply the same batch once it has', async () => {
    const { janeDevice, askForUpload, messageWithFile } = await setUp()
    const { fileId, upload } = await askForUpload()
    const crud = janeDevice.build(messageWithFile(fileId))

    await expect(janeDevice.sendEntries(crud)).rejects.toThrow('The file has not finished uploading yet.')
    expect(await janeDevice.readRejections()).toEqual([])

    await upload()
    expect(await janeDevice.sendEntries(crud)).toMatchObject({ applied: 1 })
  })

  it('should reject the message and its attachment together when the file is someone else', async () => {
    const { room, sam, askForUpload } = await setUp()
    const { fileId, upload } = await askForUpload()
    await upload()
    const samDevice = createTestDevice(testDatabase, sam, { storage })
    const messageId = crypto.randomUUID()

    await samDevice.send([
      put('message', messageId, { room_id: room.id, content: 'Look', client_created_at: new Date().toISOString() }),
      put('attachment', crypto.randomUUID(), {
        message_id: messageId,
        stored_file_id: fileId,
        position: 0,
        kind: 'image',
        name: 'stolen.jpg',
      }),
    ])

    expect(
      (await samDevice.readRejections()).map((rejection) => [rejection.table_name, rejection.reason_code]),
    ).toEqual([
      ['message', 'file_not_yours'],
      ['attachment', 'file_not_yours'],
    ])
    expect(await testDatabase.db.selectFrom('sync.message').select('id').where('id', '=', messageId).execute()).toEqual(
      [],
    )
  })

  it('should reject a change to an attachment', async () => {
    const { janeDevice } = await setUp()

    await janeDevice.send([patch('attachment', crypto.randomUUID(), { name: 'renamed.jpg' })])

    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual(['not_allowed'])
  })

  it('should reject an unknown kind of attachment', async () => {
    const { room, janeDevice, askForUpload } = await setUp()
    const { fileId, upload } = await askForUpload()
    await upload()
    const messageId = crypto.randomUUID()

    await janeDevice.send([
      put('message', messageId, { room_id: room.id, content: '', client_created_at: new Date().toISOString() }),
      put('attachment', crypto.randomUUID(), {
        message_id: messageId,
        stored_file_id: fileId,
        position: 0,
        kind: 'hologram',
        name: 'x',
      }),
    ])

    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'validation_failed',
      'validation_failed',
    ])
  })

  it('should keep a waveform and a preview, and reject a waveform out of range', async () => {
    const { room, janeDevice, askForUpload } = await setUp()
    const send = async (extra: Record<string, unknown>) => {
      const { fileId, upload } = await askForUpload()
      await upload()
      const messageId = crypto.randomUUID()
      const attachment = { message_id: messageId, stored_file_id: fileId, position: 0, kind: 'audio', name: 'note.m4a' }
      await janeDevice.send([
        put('message', messageId, { room_id: room.id, content: '', client_created_at: new Date().toISOString() }),
        put('attachment', crypto.randomUUID(), { ...attachment, ...extra }),
      ])
      return testDatabase.db
        .selectFrom('sync.attachment')
        .select(['thumbhash', 'waveform'])
        .where('message_id', '=', messageId)
        .executeTakeFirst()
    }

    expect(await send({ thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI', waveform: [0, 128, 255] })).toEqual({
      thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI',
      waveform: [0, 128, 255],
    })
    expect(await send({ waveform: [256] })).toBeUndefined()
    expect((await janeDevice.readRejections()).map((rejection) => rejection.reason_code)).toEqual([
      'validation_failed',
      'validation_failed',
    ])
  })
})
