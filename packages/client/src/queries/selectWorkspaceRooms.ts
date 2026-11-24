import type { RoomKind } from '@jalwa/shared/rooms'
import type { Kysely, NotNull } from 'kysely'

import type { Database } from '../schema.ts'

type SelectWorkspaceRooms = {
  workspaceId: string
  kind?: RoomKind
  // Only the rooms the person is in, such as to forward a message to
  isJoined?: boolean
}

// A workspace's rooms the device holds, by name, to pick from in a form
const selectWorkspaceRooms = (db: Kysely<Database>, { workspaceId, kind, isJoined }: SelectWorkspaceRooms) =>
  db
    .selectFrom('user_room')
    .select(['room_id', 'workspace_id', 'name', 'kind', 'joined'])
    .where('workspace_id', '=', workspaceId)
    .$if(kind !== undefined, (query) => query.where('kind', '=', kind ?? null))
    .$if(isJoined === true, (query) => query.where('joined', '=', 1))
    .orderBy(
      (eb) => eb.ref('name'),
      (order) => order.collate('nocase'),
    )
    .$narrowType<{ room_id: NotNull; name: NotNull }>()

export default selectWorkspaceRooms
