import { DEVICE_PROBLEMS_MAX, type DeviceProblemKind } from '@jalwa/shared/devices'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'

export type RecordDeviceProblems = {
  deviceId: string
  sessionId: string
  problems: { kind: DeviceProblemKind; message: string; appVersion: string; occurredAt: Date }[]
}

/**
 * Keeps what went wrong on a phone, as the phone reports it, for the person's page in People. Only the install the
 * device row is for may report, and only the newest few are kept for each device, so a phone that fails over and over
 * can't fill the table.
 */
const recordDeviceProblems = async (
  trx: Transaction<Database>,
  { deviceId, sessionId, problems }: RecordDeviceProblems,
) => {
  // Held, so two reports at once keep the newest few between them
  const device = await trx
    .selectFrom('app.device')
    .select('id')
    .where('id', '=', deviceId)
    .where('session_id', '=', sessionId)
    .forUpdate()
    .executeTakeFirst()
  if (!device) throw new NotFoundError('device')
  if (problems.length === 0) return

  await trx
    .insertInto('app.device_problem')
    .values(
      problems.map((problem) => ({
        device_id: deviceId,
        kind: problem.kind,
        message: problem.message,
        app_version: problem.appVersion,
        // Never ahead of now, as a phone whose clock is would keep its problem at the top for good
        occurred_at: new Date(Math.min(problem.occurredAt.getTime(), Date.now())),
      })),
    )
    .onConflict((conflict) => conflict.columns(['device_id', 'occurred_at', 'kind']).doNothing())
    .execute()

  await trx
    .deleteFrom('app.device_problem')
    .where('device_id', '=', deviceId)
    .where('id', 'not in', (eb) =>
      eb
        .selectFrom('app.device_problem')
        .select('id')
        .where('device_id', '=', deviceId)
        .orderBy('occurred_at', 'desc')
        .limit(DEVICE_PROBLEMS_MAX),
    )
    .execute()
}

export default recordDeviceProblems
