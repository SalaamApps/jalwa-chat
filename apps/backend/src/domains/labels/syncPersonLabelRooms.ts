import { RoomHistory, RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import grantRoomAccess from '../rooms/grantRoomAccess.ts'
import revokeRoomAccess from '../rooms/revokeRoomAccess.ts'

type SyncPersonLabelRooms = {
  organisationId: string
  userId: string
  // Only the rooms of these workspaces. Leave out for every workspace of the organisation.
  workspaceIds?: string[]
}

/**
 * Brings a person's label sources in step with the labels they have: a source in each room that one of their labels
 * fills, in a workspace they are in, and none elsewhere. A new source takes the history the room chose for the label,
 * from the period current now. Rooms go in order of id, so this never waits in a circle with another transaction.
 */
const syncPersonLabelRooms = async (
  trx: Transaction<Database>,
  { organisationId, userId, workspaceIds }: SyncPersonLabelRooms,
) => {
  if (workspaceIds?.length === 0) return

  const [desired, existing] = await Promise.all([
    trx
      .selectFrom('app.room_person_label')
      .innerJoin('app.room', 'app.room.id', 'app.room_person_label.room_id')
      .innerJoin('app.person_label', 'app.person_label.label_id', 'app.room_person_label.label_id')
      .innerJoin('sync.workspace_member', (join) =>
        join
          .onRef('sync.workspace_member.workspace_id', '=', 'app.room.workspace_id')
          .onRef('sync.workspace_member.user_id', '=', 'app.person_label.user_id'),
      )
      .select(['app.room_person_label.room_id', 'app.room_person_label.label_id', 'app.room_person_label.from_joining'])
      .where('app.room.organisation_id', '=', organisationId)
      .where('app.room.deleted_at', 'is', null)
      .where('app.person_label.user_id', '=', userId)
      .$if(Boolean(workspaceIds), (query) => query.where('app.room.workspace_id', 'in', workspaceIds ?? []))
      .execute(),
    trx
      .selectFrom('app.room_member_source')
      .innerJoin('app.room', 'app.room.id', 'app.room_member_source.room_id')
      .select(['app.room_member_source.room_id', 'app.room_member_source.label_id'])
      .where('app.room.organisation_id', '=', organisationId)
      .where('app.room_member_source.user_id', '=', userId)
      .where('app.room_member_source.source', '=', RoomMemberSource.label)
      .$if(Boolean(workspaceIds), (query) => query.where('app.room.workspace_id', 'in', workspaceIds ?? []))
      .execute(),
  ])

  const getKey = (row: { room_id: string; label_id: string | null }) => `${row.room_id}:${row.label_id}`
  const desiredKeys = new Set(desired.map(getKey))
  const existingKeys = new Set(existing.map(getKey))

  const changes = [
    ...desired.filter((row) => !existingKeys.has(getKey(row))).map((row) => ({ ...row, grant: true })),
    ...existing
      .filter((row) => !desiredKeys.has(getKey(row)))
      .map((row) => ({ ...row, from_joining: false, grant: false })),
  ].toSorted((first, second) => first.room_id.localeCompare(second.room_id))

  for (const change of changes) {
    if (!change.label_id) continue

    if (change.grant) {
      await grantRoomAccess(trx, {
        roomId: change.room_id,
        userIds: [userId],
        source: RoomMemberSource.label,
        labelId: change.label_id,
        history: change.from_joining ? RoomHistory.fromJoining : RoomHistory.full,
        grantedByUserId: null,
      })
    } else {
      await revokeRoomAccess(trx, {
        roomId: change.room_id,
        userIds: [userId],
        source: RoomMemberSource.label,
        labelId: change.label_id,
      })
    }
  }
}

export default syncPersonLabelRooms
