import { DevicePlatform } from '@jalwa/shared/devices'
import type { Kysely } from 'kysely'

import type { Database } from '../../../src/database/types.ts'
import registerDevice from '../../../src/domains/devices/registerDevice.ts'

/**
 * Signs a person in on a new install of the app with a push token, as the app does when it opens.
 */
const addTestDevice = async (
  db: Kysely<Database>,
  userId: string,
  { platform = DevicePlatform.ios, timeZone = 'Europe/London' }: { platform?: DevicePlatform; timeZone?: string } = {},
) => {
  const session = await db
    .insertInto('app.session')
    .values({ user_id: userId, token_hash: crypto.randomUUID() })
    .returning('id')
    .executeTakeFirstOrThrow()
  const installId = crypto.randomUUID()
  const token = `token-${crypto.randomUUID()}`
  await db.transaction().execute((trx) =>
    registerDevice(trx, {
      deviceId: crypto.randomUUID(),
      userId,
      sessionId: session.id,
      installId,
      platform,
      appVersion: '1.0.0',
      timeZone,
      notificationsAllowed: true,
      pushToken: token,
    }),
  )
  return { token, installId, sessionId: session.id }
}

export default addTestDevice
