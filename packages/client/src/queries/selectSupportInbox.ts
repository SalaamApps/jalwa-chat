import { type Kysely, type NotNull, sql } from 'kysely'

import type { Database } from '../schema.ts'
import { countUnread } from './unread.ts'

/**
 * A workspace's support conversations for its admins, those waiting for an answer first, with what the admin has not
 * read in each.
 */
const selectSupportInbox = (db: Kysely<Database>, { userId, workspaceId }: { userId: string; workspaceId: string }) =>
  db
    .selectFrom('support_conversation')
    .select([
      'room_id',
      'workspace_id',
      'user_id',
      'waiting',
      'last_message_at',
      countUnread(sql.ref('support_conversation.room_id'), userId).as('unread'),
    ])
    .where('workspace_id', '=', workspaceId)
    .orderBy('waiting', 'desc')
    .orderBy('last_message_at', 'desc')
    // The backend always sets these on a support conversation
    .$narrowType<{ room_id: NotNull; user_id: NotNull; waiting: NotNull }>()

export type SupportInboxRow = Awaited<ReturnType<ReturnType<typeof selectSupportInbox>['execute']>>[number]

export default selectSupportInbox
