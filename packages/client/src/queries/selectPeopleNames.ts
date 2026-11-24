import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

// Everyone's name the device knows in a workspace, from the member rows of the rooms it holds
const selectPeopleNames = (db: Kysely<Database>, { workspaceId }: { workspaceId: string }) =>
  db
    .selectFrom('room_member')
    .select((eb) => ['user_id', 'workspace_id', eb.fn.max('name').as('name')])
    .where('workspace_id', '=', workspaceId)
    .groupBy(['user_id', 'workspace_id'])
    .$narrowType<{ user_id: NotNull }>()

export default selectPeopleNames
