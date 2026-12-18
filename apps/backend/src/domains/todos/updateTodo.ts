import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import TodoClosedError from '../../errors/TodoClosedError.ts'
import assertCan from '../../permissions/assertCan.ts'
import findTodoOrFail from './findTodoOrFail.ts'
import { enqueueTodoDueReminder } from '../../jobs/kinds/remindTodoDueJob.ts'

export type UpdateTodoPayload = {
  todoId: string
  dueAt?: Date | null
  close?: boolean
}

/**
 * Changes a task's due date, or closes it. The sender may, and so may anyone who reviews tasks in the room. Closing
 * keeps who it asked as it is. Closing a closed task changes nothing, and a closed task's due date stays.
 */
const updateTodo = async (
  trx: Transaction<Database>,
  actor: Actor,
  { todoId, dueAt, close = false }: UpdateTodoPayload,
  options: CanOptions = {},
) => {
  const { todo, target } = await findTodoOrFail(trx, actor, todoId)
  assertCan(actor, todo.sender_user_id === actor.userId ? 'todo.respond' : 'todo.review_any', target, options)

  if (todo.closed_at) {
    if (dueAt !== undefined && dueAt?.getTime() !== todo.due_at?.getTime()) throw new TodoClosedError()
    return todo
  }
  if (dueAt === undefined && !close) return todo

  const updated = await trx
    .updateTable('sync.todo')
    .set({
      ...(dueAt !== undefined ? { due_at: dueAt } : {}),
      ...(close ? { closed_at: new Date(), closed_by_user_id: actor.userId } : {}),
    })
    .where('id', '=', todoId)
    .returningAll()
    .executeTakeFirstOrThrow()

  if (dueAt !== undefined && !close) await enqueueTodoDueReminder(trx, { todoId, dueAt })

  const event = { organisationId: target.organisationId, workspaceId: target.workspaceId, actorUserId: actor.userId }
  if (dueAt !== undefined && dueAt?.getTime() !== todo.due_at?.getTime()) {
    await recordAuditEvent(trx, {
      ...event,
      action: 'todo.set_due',
      subjectType: 'todo',
      subjectId: todoId,
      details: { roomId: todo.room_id, from: todo.due_at, to: dueAt },
    })
  }
  if (close) {
    await recordAuditEvent(trx, {
      ...event,
      action: 'todo.close',
      subjectType: 'todo',
      subjectId: todoId,
      details: { roomId: todo.room_id },
    })
  }
  return updated
}

export default updateTodo
