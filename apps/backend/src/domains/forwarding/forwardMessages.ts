import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import forwardMessage from './forwardMessage.ts'

/**
 * Forwards several messages to several rooms, all of them or none, as the caller holds one transaction. Each room
 * gets the messages in the order given, which the apps send oldest first. Rooms go in order of id, so two forwards to
 * the same rooms never wait on each other in a circle.
 */
const forwardMessages = async (
  trx: Transaction<Database>,
  actor: Actor,
  { messageIds, roomIds }: { messageIds: string[]; roomIds: string[] },
) => {
  const forwards = []
  for (const roomId of [...new Set(roomIds)].sort()) {
    for (const sourceMessageId of new Set(messageIds)) {
      forwards.push(
        await forwardMessage(trx, actor, {
          messageId: crypto.randomUUID(),
          forwardId: crypto.randomUUID(),
          sourceMessageId,
          roomId,
          clientCreatedAt: new Date(),
        }),
      )
    }
  }
  return forwards
}

export default forwardMessages
