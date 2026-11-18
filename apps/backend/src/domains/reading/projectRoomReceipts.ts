import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

// Postgres takes at most 65,535 parameters in a statement, and each row takes three
const UPDATE_BATCH_SIZE = 1000

/**
 * Recomputes a room's receipt rows from its members' room cursors: one per active member, with how far they have read
 * and received. Writes only rows that changed. Called by a job for each room at most every few seconds, never once per
 * cursor update, since every member of the room downloads each change.
 */
const projectRoomReceipts = async (trx: Transaction<Database>, { roomId }: { roomId: string }) => {
  const [members, existing] = await Promise.all([
    trx
      .selectFrom('sync.room_member')
      .leftJoin('sync.read_cursor', (join) =>
        join
          .onRef('sync.read_cursor.room_id', '=', 'sync.room_member.room_id')
          .onRef('sync.read_cursor.user_id', '=', 'sync.room_member.user_id')
          .on('sync.read_cursor.thread_id', 'is', null),
      )
      .select([
        'sync.room_member.user_id',
        'sync.room_member.workspace_id',
        'sync.read_cursor.read_seq',
        'sync.read_cursor.received_seq',
      ])
      .where('sync.room_member.room_id', '=', roomId)
      .where('sync.room_member.left_at', 'is', null)
      .execute(),
    trx.selectFrom('sync.room_receipt').selectAll().where('room_id', '=', roomId).execute(),
  ])

  const existingByUserId = new Map(existing.map((row) => [row.user_id, row]))
  const memberIds = new Set(members.map((member) => member.user_id))

  const staleIds = existing.filter((row) => !memberIds.has(row.user_id)).map((row) => row.id)
  if (staleIds.length > 0) await trx.deleteFrom('sync.room_receipt').where('id', 'in', staleIds).execute()

  const desired = members.map((member) => ({
    room_id: roomId,
    workspace_id: member.workspace_id,
    user_id: member.user_id,
    read_seq: member.read_seq ?? 0,
    received_seq: member.received_seq ?? 0,
  }))

  const missing = desired.filter((receipt) => !existingByUserId.has(receipt.user_id))
  if (missing.length > 0) {
    await trx
      .insertInto('sync.room_receipt')
      .values(missing)
      .onConflict((conflict) => conflict.columns(['room_id', 'user_id']).doNothing())
      .execute()
  }

  const changed = desired.flatMap((receipt) => {
    const current = existingByUserId.get(receipt.user_id)
    if (!current || (current.read_seq === receipt.read_seq && current.received_seq === receipt.received_seq)) return []
    return [{ id: current.id, read_seq: receipt.read_seq, received_seq: receipt.received_seq }]
  })

  // Everyone reading after one announcement changes many rows at once, so they go in as few statements as fit
  for (let start = 0; start < changed.length; start += UPDATE_BATCH_SIZE) {
    const values = changed
      .slice(start, start + UPDATE_BATCH_SIZE)
      .map((row) => sql`(${row.id}::uuid, ${row.read_seq}::bigint, ${row.received_seq}::bigint)`)
    await sql`
      UPDATE sync.room_receipt AS receipt
      SET read_seq = changed.read_seq, received_seq = changed.received_seq
      FROM (VALUES ${sql.join(values)}) AS changed (id, read_seq, received_seq)
      WHERE receipt.id = changed.id
    `.execute(trx)
  }
}

export default projectRoomReceipts
