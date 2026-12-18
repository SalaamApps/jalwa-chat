import { withClock, withDay } from './dateTime.ts'

// The quick choices for how long a guest stays, in days
export const GUEST_DAY_CHOICES = [1, 3, 7] as const

// The last minute of the day that many days from now, so a guest has the whole of their last day
export const guestEndOf = (days: number, now: Date) => withClock(withDay(now, days, now), 23, 59)

export const guestDaysWordsOf = (days: number) => (days === 1 ? '1 day' : `${days} days`)
