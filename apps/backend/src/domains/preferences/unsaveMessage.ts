import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

const unsaveMessage = async (trx: Transaction<Database>, actor: Actor, { messageId }: { messageId: string }) => {
  await trx
    .deleteFrom('sync.saved_message')
    .where('user_id', '=', actor.userId)
    .where('message_id', '=', messageId)
    .execute()
}

export default unsaveMessage
