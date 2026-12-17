import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Kysely } from 'kysely'

import type { Database } from '../schema.ts'

type AcknowledgeMessage = { messageId: string; roomId: string; workspaceId: string; userId: string }

// Says the person has seen and taken in someone else's @important message. Once only: it can't be taken back.
const acknowledgeMessage = async (
  db: Kysely<Database>,
  { messageId, roomId, workspaceId, userId }: AcknowledgeMessage,
) => {
  const id = makeKeyedId('message_acknowledgement', messageId, userId)
  await db.transaction().execute(async (trx) => {
    const existing = await trx
      .selectFrom('message_acknowledgement')
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst()
    if (existing) return
    await trx
      .insertInto('message_acknowledgement')
      .values({
        id,
        message_id: messageId,
        room_id: roomId,
        workspace_id: workspaceId,
        user_id: userId,
        acknowledged_at: new Date().toISOString(),
      })
      .execute()
  })
}

export default acknowledgeMessage
