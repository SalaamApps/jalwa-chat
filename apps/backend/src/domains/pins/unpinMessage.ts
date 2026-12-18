import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import assertCan from '../../permissions/assertCan.ts'

// Unpins a message. Unpinning one that is not pinned changes nothing.
const unpinMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { messageId }: { messageId: string },
  options: CanOptions = {},
) => {
  const pin = await trx
    .selectFrom('sync.message_pin')
    .innerJoin('app.room', 'app.room.id', 'sync.message_pin.room_id')
    .select([
      'sync.message_pin.id',
      'sync.message_pin.room_id',
      'sync.message_pin.workspace_id',
      'app.room.organisation_id',
    ])
    .where('sync.message_pin.message_id', '=', messageId)
    .executeTakeFirst()
  if (!pin) return

  assertCan(
    actor,
    'message.pin',
    { type: 'room', organisationId: pin.organisation_id, workspaceId: pin.workspace_id, roomId: pin.room_id },
    options,
  )

  await trx.deleteFrom('sync.message_pin').where('id', '=', pin.id).execute()

  await recordAuditEvent(trx, {
    organisationId: pin.organisation_id,
    workspaceId: pin.workspace_id,
    actorUserId: actor.userId,
    action: 'message.unpin',
    subjectType: 'message',
    subjectId: messageId,
    details: { roomId: pin.room_id },
  })
}

export default unpinMessage
