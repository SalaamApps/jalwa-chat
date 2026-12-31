import { RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import { roomMemberAllows, workspaceRoleActionsOf } from '../../permissions/roomMemberAllows.ts'
import getFirstPeriodId from '../rooms/getFirstPeriodId.ts'
import findRoomOpeners from './findRoomOpeners.ts'
import type { ProjectionScope } from './ProjectionScope.ts'

/**
 * Recomputes what each member reads of their rooms, within the scope. Someone who reads a room in full gets a
 * room_reader row. Someone added from when they joined gets a member_period row for each history period from their
 * first. People who run the workspace get neither while their devices hold every room: they read every room through
 * the workspace's own bucket, so a row would send them each room twice. Where the workspace limits that, they get rows
 * for the rooms they joined and for those they opened lately.
 *
 * A reader sees receipts unless the room is a broadcast and they can neither post in it nor see anyone's message info,
 * and sees the other members unless the room hides them and they don't run it. Writes only the difference.
 */
const projectRoomReaders = async (trx: Transaction<Database>, scope: ProjectionScope) => {
  if (scope.userIds?.length === 0) return

  const roomIds =
    'roomId' in scope
      ? [scope.roomId]
      : (
          await trx
            .selectFrom('app.room')
            .select('id')
            .where('workspace_id', '=', scope.workspaceId)
            .where('deleted_at', 'is', null)
            .execute()
        ).map((room) => room.id)
  if (roomIds.length === 0) return

  const [members, sources, periods, existingReaders, existingPeriods, openers] = await Promise.all([
    trx
      .selectFrom('sync.room_member')
      .leftJoin('sync.admin_workspace', (join) =>
        join
          .onRef('sync.admin_workspace.workspace_id', '=', 'sync.room_member.workspace_id')
          .onRef('sync.admin_workspace.user_id', '=', 'sync.room_member.user_id'),
      )
      .innerJoin('app.room', 'app.room.id', 'sync.room_member.room_id')
      .select([
        'sync.room_member.user_id',
        'sync.room_member.room_id',
        'sync.room_member.role',
        'sync.room_member.runs_workspace',
        workspaceRoleActionsOf('sync.room_member').as('workspace_role_actions'),
        'app.room.post_permission',
        'app.room.members_hidden',
      ])
      .where('sync.room_member.room_id', 'in', roomIds)
      .where('sync.room_member.left_at', 'is', null)
      // Admins whose devices hold every room read them through the workspace's bucket instead
      .where((eb) =>
        eb.or([eb('sync.admin_workspace.id', 'is', null), eb('sync.admin_workspace.holds_all', '=', false)]),
      )
      .$if(Boolean(scope.userIds), (query) => query.where('sync.room_member.user_id', 'in', scope.userIds ?? []))
      .execute(),
    trx
      .selectFrom('app.room_member_source')
      .select(['room_id', 'user_id', 'from_period_id'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
    trx
      .selectFrom('app.room_period')
      .select(['id', 'room_id', 'start_seq'])
      .where('room_id', 'in', roomIds)
      .orderBy('start_seq')
      .execute(),
    trx
      .selectFrom('sync.room_reader')
      .select(['id', 'user_id', 'room_id', 'sees_receipts', 'sees_members'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
    trx
      .selectFrom('sync.member_period')
      .select(['id', 'user_id', 'room_period_id', 'sees_receipts', 'sees_members'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(scope.userIds), (query) => query.where('user_id', 'in', scope.userIds ?? []))
      .execute(),
    findRoomOpeners(trx, scope),
  ])

  const sourcesByMember = Map.groupBy(sources, (source) => `${source.user_id}:${source.room_id}`)
  const periodsByRoomId = Map.groupBy(periods, (period) => period.room_id)
  const startSeqByPeriodId = new Map(periods.map((period) => [period.id, period.start_seq]))

  const desiredReaders: ({ room_id: string; user_id: string } & Sees)[] = []
  const desiredPeriods: ({ room_id: string; room_period_id: string; user_id: string } & Sees)[] = []

  for (const member of members) {
    const sees = {
      sees_receipts:
        member.post_permission === RoomPostPermission.everyone ||
        roomMemberAllows(member, 'message.post_in_broadcast') ||
        roomMemberAllows(member, 'message.view_info_any'),
      // Keep in step with projectMemberVisibility
      sees_members: !member.members_hidden || roomMemberAllows(member, 'room.add_member') || member.runs_workspace,
    }
    const firstPeriodId = getFirstPeriodId(
      sourcesByMember.get(`${member.user_id}:${member.room_id}`) ?? [],
      startSeqByPeriodId,
    )

    if (firstPeriodId === null) {
      desiredReaders.push({ room_id: member.room_id, user_id: member.user_id, ...sees })
      continue
    }

    const firstStartSeq = startSeqByPeriodId.get(firstPeriodId) ?? 0
    for (const period of periodsByRoomId.get(member.room_id) ?? []) {
      if (period.start_seq < firstStartSeq) continue
      desiredPeriods.push({
        room_id: member.room_id,
        room_period_id: period.id,
        user_id: member.user_id,
        ...sees,
      })
    }
  }

  // An admin who opened a room they have not joined reads it in full, as admins may
  for (const opener of openers) {
    if (desiredReaders.some((row) => row.room_id === opener.room_id && row.user_id === opener.user_id)) continue
    desiredReaders.push({ room_id: opener.room_id, user_id: opener.user_id, sees_receipts: true, sees_members: true })
  }

  const readerChanges = diffRows(existingReaders, desiredReaders, (row) => `${row.user_id}:${row.room_id}`)
  const periodChanges = diffRows(existingPeriods, desiredPeriods, (row) => `${row.user_id}:${row.room_period_id}`)

  if (readerChanges.staleIds.length > 0) {
    await trx.deleteFrom('sync.room_reader').where('id', 'in', readerChanges.staleIds).execute()
  }
  if (periodChanges.staleIds.length > 0) {
    await trx.deleteFrom('sync.member_period').where('id', 'in', periodChanges.staleIds).execute()
  }

  if (readerChanges.missing.length > 0) {
    await trx
      .insertInto('sync.room_reader')
      .values(readerChanges.missing)
      .onConflict((conflict) => conflict.columns(['room_id', 'user_id']).doNothing())
      .execute()
  }
  if (periodChanges.missing.length > 0) {
    await trx
      .insertInto('sync.member_period')
      .values(periodChanges.missing)
      .onConflict((conflict) => conflict.columns(['room_period_id', 'user_id']).doNothing())
      .execute()
  }

  for (const { id, sees_receipts, sees_members } of readerChanges.changed) {
    await trx.updateTable('sync.room_reader').set({ sees_receipts, sees_members }).where('id', '=', id).execute()
  }
  for (const { id, sees_receipts, sees_members } of periodChanges.changed) {
    await trx.updateTable('sync.member_period').set({ sees_receipts, sees_members }).where('id', '=', id).execute()
  }
}

export default projectRoomReaders

type Sees = { sees_receipts: boolean; sees_members: boolean }

// Splits rows into those to delete, to insert, and to change the flags of, with the flags they should have
const diffRows = <Existing extends { id: string } & Sees, Desired extends Sees>(
  existing: readonly Existing[],
  desired: readonly Desired[],
  getKey: (row: Existing | Desired) => string,
) => {
  const desiredByKey = new Map(desired.map((row) => [getKey(row), row]))
  const existingKeys = new Set(existing.map(getKey))

  return {
    staleIds: existing.filter((row) => !desiredByKey.has(getKey(row))).map((row) => row.id),
    missing: desired.filter((row) => !existingKeys.has(getKey(row))),
    changed: existing.flatMap((row) => {
      const wanted = desiredByKey.get(getKey(row))
      if (!wanted || (wanted.sees_receipts === row.sees_receipts && wanted.sees_members === row.sees_members)) return []
      return [{ id: row.id, sees_receipts: wanted.sees_receipts, sees_members: wanted.sees_members }]
    }),
  }
}
