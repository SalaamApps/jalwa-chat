import type { Kysely } from 'kysely'
import { v4 as uuidv4 } from 'uuid'

import type { Database } from '../schema.ts'

type ScheduleMessage = {
  roomId: string
  workspaceId: string
  userId: string
  content: string
  replyToMessageId?: string | null
  threadId?: string | null
  sendAt: string
}

// Keeps a message to send later. The backend posts it when it is due.
const scheduleMessage = async (db: Kysely<Database>, message: ScheduleMessage) => {
  const id = uuidv4()
  await db
    .insertInto('scheduled_message')
    .values({
      id,
      room_id: message.roomId,
      workspace_id: message.workspaceId,
      user_id: message.userId,
      content: message.content,
      reply_to_message_id: message.replyToMessageId ?? null,
      thread_id: message.threadId ?? null,
      send_at: message.sendAt,
      created_at: new Date().toISOString(),
    })
    .execute()
  return id
}

export default scheduleMessage
