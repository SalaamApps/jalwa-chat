import { AttachmentKind, MessageRevisionReason } from '@jalwa/shared/messages'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql, type Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import getArchivedFileDownloadUrl from '../../../../src/domains/archive/getArchivedFileDownloadUrl.ts'
import listArchive from '../../../../src/domains/archive/listArchive.ts'
import setArchiveRetention from '../../../../src/domains/archive/setArchiveRetention.ts'
import addAttachment from '../../../../src/domains/files/addAttachment.ts'
import getStorageKey from '../../../../src/domains/files/getStorageKey.ts'
import requestFileUpload from '../../../../src/domains/files/requestFileUpload.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import FileNeverUploadedError from '../../../../src/errors/FileNeverUploadedError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import expireArchiveJob from '../../../../src/jobs/kinds/expireArchiveJob.ts'
import createRecordingMailer from '../../../harness/createRecordingMailer.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setUpRoomWithMembers from '../../../harness/factories/setUpRoomWithMembers.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'
import createRecordingPushSender from '../../../harness/createRecordingPushSender.ts'

const testDatabase = setupTestDatabase()
const storage = createTestStorage()

const run = <Result>(action: (trx: Transaction<Database>) => Promise<Result>) =>
  testDatabase.db.transaction().execute(action)

/**
 * A room where Jane posted a message with a file and then deleted it, so the archive holds what it said and the file.
 */
const setUp = async () => {
  const context = await setUpRoomWithMembers(testDatabase.db)
  const { organisation, room, jane } = context

  const upload = async (actor: Actor) => {
    const fileId = crypto.randomUUID()
    const { uploadUrl } = await run((trx) =>
      requestFileUpload(trx, actor, storage, {
        fileId,
        organisationId: organisation.id,
        contentType: 'text/plain',
        sizeBytes: 5,
      }),
    )
    await fetch(uploadUrl, { method: 'PUT', body: 'notes', headers: { 'content-type': 'text/plain' } })
    return fileId
  }
  const attach = (actor: Actor, messageId: string, storedFileId: string) =>
    run((trx) =>
      addAttachment(trx, actor, storage, {
        id: crypto.randomUUID(),
        messageId,
        storedFileId,
        kind: AttachmentKind.file,
        name: 'notes.txt',
        position: 0,
      }),
    )

  const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Homework answers' })
  const fileId = await upload(jane)
  await attach(jane, message.id, fileId)
  await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))

  return { ...context, message, fileId, attach }
}

const ageArchive = (messageId: string, days: number) =>
  sql`UPDATE app.message_revision SET created_at = now() - make_interval(days => ${days}) WHERE message_id = ${messageId}`.execute(
    testDatabase.db,
  )

const runExpireArchive = () =>
  expireArchiveJob.run(
    { db: testDatabase.db, mailer: createRecordingMailer(), storage, push: createRecordingPushSender().push },
    {},
  )

describe('the archive', () => {
  it('should show admins what a deleted message said, and refuse members', async () => {
    const { workspace, room, ownerActor, jane, message, fileId } = await setUp()

    const entries = await listArchive(testDatabase.db, ownerActor, { workspaceId: workspace.id, roomId: room.id })

    expect(entries).toMatchObject([
      {
        message_id: message.id,
        content: 'Homework answers',
        reason: MessageRevisionReason.deleted,
        stored_file_ids: [fileId],
      },
    ])
    await expect(
      getArchivedFileDownloadUrl(testDatabase.db, ownerActor, storage, { workspaceId: workspace.id, fileId }),
    ).resolves.toEqual(expect.any(String))
    await expect(listArchive(testDatabase.db, jane, { workspaceId: workspace.id })).rejects.toBeInstanceOf(
      ForbiddenError,
    )
  })

  it('should remove what is past retention, with its file from storage, and keep what is not', async () => {
    const { organisation, ownerActor, jane, room, message, fileId, attach } = await setUp()
    await run((trx) => setArchiveRetention(trx, ownerActor, { organisationId: organisation.id, days: 30 }))
    const recent = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'Keep me' })
    await run((trx) => deleteMessage(trx, jane, { messageId: recent.id }))
    await ageArchive(message.id, 31)

    await runExpireArchive()

    const [remaining, file] = await Promise.all([
      testDatabase.db.selectFrom('app.message_revision').select('message_id').where('room_id', '=', room.id).execute(),
      testDatabase.db
        .selectFrom('app.stored_file')
        .select('deleted_at')
        .where('id', '=', fileId)
        .executeTakeFirstOrThrow(),
    ])
    expect(remaining.map((row) => row.message_id)).toEqual([recent.id])
    expect(file.deleted_at).not.toBeNull()
    expect(await storage.findObjectSize(getStorageKey(organisation.id, fileId))).toBeNull()
    const another = await postTestMessage(testDatabase.db, jane, { roomId: room.id })
    await expect(attach(jane, another.id, fileId)).rejects.toBeInstanceOf(FileNeverUploadedError)
  })

  it('should keep a file in storage while a newer archive entry still points at it', async () => {
    const { organisation, room, jane, message, fileId } = await setUp()
    await testDatabase.db
      .insertInto('app.message_revision')
      .values({
        message_id: crypto.randomUUID(),
        room_id: room.id,
        author_user_id: jane.userId,
        content: 'A forwarded copy',
        reason: MessageRevisionReason.deleted,
        revised_by_user_id: jane.userId,
        stored_file_ids: [fileId],
      })
      .execute()
    await ageArchive(message.id, 400)

    await runExpireArchive()

    const file = await testDatabase.db
      .selectFrom('app.stored_file')
      .select('deleted_at')
      .where('id', '=', fileId)
      .executeTakeFirstOrThrow()
    expect(file.deleted_at).toBeNull()
    expect(await storage.findObjectSize(getStorageKey(organisation.id, fileId))).toBe(5)
  })

  it('should page through entries made in one transaction, as a deleted room makes, without skipping any', async () => {
    const { workspace, room, ownerActor, jane } = await setUp()
    await testDatabase.db
      .insertInto('app.message_revision')
      .values(
        Array.from({ length: 150 }, (_, index) => ({
          message_id: crypto.randomUUID(),
          room_id: room.id,
          author_user_id: jane.userId,
          content: `Message ${index}`,
          reason: MessageRevisionReason.roomDeleted,
          revised_by_user_id: null,
        })),
      )
      .execute()

    const first = await listArchive(testDatabase.db, ownerActor, { workspaceId: workspace.id })
    const second = await listArchive(testDatabase.db, ownerActor, {
      workspaceId: workspace.id,
      beforeId: first.at(-1)?.id,
    })

    expect(first).toHaveLength(100)
    expect(second).toHaveLength(51)
  })
})
