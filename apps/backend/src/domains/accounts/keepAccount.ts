import type { Kysely } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'

// Stops an account someone asked to delete from being deleted, when they sign in again within the 30 days
const keepAccount = (db: Kysely<Database>, userId: string) =>
  db.transaction().execute(async (trx) => {
    const kept = await trx
      .updateTable('app.user')
      .set({ deletion_due_at: null, updated_at: new Date() })
      .where('id', '=', userId)
      .where('deletion_due_at', 'is not', null)
      .where('deleted_at', 'is', null)
      .executeTakeFirst()
    if (kept.numUpdatedRows === 0n) return

    const memberships = await trx
      .selectFrom('sync.organisation_member')
      .select('organisation_id')
      .where('user_id', '=', userId)
      .execute()
    for (const membership of memberships) {
      await recordAuditEvent(trx, {
        organisationId: membership.organisation_id,
        actorUserId: userId,
        action: 'account.deletion_cancelled',
        subjectType: 'user',
        subjectId: userId,
      })
    }
  })

export default keepAccount
