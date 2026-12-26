import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import findPendingInvites from './findPendingInvites.ts'

/**
 * Brings the pending_invite rows of whoever has this address in step with the invites they can accept. Someone with
 * no account yet gets theirs when they first sign in. Writes only the difference.
 */
const projectPendingInvites = async (trx: Transaction<Database>, email: string) => {
  const user = await trx
    .selectFrom('app.user')
    .select('id')
    .where('email', '=', email)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!user) return

  const [invites, existing] = await Promise.all([
    findPendingInvites(trx, email),
    trx.selectFrom('sync.pending_invite').select('id').where('user_id', '=', user.id).execute(),
  ])

  const inviteIds = new Set(invites.map((invite) => invite.id))
  const existingIds = new Set(existing.map((row) => row.id))

  const staleIds = [...existingIds].filter((id) => !inviteIds.has(id))
  if (staleIds.length > 0) await trx.deleteFrom('sync.pending_invite').where('id', 'in', staleIds).execute()

  // Inserted or rewritten, since a renewed invite changes its role and dates
  for (const invite of invites) {
    const values = {
      user_id: user.id,
      organisation_id: invite.organisation_id,
      workspace_id: invite.workspace_id,
      organisation_name: invite.organisation_name,
      workspace_name: invite.workspace_name,
      role: invite.role,
      role_name: invite.role_name,
      member_expires_at: invite.member_expires_at,
      expires_at: invite.expires_at,
    }
    await trx
      .insertInto('sync.pending_invite')
      .values({ id: invite.id, ...values })
      .onConflict((conflict) =>
        conflict
          .column('id')
          .doUpdateSet(values)
          .where(
            sql<boolean>`(sync.pending_invite.organisation_name, sync.pending_invite.workspace_name, sync.pending_invite.role,
              sync.pending_invite.role_name,
              sync.pending_invite.member_expires_at, sync.pending_invite.expires_at)
              IS DISTINCT FROM (excluded.organisation_name, excluded.workspace_name, excluded.role, excluded.role_name,
              excluded.member_expires_at, excluded.expires_at)`,
          ),
      )
      .execute()
  }
}

export default projectPendingInvites
