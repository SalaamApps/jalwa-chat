import makeReadCursorId from '@jalwa/shared/ids/makeReadCursorId'
import { describe, expect, it } from 'vitest'

import selectUnreceivedRooms from '../src/queries/selectUnreceivedRooms.ts'
import markReceived from '../src/writes/markReceived.ts'
import createTestDatabase from './createTestDatabase.ts'

const ME = 'me'

describe('markReceived', () => {
  it('should move each room’s received position to its newest message on the device, leaving what was read', async () => {
    const { db, insert, all } = createTestDatabase()
    for (const roomId of ['science', 'maths', 'art']) insert('user_room', { user_id: ME, room_id: roomId })
    const post = (roomId: string, seq: number, threadId: string | null = null) =>
      insert('message', { room_id: roomId, seq, thread_id: threadId })
    post('science', 4)
    post('science', 7)
    // A thread's reply is the thread's, not the room's
    post('science', 9, 'question')
    post('maths', 3)
    insert('read_cursor', {
      id: makeReadCursorId(ME, 'science', null, null),
      user_id: ME,
      room_id: 'science',
      read_seq: 4,
      received_seq: 5,
    })
    insert('read_cursor', {
      id: makeReadCursorId(ME, 'maths', null, null),
      user_id: ME,
      room_id: 'maths',
      read_seq: 3,
      received_seq: 3,
    })

    // Art has no cursor yet
    post('art', 2)
    const unreceived = all(selectUnreceivedRooms(db))
    expect(unreceived).toEqual([{ room_id: 'science', newest_seq: 7 }])

    await markReceived(db, { userId: ME, rooms: unreceived })

    const cursor = await db
      .selectFrom('read_cursor')
      .select(['read_seq', 'received_seq'])
      .where('room_id', '=', 'science')
      .executeTakeFirstOrThrow()
    expect(cursor).toEqual({ read_seq: 4, received_seq: 7 })
    expect(all(selectUnreceivedRooms(db))).toEqual([])
  })

  it('should never move a cursor back, and leave a room whose cursor hasn’t synced yet', async () => {
    const { db, insert } = createTestDatabase()
    insert('read_cursor', {
      id: makeReadCursorId(ME, 'art', null, null),
      user_id: ME,
      room_id: 'art',
      read_seq: 1,
      received_seq: 2,
    })

    await markReceived(db, {
      userId: ME,
      rooms: [
        { room_id: 'art', newest_seq: 1 },
        { room_id: 'drama', newest_seq: 5 },
      ],
    })

    const cursors = await db.selectFrom('read_cursor').select(['room_id', 'read_seq', 'received_seq']).execute()
    expect(cursors).toEqual([{ room_id: 'art', read_seq: 1, received_seq: 2 }])
  })
})
