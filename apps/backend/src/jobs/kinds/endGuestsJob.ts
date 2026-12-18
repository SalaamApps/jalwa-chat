import type { Kysely } from 'kysely'
import { z } from 'zod'

import type { Database } from '../../database/types.ts'
import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import deleteAccount from '../../domains/accounts/deleteAccount.ts'
import removeFromWorkspace from '../../domains/members/removeFromWorkspace.ts'
import defineJobKind from '../JobKind.ts'

// One batch a run, so the urgent lane is never held for long. The rest wait the 10 seconds to the next run.
const BATCH_SIZE = 100

/**
 * Every 10 seconds: takes guests whose end date has passed out of their workspace. HTTP permission checks refuse them
 * from that moment, but their devices keep receiving rooms until this removes the projected rows the streams read. A
 * guest left in no organisation had the account only for this, so it is deleted too; one in another organisation
 * keeps theirs. Each guest is their own transaction, and one that fails is logged and left for the next run, so it
 * cannot hold up the others.
 */
const endGuestsJob = defineJobKind({
  name: 'end_guests',
  // Urgent, since it takes away access, and a long import in the bulk lane would hold it back
  lane: 'urgent',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 5 * 60 * 1000, // 5 mins
  backoffMs: () => 60 * 1000, // 1 min
  // Often, since a guest's devices keep syncing until this removes the rows the streams read
  everyMs: 10 * 1000, // 10 secs
  run: async ({ db }) => {
    const ended = await db
      .selectFrom('sync.workspace_member')
      .select(['organisation_id', 'workspace_id', 'user_id'])
      .where('expires_at', '<=', new Date())
      .orderBy('expires_at')
      .limit(BATCH_SIZE)
      .execute()

    for (const guest of ended) {
      try {
        await endGuest(db, guest)
      } catch (error) {
        console.error('[JOBS] Could not end a guest', guest, error)
      }
    }
  },
})

type Guest = { organisation_id: string; workspace_id: string; user_id: string }

const endGuest = async (db: Kysely<Database>, guest: Guest) => {
  const ending = await db.transaction().execute(async (trx) => {
    // Taken again under a lock, since the guest may have been given a new end date since
    const stillEnded = await trx
      .selectFrom('sync.workspace_member')
      .select('id')
      .where('workspace_id', '=', guest.workspace_id)
      .where('user_id', '=', guest.user_id)
      .where('expires_at', '<=', new Date())
      .forUpdate()
      .executeTakeFirst()
    if (!stillEnded) return null

    // Read before the removal, which can take their organisation membership with it
    const membership = await trx
      .selectFrom('sync.organisation_member')
      .select('managed')
      .where('organisation_id', '=', guest.organisation_id)
      .where('user_id', '=', guest.user_id)
      .executeTakeFirst()

    await removeFromWorkspace(trx, {
      organisationId: guest.organisation_id,
      workspaceId: guest.workspace_id,
      userId: guest.user_id,
      removedByUserId: null,
      reason: 'guest_ended',
    })
    return { isManaged: membership?.managed ?? false }
  })
  // A managed account belongs to its organisation, which may want it again, so only email accounts go
  if (!ending || ending.isManaged) return

  // Apart from the removal, so a delete that fails can never leave the guest with their rooms. It is logged and not
  // tried again, as the guest is gone from the list this job reads, so the account stays as it was.
  await deleteIfInNoOrganisation(db, guest)
}

const deleteIfInNoOrganisation = (db: Kysely<Database>, guest: Guest) =>
  db.transaction().execute(async (trx) => {
    const user = await trx
      .selectFrom('app.user')
      .select('id')
      .where('id', '=', guest.user_id)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst()
    if (!user) return

    const elsewhere = await trx
      .selectFrom('sync.organisation_member')
      .select('id')
      .where('user_id', '=', guest.user_id)
      .executeTakeFirst()
    if (elsewhere) return

    await deleteAccount(trx, { userId: guest.user_id })
    await recordAuditEvent(trx, {
      organisationId: guest.organisation_id,
      workspaceId: guest.workspace_id,
      actorUserId: null,
      action: 'account.guest_deleted',
      subjectType: 'user',
      subjectId: guest.user_id,
    })
  })

export default endGuestsJob
