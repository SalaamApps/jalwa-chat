import { AttachmentKind } from '@jalwa/shared/messages'
import { RoomHistory } from '@jalwa/shared/rooms'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql, type Transaction } from 'kysely'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../src/database/types.ts'
import addAttachment from '../../../../src/domains/files/addAttachment.ts'
import getFileDownloadUrl from '../../../../src/domains/files/getFileDownloadUrl.ts'
import requestFileUpload from '../../../../src/domains/files/requestFileUpload.ts'
import deleteMessage from '../../../../src/domains/messages/deleteMessage.ts'
import addRoomMembers from '../../../../src/domains/rooms/addRoomMembers.ts'
import FileAlreadyAttachedError from '../../../../src/errors/FileAlreadyAttachedError.ts'
import FileNeverUploadedError from '../../../../src/errors/FileNeverUploadedError.ts'
import FileNotUploadedError from '../../../../src/errors/FileNotUploadedError.ts'
import FileNotYoursError from '../../../../src/errors/FileNotYoursError.ts'
import FileTooLargeError from '../../../../src/errors/FileTooLargeError.ts'
import ForbiddenError from '../../../../src/errors/ForbiddenError.ts'
import IdConflictError from '../../../../src/errors/IdConflictError.ts'
import NotFoundError from '../../../../src/errors/NotFoundError.ts'
import TooManyAttachmentsError from '../../../../src/errors/TooManyAttachmentsError.ts'
import loadActor from '../../../../src/permissions/loadActor.ts'
import createTestStorage from '../../../harness/createTestStorage.ts'
import addTestWorkspaceMember from '../../../harness/factories/addTestWorkspaceMember.ts'
import createTestOrganisation from '../../../harness/factories/createTestOrganisation.ts'
import createTestRoom from '../../../harness/factories/createTestRoom.ts'
import postTestMessage from '../../../harness/factories/postTestMessage.ts'
import setupTestDatabase from '../../../harness/setupTestDatabase.ts'

const testDatabase = setupTestDatabase()
const storage = createTestStorage()

const run = <T>(action: (trx: Transaction<Database>) => Promise<T>) => testDatabase.db.transaction().execute(action)

const setUp = async () => {
  const { organisation, workspace, ownerActor } = await createTestOrganisation(testDatabase.db)
  const member = await addTestWorkspaceMember(testDatabase.db, {
    organisationId: organisation.id,
    workspaceId: workspace.id,
  })
  const outsider = await addTestWorkspaceMember(testDatabase.db, {
    organisationId: organisation.id,
    workspaceId: workspace.id,
  })
  const room = await createTestRoom(testDatabase.db, ownerActor, {
    workspaceId: workspace.id,
    memberUserIds: [member.userId],
  })
  const jane = await loadActor(testDatabase.db, member.userId)
  const message = await postTestMessage(testDatabase.db, jane, { roomId: room.id, content: 'See attached' })

  const upload = async (actor: Actor, body = 'file contents', fileId = crypto.randomUUID()) => {
    const { uploadUrl } = await run((trx) =>
      requestFileUpload(trx, actor, storage, {
        fileId,
        organisationId: organisation.id,
        contentType: 'text/plain',
        sizeBytes: body.length,
      }),
    )
    const response = await fetch(uploadUrl, { method: 'PUT', body, headers: { 'content-type': 'text/plain' } })
    expect(response.status).toBe(200)
    return fileId
  }

  const attach = (
    actor: Actor,
    storedFileId: string,
    { id = crypto.randomUUID(), messageId = message.id, position = 0 } = {},
  ) =>
    run((trx) =>
      addAttachment(trx, actor, storage, {
        id,
        messageId,
        storedFileId,
        kind: AttachmentKind.file,
        name: 'notes.txt',
        position,
      }),
    )

  return { organisation, workspace, ownerActor, room, message, jane, outsider: outsider.actor, upload, attach }
}

