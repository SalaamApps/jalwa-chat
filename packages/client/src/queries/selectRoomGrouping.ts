import { type Kysely, sql } from 'kysely'

import type { Database } from '../schema.ts'

type SelectRoomGrouping = { userId: string; workspaceId: string }

/**
 * The label groups the person's room list groups by, as JSON text: their own choice, or else the workspace's default.
 * The device holds the person's preferences row only.
 */
const selectRoomGrouping = (db: Kysely<Database>, { userId, workspaceId }: SelectRoomGrouping) =>
  db
    .selectFrom('workspace_member')
    .leftJoin('user_preference', (join) => join.on(sql.lit(true)))
    .select('workspace_member.workspace_id')
    .select((eb) =>
      eb.fn
        .coalesce(eb.ref('user_preference.grouping_group_ids'), eb.ref('workspace_member.default_grouping'))
        .as('grouping_group_ids'),
    )
    .where('workspace_member.workspace_id', '=', workspaceId)
    .where('workspace_member.user_id', '=', userId)

export default selectRoomGrouping
