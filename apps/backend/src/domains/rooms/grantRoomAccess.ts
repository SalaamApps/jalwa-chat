import type { RoomRole } from '@jalwa/shared/roles'
import type { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import lockMembers from './lockMembers.ts'
import lockRoom from './lockRoom.ts'
import reconcileRoomMembers from './reconcileRoomMembers.ts'

type GrantRoomAccess = {
  roomId: string
  userIds: string[]
  source: RoomMemberSource
  role?: RoomRole
  grantedByUserId: string | null
}

/**
 * The one way into a room. Records why each person is in it, then reconciles their membership. A person who already
 * has this source keeps it as it was. Callers check permission first.
 */
const grantRoomAccess = async (
  trx: Transaction<Database>,
  { roomId, userIds, source, role, grantedByUserId }: GrantRoomAccess,
) => {
  const target = await trx
    .selectFrom('app.room')
    .select(['organisation_id', 'workspace_id'])
    .where('id', '=', roomId)
    .executeTakeFirst()
  if (target) {
    await lockMembers(trx, { organisationId: target.organisation_id, workspaceId: target.workspace_id, userIds })
  }

  const room = await lockRoom(trx, roomId)
  if (userIds.length === 0) return room

  await trx
    .insertInto('app.room_member_source')
    .values(
      userIds.map((userId) => ({
        room_id: roomId,
        user_id: userId,
        source,
        ...(role ? { role } : {}),
        created_by_user_id: grantedByUserId,
      })),
    )
    .onConflict((conflict) => conflict.columns(['room_id', 'user_id', 'source', 'linked_user_id']).doNothing())
    .execute()

  await reconcileRoomMembers(trx, room, { userIds })
  return room
}

export default grantRoomAccess