describe('requestFileUpload', () => {
  it('should refuse a file over the size limit', async () => {
    const { organisation, jane } = await setUp()

    await expect(
      run((trx) =>
        requestFileUpload(trx, jane, storage, {
          fileId: crypto.randomUUID(),
          organisationId: organisation.id,
          contentType: 'video/mp4',
          sizeBytes: 101 * 1024 * 1024,
        }),
      ),
    ).rejects.toThrow(FileTooLargeError)
  })

  it('should refuse a file id someone else asked for', async () => {
    const { organisation, jane, ownerActor } = await setUp()
    const fileId = crypto.randomUUID()
    const request = (actor: Actor) =>
      run((trx) =>
        requestFileUpload(trx, actor, storage, {
          fileId,
          organisationId: organisation.id,
          contentType: 'text/plain',
          sizeBytes: 1,
        }),
      )
    await request(jane)

    await expect(request(ownerActor)).rejects.toThrow(IdConflictError)
    await expect(request(jane)).resolves.toBeDefined()
  })

  it('should refuse someone outside the organisation', async () => {
    const { organisation } = await setUp()
    const other = await createTestOrganisation(testDatabase.db)

    await expect(
      run((trx) =>
        requestFileUpload(trx, other.ownerActor, storage, {
          fileId: crypto.randomUUID(),
          organisationId: organisation.id,
          contentType: 'text/plain',
          sizeBytes: 1,
        }),
      ),
    ).rejects.toThrow(ForbiddenError)
  })
})

describe('addAttachment', () => {
  it('should attach an uploaded file with the size read from storage', async () => {
    const { jane, message, upload, attach } = await setUp()
    const fileId = await upload(jane, 'twelve bytes')

    const attachment = await attach(jane, fileId)

    expect(attachment).toMatchObject({
      message_id: message.id,
      stored_file_id: fileId,
      size_bytes: 12,
      room_id: message.room_id,
    })
    const storedFile = await testDatabase.db
      .selectFrom('app.stored_file')
      .selectAll()
      .where('id', '=', fileId)
      .executeTakeFirstOrThrow()
    expect(storedFile.size_bytes).toBe(12)
  })

  it('should count the same attachment sent twice as applied', async () => {
    const { jane, upload, attach } = await setUp()
    const fileId = await upload(jane)
    const id = crypto.randomUUID()

    const first = await attach(jane, fileId, { id })
    const second = await attach(jane, fileId, { id })

    expect(second).toEqual(first)
  })

  it('should fail, to be tried again, while the file has not been uploaded', async () => {
    const { organisation, jane, attach } = await setUp()
    const fileId = crypto.randomUUID()
    await run((trx) =>
      requestFileUpload(trx, jane, storage, {
        fileId,
        organisationId: organisation.id,
        contentType: 'text/plain',
        sizeBytes: 5,
      }),
    )

    await expect(attach(jane, fileId)).rejects.toThrow(FileNotUploadedError)
  })

  it('should reject, rather than wait for, a file still missing an hour after its upload URL was asked for', async () => {
    const { organisation, jane, attach } = await setUp()
    const fileId = crypto.randomUUID()
    await run((trx) =>
      requestFileUpload(trx, jane, storage, {
        fileId,
        organisationId: organisation.id,
        contentType: 'text/plain',
        sizeBytes: 5,
      }),
    )
    await sql`update app.file_upload set created_at = now() - interval '61 minutes' where id = ${fileId}`.execute(
      testDatabase.db,
    )

    await expect(attach(jane, fileId)).rejects.toThrow(FileNeverUploadedError)
  })

  it('should refuse a file someone else uploaded', async () => {
    const { jane, ownerActor, upload, attach, room } = await setUp()
    const fileId = await upload(ownerActor)
    const ownersMessage = await postTestMessage(testDatabase.db, ownerActor, { roomId: room.id })

    await expect(attach(jane, fileId)).rejects.toThrow(FileNotYoursError)
    await expect(attach(ownerActor, fileId, { messageId: ownersMessage.id })).resolves.toBeDefined()
  })

  it('should wait for a file whose upload URL is not asked for yet, as a phone writes its message offline', async () => {
    const { jane, attach } = await setUp()

    await expect(attach(jane, crypto.randomUUID())).rejects.toThrow(FileNotUploadedError)
  })

  it('should reject a file still not asked for a week after its message was written', async () => {
    const { jane, attach, message } = await setUp()
    await sql`update sync.message set client_created_at = now() - interval '8 days' where id = ${message.id}`.execute(
      testDatabase.db,
    )

    await expect(attach(jane, crypto.randomUUID())).rejects.toThrow(FileNeverUploadedError)
  })

  it('should attach a file once', async () => {
    const { jane, upload, attach, room } = await setUp()
    const fileId = await upload(jane)
    await attach(jane, fileId)
    const second = await postTestMessage(testDatabase.db, jane, { roomId: room.id })

    await expect(attach(jane, fileId, { messageId: second.id })).rejects.toThrow(FileAlreadyAttachedError)
  })

  it('should refuse attaching to someone else message', async () => {
    const { ownerActor, message, upload, attach } = await setUp()
    const fileId = await upload(ownerActor)

    await expect(attach(ownerActor, fileId, { messageId: message.id })).rejects.toThrow(ForbiddenError)
  })
})

