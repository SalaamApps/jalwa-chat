import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

const updateScheduledMessage = async (
  db: Kysely<Database>,
  id: string,
  { content, sendAt }: { content: string; sendAt: string },
) => {
  await db.updateTable('scheduled_message').set({ content, send_at: sendAt }).where('id', '=', id).execute()
}

export default updateScheduledMessage
