import {
  DEVICE_PROBLEM_MESSAGE_MAX_LENGTH,
  DEVICE_PROBLEMS_MAX,
  DevicePlatform,
  DeviceProblemKind,
} from '@jalwa/shared/devices'
import { Hono } from 'hono'
import { z } from 'zod'

import { DEVICE_PROBLEM_REPORTS_PER_SESSION } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import recordDeviceProblems from '../../domains/devices/recordDeviceProblems.ts'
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

const ReportProblemsSchema = z.object({
  problems: z
    .array(
      z.object({
        kind: z.enum(DeviceProblemKind),
        // Cut to length rather than refused, as a long error message is still worth seeing
        message: z
          .string()
          .trim()
          .min(1)
          .transform((message) => message.slice(0, DEVICE_PROBLEM_MESSAGE_MAX_LENGTH)),
        // The version it happened in, as a crash is sent on the next launch, which may be after an update
        appVersion: z.string().trim().min(1).max(50),
        occurredAt: z.iso.datetime().transform((occurredAt) => new Date(occurredAt)),
      }),
    )
    .max(DEVICE_PROBLEMS_MAX),
})

const devices = new Hono<SessionEnv>()
  .use(requireSession)
  .put('/:deviceId', async (c) => {
    const deviceId = parseIdParam(c, 'deviceId', 'device')
    const input = await parseJson(c, RegisterDeviceSchema)

    await c.var.db
      .transaction()
      .execute((trx) =>
        registerDevice(trx, { deviceId, userId: c.var.session.userId, sessionId: c.var.session.id, ...input }),
      )

    return c.body(null, 204)
  })
  .post('/:deviceId/problems', async (c) => {
    const deviceId = parseIdParam(c, 'deviceId', 'device')
    const input = await parseJson(c, ReportProblemsSchema)
    await consumeRateLimit(c.var.db, `device_problems:session:${c.var.session.id}`, DEVICE_PROBLEM_REPORTS_PER_SESSION)

    await c.var.db
      .transaction()
      .execute((trx) => recordDeviceProblems(trx, { deviceId, sessionId: c.var.session.id, ...input }))

    return c.body(null, 204)
  })

export default devices
