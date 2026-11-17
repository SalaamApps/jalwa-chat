import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import RoomMembershipLockedError from '../../errors/RoomMembershipLockedError.ts'

// Sources a person can be taken out of one at a time. The rest belong to a group: a label, a linked account, or the
// whole workspace.
const PERSONAL_SOURCES: ReadonlySet<RoomMemberSource> = new Set([RoomMemberSource.direct, RoomMemberSource.posted])

/**
 * Refuses to take someone out of a room on their own when a group keeps them in it. A label is a unit: nobody in a
 * room through a label can be removed from it alone.
 */
const assertRemovableAlone = async (
  trx: Transaction<Database>,
  { roomId, userId }: { roomId: string; userId: string },
) => {
  const sources = await trx
    .selectFrom('app.room_member_source')
    .select('source')
    .where('room_id', '=', roomId)
    .where('user_id', '=', userId)
    .execute()

  if (sources.some((row) => !PERSONAL_SOURCES.has(row.source))) throw new RoomMembershipLockedError()
}

export { PERSONAL_SOURCES }
export default assertRemovableAlone
