import { DevicePlatform } from '@jalwa/shared/devices'
import { Hono } from 'hono'
import { z } from 'zod'

import registerDevice from '../../domains/devices/registerDevice.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireSession, { type SessionEnv } from '../requireSession.ts'
import { TimeZoneSchema } from '../validators.ts'

const RegisterDeviceSchema = z.object({
  installId: z.uuid(),
  platform: z.enum(DevicePlatform),
  appVersion: z.string().trim().min(1).max(50),
  timeZone: TimeZoneSchema,
  notificationsAllowed: z.boolean(),
  // APNs tokens are 64 hex characters and FCM tokens a few hundred
  pushToken: z.string().trim().min(1).max(4096).nullable(),
  // How long the first sync took, and the database's size, for deciding when admins' devices hold too much
  firstSyncMs: z.int().min(0).nullable().optional(),
  databaseBytes: z.int().min(0).nullable().optional(),
})

const devices = new Hono<SessionEnv>().use(requireSession).put('/:deviceId', async (c) => {
  const deviceId = parseIdParam(c, 'deviceId', 'device')
  const input = await parseJson(c, RegisterDeviceSchema)

  await c.var.db
    .transaction()
    .execute((trx) =>
      registerDevice(trx, { deviceId, userId: c.var.session.userId, sessionId: c.var.session.id, ...input }),
    )

  return c.body(null, 204)
})

export default devices
