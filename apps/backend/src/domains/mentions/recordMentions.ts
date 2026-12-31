import type { Mentions } from '@jalwa/shared/mentions'
import { RoomKind } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database, Message } from '../../database/types.ts'

/**
 * Records who a message mentions, replacing what was recorded before, so an edit can add or take away a mention.
 * Everyone is one row with no person. A person is recorded only while they are in the room, or in a support
 * conversation while they are one of the workspace's admins, who answer it without joining. A made-up id records
 * nothing. Whether someone can read the message is checked when they are notified.
 */
const recordMentions = async (trx: Transaction<Database>, message: Message, { userIds, all, important }: Mentions) => {
  await trx.deleteFrom('app.mention').where('message_id', '=', message.id).execute()

  const everyone = all || important
  const members =
    everyone || userIds.length === 0
      ? []
      : await trx
          .selectFrom('sync.room_member')
          .select('user_id')
          .where('room_id', '=', message.room_id)
          .where('user_id', 'in', userIds)
          .where('user_id', '!=', message.author_user_id)
          .where('left_at', 'is', null)
          .union(
            trx
              .selectFrom('sync.admin_workspace')
              .select('user_id')
              .where('workspace_id', '=', message.workspace_id)
              .where('user_id', 'in', userIds)
              .where('user_id', '!=', message.author_user_id)
              .where((eb) =>
                eb.exists(
                  eb
                    .selectFrom('app.room')
                    .select('id')
                    .where('id', '=', message.room_id)
                    .where('kind', '=', RoomKind.support),
                ),
              ),
          )
          .execute()

  const rows = everyone
    ? [{ user_id: null, important }]
    : members.map((member) => ({ user_id: member.user_id, important: false }))
  if (rows.length === 0) return

  await trx
    .insertInto('app.mention')
    .values(rows.map((row) => ({ ...row, message_id: message.id, room_id: message.room_id })))
    .execute()
}

export default recordMentions
