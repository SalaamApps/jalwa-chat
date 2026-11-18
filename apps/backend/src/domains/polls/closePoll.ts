import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import findPollOrFail from './findPollOrFail.ts'

/**
 * Closes a poll now. Its author may, and so may the room's admins and the workspace's admins. Closing a closed poll
 * changes nothing.
 */
const closePoll = async (
  trx: Transaction<Database>,
  actor: Actor,
  { pollId }: { pollId: string },
  options: CanOptions = {},
) => {
  const { poll, target } = await findPollOrFail(trx, actor, pollId)

  const message = await trx
    .selectFrom('sync.message')
    .select('author_user_id')
    .where('id', '=', poll.message_id)
    .executeTakeFirst()
  if (message?.author_user_id === actor.userId) {
    assertCan(actor, 'message.post', target, options)
  } else {
    assertCan(actor, 'poll.close_any', target, options)
  }

  if (poll.closed_at) return poll

  return trx
    .updateTable('sync.poll')
    .set({ closed_at: new Date(), closed_by_user_id: actor.userId })
    .where('id', '=', pollId)
    .returningAll()
    .executeTakeFirstOrThrow()
}

export default closePoll
