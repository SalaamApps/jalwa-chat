import type { Kysely } from 'kysely'

import type { Database } from '../../database/types.ts'
import projectUserRooms from '../projections/projectUserRooms.ts'
import projectAdminPersonLabels from './projectAdminPersonLabels.ts'
import projectMemberLabelIds from './projectMemberLabelIds.ts'

const BATCH_SIZE = 200

/**
 * Brings every copy of a label in step after it changes: the member rows of everyone who has it, the admins' copies,
 * and the room list entries of every room that has it. One room, or one batch of people, per transaction, so a label on
 * thousands of people never holds a long lock.
 */
const refreshLabelCopies = async (db: Kysely<Database>, labelId: string) => {
  const label = await db.selectFrom('sync.label').select('organisation_id').where('id', '=', labelId).executeTakeFirst()
  if (!label) return

  const [holders, rooms] = await Promise.all([
    db.selectFrom('app.person_label').select('user_id').where('label_id', '=', labelId).orderBy('user_id').execute(),
    db.selectFrom('app.room_label').select('room_id').where('label_id', '=', labelId).orderBy('room_id').execute(),
  ])

  for (let start = 0; start < holders.length; start += BATCH_SIZE) {
    const userIds = holders.slice(start, start + BATCH_SIZE).map((holder) => holder.user_id)
    await db.transaction().execute(async (trx) => {
      await projectMemberLabelIds(trx, { organisationId: label.organisation_id, userIds })
      await projectAdminPersonLabels(trx, { organisationId: label.organisation_id, userIds })
    })
  }

  for (const { room_id: roomId } of rooms) {
    await db.transaction().execute((trx) => projectUserRooms(trx, { roomId }))
  }
}

export default refreshLabelCopies
