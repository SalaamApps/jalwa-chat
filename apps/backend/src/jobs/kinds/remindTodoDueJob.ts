import { PushKind } from '@jalwa/shared/pushes'
import type { Transaction } from 'kysely'
import { z } from 'zod'

import type { Database } from '../../database/types.ts'
import findPushDevices from '../../domains/push/findPushDevices.ts'
import sendPushes from '../../domains/push/sendPushes.ts'
import enqueue from '../enqueue.ts'
import defineJobKind from '../JobKind.ts'

// How long before a task is due the people who have not answered are reminded
const REMIND_BEFORE_DUE_MS = 24 * 60 * 60 * 1000 // 1 day
// Once it is past due, how often they are reminded again, and for how long
const OVERDUE_EVERY_MS = 12 * 60 * 60 * 1000 // 12 hours
const OVERDUE_FOR_MS = 7 * 24 * 60 * 60 * 1000 // 1 week

/**
 * Reminds the people a task asks, who have not answered yet, a day before it is due, then every 12 hours once it is
 * overdue, for a week. A reminder in someone's quiet hours is skipped, but a night shorter than 12 hours lets the other
 * one of the day through. Added when a task
 * gets a due date or a new one. A job that finds the date moved later adds itself again for the new time, and one
 * for a task closed, answered by everyone, or with no date does nothing more.
 */
const remindTodoDueJob = defineJobKind({
  name: 'remind_todo_due',
  lane: 'urgent',
  schema: z.object({ todoId: z.uuid() }),
  maxAttempts: 2,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  run: async ({ db, push }, { todoId }) => {
    const todo = await db
      .selectFrom('sync.todo')
      .innerJoin('app.room', 'app.room.id', 'sync.todo.room_id')
      .select([
        'sync.todo.id',
        'sync.todo.due_at',
        'sync.todo.closed_at',
        'sync.todo.room_id',
        'sync.todo.workspace_id',
        'sync.todo.message_id',
      ])
      .where('sync.todo.id', '=', todoId)
      .where('app.room.deleted_at', 'is', null)
      .executeTakeFirst()
    const now = Date.now()
    const dueAt = todo?.due_at?.getTime()
    if (!todo || !dueAt || todo.closed_at || now > dueAt + OVERDUE_FOR_MS) return

    if (dueAt - REMIND_BEFORE_DUE_MS > now + 60 * 1000) {
      await db.transaction().execute((trx) => enqueueTodoDueReminder(trx, { todoId, dueAt: todo.due_at }))
      return
    }

    const waiting = await db
      .selectFrom('sync.todo_recipient')
      .select('user_id')
      .where('todo_id', '=', todoId)
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('sync.todo_response')
              .select('id')
              .where('todo_id', '=', todoId)
              .whereRef('thread_user_id', '=', 'sync.todo_recipient.user_id'),
          ),
        ),
      )
      .execute()
    if (waiting.length === 0) return

    const isOverdue = now >= dueAt
    const devices = await findPushDevices(db, {
      userIds: waiting.map((row) => row.user_id),
      workspaceId: todo.workspace_id,
      ignoreQuietHours: false,
    })
    await sendPushes(db, push, devices, {
      kind: isOverdue ? PushKind.overdue : PushKind.due,
      roomId: todo.room_id,
      messageId: todo.message_id,
      important: false,
    })

    const nextAt = isOverdue ? now + OVERDUE_EVERY_MS : dueAt + OVERDUE_EVERY_MS
    if (nextAt > dueAt + OVERDUE_FOR_MS) return
    await db
      .transaction()
      .execute((trx) =>
        enqueue(trx, remindTodoDueJob, { todoId }, { key: `remind_todo_due:${todoId}`, dueAt: new Date(nextAt) }),
      )
  },
})

export default remindTodoDueJob

/**
 * Adds the reminder for a task's due date, a day before it, or now when that has passed. One per task.
 */
export const enqueueTodoDueReminder = async (
  trx: Transaction<Database>,
  { todoId, dueAt }: { todoId: string; dueAt: Date | null },
) => {
  if (!dueAt || dueAt.getTime() <= Date.now()) return
  await enqueue(
    trx,
    remindTodoDueJob,
    { todoId },
    {
      key: `remind_todo_due:${todoId}`,
      dueAt: new Date(Math.max(Date.now(), dueAt.getTime() - REMIND_BEFORE_DUE_MS)),
    },
  )
}
