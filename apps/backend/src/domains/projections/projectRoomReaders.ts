import { getRoomRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { ProjectionScope } from './ProjectionScope.ts'

/**
 * Recomputes the room_reader rows within the scope: one for each member of a room who does not run its workspace.
 * People who run the workspace read every room through the workspace's own bucket, so a reader row would send them
 * each room twice. A reader sees receipts unless the room is a broadcast and they cannot post in it. Writes only the
 * difference.
 */
const projectRoomReaders = async (trx: Transaction<Database>, scope: ProjectionScope) => {
  if (scope.userIds?.length === 0) return

  const roomIds =
    'roomId' in scope
      ? [scope.roomId]
      : (
          await trx
            .selectFrom('app.room')
            .select('id')
            .where('workspace_id', '=', scope.workspaceId)
            .where('deleted_at', 'is', null)
            .execute()
        ).map((room) => room.id)
  if (roomIds.length === 0) return

  const [readers, existing] = await Promise.all([
    trx
      .selectFrom('sync.room_member')
      .leftJoin('sync.admin_workspace', (join) =>
        join
          .onRef('sync.admin_workspace.workspace_id', '=', 'sync.room_member.workspace_id')
          .onRef('sync.admin_workspace.user_id', '=', 'sync.room_member.user_id'),
      )
      .innerJoin('app.room', 'app.room.id', 'sync.room_member.room_id')
      .select([
        'sync.room_member.user_id',
        'sync.room_member.room_id',
        'sync.room_member.role',
        'app.room.post_permission',
      ])
      .where('sync.room_member.room_id', 'in', roomIds)
      .where('sync.room_member.left_at', 'is', null)
      .where('sync.admin_workspace.id', 'is', null)
      .$if(Boolean(scope.userIds), (query) => query.where('sync.room_member.user_id', 'in', scope.userIds ?? []))
      .execute(),
    trx
      .selectFrom('sync.room_reader')
      .select(['id', 'user_id', 'room_id', 'sees_receipts'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
  ])

  const broadcastPosterRoles = getRoomRolesAllowing('message.post_in_broadcast')
  const desired = readers.map((reader) => ({
    room_id: reader.room_id,
    user_id: reader.user_id,
    sees_receipts: reader.post_permission === RoomPostPermission.everyone || broadcastPosterRoles.includes(reader.role),
  }))
  const desiredByKey = new Map(desired.map((reader) => [`${reader.user_id}:${reader.room_id}`, reader]))
  const existingKeys = new Set(existing.map((row) => `${row.user_id}:${row.room_id}`))

  const staleIds = existing.filter((row) => !desiredByKey.has(`${row.user_id}:${row.room_id}`)).map((row) => row.id)
  const missing = desired.filter((reader) => !existingKeys.has(`${reader.user_id}:${reader.room_id}`))
  const changed = existing.filter((row) => {
    const reader = desiredByKey.get(`${row.user_id}:${row.room_id}`)
    return reader !== undefined && reader.sees_receipts !== row.sees_receipts
  })

  if (staleIds.length > 0) await trx.deleteFrom('sync.room_reader').where('id', 'in', staleIds).execute()

  if (missing.length > 0) {
    await trx
      .insertInto('sync.room_reader')
      .values(missing)
      .onConflict((conflict) => conflict.columns(['room_id', 'user_id']).doNothing())
      .execute()
  }

  for (const row of changed) {
    await trx
      .updateTable('sync.room_reader')
      .set({ sees_receipts: !row.sees_receipts })
      .where('id', '=', row.id)
      .execute()
  }
}

export default projectRoomReaders
