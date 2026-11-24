import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

const unsaveMessage = async (db: Kysely<Database>, { messageId, userId }: { messageId: string; userId: string }) => {
  await db
    .deleteFrom('saved_message')
    .where('id', '=', makeKeyedId('saved_message', userId, messageId))
    .execute()
}

export default unsaveMessage
