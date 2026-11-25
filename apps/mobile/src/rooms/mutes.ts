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