describe('the review fixes for files', () => {
  it('should refuse a new upload URL for a file already attached', async () => {
    const { organisation, jane, upload, attach } = await setUp()
    const fileId = await upload(jane, 'abc')
    await attach(jane, fileId)

    await expect(
      run((trx) =>
        requestFileUpload(trx, jane, storage, {
          fileId,
          organisationId: organisation.id,
          contentType: 'text/plain',
          sizeBytes: 3,
        }),
      ),
    ).rejects.toThrow(FileAlreadyAttachedError)
  })

  it('should refuse asking again for the same file with another size', async () => {
    const { organisation, jane } = await setUp()
    const fileId = crypto.randomUUID()
    const request = (sizeBytes: number) =>
      run((trx) =>
        requestFileUpload(trx, jane, storage, {
          fileId,
          organisationId: organisation.id,
          contentType: 'text/plain',
          sizeBytes,
        }),
      )
    await request(3)

    await expect(request(3000)).rejects.toThrow(IdConflictError)
  })

  it('should hold a message to ten files', async () => {
    const { jane, upload, attach } = await setUp()
    const fileId = await upload(jane)

    await expect(attach(jane, fileId, { position: 10 })).rejects.toThrow(TooManyAttachmentsError)
  })

  it('should count the same file on the same message as a replay, whatever id it came with', async () => {
    const { jane, upload, attach } = await setUp()
    const fileId = await upload(jane)
    const first = await attach(jane, fileId)

    const second = await attach(jane, fileId)

    expect(second.id).toBe(first.id)
  })

  it('should take the content type from the upload, not from the attachment', async () => {
    const { jane, upload, attach } = await setUp()
    const fileId = await upload(jane)

    const attachment = await attach(jane, fileId)

    expect(attachment.content_type).toBe('text/plain')
  })
})

describe('getFileDownloadUrl', () => {
  it('should give a member of the room a URL that downloads the file', async () => {
    const { jane, ownerActor, upload, attach } = await setUp()
    const fileId = await upload(jane, 'the contents')
    await attach(jane, fileId)

    const url = await getFileDownloadUrl(testDatabase.db, ownerActor, storage, { fileId })

    const response = await fetch(url)
    expect(await response.text()).toBe('the contents')
    expect(response.headers.get('content-type')).toBe('text/plain')
  })

  it('should answer NotFoundError to someone who cannot read the room', async () => {
    const { jane, outsider, upload, attach } = await setUp()
    const fileId = await upload(jane)
    await attach(jane, fileId)

    await expect(getFileDownloadUrl(testDatabase.db, outsider, storage, { fileId })).rejects.toThrow(NotFoundError)
  })

  it('should answer NotFoundError to someone added after the file, from when they joined', async () => {
    const { ownerActor, room, jane, outsider, upload, attach } = await setUp()
    const fileId = await upload(jane)
    await attach(jane, fileId)

    await run((trx) =>
      addRoomMembers(trx, ownerActor, {
        roomId: room.id,
        userIds: [outsider.userId],
        history: RoomHistory.fromJoining,
      }),
    )
    const newcomer = await loadActor(testDatabase.db, outsider.userId)

    await expect(getFileDownloadUrl(testDatabase.db, newcomer, storage, { fileId })).rejects.toThrow(NotFoundError)
  })
})

describe('deleting a message with files', () => {
  it('should remove the attachments and keep the file ids in the archive', async () => {
    const { jane, message, upload, attach } = await setUp()
    const fileId = await upload(jane)
    await attach(jane, fileId)

    await run((trx) => deleteMessage(trx, jane, { messageId: message.id }))

    const attachments = await testDatabase.db
      .selectFrom('sync.attachment')
      .select('id')
      .where('message_id', '=', message.id)
      .execute()
    expect(attachments).toEqual([])
    const revision = await testDatabase.db
      .selectFrom('app.message_revision')
      .select('stored_file_ids')
      .where('message_id', '=', message.id)
      .executeTakeFirstOrThrow()
    expect(revision.stored_file_ids).toEqual([fileId])
  })
})
