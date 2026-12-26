import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import lockRoom from '../rooms/lockRoom.ts'
import reconcileRoomMembers from '../rooms/reconcileRoomMembers.ts'

/**
 * Takes people whose role stopped reading every room out of the rooms of the workspace they were in only because they
 * wrote in them as an admin, such as other people's private conversations with the admins. Call it after their role
 * is projected, as the rooms are reconciled from what the membership allows.
 */
const leavePostedRooms = async (
  trx: Transaction<Database>,
  { workspaceId, userIds }: { workspaceId: string; userIds: string[] },
) => {
  if (userIds.length === 0) return

  const left = await trx
    .deleteFrom('app.room_member_source')
    .where('user_id', 'in', userIds)
    .where('source', '=', RoomMemberSource.posted)
    .where('room_id', 'in', (eb) => eb.selectFrom('app.room').select('id').where('workspace_id', '=', workspaceId))
    .returning(['room_id', 'user_id'])
    .execute()

  const leftByRoomId = Map.groupBy(left, (source) => source.room_id)
  // In order of id, so two of these running at once never wait on each other in a circle
  for (const roomId of [...leftByRoomId.keys()].toSorted()) {
    const room = await lockRoom(trx, roomId)
    await reconcileRoomMembers(trx, room, { userIds: (leftByRoomId.get(roomId) ?? []).map((source) => source.user_id) })
  }
}

export default leavePostedRooms
