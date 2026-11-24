import type { TodoReviewVerdict } from '@jalwa/shared/todos'
import type { InferResult, Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

type ByRoom = { roomId: string }

// Every task on a room's messages
export const selectRoomTasks = (db: Kysely<Database>, { roomId }: ByRoom) =>
  db
    .selectFrom('todo')
    .selectAll()
    .where('room_id', '=', roomId)
    .$narrowType<{ message_id: NotNull; room_id: NotNull; workspace_id: NotNull; sender_user_id: NotNull }>()

// Who each of a room's tasks asks
export const selectRoomTaskRecipients = (db: Kysely<Database>, { roomId }: ByRoom) =>
  db
    .selectFrom('todo_recipient')
    .select(['todo_id', 'user_id'])
    .where('room_id', '=', roomId)
    .$narrowType<{ todo_id: NotNull; user_id: NotNull }>()

// The answers to a room's tasks, one a person
export const selectRoomTaskResponses = (db: Kysely<Database>, { roomId }: ByRoom) =>
  db
    .selectFrom('todo_response')
    .select(['todo_id', 'thread_user_id', 'submitted_at'])
    .where('room_id', '=', roomId)
    .$narrowType<{ todo_id: NotNull; thread_user_id: NotNull; submitted_at: NotNull }>()

// The reviews of a room's task answers, one a person
export const selectRoomTaskReviews = (db: Kysely<Database>, { roomId }: ByRoom) =>
  db
    .selectFrom('todo_review')
    .select(['todo_id', 'thread_user_id', 'verdict', 'reviewed_at'])
    .where('room_id', '=', roomId)
    .$narrowType<{ todo_id: NotNull; thread_user_id: NotNull; verdict: TodoReviewVerdict; reviewed_at: NotNull }>()

export type RoomTaskRow = InferResult<ReturnType<typeof selectRoomTasks>>[number]
