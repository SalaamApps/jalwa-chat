import { type Kysely, sql } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { FileStorage } from '../../infra/storage/FileStorage.ts'

/**
 * Takes a file out of storage once no attachment and nothing in the archive points at it, and marks it gone, so usage
 * stops counting it. Holds the upload's lock, which attaching takes too, so the file cannot be attached again while
 * this runs. Storage is emptied before the row is marked, so a failure leaves the file to try again, never a row that
 * says it is stored when it is not.
 */
const removeFileIfUnused = (db: Kysely<Database>, storage: FileStorage, fileId: string) =>
  db.transaction().execute(async (trx) => {
    await trx.selectFrom('app.file_upload').select('id').where('id', '=', fileId).forUpdate().executeTakeFirst()

    const file = await trx
      .selectFrom('app.stored_file')
      .select(['storage_key'])
      .where('id', '=', fileId)
      .where('deleted_at', 'is', null)
      .where((eb) =>
        eb.not(
          eb.or([
            eb.exists(eb.selectFrom('sync.attachment').select('id').where('stored_file_id', '=', fileId)),
            eb.exists(
              eb
                .selectFrom('app.message_revision')
                .select('id')
                .where('stored_file_ids', '@>', sql<string[]>`ARRAY[${fileId}]::uuid[]`),
            ),
          ]),
        ),
      )
      .forUpdate()
      .executeTakeFirst()
    if (!file) return false

    await storage.deleteObject(file.storage_key)
    await trx.updateTable('app.stored_file').set({ deleted_at: new Date() }).where('id', '=', fileId).execute()
    return true
  })

export default removeFileIfUnused
