import { RoomEventType } from '@jalwa/shared/messages'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import assertRemovableAlone, { PERSONAL_SOURCES } from './assertRemovableAlone.ts'
import findRoomTargetOrFail from './findRoomTargetOrFail.ts'
import revokeRoomAccess from './revokeRoomAccess.ts'

type RemoveRoomMember = {
  roomId: string
  userId: string
  // Without trace: no "left" line, and their earlier "joined" lines go too, as if they had never been in the room
  isQuiet?: boolean
}

/**
 * Takes someone added to a room out of it, and the room off their devices, messages and all. Without trace, the room
 * also loses the lines saying they joined and left, though what they wrote stays; the activity log still records it
 * for the admins.
 */
const removeRoomMember = async (
  trx: Transaction<Database>,
  actor: Actor,
  { roomId, userId, isQuiet = false }: RemoveRoomMember,
) => {
  const { room, target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.remove_member', target)

  const member = await trx
    .selectFrom('sync.room_member')
    .select('id')
    .where('room_id', '=', roomId)
    .where('user_id', '=', userId)
    .where('left_at', 'is', null)
    .executeTakeFirst()
  if (!member) throw new NotFoundError('member')

  await assertRemovableAlone(trx, { roomId, userId })

  for (const source of PERSONAL_SOURCES) {
    await revokeRoomAccess(trx, { roomId, userIds: [userId], source, isQuiet })
  }

  // revokeRoomAccess holds the room's lock, so a join at the same time waits and writes its line after this
  if (isQuiet) {
    await trx
      .deleteFrom('sync.room_event')
      .where('room_id', '=', roomId)
      .where('user_id', '=', userId)
      .where('type', 'in', [RoomEventType.memberJoined, RoomEventType.memberLeft])
      .execute()
  }

  await recordAuditEvent(trx, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    actorUserId: actor.userId,
    action: 'room.remove_member',
    subjectType: 'user',
    subjectId: userId,
    details: { roomId, isQuiet },
  })
}

export default removeRoomMember
