import type { Actor } from '@jalwa/shared/permissions/Actor'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import reachedRoomIds from '../../permissions/reachedRoomIds.ts'

const PAGE_SIZE = 100

type ListArchive = {
  workspaceId: string
  // One room's, deleted rooms included. Leave out for every room of the workspace.
  roomId?: string
  // The page after this entry, newest first. Ids are uuidv7, so they sort by when they were made, and entries made in
  // one transaction, such as a deleted room's, never share a place.
  beforeId?: string
}

/**
 * What edited, deleted and removed messages said, for the people who run the workspace. Read over HTTP, never synced.
 * Kept for the organisation's retention.
 */
const listArchive = async (db: DatabaseExecutor, actor: Actor, { workspaceId, roomId, beforeId }: ListArchive) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'archive.read', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })
  // A manager reads the archive of the rooms they're in
  const reachedRooms = reachedRoomIds(actor, workspaceId)

  return db
    .selectFrom('app.message_revision')
    .innerJoin('app.room', 'app.room.id', 'app.message_revision.room_id')
    .select([
      'app.message_revision.id',
      'app.message_revision.message_id',
      'app.message_revision.room_id',
      'app.room.name as room_name',
      'app.message_revision.author_user_id',
      'app.message_revision.content',
      'app.message_revision.reason',
      'app.message_revision.revised_by_user_id',
      'app.message_revision.stored_file_ids',
      'app.message_revision.created_at',
    ])
    .where('app.room.workspace_id', '=', workspaceId)
    .$call((query) => (reachedRooms ? query.where(sql<boolean>`app.room.id = ANY(${reachedRooms}::uuid[])`) : query))
    .$if(roomId !== undefined, (query) => query.where('app.message_revision.room_id', '=', roomId ?? ''))
    .$if(beforeId !== undefined, (query) => query.where('app.message_revision.id', '<', beforeId ?? ''))
    .orderBy('app.message_revision.id', 'desc')
    .limit(PAGE_SIZE)
    .execute()
}

export default listArchive
