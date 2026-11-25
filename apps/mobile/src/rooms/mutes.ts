import { NotificationLevel } from '@jalwa/shared/preferences'

// Far enough ahead to mean "until I turn it back on", and still a date every database and phone can hold
export const MUTED_FOREVER = '9999-12-31T00:00:00.000Z'

// Any mute this far ahead is one that lasts until turned back on, however the server writes the date back
const FOREVER_FROM_YEAR = 9000

export const isMutedAt = (room: { muted_until: string | null }, now: Date) =>
  room.muted_until !== null && new Date(room.muted_until) > now

// How the long-press sheet says how long a room stays muted
export const mutedText = (mutedUntil: string, now: Date) => {
  const date = new Date(mutedUntil)
  if (date.getUTCFullYear() >= FOREVER_FROM_YEAR) return 'Muted until you turn it back on'
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  if (date.toDateString() === now.toDateString()) return `Muted until ${time}`
  return `Muted until ${date.toLocaleDateString('en-GB', { weekday: 'short' })} ${time}`
}

const HOUR_MS = 60 * 60 * 1000
// "Until tomorrow" ends at the start of the school day
const TOMORROW_HOUR = 8

const tomorrowMorning = () => {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  date.setHours(TOMORROW_HOUR, 0, 0, 0)
  return date
}

// The lengths a room mutes for, in the long-press sheet and room details
export const MUTE_CHOICES = [
  { key: 'hour', label: 'For 1 hour', until: () => new Date(Date.now() + HOUR_MS).toISOString() },
  { key: 'eight-hours', label: 'For 8 hours', until: () => new Date(Date.now() + 8 * HOUR_MS).toISOString() },
  { key: 'tomorrow', label: 'Until tomorrow morning', until: () => tomorrowMorning().toISOString() },
  { key: 'always', label: 'Until I turn it back on', until: () => MUTED_FOREVER },
]

// What a person can ask to be told about in a room, null following their own default
export const NOTIFY_CHOICES = [
  { level: null, label: 'Your default' },
  { level: NotificationLevel.all, label: 'Every message' },
  { level: NotificationLevel.mentions, label: 'Mentions only' },
  { level: NotificationLevel.none, label: 'Nothing' },
]
