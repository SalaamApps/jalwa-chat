import { RoomRole } from '@jalwa/shared/roles'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

/**
 * Marks which of a room's member rows are hidden from its members: in a room that hides them, everyone but the room's
 * admins and the people who run the workspace. A row that changes moves to the room's current period, where people
 * added from when they joined read the member list. Writes only the difference.
 */
const projectMemberVisibility = async (trx: Transaction<Database>, { roomId }: { roomId: string }) => {
  const isHidden = sql<boolean>`room.members_hidden AND member.role <> ${RoomRole.admin} AND NOT member.runs_workspace`

  await trx
    .updateTable('sync.room_member as member')
    .from('app.room as room')
    .set({ hidden_from_members: isHidden, room_period_id: sql<string>`room.current_period_id` })
    .whereRef('room.id', '=', 'member.room_id')
    .where('member.room_id', '=', roomId)
    .where(sql<boolean>`member.hidden_from_members IS DISTINCT FROM (${isHidden})`)
    .execute()
}

export default projectMemberVisibility
