import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'

// Removes the actor's own reaction to a message. Removing one that is not there changes nothing.
const removeReaction = async (trx: Transaction<Database>, actor: Actor, { messageId }: { messageId: string }) => {
  const removed = await trx
    .deleteFrom('sync.message_reaction')
    .where('message_id', '=', messageId)
    .where('user_id', '=', actor.userId)
    .returning(['room_id', 'workspace_id', 'emoji'])
    .executeTakeFirst()
  if (!removed) return

  const room = await trx
    .selectFrom('app.room')
    .select('organisation_id')
    .where('id', '=', removed.room_id)
    .executeTakeFirstOrThrow()
  await recordAuditEvent(trx, {
    organisationId: room.organisation_id,
    workspaceId: removed.workspace_id,
    actorUserId: actor.userId,
    action: 'reaction.remove',
    subjectType: 'message',
    subjectId: messageId,
    details: { roomId: removed.room_id, emoji: removed.emoji },
  })
}

export default removeReaction
