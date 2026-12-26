import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomKind } from '@jalwa/shared/rooms'
import { sql } from 'kysely'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import reachedRoomIds from '../../permissions/reachedRoomIds.ts'

/**
 * The back-office's room table: every room of a workspace, joined or not, with how many people are in it, its labels
 * and when it last had a message. Read over HTTP when the page opens, as an admin's device may hold only a preview of
 * rooms they are not in. Support conversations stay in the support inbox.
 */
const listWorkspaceRooms = async (db: DatabaseExecutor, actor: Actor, { workspaceId }: { workspaceId: string }) => {
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  assertCan(actor, 'room.list', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })
  const reachedRooms = reachedRoomIds(actor, workspaceId)

  return db
    .selectFrom('app.room')
    .leftJoin('sync.room_summary', 'sync.room_summary.room_id', 'app.room.id')
    .select([
      'app.room.id',
      'app.room.name',
      'app.room.description',
      'app.room.post_permission',
      'app.room.audience',
      'app.room.allow_forwarding',
      'app.room.auto_delete_hours',
      'app.room.delete_at',
      'app.room.created_at',
      'sync.room_summary.last_message_at',
      (eb) =>
        eb
          .selectFrom('sync.room_member')
          .select((inner) => inner.fn.countAll<number>().as('count'))
          .whereRef('sync.room_member.room_id', '=', 'app.room.id')
          .where('sync.room_member.left_at', 'is', null)
          .as('member_count'),
      (eb) =>
        eb
          .selectFrom('app.room_label')
          .select(sql<string[]>`coalesce(json_agg(app.room_label.label_id), '[]'::json)`.as('ids'))
          .whereRef('app.room_label.room_id', '=', 'app.room.id')
          .as('label_ids'),
      // The labels that bring their people into the room
      (eb) =>
        eb
          .selectFrom('app.room_person_label')
          .select(sql<string[]>`coalesce(json_agg(app.room_person_label.label_id), '[]'::json)`.as('ids'))
          .whereRef('app.room_person_label.room_id', '=', 'app.room.id')
          .as('person_label_ids'),
    ])
    .where('app.room.workspace_id', '=', workspaceId)
    .where('app.room.kind', '=', RoomKind.room)
    .where('app.room.deleted_at', 'is', null)
    .$call((query) => (reachedRooms ? query.where(sql<boolean>`app.room.id = ANY(${reachedRooms}::uuid[])`) : query))
    .orderBy('app.room.name')
    .execute()
}

export default listWorkspaceRooms
