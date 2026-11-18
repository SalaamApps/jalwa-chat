import type { RoomRole } from '@jalwa/shared/roles'
import { RoomHistory, RoomKind, RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import PrivateSupportConversationError from '../../errors/PrivateSupportConversationError.ts'
import lockMembers from './lockMembers.ts'
import lockRoom from './lockRoom.ts'
import reconcileRoomMembers from './reconcileRoomMembers.ts'
import takeJoinPeriod from './takeJoinPeriod.ts'

type GrantRoomAccess = {
  roomId: string
  userIds: string[]
  source: RoomMemberSource
  role?: RoomRole
  // For a label source, the label that brings them in
  labelId?: string | null
  // In full by default. From joining gives only what is posted from now on.
  history?: RoomHistory
  grantedByUserId: string | null
}

/**
 * The one way into a room. Records why each person is in it, then reconciles their membership. Callers check
 * permission first. Nobody is added to someone else's support conversation, whatever the caller.
 *
 * A person who already has this source keeps it, except that a grant in full widens one that gave the room from a
 * period, which is how someone is given the earlier messages.
 */
const grantRoomAccess = async (
  trx: Transaction<Database>,
  { roomId, userIds, source, role, labelId = null, history = RoomHistory.full, grantedByUserId }: GrantRoomAccess,
) => {
  const target = await trx
    .selectFrom('app.room')
    .select(['organisation_id', 'workspace_id'])
    .where('id', '=', roomId)
    .executeTakeFirst()
  if (target) {
    await lockMembers(trx, { organisationId: target.organisation_id, workspaceId: target.workspace_id, userIds })
  }

  const lockedRoom = await lockRoom(trx, roomId)
  if (userIds.length === 0) return lockedRoom

  // A support conversation is its person's alone. Admins come in by answering, and a main account through its links.
  const isSupportIntruder = (userId: string) =>
    source !== RoomMemberSource.posted && (source !== RoomMemberSource.direct || userId !== lockedRoom.support_user_id)
  if (lockedRoom.kind === RoomKind.support && userIds.some(isSupportIntruder)) {
    throw new PrivateSupportConversationError()
  }

  const room = history === RoomHistory.fromJoining ? await takeJoinPeriod(trx, lockedRoom) : lockedRoom
  const fromPeriodId = history === RoomHistory.fromJoining ? room.current_period_id : null

  await trx
    .insertInto('app.room_member_source')
    .values(
      userIds.map((userId) => ({
        room_id: roomId,
        user_id: userId,
        source,
        ...(role ? { role } : {}),
        from_period_id: fromPeriodId,
        label_id: labelId,
        created_by_user_id: grantedByUserId,
      })),
    )
    .onConflict((conflict) => {
      const columns = conflict.columns(['room_id', 'user_id', 'source', 'linked_user_id', 'label_id'])
      return fromPeriodId ? columns.doNothing() : columns.doUpdateSet({ from_period_id: null })
    })
    .execute()

  await reconcileRoomMembers(trx, room, { userIds })
  return room
}

export default grantRoomAccess
