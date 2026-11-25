import { daysFrom } from '../components/dateTime.ts'

/**
 * When a room's last message came, as the room list shows it: the time today, "Yesterday", the weekday within a week,
 * then the date, with the year once it is another year's.
 */
const formatListTime = (time: Date, now: Date) => {
  const days = daysFrom(time, now)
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
