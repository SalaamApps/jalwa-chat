import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import { MessageRevisionReason } from '@jalwa/shared/messages'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import EditedElsewhereError from '../../errors/EditedElsewhereError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import MessageDeletedError from '../../errors/MessageDeletedError.ts'
import assertCanPost from './assertCanPost.ts'
import censorText from '../safety/censorText.ts'
import loadBlockedWords from '../safety/loadBlockedWords.ts'
import findMessageOrFail from './findMessageOrFail.ts'
import assertCanReplyInThread from '../todos/assertCanReplyInThread.ts'

export type EditMessagePayload = {
  messageId: string
  content: string
  editedAt: Date
  // The edited_at of the version the device changed, or null if it changed the original
  editBaseAt: Date | null
}

// An edit's edited_at is the device's own time, kept as it is. It names the version the edit made, so a replay of the
// same edit recognises its own result, and the next edit names it as its base. Nothing is ordered by it.

const sameTime = (first: Date | null, second: Date | null): boolean =>
  (first?.getTime() ?? null) === (second?.getTime() ?? null)

/**
 * Changes a message's text. Only its author may, while they may still post in the room. An edit made offline against
 * an older version is rejected as edited elsewhere, so it never undoes a newer one. Sending the same edit twice
 * applies it once, even if the word list changed in between. A replay that arrives after a newer edit is rejected as
 * edited elsewhere. What the message said before goes to the archive admins can read.
 */
const editMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { messageId, content, editedAt, editBaseAt }: EditMessagePayload,
  options: CanOptions = {},
) => {
  const { message, room, target } = await findMessageOrFail(trx, messageId)
  if (message.author_user_id !== actor.userId) throw new ForbiddenError()
  if (message.thread_user_id) {
    const thread = { threadUserId: message.thread_user_id, todoSenderId: message.todo_sender_id }
    await assertCanReplyInThread(trx, actor, target, thread, options)
  } else {
    assertCanPost(actor, room, target, options)
  }
  if (message.deleted_at) throw new MessageDeletedError()

  // The original text is never stored, so the censored text is what the archive and every device get
  const censoredContent = censorText(content, await loadBlockedWords(trx, room.organisation_id))
  if (sameTime(message.edited_at, editedAt)) return message
  if (!sameTime(message.edited_at, editBaseAt)) throw new EditedElsewhereError()

  await trx
    .insertInto('app.message_revision')
    .values({
      message_id: message.id,
      room_id: message.room_id,
      author_user_id: message.author_user_id,
      content: message.content,
      reason: MessageRevisionReason.edited,
      revised_by_user_id: actor.userId,
    })
    .execute()

  return trx
    .updateTable('sync.message')
    .set({ content: censoredContent, edited_at: editedAt })
    .where('id', '=', messageId)
    .returningAll()
    .executeTakeFirstOrThrow()
}

export default editMessage
