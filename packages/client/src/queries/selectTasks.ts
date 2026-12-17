import { TodoReviewVerdict } from '@jalwa/shared/todos'
import { TaskSort } from '@jalwa/shared/preferences'
import { type Kysely, type NotNull, sql } from 'kysely'

import type { Database } from '../schema.ts'

// How many of the people a task still asks have answered it, leaving out answers sent back, as isAnswered counts
const answeredCount = sql<number>`(SELECT count(*) FROM todo_response
  WHERE todo_response.todo_id = todo.id
  AND todo_response.thread_user_id IN (SELECT user_id FROM todo_recipient WHERE todo_recipient.todo_id = todo.id)
  AND NOT EXISTS (SELECT 1 FROM todo_review
    WHERE todo_review.todo_id = todo.id AND todo_review.thread_user_id = todo_response.thread_user_id
    AND todo_review.verdict = ${TodoReviewVerdict.returned} AND todo_review.reviewed_at >= todo_response.submitted_at))`

const selectTaskColumns = (db: Kysely<Database>, sort: TaskSort) =>
  db
    .selectFrom('todo')
    .leftJoin('message', 'message.id', 'todo.message_id')
    .leftJoin('user_room', 'user_room.room_id', 'todo.room_id')
    .select([
      'todo.id',
      'todo.message_id',
      'todo.room_id',
      'todo.workspace_id',
      'todo.sender_user_id',
      'todo.due_at',
      'todo.closed_at',
      'todo.needs_hand_in',
      'message.content',
      'user_room.name as room_name',
      answeredCount.as('answered'),
      sql<number>`(SELECT count(*) FROM todo_recipient WHERE todo_recipient.todo_id = todo.id)`.as('asked'),
    ])
    // Open tasks first, then the soonest due or the newest
    .orderBy(sql`todo.closed_at IS NOT NULL`)
    .$call((query) =>
      sort === TaskSort.newest
        ? query.orderBy('todo.created_at', 'desc')
        : query.orderBy(sql`todo.due_at IS NULL`).orderBy('todo.due_at'),
    )
    // Tasks set for the same time keep their places as the rows change
    .orderBy('todo.id')
    // The backend always sets these on a task
    .$narrowType<{
      id: NotNull
      message_id: NotNull
      room_id: NotNull
      workspace_id: NotNull
      sender_user_id: NotNull
    }>()

type SelectTasks = { userId: string; workspaceId: string; sort?: TaskSort }

/**
 * The tasks that ask the person, or a linked account they look after, with who each one asks and where they are with
 * it: their answer and its review, for taskStateOf. A task that asks both comes once for each.
 */
export const selectTasksAsked = (db: Kysely<Database>, { userId, workspaceId, sort = TaskSort.due }: SelectTasks) =>
  selectTaskColumns(db, sort)
    .innerJoin('todo_recipient', 'todo_recipient.todo_id', 'todo.id')
    .leftJoin('todo_response', (join) =>
      join
        .onRef('todo_response.todo_id', '=', 'todo.id')
        .onRef('todo_response.thread_user_id', '=', 'todo_recipient.user_id'),
    )
    .leftJoin('todo_review', (join) =>
      join
        .onRef('todo_review.todo_id', '=', 'todo.id')
        .onRef('todo_review.thread_user_id', '=', 'todo_recipient.user_id'),
    )
    .select([
      'todo_recipient.user_id as for_user_id',
      'todo_response.submitted_at',
      sql<TodoReviewVerdict | null>`todo_review.verdict`.as('verdict'),
      'todo_review.reviewed_at',
    ])
    .$narrowType<{ for_user_id: NotNull }>()
    .where('todo.workspace_id', '=', workspaceId)
    .where((eb) =>
      eb.or([
        eb('todo_recipient.user_id', '=', userId),
        eb(
          'todo_recipient.user_id',
          'in',
          eb
            .selectFrom('workspace_member')
            .select('user_id')
            .where('linked_to_user_id', '=', userId)
            .where('workspace_id', '=', workspaceId),
        ),
      ]),
    )

// The tasks the person sent in a workspace
export const selectTasksSent = (db: Kysely<Database>, { userId, workspaceId, sort = TaskSort.due }: SelectTasks) =>
  selectTaskColumns(db, sort).where('todo.workspace_id', '=', workspaceId).where('todo.sender_user_id', '=', userId)

export type TaskRow = Awaited<ReturnType<ReturnType<typeof selectTasksSent>['execute']>>[number]
export type TaskAskedRow = Awaited<ReturnType<ReturnType<typeof selectTasksAsked>['execute']>>[number]
