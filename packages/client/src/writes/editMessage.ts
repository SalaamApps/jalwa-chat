import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

type EditMessage = {
  messageId: string
  content: string
  // The message's edited_at as the device last saw it, so the backend can tell an edit made over a newer one
  editBaseAt: string | null
}

const editMessage = async (db: Kysely<Database>, { messageId, content, editBaseAt }: EditMessage) => {
  await db
    .updateTable('message')
    .set({ content, edited_at: new Date().toISOString(), edit_base_at: editBaseAt })
    .where('id', '=', messageId)
    .execute()
}

export default editMessage
