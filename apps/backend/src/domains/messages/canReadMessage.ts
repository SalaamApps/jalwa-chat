import type { Actor, Target } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import canReadPeriod from '@jalwa/shared/permissions/canReadPeriod'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import type { Message } from '../../database/types.ts'
import canReadThread from '../todos/canReadThread.ts'

/**
 * Whether the actor can read a message now: it is not deleted, and its room, history period and thread are ones they
 * can read. Takes no lock, so to write a row that hangs from the message, use findReactableMessageOrFail.
 */
const canReadMessage = async (
  db: DatabaseExecutor,
  actor: Actor,
  message: Message,
  target: Target,
): Promise<boolean> => {
  if (message.deleted_at || !can(actor, 'room.read', target)) return false
  if (!canReadPeriod(actor, message.room_id, message.room_period_id)) return false
  if (!message.thread_user_id) return true

  return canReadThread(db, actor, target, {
    threadUserId: message.thread_user_id,
    todoSenderId: message.todo_sender_id,
  })
}

export default canReadMessage
