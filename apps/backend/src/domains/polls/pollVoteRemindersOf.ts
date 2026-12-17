const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
// A reminder this late, after a restart or a slow queue, still goes. One later than this is dropped
const REMINDER_LATE_MS = 15 * 60 * 1000 // 15 mins
// A reminder due this soon goes now, rather than waiting for the next run
const REMINDER_EARLY_MS = 60 * 1000 // 1 min

type Reminders = { createdAt: Date; closesAt: Date | null; now: Date }

/**
 * Whether a poll that asks for votes has a reminder due now, and when its next one is, or null when none is left.
 * One closing at a time reminds a day before and 2 hours before, leaving out any that came before it was sent; one
 * with no closing time reminds once, a day after it was sent.
 *
 * @example
 * // Sent at 09:00 on Monday, closing at 17:00 on Wednesday, checked at 17:00 on Tuesday
 * pollVoteRemindersOf({ createdAt, closesAt, now }) // { isDue: true, nextAt: 15:00 on Wednesday }
 */
const pollVoteRemindersOf = ({ createdAt, closesAt, now }: Reminders) => {
  const times = closesAt
    ? [closesAt.getTime() - DAY_MS, closesAt.getTime() - 2 * HOUR_MS].filter((time) => time > createdAt.getTime())
    : [createdAt.getTime() + DAY_MS]
  const isDue = times.some(
    (time) => time > now.getTime() - REMINDER_LATE_MS && time <= now.getTime() + REMINDER_EARLY_MS,
  )
  const later = times.filter((time) => time > now.getTime() + REMINDER_EARLY_MS)
  return { isDue, nextAt: later.length > 0 ? new Date(Math.min(...later)) : null }
}

export default pollVoteRemindersOf
