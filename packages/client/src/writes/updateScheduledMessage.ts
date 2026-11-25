import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

/**
 * Changes a message waiting to be sent: its text, its time, or both. Only what is given is written, so moving the time
 * never puts back older text changed elsewhere since.
 */
const updateScheduledMessage = async (
  db: Kysely<Database>,
  id: string,
  { content, sendAt }: { content?: string; sendAt?: string },
) => {
  const changes = {
    ...(content === undefined ? {} : { content }),
    ...(sendAt === undefined ? {} : { send_at: sendAt }),
  }
  if (Object.keys(changes).length === 0) return
  await db.updateTable('scheduled_message').set(changes).where('id', '=', id).execute()
}

export default updateScheduledMessage
