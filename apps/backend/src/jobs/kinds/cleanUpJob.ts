import { sql } from 'kysely'
import { z } from 'zod'

import getStorageKey from '../../domains/files/getStorageKey.ts'
import { WRITE_REJECTION_LIFETIME_MS } from '../../limits.ts'
import defineJobKind from '../JobKind.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const UNATTACHED_UPLOAD_LIFETIME_MS = DAY_MS
const SIGN_IN_CODE_KEEP_MS = DAY_MS
const FINISHED_INVITE_KEEP_MS = 90 * DAY_MS
const DEVICE_UNSEEN_LIFETIME_MS = 90 * DAY_MS
const SLIP_KEEP_MS = 7 * DAY_MS
const ENDED_SESSION_KEEP_MS = 30 * DAY_MS
const BATCH_SIZE = 500

/**
 * Removes what has outlived its use: rate-limit windows that ended, old sign-in codes, rejected writes nobody
 * dismissed within 30 days, devices signed out or unseen for 90 days, sessions ended a month ago, and uploads that were never attached, with their bytes in storage. Each step is its own statement, so one failing does not undo the others.
 */
const cleanUpJob = defineJobKind({
  name: 'clean_up',
  lane: 'bulk',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 10 * 60 * 1000, // 10 mins
  backoffMs: () => 5 * 60 * 1000, // 5 mins
  everyMs: 60 * 60 * 1000, // 1 hour
  run: async ({ db, storage }) => {
    const now = Date.now()

    // A window started more than a day ago has ended for every limit
    await db
      .deleteFrom('app.rate_limit')
      .where('window_started_at', '<', new Date(now - DAY_MS))
      .execute()
    await db
      .deleteFrom('app.sign_in_code')
      .where('created_at', '<', new Date(now - SIGN_IN_CODE_KEEP_MS))
      .execute()
    await db
      .deleteFrom('sync.write_rejection')
      .where('created_at', '<', new Date(now - WRITE_REJECTION_LIFETIME_MS))
      .execute()
    // An invite the app can no longer accept leaves the person's device
    await db.deleteFrom('sync.pending_invite').where('expires_at', '<', new Date()).execute()
    // A finished invite goes with the rooms and labels it named
    await db.transaction().execute(async (trx) => {
      const finished = trx
        .selectFrom('app.invite')
        .select('id')
        .where((eb) =>
          eb.or([
            eb('accepted_at', 'is not', null),
            eb('revoked_at', 'is not', null),
            eb('expires_at', '<', new Date()),
          ]),
        )
        .where('created_at', '<', new Date(now - FINISHED_INVITE_KEEP_MS))
      await trx.deleteFrom('app.invite_room').where('invite_id', 'in', finished).execute()
      await trx.deleteFrom('app.invite_label').where('invite_id', 'in', finished).execute()
      await trx.deleteFrom('app.invite').where('id', 'in', finished).execute()
    })

    // A device of a session that ended, or that has not been seen in 90 days, gets no more pushes
    await db
      .deleteFrom('app.device')
      .where((eb) =>
        eb.or([
          eb('last_seen_at', '<', new Date(now - DEVICE_UNSEEN_LIFETIME_MS)),
          eb.exists(
            eb
              .selectFrom('app.session')
              .select('app.session.id')
              .whereRef('app.session.id', '=', 'app.device.session_id')
              .where('app.session.revoked_at', 'is not', null),
          ),
        ]),
      )
      .execute()

    // Ended sessions go after a month, once their devices above are gone
    await db
      .deleteFrom('app.session')
      .where('revoked_at', '<', new Date(now - ENDED_SESSION_KEEP_MS))
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('app.device')
              .select('app.device.id')
              .whereRef('app.device.session_id', '=', 'app.session.id'),
          ),
        ),
      )
      .execute()

    // Sign-in slips nobody read within a week of an import are wiped, so no password stays stored
    await db
      .updateTable('app.member_import')
      .set({
        slips_read_at: new Date(),
        results: sql<string>`(
          SELECT coalesce(jsonb_agg(CASE WHEN result ? 'slip' THEN result || '{"slip": null}' ELSE result END), '[]'::jsonb)
          FROM jsonb_array_elements(results) AS result
        )`,
      })
      .where('finished_at', '<', new Date(now - SLIP_KEEP_MS))
      .where('slips_read_at', 'is', null)
      .execute()

    const unattached = await db
      .selectFrom('app.file_upload')
      .leftJoin('app.stored_file', 'app.stored_file.id', 'app.file_upload.id')
      .select(['app.file_upload.id', 'app.file_upload.organisation_id'])
      .where('app.stored_file.id', 'is', null)
      .where('app.file_upload.created_at', '<', new Date(now - UNATTACHED_UPLOAD_LIFETIME_MS))
      .limit(BATCH_SIZE)
      .execute()

    for (const upload of unattached) {
      await storage.deleteObject(getStorageKey(upload.organisation_id, upload.id))
      await db.deleteFrom('app.file_upload').where('id', '=', upload.id).execute()
    }
  },
})

export default cleanUpJob
