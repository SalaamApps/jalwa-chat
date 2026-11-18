import type { Actor, Target } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import assertCan from '../../permissions/assertCan.ts'
import assertThreadOpen from './assertThreadOpen.ts'
import canReadThread from './canReadThread.ts'

type Thread = {
  threadUserId: string
  todoSenderId: string | null
}

/**
 * The check for writing in a task's private thread, in place of the check for posting in the room. The person it is
 * about, their main account, the sender while in the room, and admins may write there, even in a broadcast room, and
 * only while the person is still in the room.
 */
const assertCanReplyInThread = async (
  trx: Transaction<Database>,
  actor: Actor,
  target: Target,
  thread: Thread,
  options: CanOptions = {},
) => {
  assertCan(actor, 'todo.respond', target, options)
  if (!(await canReadThread(trx, actor, target, thread))) throw new ForbiddenError()
  if (target.type !== 'room') throw new ForbiddenError()
  await assertThreadOpen(trx, { roomId: target.roomId, threadUserId: thread.threadUserId })
}

export default assertCanReplyInThread
