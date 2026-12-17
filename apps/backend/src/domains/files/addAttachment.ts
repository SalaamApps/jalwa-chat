import { ATTACHMENTS_PER_MESSAGE_MAX, FILE_MAX_BYTES } from '@jalwa/shared/limits'
import { AttachmentKind } from '@jalwa/shared/messages'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import FileAlreadyAttachedError from '../../errors/FileAlreadyAttachedError.ts'
import FileNeverUploadedError from '../../errors/FileNeverUploadedError.ts'
import FileNotUploadedError from '../../errors/FileNotUploadedError.ts'
import FileNotYoursError from '../../errors/FileNotYoursError.ts'
import FileTooLargeError from '../../errors/FileTooLargeError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import IdConflictError from '../../errors/IdConflictError.ts'
import TooManyAttachmentsError from '../../errors/TooManyAttachmentsError.ts'
import type { FileStorage } from '../../infra/storage/FileStorage.ts'
import assertCanPost from '../messages/assertCanPost.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'
import assertCanReplyInThread from '../todos/assertCanReplyInThread.ts'
import { FILE_REQUEST_WAIT_MS, FILE_UPLOAD_WAIT_MS } from '../../limits.ts'
import addUnheardVoiceNote from './addUnheardVoiceNote.ts'
import getStorageKey from './getStorageKey.ts'

export type AddAttachment = {
  id: string
  messageId: string
  storedFileId: string
  position: number
  kind: AttachmentKind
  name: string
  width?: number | null
  height?: number | null
  durationMs?: number | null
  thumbhash?: string | null
  waveform?: number[] | null
}

/**
 * Attaches an uploaded file to the actor's own message, while they may still post in its room. The size comes from
 * storage and the type from the signed upload URL, so nothing the device claims about the file counts. A file is
 * attached only by whoever uploaded it, and only once. The same file on the same message again counts as a replay.
 * A file that has not finished uploading fails with FileNotUploadedError, which the upload layer retries rather than
 * rejects. An hour after the upload URL was first asked for, it fails with FileNeverUploadedError instead, which is
 * rejected, so a file the device gave up on does not hold up the rest of its queue. A file whose upload URL nobody has
 * asked for yet waits too, as a phone writes its message offline and asks later, until a week after the message.
 */
const addAttachment = async (
  trx: Transaction<Database>,
  actor: Actor,
  storage: FileStorage,
  {
    id,
    messageId,
    storedFileId,
    position,
    kind,
    name,
    width = null,
    height = null,
    durationMs = null,
    thumbhash = null,
    waveform = null,
  }: AddAttachment,
  options: CanOptions = {},
) => {
  // Positions run from 0, and a unique index on (message_id, position) holds a message to this many files
  if (!Number.isInteger(position) || position < 0 || position >= ATTACHMENTS_PER_MESSAGE_MAX) {
    throw new TooManyAttachmentsError()
  }

  const { message, target } = await findReactableMessageOrFail(trx, actor, messageId)
  const room = await trx.selectFrom('app.room').selectAll().where('id', '=', message.room_id).executeTakeFirstOrThrow()
  if (message.author_user_id !== actor.userId) throw new ForbiddenError()
  if (message.thread_user_id) {
    const thread = { threadUserId: message.thread_user_id, todoSenderId: message.todo_sender_id }
    await assertCanReplyInThread(trx, actor, target, thread, options)
  } else {
    assertCanPost(actor, room, target, options)
  }

  const existing = await trx
    .selectFrom('sync.attachment')
    .selectAll()
    .where((eb) =>
      eb.or([eb('id', '=', id), eb.and([eb('message_id', '=', messageId), eb('stored_file_id', '=', storedFileId)])]),
    )
    .executeTakeFirst()
  if (existing) {
    if (existing.message_id === messageId && existing.stored_file_id === storedFileId) return existing
    throw new IdConflictError()
  }

  const upload = await trx
    .selectFrom('app.file_upload')
    .selectAll()
    .where('id', '=', storedFileId)
    .forUpdate()
    .executeTakeFirst()
  if (!upload) {
    // A phone writes a message with its files before it asks for their upload URLs, as it may be offline then, so a
    // file nobody has asked for yet waits like one still uploading, until long after the message was written
    if (Date.now() - message.client_created_at.getTime() > FILE_REQUEST_WAIT_MS) throw new FileNeverUploadedError()
    throw new FileNotUploadedError()
  }
  if (upload.user_id !== actor.userId || upload.organisation_id !== target.organisationId) {
    throw new FileNotYoursError()
  }

  const alreadyAttached = await trx
    .selectFrom('sync.attachment')
    .select('id')
    .where('stored_file_id', '=', storedFileId)
    .executeTakeFirst()
  if (alreadyAttached) throw new FileAlreadyAttachedError()

  let storedFile = await trx.selectFrom('app.stored_file').selectAll().where('id', '=', storedFileId).executeTakeFirst()
  // A file taken out of storage once nothing pointed at it cannot come back
  if (storedFile?.deleted_at) throw new FileNeverUploadedError()

  if (!storedFile) {
    const storageKey = getStorageKey(upload.organisation_id, storedFileId)
    const sizeBytes = await storage.findObjectSize(storageKey)
    if (sizeBytes === null && Date.now() - upload.created_at.getTime() > FILE_UPLOAD_WAIT_MS) {
      throw new FileNeverUploadedError()
    }
    if (sizeBytes === null) throw new FileNotUploadedError()
    if (sizeBytes > FILE_MAX_BYTES) {
      await storage.deleteObject(storageKey)
      throw new FileTooLargeError()
    }

    storedFile = await trx
      .insertInto('app.stored_file')
      .values({
        id: storedFileId,
        organisation_id: upload.organisation_id,
        uploaded_by_user_id: actor.userId,
        storage_key: storageKey,
        content_type: upload.content_type,
        size_bytes: sizeBytes,
      })
      .returningAll()
      .executeTakeFirstOrThrow()
  }

  const attachment = await trx
    .insertInto('sync.attachment')
    .values({
      id,
      message_id: messageId,
      room_id: message.room_id,
      workspace_id: message.workspace_id,
      room_period_id: message.room_period_id,
      thread_user_id: message.thread_user_id,
      todo_sender_id: message.todo_sender_id,
      week: message.week,
      stored_file_id: storedFileId,
      position,
      kind,
      name,
      content_type: storedFile.content_type,
      size_bytes: storedFile.size_bytes,
      width,
      height,
      duration_ms: durationMs,
      thumbhash,
      waveform,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  if (kind === AttachmentKind.audio) {
    await addUnheardVoiceNote(trx, { messageId, attachmentId: id, authorUserId: actor.userId })
  }
  return attachment
}

export default addAttachment
