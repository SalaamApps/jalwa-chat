import type { DevicePlatform } from '@jalwa/shared/devices'
import { sql, type Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import IdConflictError from '../../errors/IdConflictError.ts'

export type RegisterDevice = {
  deviceId: string
  userId: string
  sessionId: string
  installId: string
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
 * registers its own row with the install's push token. A token another install had, as after reinstalling without
 * signing out, leaves the rows it was on, so the last person's pushes never reach the next. So does one on another
 * row of the same person. An id another person's device already has is refused.
 */
const registerDevice = async (
  trx: Transaction<Database>,
  {
    deviceId,
    userId,
    sessionId,
    installId,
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
      .where('id', '!=', deviceId)
      .where((eb) => eb.or([eb('install_id', '!=', installId), eb('user_id', '=', userId)]))
      .execute()
  }

  const values = {
    session_id: sessionId,
    install_id: installId,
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
