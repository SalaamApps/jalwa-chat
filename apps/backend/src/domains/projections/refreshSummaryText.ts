import type { Transaction } from 'kysely'

import type { Database, Message } from '../../database/types.ts'

const PREVIEW_MAX_LENGTH = 200

/**
 * Brings a room summary's text in step after its newest message is edited or deleted. Only posting moves the summary
 * to a newer message, under the room's lock, so an edit racing a post never puts an older message back.
 */
const refreshSummaryText = async (trx: Transaction<Database>, message: Message) => {
  await trx
    .updateTable('sync.room_summary')
    .set({ last_content: message.content.slice(0, PREVIEW_MAX_LENGTH) })
    .where('room_id', '=', message.room_id)
    .where('last_message_id', '=', message.id)
    .where('last_content', 'is distinct from', message.content.slice(0, PREVIEW_MAX_LENGTH))
    .execute()
}

export default refreshSummaryText
