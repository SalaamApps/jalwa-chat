import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import { MessageRevisionReason } from '@jalwa/shared/messages'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import findMessageOrFail from './findMessageOrFail.ts'

/**
 * Deletes a message by blanking its text and keeping its row, so what it said leaves every device and its replies
 * still have something to hang from. Its author may delete it even after leaving the room. Admins of the room or the
 * workspace may delete anyone's. The archive keeps what it said. Deleting twice changes nothing.
 */
const deleteMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { messageId }: { messageId: string },
  options: CanOptions = {},
) => {
  const { message, room, target } = await findMessageOrFail(trx, messageId)

  if (message.author_user_id === actor.userId) {
    assertCan(actor, 'message.delete_own', { type: 'organisation', organisationId: room.organisation_id }, options)
  } else {
    assertCan(actor, 'message.delete_any', target, options)
  }

  if (message.deleted_at) return message

  const attachments = await trx
    .selectFrom('sync.attachment')
    .select('stored_file_id')
    .where('message_id', '=', messageId)
    .execute()

  await trx
    .insertInto('app.message_revision')
    .values({
      message_id: message.id,
      room_id: message.room_id,
      author_user_id: message.author_user_id,
      content: message.content,
      reason: MessageRevisionReason.deleted,
      revised_by_user_id: actor.userId,
      stored_file_ids: attachments.map((attachment) => attachment.stored_file_id),
    })
    .execute()

  // What hangs from a message goes with it. Its files stay in storage while the archive points at them.
  await trx.deleteFrom('sync.message_reaction').where('message_id', '=', messageId).execute()
  await trx.deleteFrom('sync.attachment').where('message_id', '=', messageId).execute()
  await trx.deleteFrom('sync.poll').where('message_id', '=', messageId).execute()
  await trx.deleteFrom('sync.message_pin').where('message_id', '=', messageId).execute()

  const deleted = await trx
    .updateTable('sync.message')
    .set({ content: '', deleted_at: new Date() })
    .where('id', '=', messageId)
    .returningAll()
    .executeTakeFirstOrThrow()

  if (message.author_user_id !== actor.userId) {
    await recordAuditEvent(trx, {
      organisationId: room.organisation_id,
      workspaceId: room.workspace_id,
      actorUserId: actor.userId,
      action: 'message.delete_any',
      subjectType: 'message',
      subjectId: messageId,
      details: { roomId: room.id, authorUserId: message.author_user_id },
    })
  }

  return deleted
}

export default deleteMessage
