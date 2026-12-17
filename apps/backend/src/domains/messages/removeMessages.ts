import type { MessageRevisionReason } from '@jalwa/shared/messages'
import type { Transaction } from 'kysely'

import type { Database, Message } from '../../database/types.ts'
import projectRoomSummary from '../projections/projectRoomSummary.ts'
import deleteMessageParts from './deleteMessageParts.ts'

/**
 * Removes messages outright, for auto-delete and deleted rooms: archives what each said and which files it had, then
 * deletes the rows and everything that hangs from them, people's saves included. A message deleted earlier was
 * archived then, so it is not archived again. Replies and forwarded copies stay and must allow for the message being
 * gone. The caller holds the messages' row locks.
 */
const removeMessages = async (
  trx: Transaction<Database>,
  messages: Message[],
  { reason }: { reason: MessageRevisionReason.expired | MessageRevisionReason.roomDeleted },
) => {
  if (messages.length === 0) return
  const messageIds = messages.map((message) => message.id)

  const attachments = await trx
    .selectFrom('sync.attachment')
    .select(['message_id', 'stored_file_id'])
    .where('message_id', 'in', messageIds)
    .execute()

  const archived = messages.filter((message) => !message.deleted_at)
  if (archived.length > 0) {
    await trx
      .insertInto('app.message_revision')
      .values(
        archived.map((message) => ({
          message_id: message.id,
          room_id: message.room_id,
          author_user_id: message.author_user_id,
          content: message.content,
          reason,
          revised_by_user_id: null,
          stored_file_ids: attachments
            .filter((attachment) => attachment.message_id === message.id)
            .map((attachment) => attachment.stored_file_id),
        })),
      )
      .execute()
  }

  await deleteMessageParts(trx, messageIds)
  await trx.deleteFrom('sync.saved_message').where('message_id', 'in', messageIds).execute()
  await trx.deleteFrom('sync.unheard_voice_note').where('message_id', 'in', messageIds).execute()
  await trx.deleteFrom('sync.message_forward').where('message_id', 'in', messageIds).execute()
  await trx.deleteFrom('sync.message').where('id', 'in', messageIds).execute()
  // Only a room whose summary named a removed message needs it worked out again
  const summarised = await trx
    .selectFrom('sync.room_summary')
    .select('room_id')
    .where('last_message_id', 'in', messageIds)
    .execute()
  for (const { room_id: roomId } of summarised) await projectRoomSummary(trx, roomId)
}

export default removeMessages
