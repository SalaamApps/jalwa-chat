import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

// Removes the actor's own reaction to a message. Removing one that is not there changes nothing.
const removeReaction = async (trx: Transaction<Database>, actor: Actor, { messageId }: { messageId: string }) => {
  await trx
    .deleteFrom('sync.message_reaction')
    .where('message_id', '=', messageId)
    .where('user_id', '=', actor.userId)
    .execute()
}

export default removeReaction
