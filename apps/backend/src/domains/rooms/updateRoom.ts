import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectRoomReaders from '../projections/projectRoomReaders.ts'
import projectUserRooms from '../projections/projectUserRooms.ts'
import findRoomTargetOrFail from './findRoomTargetOrFail.ts'

export type UpdateRoomPayload = {
  roomId: string
  name?: string
  description?: string | null
  postPermission?: RoomPostPermission
  allowForwarding?: boolean
}

/**
 * Changes a room's settings. The details are copied onto every member's room list entry in the same transaction, so
 * renaming a room of 2,000 people rewrites 2,000 rows.
 */
const updateRoom = async (trx: Transaction<Database>, actor: Actor, { roomId, ...changes }: UpdateRoomPayload) => {
  const { room, target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.edit', target)

  const updated = await trx
    .updateTable('app.room')
    .set({
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.description !== undefined ? { description: changes.description } : {}),
      ...(changes.postPermission !== undefined ? { post_permission: changes.postPermission } : {}),
      ...(changes.allowForwarding !== undefined ? { allow_forwarding: changes.allowForwarding } : {}),
      updated_at: new Date(),
    })
    .where('id', '=', roomId)
    .returningAll()
    .executeTakeFirstOrThrow()

  // Readers of a room made a broadcast stop seeing receipts, and the reverse
  await projectRoomReaders(trx, { roomId })
  await projectUserRooms(trx, { roomId })

  await recordAuditEvent(trx, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    actorUserId: actor.userId,
    action: 'room.update',
    subjectType: 'room',
    subjectId: roomId,
    details: { changed: Object.keys(changes) },
  })

  return updated
}

export default updateRoom
