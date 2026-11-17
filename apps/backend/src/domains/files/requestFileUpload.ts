import { FILE_MAX_BYTES } from '@jalwa/shared/limits'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import FileAlreadyAttachedError from '../../errors/FileAlreadyAttachedError.ts'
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
 * the file. Asking again for the same file, with the same type and size, gives a fresh URL until the file is
 * attached. The URL only accepts a body of the declared type and size.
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

  const upload = await trx
    .selectFrom('app.file_upload')
    .selectAll()
    .where('id', '=', fileId)
    .forUpdate()
    .executeTakeFirstOrThrow()
  if (upload.user_id !== actor.userId || upload.organisation_id !== organisationId) throw new IdConflictError()
  if (upload.content_type !== contentType || upload.declared_size_bytes !== sizeBytes) throw new IdConflictError()

  // Once a file is stored, a new URL would let its bytes be replaced under the size already counted
  const stored = await trx.selectFrom('app.stored_file').select('id').where('id', '=', fileId).executeTakeFirst()
  if (stored) throw new FileAlreadyAttachedError()

  const uploadUrl = await storage.createUploadUrl(getStorageKey(organisationId, fileId), { contentType, sizeBytes })
  return { fileId, uploadUrl }
}

export default requestFileUpload
