import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import type { Kysely } from 'kysely'

import type { Database } from '../../../src/database/types.ts'
import createRoom from '../../../src/domains/rooms/createRoom.ts'

type CreateTestRoom = {
  workspaceId: string
  memberUserIds?: string[]
  audience?: RoomAudience
  postPermission?: RoomPostPermission
  name?: string
}

const createTestRoom = async (
  db: Kysely<Database>,
  actor: Actor,
  {
    workspaceId,
    memberUserIds = [],
    audience = RoomAudience.selected,
    postPermission = RoomPostPermission.everyone,
    name = 'Year 7',
  }: CreateTestRoom,
) =>
  db
    .transaction()
    .execute((trx) => createRoom(trx, actor, { workspaceId, name, postPermission, audience, memberUserIds }))

export default createTestRoom
