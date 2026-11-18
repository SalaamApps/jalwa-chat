import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import enqueue from '../../jobs/enqueue.ts'
import removeRoomContentJob from '../../jobs/kinds/removeRoomContentJob.ts'
import lockRoom from './lockRoom.ts'

/**
 * Deletes a room. It leaves every room list and every device at once: its members, its sources and the rows that
 * send its content by room all go. Its messages are archived and removed by a job, in batches, which takes them off
 * the devices of people who run the workspace too. Nothing can join or post in a deleted room, so no reconcile runs
 * for it again.
 */
const deleteRoom = async (
  trx: Transaction<Database>,
  { roomId, deletedByUserId }: { roomId: string; deletedByUserId: string | null },
) => {
  const room = await lockRoom(trx, roomId)
  await trx.updateTable('app.room').set({ deleted_at: new Date() }).where('id', '=', roomId).execute()

  await trx.deleteFrom('app.room_member_source').where('room_id', '=', roomId).execute()
  await trx.deleteFrom('sync.room_member').where('room_id', '=', roomId).execute()
  await trx.deleteFrom('sync.room_reader').where('room_id', '=', roomId).execute()
  await trx.deleteFrom('sync.member_period').where('room_id', '=', roomId).execute()
  await trx.deleteFrom('sync.user_room').where('room_id', '=', roomId).execute()
  await trx.deleteFrom('sync.admin_room').where('room_id', '=', roomId).execute()
  await trx.deleteFrom('sync.task_sender_room').where('room_id', '=', roomId).execute()

  await enqueue(trx, removeRoomContentJob, { roomId }, { key: `remove_room_content:${roomId}` })

  await recordAuditEvent(trx, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    actorUserId: deletedByUserId,
    action: 'room.delete',
    subjectType: 'room',
    subjectId: roomId,
  })
}

export default deleteRoom
