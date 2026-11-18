import type { Actor, Target } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import isMainAccountOf from './isMainAccountOf.ts'

type Thread = {
  threadUserId: string
  todoSenderId: string | null
}

/**
 * Whether the actor can read someone's private thread on a task: the person it is about, their main account, the
 * task's sender, and anyone who reviews tasks in the room. The same people the thread streams send it to.
 */
const canReadThread = async (
  trx: Transaction<Database>,
  actor: Actor,
  target: Target,
  { threadUserId, todoSenderId }: Thread,
): Promise<boolean> => {
  if (target.type !== 'room') return false
  if (actor.userId === threadUserId || actor.userId === todoSenderId) return true
  if (can(actor, 'todo.review_any', target)) return true

  return isMainAccountOf(trx, actor.userId, { linkedUserId: threadUserId, workspaceId: target.workspaceId })
}

export default canReadThread
