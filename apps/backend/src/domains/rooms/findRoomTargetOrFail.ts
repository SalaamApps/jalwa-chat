import type { Target } from '@jalwa/shared/permissions/Actor'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import type { Room } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

/**
 * Reads a room and the permission target that names it. Throws NotFoundError for a room that does not exist or was
 * deleted.
 */
const findRoomTargetOrFail = async (db: DatabaseExecutor, roomId: string): Promise<{ room: Room; target: Target }> => {
  const room = await db
    .selectFrom('app.room')
    .selectAll()
    .where('id', '=', roomId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!room) throw new NotFoundError('room')

  return {
    room,
    target: { type: 'room', organisationId: room.organisation_id, workspaceId: room.workspace_id, roomId: room.id },
  }
}

export default findRoomTargetOrFail
