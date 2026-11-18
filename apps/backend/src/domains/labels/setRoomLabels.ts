import { LabelAppliesTo, LabelAudience } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import assertCan from '../../permissions/assertCan.ts'
import projectUserRooms from '../projections/projectUserRooms.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'
import findApplicableLabelsOrFail from './findApplicableLabelsOrFail.ts'

/**
 * Sets which room labels a room has. Workspace admins may use any, and a room's own admins those for everyone, since
 * labels for admins only never reach them. A room admin's change keeps the labels for admins only it already has.
 * A room's labels only organise; they never change who can read it.
 */
const setRoomLabels = async (
  trx: Transaction<Database>,
  actor: Actor,
  { roomId, labelIds }: { roomId: string; labelIds: string[] },
) => {
  const { room, target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.label', target)
  const managesLabels = can(actor, 'label.manage', {
    type: 'workspace',
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
  })

  const labels = await findApplicableLabelsOrFail(trx, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    appliesTo: LabelAppliesTo.rooms,
    labelIds,
  })
  if (!managesLabels && labels.some((label) => label.audience === LabelAudience.admins)) throw new ForbiddenError()

  const current = await trx
    .selectFrom('app.room_label')
    .innerJoin('sync.label', 'sync.label.id', 'app.room_label.label_id')
    .select(['app.room_label.label_id', 'sync.label.audience'])
    .where('app.room_label.room_id', '=', roomId)
    // Archived labels are off the picker, so a change never names them, and they stay as they are
    .where('sync.label.archived_at', 'is', null)
    .execute()

  const wanted = new Set([
    ...labelIds,
    ...(managesLabels ? [] : current.filter((row) => row.audience === LabelAudience.admins).map((row) => row.label_id)),
  ])
  const currentIds = new Set(current.map((row) => row.label_id))
  const removed = [...currentIds].filter((labelId) => !wanted.has(labelId))
  const added = [...wanted].filter((labelId) => !currentIds.has(labelId))
  if (removed.length === 0 && added.length === 0) return

  if (removed.length > 0) {
    await trx.deleteFrom('app.room_label').where('room_id', '=', roomId).where('label_id', 'in', removed).execute()
  }
  if (added.length > 0) {
    await trx
      .insertInto('app.room_label')
      .values(added.map((labelId) => ({ room_id: roomId, label_id: labelId })))
      .execute()
  }

  await projectUserRooms(trx, { roomId })

  await recordAuditEvent(trx, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    actorUserId: actor.userId,
    action: 'room.set_labels',
    subjectType: 'room',
    subjectId: roomId,
    details: { added, removed },
  })
}

export default setRoomLabels
