import { LabelSelection } from '@jalwa/shared/labels'
import { RoomHistory, RoomMemberSource } from '@jalwa/shared/rooms'
import { z } from 'zod'

import projectAdminPersonLabels from '../../domains/labels/projectAdminPersonLabels.ts'
import projectMemberLabelIds from '../../domains/labels/projectMemberLabelIds.ts'
import syncPersonLabelRooms from '../../domains/labels/syncPersonLabelRooms.ts'
import checkBulkChange from '../../domains/members/checkBulkChange.ts'
import { PERSONAL_SOURCES } from '../../domains/rooms/assertRemovableAlone.ts'
import grantRoomAccess from '../../domains/rooms/grantRoomAccess.ts'
import revokeRoomAccess from '../../domains/rooms/revokeRoomAccess.ts'
import loadActor from '../../permissions/loadActor.ts'
import defineJobKind from '../JobKind.ts'

/**
 * Makes a bulk change. Each room is one transaction for everyone, so adding people from when they join starts one
 * history period, and each person's labels are one transaction for them, so nothing holds the whole workspace. Every
 * step can run again without changing more, so a run that stops is simply run again. It checks again first, as the
 * admin who asked can act now.
 */
const bulkChangeJob = defineJobKind({
  name: 'bulk_change',
  lane: 'bulk',
  schema: z.object({
    actorUserId: z.uuid(),
    workspaceId: z.uuid(),
    userIds: z.array(z.uuid()),
    addLabelIds: z.array(z.uuid()),
    removeLabelIds: z.array(z.uuid()),
    addRoomIds: z.array(z.uuid()),
    removeRoomIds: z.array(z.uuid()),
    roomHistory: z.enum(RoomHistory),
  }),
  maxAttempts: 5,
  alertOnFailure: true,
  leaseMs: 30 * 60 * 1000, // 30 mins
  backoffMs: (attempts) => attempts * 60 * 1000, // 1 min, 2, 3...
  run: async ({ db }, { actorUserId, ...change }) => {
    const actor = await loadActor(db, actorUserId)
    const { organisationId } = await checkBulkChange(db, actor, change)
    const { userIds } = change

    for (const roomId of change.addRoomIds.toSorted()) {
      await db.transaction().execute((trx) =>
        grantRoomAccess(trx, {
          roomId,
          userIds,
          source: RoomMemberSource.direct,
          history: change.roomHistory,
          grantedByUserId: actorUserId,
        }),
      )
    }
    for (const roomId of change.removeRoomIds.toSorted()) {
      await db.transaction().execute(async (trx) => {
        for (const source of PERSONAL_SOURCES) await revokeRoomAccess(trx, { roomId, userIds, source })
      })
    }

    if (change.addLabelIds.length === 0 && change.removeLabelIds.length === 0) return
    for (const userId of userIds) {
      await db.transaction().execute(async (trx) => {
        if (change.removeLabelIds.length > 0) {
          await trx
            .deleteFrom('app.person_label')
            .where('user_id', '=', userId)
            .where('label_id', 'in', change.removeLabelIds)
            .execute()
        }
        if (change.addLabelIds.length > 0) {
          // A group that takes one keeps only the label added
          await trx
            .deleteFrom('app.person_label')
            .where('user_id', '=', userId)
            .where('label_id', 'not in', change.addLabelIds)
            .where('label_id', 'in', (eb) =>
              eb
                .selectFrom('sync.label as held')
                .innerJoin('sync.label_group', 'sync.label_group.id', 'held.group_id')
                .innerJoin('sync.label as added', 'added.group_id', 'held.group_id')
                .select('held.id')
                .where('sync.label_group.selection', '=', LabelSelection.one)
                .where('added.id', 'in', change.addLabelIds),
            )
            .execute()
          await trx
            .insertInto('app.person_label')
            .values(
              change.addLabelIds.map((labelId) => ({
                organisation_id: organisationId,
                user_id: userId,
                label_id: labelId,
              })),
            )
            .onConflict((conflict) => conflict.columns(['label_id', 'user_id']).doNothing())
            .execute()
        }
        await projectMemberLabelIds(trx, { organisationId, userIds: [userId] })
        await projectAdminPersonLabels(trx, { organisationId, userIds: [userId] })
        await syncPersonLabelRooms(trx, { organisationId, userId })
      })
    }
  },
})

export default bulkChangeJob
