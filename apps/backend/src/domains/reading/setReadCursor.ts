import makeReadCursorId from '@jalwa/shared/ids/makeReadCursorId'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { CanOptions } from '@jalwa/shared/permissions/can'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import InvalidIdError from '../../errors/InvalidIdError.ts'
import enqueue from '../../jobs/enqueue.ts'
import projectRoomReceiptsJob, { RECEIPTS_DELAY_MS } from '../../jobs/kinds/projectRoomReceiptsJob.ts'
import assertCan from '../../permissions/assertCan.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'

type SetReadCursor = {
  id: string
  roomId: string
  threadId?: string | null
  // In a task's private thread, whose it is
  threadUserId?: string | null
  readSeq: number
  receivedSeq: number
}

export { default as makeReadCursorId } from '@jalwa/shared/ids/makeReadCursorId'

/**
 * Moves a person's read and received positions forward. A cursor never moves back, so an update from a device that
 * was offline cannot undo a newer one. Positions beyond the room's last message are held to it. Reading implies
 * receiving, so received is never behind read.
 */
const setReadCursor = async (
  trx: Transaction<Database>,
  actor: Actor,
  { id, roomId, threadId = null, threadUserId = null, readSeq, receivedSeq }: SetReadCursor,
  options: CanOptions = {},
) => {
  if (id !== makeReadCursorId(actor.userId, roomId, threadId, threadUserId)) throw new InvalidIdError()

  const { room, target } = await findRoomTargetOrFail(trx, roomId)
  assertCan(actor, 'room.read', target, options)

  const cappedReadSeq = Math.max(0, Math.min(readSeq, room.last_seq))
  const cappedReceivedSeq = Math.max(cappedReadSeq, Math.min(receivedSeq, room.last_seq))

  const moved = await trx
    .insertInto('sync.read_cursor')
    .values({
      id,
      user_id: actor.userId,
      room_id: roomId,
      thread_id: threadId,
      thread_user_id: threadUserId,
      read_seq: cappedReadSeq,
      received_seq: cappedReceivedSeq,
    })
    .onConflict((conflict) =>
      conflict
        .column('id')
        .doUpdateSet({
          read_seq: sql`GREATEST(sync.read_cursor.read_seq, excluded.read_seq)`,
          received_seq: sql`GREATEST(sync.read_cursor.received_seq, excluded.received_seq, excluded.read_seq)`,
          updated_at: new Date(),
        })
        .where((eb) =>
          eb.or([
            eb('sync.read_cursor.read_seq', '<', eb.ref('excluded.read_seq')),
            eb('sync.read_cursor.received_seq', '<', eb.ref('excluded.received_seq')),
          ]),
        ),
    )
    .returning('id')
    .executeTakeFirst()

  // One job per room at a time, keyed by the room, so many cursor moves cost one receipts update. A cursor already as
  // far, such as from a phone's push and its app both saying a message arrived, changes no receipt
  if (moved && !threadId) {
    await enqueue(
      trx,
      projectRoomReceiptsJob,
      { roomId },
      { key: `project_room_receipts:${roomId}`, dueAt: new Date(Date.now() + RECEIPTS_DELAY_MS) },
    )
  }
}

export default setReadCursor
