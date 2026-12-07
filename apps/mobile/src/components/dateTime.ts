const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

export type SuggestedTime = { label: string; time: Date }

// Calendar days from now's day to time's, not 24-hour steps, as a day around a clock change is 23 or 25 hours long
export const daysFrom = (now: Date, time: Date) =>
  Math.round(
    (new Date(time.getFullYear(), time.getMonth(), time.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      (24 * HOUR_MS),
  )

export const formatClock = (time: Date) => time.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

// The hour after this one, on the hour: where the wheels start
export const nextHour = (now: Date) => new Date(new Date(now.getTime() + HOUR_MS).setMinutes(0, 0, 0))

// The time on another day, counted in calendar days from now's
export const withDay = (time: Date, dayIndex: number, now: Date) => {
  const day = new Date(now)
  day.setDate(now.getDate() + dayIndex)
  const moved = new Date(time)
  moved.setFullYear(day.getFullYear(), day.getMonth(), day.getDate())
  return moved
}

export const withClock = (time: Date, hour: number, minute: number) =>
  new Date(new Date(time).setHours(hour, minute, 0, 0))

export const inAnHour = (now: Date) => new Date(now.getTime() + HOUR_MS)

export const tomorrowMorning = (now: Date) => withClock(withDay(now, 1, now), 9, 0)

// Sunday is 0, so this is 1 to 7 days ahead, never today
export const nextMondayMorning = (now: Date) => withClock(withDay(now, (8 - now.getDay()) % 7 || 7, now), 9, 0)

/** The chips above the wheels: in an hour, this evening while it is still to come, tomorrow and next Monday morning. */
export const suggestedTimes = (now: Date): SuggestedTime[] => {
  const evening = withClock(now, 18, 0)
  return [
    { label: 'In an hour', time: inAnHour(now) },
    ...(evening > now ? [{ label: 'This evening, 18:00', time: evening }] : []),
    { label: 'Tomorrow, 09:00', time: tomorrowMorning(now) },
    { label: 'Next Monday, 09:00', time: nextMondayMorning(now) },
  ]
}

type QuietHours = { start: string | null; end: string | null }

// When quiet hours end, as HH:MM, or 09:00 for someone without them. Their hours are in the person's time zone, which
// is taken to be the phone's
const morningOf = ({ start, end }: QuietHours) => {
  const match = start !== end && end ? /^(\d{2}):(\d{2})$/.exec(end) : null
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : { hour: 9, minute: 0 }
}

/** The chips for a reminder: in 5 minutes, 30 minutes or an hour, or tomorrow as the person's quiet hours end. */
export const reminderTimes = (now: Date, quietHours: QuietHours): SuggestedTime[] => {
  const { hour, minute } = morningOf(quietHours)
  const tomorrow = withClock(withDay(now, 1, now), hour, minute)
  return [
    { label: 'In 5 minutes', time: new Date(now.getTime() + 5 * MINUTE_MS) },
    { label: 'In 30 minutes', time: new Date(now.getTime() + 30 * MINUTE_MS) },
    { label: 'In an hour', time: inAnHour(now) },
    { label: `Tomorrow, ${formatClock(tomorrow)}`, time: tomorrow },
  ]
}

/** For a list row's corner: "17:00" today, "Tomorrow 09:00", "Fri 09:00" within a week either way, else "27 Nov 09:00". */
export const formatShortWhen = (time: Date, now: Date) => {
  const days = daysFrom(now, time)
  if (days === 0) return formatClock(time)
  if (days === 1) return `Tomorrow ${formatClock(time)}`
  if (days === -1) return `Yesterday ${formatClock(time)}`
  const day =
    Math.abs(days) < 7
      ? time.toLocaleDateString('en-GB', { weekday: 'short' })
      : time.toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          ...(time.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
        })
  return `${day} ${formatClock(time)}`
}

/** "today at 17:00", "tomorrow at 09:00", or "on Friday 27 November at 09:00" for a later day. */
export const formatWhen = (time: Date, now: Date) => {
  const days = daysFrom(now, time)
  let day = `on ${time.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`
  if (days === 0) day = 'today'
  if (days === 1) day = 'tomorrow'
  return `${day} at ${formatClock(time)}`
}
