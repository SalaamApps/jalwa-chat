import { type InferResult, type Kysely, type NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// Every event in a room, looked up by message as its timeline renders
const selectRoomCalendarEvents = (db: Kysely<Database>, { roomId }: { roomId: string }) =>
  db
    .selectFrom('calendar_event')
    .selectAll()
    .where('room_id', '=', roomId)
    .$narrowType<{ message_id: NotNull; title: NotNull; starts_at: NotNull; author_user_id: NotNull }>()

export type CalendarEventRow = InferResult<ReturnType<typeof selectRoomCalendarEvents>>[number]

export default selectRoomCalendarEvents
