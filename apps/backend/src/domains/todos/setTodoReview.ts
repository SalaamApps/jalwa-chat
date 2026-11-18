import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { TodoReviewVerdict } from '@jalwa/shared/todos'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import NotAllowedError from '../../errors/NotAllowedError.ts'
import assertCan from '../../permissions/assertCan.ts'
import capClientTime from '../messages/capClientTime.ts'
import findThreadOfTodo from './findThreadOfTodo.ts'
import findTodoOrFail from './findTodoOrFail.ts'

type SetTodoReview = {
  id: string
  todoId: string
  threadUserId: string
  verdict: TodoReviewVerdict
  reviewedAt: Date
}

/**
 * Records what the sender or an admin made of someone's response to a task: approved, or returned to do again. Needs a
 * response to review. Keyed by the task and the person, so the later review wins.
 */
const setTodoReview = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, todoId, threadUserId, verdict, reviewedAt }: SetTodoReview,
  options: CanOptions = {},
) => {
  if (id !== makeKeyedId('todo_review', todoId, threadUserId)) throw new InvalidIdError()

  const { todo, target } = await findTodoOrFail(trx, actor, todoId)
  assertCan(actor, todo.sender_user_id === actor.userId ? 'todo.respond' : 'todo.review_any', target, options)

  const keys = await findThreadOfTodo(trx, todo, threadUserId)
  const response = await trx
    .selectFrom('sync.todo_response')
    .select('id')
    .where('todo_id', '=', todoId)
    .where('thread_user_id', '=', threadUserId)
    .executeTakeFirst()
  if (!response) throw new NotAllowedError()

  const cappedAt = capClientTime(reviewedAt, new Date())

  await trx
    .insertInto('sync.todo_review')
    .values({ id, ...keys, reviewed_by_user_id: actor.userId, verdict, reviewed_at: cappedAt })
    .onConflict((conflict) =>
      conflict
        .column('id')
        .doUpdateSet({ reviewed_by_user_id: actor.userId, verdict, reviewed_at: cappedAt })
        .where(sql.ref('sync.todo_review.reviewed_at'), '<', cappedAt),
    )
    .execute()
}

export default setTodoReview
