import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

/**
 * A room's tasks still open, with their message's text: the soonest due first, then those with no due date, newest
 * first. A task whose message was deleted is left out.
 */
const selectOpenRoomTasks = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('todo')
    .innerJoin('message', 'message.id', 'todo.message_id')
    .select(['todo.id', 'todo.message_id', 'todo.due_at', 'todo.needs_hand_in', 'message.content'])
    .where('todo.room_id', '=', roomId)
    .where('todo.closed_at', 'is', null)
    .where('message.deleted_at', 'is', null)
    .orderBy((eb) => eb('todo.due_at', 'is', null))
    .orderBy('todo.due_at')
    .orderBy('message.created_at', 'desc')
    .$narrowType<{ message_id: NotNull }>()

export type OpenRoomTaskRow = InferResult<ReturnType<typeof selectOpenRoomTasks>>[number]

export default selectOpenRoomTasks
