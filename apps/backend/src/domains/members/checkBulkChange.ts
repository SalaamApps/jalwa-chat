import { LabelAppliesTo } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import assertCan from '../../permissions/assertCan.ts'
import findApplicableLabelsOrFail from '../labels/findApplicableLabelsOrFail.ts'
import assertCanAddPeople from '../rooms/assertCanAddPeople.ts'
import type { BulkChange } from './BulkChange.ts'

/**
 * Checks that the actor may make a bulk change, and works out what it does to each person: how many rooms they join
 * and how many they leave, from the rooms named and the rooms the labels fill. Changes nothing, so it is also the
 * preview: "Adds Jane to 12 rooms". Someone in a room through a label stays in it when the room is taken away. A label
 * added from a group that takes one replaces the one each person had from it.
 */
const checkBulkChange = async (db: DatabaseExecutor, actor: Actor, change: BulkChange) => {
  const { workspaceId, userIds, addLabelIds, removeLabelIds, addRoomIds, removeRoomIds } = change
  const workspace = await db
    .selectFrom('app.workspace')
    .select('organisation_id')
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  const organisationId = workspace.organisation_id

  if (addLabelIds.length > 0 || removeLabelIds.length > 0) {
    assertCan(actor, 'label.manage', { type: 'workspace', organisationId, workspaceId })
    await findApplicableLabelsOrFail(db, {
      organisationId,
      workspaceId,
      appliesTo: LabelAppliesTo.people,
      labelIds: addLabelIds,
    })
    // Archived labels can still be taken off, but only this workspace's and the organisation's
    const removable = removeLabelIds.length
      ? await db
          .selectFrom('sync.label')
          .select('id')
          .where('id', 'in', removeLabelIds)
          .where('organisation_id', '=', organisationId)
          .where('applies_to', '=', LabelAppliesTo.people)
          .where((eb) => eb.or([eb('workspace_id', 'is', null), eb('workspace_id', '=', workspaceId)]))
          .execute()
      : []
    if (removable.length !== new Set(removeLabelIds).size) {
      throw new ValidationError([{ path: 'removeLabelIds', message: 'One of these labels cannot be used here.' }])
    }
  }

  const roomIds = [...new Set([...addRoomIds, ...removeRoomIds])]
  const rooms =
    roomIds.length > 0
      ? await db
          .selectFrom('app.room')
          .select('id')
          .where('id', 'in', roomIds)
          .where('workspace_id', '=', workspaceId)
          .where('deleted_at', 'is', null)
          .execute()
      : []
  if (rooms.length !== roomIds.length) throw new NotFoundError('room')
  for (const roomId of addRoomIds) {
    assertCan(actor, 'room.add_member', { type: 'room', organisationId, workspaceId, roomId })
  }
  for (const roomId of removeRoomIds) {
    assertCan(actor, 'room.remove_member', { type: 'room', organisationId, workspaceId, roomId })
  }
  await assertCanAddPeople(db, actor, { organisationId, workspaceId, userIds })

  const [labelRooms, memberships] = await Promise.all([
    addLabelIds.length > 0
      ? db
          .selectFrom('app.room_person_label')
          .innerJoin('app.room', 'app.room.id', 'app.room_person_label.room_id')
          .select('app.room_person_label.room_id')
          .where('app.room_person_label.label_id', 'in', addLabelIds)
          .where('app.room.workspace_id', '=', workspaceId)
          .where('app.room.deleted_at', 'is', null)
          .execute()
      : [],
    db
      .selectFrom('sync.room_member')
      .select(['user_id', 'room_id'])
      .where('workspace_id', '=', workspaceId)
      .where('user_id', 'in', userIds)
      .where('left_at', 'is', null)
      .execute(),
  ])

  const joining = new Set([...addRoomIds, ...labelRooms.map((row) => row.room_id)])
  const roomIdsByUserId = new Map<string, Set<string>>()
  for (const row of memberships) {
    const roomIds = roomIdsByUserId.get(row.user_id) ?? new Set()
    roomIds.add(row.room_id)
    roomIdsByUserId.set(row.user_id, roomIds)
  }
  const people = userIds.map((userId) => {
    const current = roomIdsByUserId.get(userId) ?? new Set()
    return {
      userId,
      joins: [...joining].filter((roomId) => !current.has(roomId)).length,
      leaves: removeRoomIds.filter((roomId) => current.has(roomId)).length,
    }
  })

  return { organisationId, people }
}

export default checkBulkChange
