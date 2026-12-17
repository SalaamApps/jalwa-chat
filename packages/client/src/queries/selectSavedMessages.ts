import { SavedSort } from '@jalwa/shared/preferences'
import { type Kysely, type NotNull, sql } from 'kysely'

import type { Database } from '../schema.ts'
import previewColumnsOf from './previewColumns.ts'

/**
 * The messages the person saved, in every workspace, the latest saved first or the oldest, with any reminder. The message and room
 * are null when they are no longer on the device, such as after leaving the room. Each comes with what
 * messagePreviewOf needs.
 */
const selectSavedMessages = (db: Kysely<Database>, sort = SavedSort.newest) =>
  db
    .selectFrom('saved_message')
    .leftJoin('message', 'message.id', 'saved_message.message_id')
    .leftJoin('user_room', 'user_room.room_id', 'saved_message.room_id')
    .select([
      'saved_message.id',
      'saved_message.message_id',
      'saved_message.room_id',
      'saved_message.remind_at',
      'saved_message.completed_at',
      'saved_message.saved_at',
      'message.content',
      'message.author_user_id',
      sql<number>`message.id IS NOT NULL`.as('is_on_device'),
      'message.deleted_at',
      // A reply opens in its thread, a task's private one with whose it is
      'message.thread_id',
      'message.thread_user_id',
      'user_room.name as room_name',
      'user_room.workspace_id',
      ...previewColumnsOf(sql`message.id`, ''),
    ])
    .orderBy('saved_message.saved_at', sort === SavedSort.oldest ? 'asc' : 'desc')
    .orderBy('saved_message.id')
    .$narrowType<{ message_id: NotNull; room_id: NotNull; saved_at: NotNull }>()

export default selectSavedMessages

export type SavedMessageRow = Awaited<ReturnType<ReturnType<typeof selectSavedMessages>['execute']>>[number]
