import { DigestFrequency } from '@jalwa/shared/preferences'
import { sql } from 'kysely'
import { z } from 'zod'

import findUnreadByRoom from '../../domains/digest/findUnreadByRoom.ts'
import enqueue from '../enqueue.ts'
import defineJobKind from '../JobKind.ts'
import sendEmailJob from './sendEmailJob.ts'

// The local hour from which the digest goes out, in the person's time zone
const DIGEST_HOUR = '08'

/**
 * Every hour: emails a daily digest of unread messages to everyone who asked for one, the first time it runs from
 * 08:00 on each day in their time zone: their most recently used device's, else their first workspace's. Someone with nothing unread gets no
 * email. Each email is its own job, added with the record that it went out, so it goes once.
 */
const sendDigestsJob = defineJobKind({
  name: 'send_digests',
  lane: 'bulk',
  schema: z.object({}),
  maxAttempts: 3,
  leaseMs: 30 * 60 * 1000, // 30 mins
  backoffMs: () => 5 * 60 * 1000, // 5 mins
  everyMs: 60 * 60 * 1000, // 1 hour
  run: async ({ db }) => {
    const people = await db
      .selectFrom('sync.user_preference')
      .innerJoin('app.user', 'app.user.id', 'sync.user_preference.user_id')
      .leftJoin('app.digest_sent', 'app.digest_sent.user_id', 'app.user.id')
      // A managed account has no email of its own, so it gets the digest at the address it added for it
      .select((eb) => [
        'app.user.id',
        eb.fn.coalesce('app.user.email', 'app.user.digest_email').as('email'),
        'app.digest_sent.sent_at',
      ])
      .select((eb) => [
        eb
          .selectFrom('app.device')
          .select('time_zone')
          .whereRef('app.device.user_id', '=', 'app.user.id')
          .orderBy('last_seen_at', 'desc')
          .limit(1)
          .as('device_time_zone'),
        eb
          .selectFrom('sync.workspace_member')
          .innerJoin('app.workspace', 'app.workspace.id', 'sync.workspace_member.workspace_id')
          .select('app.workspace.time_zone')
          .whereRef('sync.workspace_member.user_id', '=', 'app.user.id')
          .orderBy('sync.workspace_member.created_at')
          .limit(1)
          .as('workspace_time_zone'),
      ])
      .where('sync.user_preference.digest', '=', DigestFrequency.daily)
      .where((eb) => eb.or([eb('app.user.email', 'is not', null), eb('app.user.digest_email', 'is not', null)]))
      .where('app.user.deleted_at', 'is', null)
      // Signed out everywhere, waiting to be deleted
      .where('app.user.deletion_due_at', 'is', null)
      .execute()

    const now = new Date()
    for (const person of people) {
      const timeZone = person.device_time_zone ?? person.workspace_time_zone ?? 'UTC'
      // From 08:00 on, once each local day, so a run that starts after 09:00 still sends that day's digest
      const localDate = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(at)
      const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now)
      if (hour < DIGEST_HOUR || !person.email) continue
      if (person.sent_at && localDate(person.sent_at) === localDate(now)) continue

      const rooms = await findUnreadByRoom(db, person.id)
      if (rooms.length === 0) continue
      const total = rooms.reduce((sum, room) => sum + Number(room.unread), 0)
      const lines = rooms.map((room) => `- ${room.name}: ${room.unread} unread`)
      const email = person.email

      await db.transaction().execute(async (trx) => {
        await trx
          .insertInto('app.digest_sent')
          .values({ user_id: person.id })
          .onConflict((conflict) => conflict.column('user_id').doUpdateSet({ sent_at: sql<Date>`now()` }))
          .execute()
        await enqueue(trx, sendEmailJob, {
          to: email,
          subject: `You have ${total} unread ${total === 1 ? 'message' : 'messages'} on Jalwa`,
          text: `Here is what you have not read yet:\n\n${lines.join('\n')}\n\nOpen Jalwa to catch up. You can turn this email off in your settings.`,
        })
      })
    }
  },
})

export default sendDigestsJob
