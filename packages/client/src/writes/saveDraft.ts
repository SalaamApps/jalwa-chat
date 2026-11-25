import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

// Keeps what the person has written in a room but not sent, on this device only. Empty text deletes the draft
const saveDraft = async (db: Kysely<Database>, { roomId, content }: { roomId: string; content: string }) => {
  if (!content.trim()) {
    await db.deleteFrom('draft').where('id', '=', roomId).execute()
    return
  }
  await db
    .transaction()
    .execute((trx) => upsert(trx, 'draft', roomId, { room_id: roomId, content, updated_at: new Date().toISOString() }))
}

export default saveDraft
