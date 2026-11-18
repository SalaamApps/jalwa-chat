import { MemberStatus } from '@jalwa/shared/roles'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'

type ProjectThreadReaders = {
  workspaceId: string
  userIds: string[]
}

/**
 * Recomputes the thread_reader rows of these people in a workspace. Someone who may be in the workspace reads their own
 * task threads there, asked or not, so their device has the bucket before a task arrives. A main account also reads
 * the threads of each account linked to it in that workspace. Leaving the workspace or being suspended ends both.
 *
 * Keyed by person and workspace, so someone keeps their own thread after leaving a room, while they stay in the
 * workspace.
 */
const projectThreadReaders = async (trx: Transaction<Database>, { workspaceId, userIds }: ProjectThreadReaders) => {
  if (userIds.length === 0) return

  const [members, linkedAccounts, existing] = await Promise.all([
    trx
      .selectFrom('sync.workspace_member')
      .innerJoin('sync.organisation_member', (join) =>
        join
          .onRef('sync.organisation_member.user_id', '=', 'sync.workspace_member.user_id')
          .onRef('sync.organisation_member.organisation_id', '=', 'sync.workspace_member.organisation_id'),
      )
      .select(['sync.workspace_member.user_id', 'sync.workspace_member.expires_at'])
      .where('sync.workspace_member.workspace_id', '=', workspaceId)
      .where('sync.workspace_member.user_id', 'in', userIds)
      .where('sync.organisation_member.status', '=', MemberStatus.active)
      .execute(),
    trx
      .selectFrom('sync.workspace_member')
      .select(['user_id', 'linked_to_user_id'])
      .where('workspace_id', '=', workspaceId)
      .where('linked_to_user_id', 'in', userIds)
      .execute(),
    trx
      .selectFrom('sync.thread_reader')
      .select(['id', 'user_id', 'thread_user_id'])
      .where('workspace_id', '=', workspaceId)
      .where('user_id', 'in', userIds)
      .execute(),
  ])

  const now = Date.now()
  const activeUserIds = members
    .filter((member) => !member.expires_at || member.expires_at.getTime() > now)
    .map((member) => member.user_id)
  const activeIds = new Set(activeUserIds)

  const desired = [
    ...activeUserIds.map((userId) => ({ user_id: userId, thread_user_id: userId })),
    ...linkedAccounts.flatMap((linked) =>
      linked.linked_to_user_id && activeIds.has(linked.linked_to_user_id)
        ? [{ user_id: linked.linked_to_user_id, thread_user_id: linked.user_id }]
        : [],
    ),
  ]
  const getKey = (row: { user_id: string; thread_user_id: string }) => `${row.user_id}:${row.thread_user_id}`
  const desiredKeys = new Set(desired.map(getKey))
  const existingKeys = new Set(existing.map(getKey))

  const staleIds = existing.filter((row) => !desiredKeys.has(getKey(row))).map((row) => row.id)
  if (staleIds.length > 0) await trx.deleteFrom('sync.thread_reader').where('id', 'in', staleIds).execute()

  const missing = desired.filter((row) => !existingKeys.has(getKey(row)))
  if (missing.length > 0) {
    await trx
      .insertInto('sync.thread_reader')
      .values(missing.map((row) => ({ ...row, workspace_id: workspaceId })))
      .onConflict((conflict) => conflict.columns(['user_id', 'thread_user_id', 'workspace_id']).doNothing())
      .execute()
  }
}

export default projectThreadReaders
