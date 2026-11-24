import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

const deleteScheduledMessage = async (db: Kysely<Database>, id: string) => {
  await db.deleteFrom('scheduled_message').where('id', '=', id).execute()
}

export default deleteScheduledMessage
