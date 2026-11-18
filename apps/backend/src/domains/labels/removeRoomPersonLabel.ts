import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'
import revokeRoomAccess from '../rooms/revokeRoomAccess.ts'

/**
 * Takes a label for people off a room. Everyone it brought in leaves, unless they are in the room another way.
 * Taking off one that is not there changes nothing.
 */
const removeRoomPersonLabel = async (
  trx: Transaction<Database>,
  actor: Actor,
  { roomId, labelId }: { roomId: string; labelId: string },
) => {
  const { room } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'label.manage', {
    type: 'workspace',
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
  })

  const deleted = await trx
    .deleteFrom('app.room_person_label')
    .where('room_id', '=', roomId)
    .where('label_id', '=', labelId)
    .executeTakeFirst()
  if (deleted.numDeletedRows === 0n) return

  const sources = await trx
    .selectFrom('app.room_member_source')
    .select('user_id')
    .where('room_id', '=', roomId)
    .where('source', '=', RoomMemberSource.label)
    .where('label_id', '=', labelId)
    .execute()

  await revokeRoomAccess(trx, {
    roomId,
    userIds: sources.map((source) => source.user_id),
    source: RoomMemberSource.label,
    labelId,
  })

  await recordAuditEvent(trx, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    actorUserId: actor.userId,
    action: 'room.remove_person_label',
    subjectType: 'room',
    subjectId: roomId,
    details: { labelId, people: sources.length },
  })
}

export default removeRoomPersonLabel
