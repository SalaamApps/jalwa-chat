import { MessageRevisionReason } from '@jalwa/shared/messages'
import type { Transaction } from 'kysely'

import type { Database, Message } from '../../database/types.ts'

/**
 * Deletes a message the soft way: archives what it said and which files it had, removes everything that hangs from
 * it, and blanks its text while keeping its row. The caller holds the message's row lock and has checked permission.
 */
const blankMessage = async (
  trx: Transaction<Database>,
  message: Message,
  { deletedByUserId }: { deletedByUserId: string },
) => {
  const attachments = await trx
    .selectFrom('sync.attachment')
    .select('stored_file_id')
    .where('message_id', '=', message.id)
    .execute()

  await trx
    .insertInto('app.message_revision')
    .values({
      message_id: message.id,
      room_id: message.room_id,
      author_user_id: message.author_user_id,
      content: message.content,
      reason: MessageRevisionReason.deleted,
      revised_by_user_id: deletedByUserId,
      stored_file_ids: attachments.map((attachment) => attachment.stored_file_id),
    })
    .execute()

  // Its files stay in storage while the archive points at them
  await trx.deleteFrom('sync.message_reaction').where('message_id', '=', message.id).execute()
  await trx.deleteFrom('sync.attachment').where('message_id', '=', message.id).execute()
  await trx.deleteFrom('sync.poll').where('message_id', '=', message.id).execute()
  await trx.deleteFrom('sync.message_pin').where('message_id', '=', message.id).execute()

  return trx
    .updateTable('sync.message')
    .set({ content: '', deleted_at: new Date() })
    .where('id', '=', message.id)
    .returningAll()
    .executeTakeFirstOrThrow()
}

export default blankMessage
