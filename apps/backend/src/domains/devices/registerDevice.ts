import type { DevicePlatform } from '@jalwa/shared/devices'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import IdConflictError from '../../errors/IdConflictError.ts'

export type RegisterDevice = {
  deviceId: string
  userId: string
  sessionId: string
  platform: DevicePlatform
  appVersion: string
  timeZone: string
  notificationsAllowed: boolean
  pushToken: string | null
  firstSyncMs?: number | null
  databaseBytes?: number | null
}

/**
 * Records an install of the app, or updates it. The app calls this when it opens, when its push token or permission
 * changes, and every day it is used, so the row is also the heartbeat member health reads. Each account on an install
 * registers its own row with the install's push token. A token that moved between the same person's rows, as after
 * reinstalling, leaves the row it was on. An id another person's device already has is refused.
 */
const registerDevice = async (
  trx: Transaction<Database>,
  {
    deviceId,
    userId,
    sessionId,
    platform,
    appVersion,
    timeZone,
    notificationsAllowed,
    pushToken,
    firstSyncMs,
    databaseBytes,
  }: RegisterDevice,
) => {
  const existing = await trx.selectFrom('app.device').select('user_id').where('id', '=', deviceId).executeTakeFirst()
  if (existing && existing.user_id !== userId) throw new IdConflictError()

  // A session is one install, so a new id for it replaces the old one rather than adding rows
  await trx.deleteFrom('app.device').where('session_id', '=', sessionId).where('id', '!=', deviceId).execute()

  if (pushToken) {
    await trx
      .updateTable('app.device')
      .set({ push_token: null })
      .where('push_token', '=', pushToken)
      .where('user_id', '=', userId)
      .where('id', '!=', deviceId)
      .execute()
  }

  const values = {
    session_id: sessionId,
    platform,
    app_version: appVersion,
    time_zone: timeZone,
    notifications_allowed: notificationsAllowed,
    push_token: pushToken,
    last_seen_at: sql<Date>`now()`,
    // Left as they were when the app does not send them
    ...(firstSyncMs !== undefined ? { first_sync_ms: firstSyncMs } : {}),
    ...(databaseBytes !== undefined ? { database_bytes: databaseBytes } : {}),
  }
  await trx
    .insertInto('app.device')
    .values({ id: deviceId, user_id: userId, ...values })
    .onConflict((conflict) => conflict.column('id').doUpdateSet(values))
    .execute()
}

export default registerDevice
