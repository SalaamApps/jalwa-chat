import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import lockRoom from '../rooms/lockRoom.ts'
import reconcileRoomMembers from '../rooms/reconcileRoomMembers.ts'

type ReconcileRoomsOf = {
  workspaceId: string
  userIds: string[]
}

/**
 * Reconciles every room of the workspace that any of these people has a source or a member row in. Locks the rooms
 * in order of id, so two of these running at once never wait on each other in a circle.
 */
const reconcileRoomsOf = async (trx: Transaction<Database>, { workspaceId, userIds }: ReconcileRoomsOf) => {
  if (userIds.length === 0) return

  const rooms = await trx
    .selectFrom('app.room_member_source')
    .innerJoin('app.room', 'app.room.id', 'app.room_member_source.room_id')
    .select('app.room.id')
    .where('app.room.workspace_id', '=', workspaceId)
    .where('app.room.deleted_at', 'is', null)
    .where('app.room_member_source.user_id', 'in', userIds)
    .union(
      trx
        .selectFrom('sync.room_member')
        .innerJoin('app.room', 'app.room.id', 'sync.room_member.room_id')
        .select('app.room.id')
        .where('sync.room_member.workspace_id', '=', workspaceId)
        .where('app.room.deleted_at', 'is', null)
        .where('sync.room_member.user_id', 'in', userIds),
    )
    .execute()

  const roomIds = [...new Set(rooms.map((room) => room.id))].toSorted()

  for (const roomId of roomIds) {
    const room = await lockRoom(trx, roomId)
    await reconcileRoomMembers(trx, room, { userIds })
  }
}

export default reconcileRoomsOf
