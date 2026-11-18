import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import canReadPeriod from '@jalwa/shared/permissions/canReadPeriod'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import type { FileStorage } from '../../infra/storage/FileStorage.ts'

/**
 * Gives a short-lived URL to download a file, after the same check as reading the message it is attached to. A file
 * the person cannot read is answered as if it did not exist.
 */
const getFileDownloadUrl = async (
  db: DatabaseExecutor,
  actor: Actor,
  storage: FileStorage,
  { fileId }: { fileId: string },
) => {
  const attachments = await db
    .selectFrom('sync.attachment')
    .innerJoin('app.room', 'app.room.id', 'sync.attachment.room_id')
    .innerJoin('app.stored_file', 'app.stored_file.id', 'sync.attachment.stored_file_id')
    .select([
      'sync.attachment.name',
      'sync.attachment.room_id',
      'sync.attachment.workspace_id',
      'sync.attachment.room_period_id',
      'app.room.organisation_id',
      'app.stored_file.storage_key',
      'app.stored_file.content_type',
    ])
    .where('sync.attachment.stored_file_id', '=', fileId)
    .where('app.room.deleted_at', 'is', null)
    .where('app.stored_file.deleted_at', 'is', null)
    .execute()

  const readable = attachments.find(
    (attachment) =>
      can(actor, 'room.read', {
        type: 'room',
        organisationId: attachment.organisation_id,
        workspaceId: attachment.workspace_id,
        roomId: attachment.room_id,
      }) && canReadPeriod(actor, attachment.room_id, attachment.room_period_id),
  )
  if (!readable) throw new NotFoundError('file')

  return storage.createDownloadUrl(readable.storage_key, {
    fileName: readable.name,
    contentType: readable.content_type,
  })
}

export default getFileDownloadUrl
