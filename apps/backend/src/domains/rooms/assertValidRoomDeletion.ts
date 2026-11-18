import { RoomKind } from '@jalwa/shared/rooms'

import ValidationError from '../../errors/ValidationError.ts'

/**
 * Refuses a deletion day that has passed, and auto-delete or a deletion day on a support conversation.
 */
const assertValidRoomDeletion = (
  kind: RoomKind,
  { autoDeleteHours, deleteAt }: { autoDeleteHours?: number | null; deleteAt?: Date | null },
) => {
  if (deleteAt && deleteAt.getTime() <= Date.now()) {
    throw new ValidationError([
      { path: 'deleteAt', message: 'The day the room deletes itself has to be in the future.' },
    ])
  }
  if (kind === RoomKind.support && (autoDeleteHours || deleteAt)) {
    throw new ValidationError([{ path: 'autoDeleteHours', message: 'A support conversation keeps its messages.' }])
  }
}

export default assertValidRoomDeletion
