import type { JobContext } from './JobContext.ts'
import enqueue from './enqueue.ts'
import sendEmailJob from './kinds/sendEmailJob.ts'

/**
 * Tells whoever runs the backend that something needs a look: logged with [ALERT] in front for log-based alerting,
 * and emailed to ALERT_EMAIL when it is set.
 */
const raiseAlert = async (
  { db, alertEmail }: Pick<JobContext, 'db' | 'alertEmail'>,
  subject: string,
  details: Record<string, unknown>,
) => {
  console.error(`[ALERT] ${subject}`, details)
  if (!alertEmail) return

  await db.transaction().execute((trx) =>
    enqueue(trx, sendEmailJob, {
      to: alertEmail,
      subject: `Jalwa alert: ${subject}`,
      text: JSON.stringify(details, null, 2),
    }),
  )
}

export default raiseAlert
