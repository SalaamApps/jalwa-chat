import type { RoomEventType } from '@jalwa/shared/messages'
import type { Transaction } from 'kysely'

import type { Database, Room } from '../../database/types.ts'
import getWeek from '../messages/getWeek.ts'
import takeNextSeq from '../messages/takeNextSeq.ts'

type RoomEventInput = {
  type: RoomEventType
  userId: string
}

// Adds lines such as "Jane joined" to the room's timeline. The caller holds the room's lock.
const recordRoomEvents = async (trx: Transaction<Database>, room: Room, events: RoomEventInput[]) => {
  const week = getWeek(new Date())

  for (const event of events) {
    const seq = await takeNextSeq(trx, room.id)
    await trx
      .insertInto('sync.room_event')
      .values({
        room_id: room.id,
        workspace_id: room.workspace_id,
        room_period_id: room.current_period_id,
        seq,
        week,
        type: event.type,
        user_id: event.userId,
      })
      .execute()
  }
}

export default recordRoomEvents
