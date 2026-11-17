import { FILE_MAX_BYTES } from '@jalwa/shared/limits'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import FileTooLargeError from '../../errors/FileTooLargeError.ts'
import IdConflictError from '../../errors/IdConflictError.ts'
import type { FileStorage } from '../../infra/storage/FileStorage.ts'
import { FILE_UPLOADS_PER_USER } from '../../limits.ts'
import assertCan from '../../permissions/assertCan.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import getStorageKey from './getStorageKey.ts'

type RequestFileUpload = {
  fileId: string
  organisationId: string
  contentType: string
  sizeBytes: number
}

/**
 * Gives a signed URL to upload a file to, for the id the device made. Records who asked, since only they may attach
 * the file. Asking again for the same file gives a fresh URL.
 */
const requestFileUpload = async (
  trx: Transaction<Database>,
  actor: Actor,
  storage: FileStorage,
  { fileId, organisationId, contentType, sizeBytes }: RequestFileUpload,
) => {
  assertCan(actor, 'file.upload', { type: 'organisation', organisationId })
  if (sizeBytes > FILE_MAX_BYTES) throw new FileTooLargeError()
  await consumeRateLimit(trx, `file_upload:user:${actor.userId}`, FILE_UPLOADS_PER_USER)

  await trx
    .insertInto('app.file_upload')
    .values({
      id: fileId,
      organisation_id: organisationId,
      user_id: actor.userId,
      content_type: contentType,
      declared_size_bytes: sizeBytes,
    })
    .onConflict((conflict) => conflict.column('id').doNothing())
    .execute()

  const upload = await trx.selectFrom('app.file_upload').selectAll().where('id', '=', fileId).executeTakeFirstOrThrow()
  if (upload.user_id !== actor.userId || upload.organisation_id !== organisationId) throw new IdConflictError()

  const uploadUrl = await storage.createUploadUrl(getStorageKey(organisationId, fileId), { contentType, sizeBytes })
  return { fileId, uploadUrl }
}

export default requestFileUpload
