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
  // Leaves no "left" line in the room, so nobody there is told
  isQuiet?: boolean
}

/**
 * Takes someone added to a room out of it. Quietly, the room shows no line saying they left; the activity log still
 * records it for the admins.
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
