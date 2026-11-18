import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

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

  for (const receipt of desired) {
    const current = existingByUserId.get(receipt.user_id)
    if (!current || (current.read_seq === receipt.read_seq && current.received_seq === receipt.received_seq)) continue

    await trx
      .updateTable('sync.room_receipt')
      .set({ read_seq: receipt.read_seq, received_seq: receipt.received_seq })
      .where('id', '=', current.id)
      .execute()
  }
}

export default projectRoomReceipts
