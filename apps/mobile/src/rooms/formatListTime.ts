// Calendar days, not 24-hour steps, as a day around a clock change is 23 or 25 hours long
const daysBetween = (from: Date, to: Date) => {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000))
}

/**
 * When a room's last message came, as the room list shows it: the time today, "Yesterday", the weekday within a week,
 * then the date, with the year once it is another year's.
 */
const formatListTime = (time: Date, now: Date) => {
  const days = daysBetween(time, now)
  if (days <= 0) return time.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return 'Yesterday'
  if (days < 7) return time.toLocaleDateString('en-GB', { weekday: 'short' })
  return time.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(time.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}

export default formatListTime
