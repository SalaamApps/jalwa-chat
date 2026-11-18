import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

// Cancels the actor's own scheduled message. Its job finds nothing to send. Cancelling one that is not there changes nothing.
const cancelScheduledMessage = async (trx: Transaction<Database>, actor: Actor, { id }: { id: string }) => {
  await trx.deleteFrom('sync.scheduled_message').where('id', '=', id).where('user_id', '=', actor.userId).execute()
}

export default cancelScheduledMessage
