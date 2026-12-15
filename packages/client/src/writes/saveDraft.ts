import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'
import upsert from './_upsert.ts'

// What changes: the text, or the app's JSON for the quote, files or voice note, null to remove it
type DraftChange = { content?: string; quote?: string | null; files?: string | null; voice?: string | null }

/**
 * Keeps what the person has started in a room but not sent, on this device only. Each call changes only what it is
 * given, so the text saving never loses a voice note; a draft left with nothing in it is deleted.
 */
const saveDraft = async (db: Kysely<Database>, { roomId, ...change }: { roomId: string } & DraftChange) => {
  await db.transaction().execute(async (trx) => {
    const existing = await trx
      .selectFrom('draft')
      .select(['content', 'quote', 'files', 'voice'])
      .where('id', '=', roomId)
      .executeTakeFirst()
    const content = change.content ?? existing?.content ?? ''
    const quote = change.quote === undefined ? (existing?.quote ?? null) : change.quote
    const files = change.files === undefined ? (existing?.files ?? null) : change.files
    const voice = change.voice === undefined ? (existing?.voice ?? null) : change.voice

    if (!content.trim() && !quote && !files && !voice) {
      await trx.deleteFrom('draft').where('id', '=', roomId).execute()
      return
    }
    await upsert(trx, 'draft', roomId, {
      room_id: roomId,
      content,
      quote,
      files,
      voice,
      updated_at: new Date().toISOString(),
    })
  })
}

export default saveDraft
