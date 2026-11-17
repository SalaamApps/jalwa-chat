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
import capClientTime from './capClientTime.ts'
import findMessageOrFail from './findMessageOrFail.ts'

export type EditMessagePayload = {
  messageId: string
  content: string
  editedAt: Date
  // The edited_at of the version the device changed, or null if it changed the original
  editBaseAt: Date | null
}

const sameTime = (first: Date | null, second: Date | null): boolean =>
  (first?.getTime() ?? null) === (second?.getTime() ?? null)

/**
 * Changes a message's text. Only its author may, while they may still post in the room. An edit made offline against
 * an older version is rejected as edited elsewhere, so it never undoes a newer one. Sending the same edit twice
 * applies it once. What the message said before goes to the archive admins can read.
 */
const editMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { messageId, content, editedAt, editBaseAt }: EditMessagePayload,
  options: CanOptions = {},
) => {
  const { message, room, target } = await findMessageOrFail(trx, messageId)
  if (message.author_user_id !== actor.userId) throw new ForbiddenError()
  assertCanPost(actor, room, target, options)
  if (message.deleted_at) throw new MessageDeletedError()

  // The original text is never stored, so the censored text is what the archive and every device get
  const censoredContent = censorText(content, await loadBlockedWords(trx, room.organisation_id))
  const cappedEditedAt = capClientTime(editedAt, new Date())
  if (sameTime(message.edited_at, cappedEditedAt) && message.content === censoredContent) return message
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
    .set({ content: censoredContent, edited_at: cappedEditedAt })
    .where('id', '=', messageId)
    .returningAll()
    .executeTakeFirstOrThrow()
}

export default editMessage
