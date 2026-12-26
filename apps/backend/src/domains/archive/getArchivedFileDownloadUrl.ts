import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import type { FileStorage } from '../../infra/storage/FileStorage.ts'
import assertCan from '../../permissions/assertCan.ts'
import reachedRoomIds from '../../permissions/reachedRoomIds.ts'

/**
 * Gives a short-lived URL to download a file the archive keeps, for the people who run the workspace it was posted in,
 * or a manager, in a room they're in.
 * A file the workspace's archive does not point at is answered as if it did not exist.
 */
const getArchivedFileDownloadUrl = async (
  db: DatabaseExecutor,
  actor: Actor,
  storage: FileStorage,
  { workspaceId, fileId }: { workspaceId: string; fileId: string },
) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('file')
  assertCan(actor, 'archive.read', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })
  const reachedRooms = reachedRoomIds(actor, workspaceId)

  const file = await db
    .selectFrom('app.stored_file')
    .select(['storage_key', 'content_type'])
    .where('id', '=', fileId)
    .where('deleted_at', 'is', null)
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom('app.message_revision')
          .innerJoin('app.room', 'app.room.id', 'app.message_revision.room_id')
          .select('app.message_revision.id')
          .where('app.room.workspace_id', '=', workspaceId)
          .$call((query) =>
            reachedRooms ? query.where(sql<boolean>`app.room.id = ANY(${reachedRooms}::uuid[])`) : query,
          )
          .where('app.message_revision.stored_file_ids', '@>', sql<string[]>`ARRAY[${fileId}]::uuid[]`),
      ),
    )
    .executeTakeFirst()
  if (!file) throw new NotFoundError('file')

  return storage.createDownloadUrl(file.storage_key, { fileName: fileId, contentType: file.content_type })
}

export default getArchivedFileDownloadUrl
