import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import ValidationError from '../../errors/ValidationError.ts'
import projectMemberVisibility from '../projections/projectMemberVisibility.ts'
import projectRoomReaders from '../projections/projectRoomReaders.ts'
import projectUserRooms from '../projections/projectUserRooms.ts'
import assertValidRoomDeletion from './assertValidRoomDeletion.ts'
import findRoomTargetOrFail from './findRoomTargetOrFail.ts'

export type UpdateRoomPayload = {
  roomId: string
  name?: string
  description?: string | null
  postPermission?: RoomPostPermission
  allowForwarding?: boolean
  // Only while only admins post
  membersHidden?: boolean
  // Applies to messages posted from now on
  autoDeleteHours?: number | null
  deleteAt?: Date | null
}

/**
 * Changes a room's settings. The details are copied onto every member's room list entry in the same transaction, so
 * renaming a room of 2,000 people rewrites 2,000 rows.
 *
 * A room where only admins post can hide its members from each other; letting everyone post shows them again.
 *
 * Turning auto-delete on also turns forwarding off, unless the same change says otherwise. Auto-delete applies to
 * messages posted from then on. A support conversation keeps its messages, since reports are copied into it.
 */
const updateRoom = async (trx: Transaction<Database>, actor: Actor, { roomId, ...changes }: UpdateRoomPayload) => {
  const { room, target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.edit', target)
  // Choosing the day a room deletes itself is deleting it, which only people who run the workspace may
  if (changes.deleteAt !== undefined) assertCan(actor, 'room.delete', target)
  assertValidRoomDeletion(room.kind, changes)
  const turnsOnAutoDelete = !room.auto_delete_hours && Boolean(changes.autoDeleteHours)
  const allowForwarding = changes.allowForwarding ?? (turnsOnAutoDelete ? false : undefined)
  // Members who can post are seen by each other anyway, so letting everyone post shows the members again
  const isBroadcast = (changes.postPermission ?? room.post_permission) === RoomPostPermission.admins
  if (changes.membersHidden && !isBroadcast) {
    throw new ValidationError([
      { path: 'membersHidden', message: 'Only a room where only admins post can hide its members.' },
    ])
  }
  const membersHidden = isBroadcast ? changes.membersHidden : false

  const updated = await trx
    .updateTable('app.room')
    .set({
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.description !== undefined ? { description: changes.description } : {}),
      ...(changes.postPermission !== undefined ? { post_permission: changes.postPermission } : {}),
      ...(allowForwarding !== undefined ? { allow_forwarding: allowForwarding } : {}),
      ...(membersHidden !== undefined ? { members_hidden: membersHidden } : {}),
      ...(changes.autoDeleteHours !== undefined ? { auto_delete_hours: changes.autoDeleteHours } : {}),
      ...(changes.deleteAt !== undefined ? { delete_at: changes.deleteAt } : {}),
      updated_at: new Date(),
    })
    .where('id', '=', roomId)
    .returningAll()
    .executeTakeFirstOrThrow()

  // Readers of a room made a broadcast stop seeing receipts, and the reverse
  await projectRoomReaders(trx, { roomId })
  await projectUserRooms(trx, { roomId })
  await projectMemberVisibility(trx, { roomId })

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
