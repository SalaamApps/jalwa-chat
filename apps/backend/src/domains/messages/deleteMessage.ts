import { RoomKind } from '@jalwa/shared/rooms'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'
import blankMessage from './blankMessage.ts'
import findMessageOrFail from './findMessageOrFail.ts'

/**
 * Deletes a message by blanking its text and keeping its row, so what it said leaves every device and its replies
 * still have something to hang from. Its author may delete it even after leaving the room. Admins of the room or the
 * workspace may delete anyone's. Every forwarded copy goes with it. The archive keeps what each said. Deleting twice
 * changes nothing.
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

  const deleted = await blankMessage(trx, message, { deletedByUserId: actor.userId })

  // Copies are locked in order of id and take no room lock, so this never waits in a circle with anything else
  // A report's copy in a support conversation stays, so the author cannot remove what was reported about them
  const copies = await trx
    .selectFrom('sync.message_forward')
    .innerJoin('app.room', 'app.room.id', 'sync.message_forward.room_id')
    .select('sync.message_forward.message_id')
    .where('sync.message_forward.original_message_id', '=', messageId)
    .where('app.room.kind', '!=', RoomKind.support)
    .orderBy('sync.message_forward.message_id')
    .execute()

  for (const copy of copies) {
    const copyMessage = await trx
      .selectFrom('sync.message')
      .selectAll()
      .where('id', '=', copy.message_id)
      .forUpdate()
      .executeTakeFirst()
    if (copyMessage && !copyMessage.deleted_at) await blankMessage(trx, copyMessage, { deletedByUserId: actor.userId })
  }

  if (message.author_user_id !== actor.userId) {
    await recordAuditEvent(trx, {
      organisationId: room.organisation_id,
      workspaceId: room.workspace_id,
      actorUserId: actor.userId,
      action: 'message.delete_any',
      subjectType: 'message',
      subjectId: messageId,
      details: { roomId: room.id, authorUserId: message.author_user_id, copiesDeleted: copies.length },
    })
  }

  return deleted
}

export default deleteMessage
