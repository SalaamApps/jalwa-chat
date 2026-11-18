/**
 * Whether a moment falls in quiet hours given as HH:MM local times in a time zone. Hours that cross midnight, such as
 * 22:00 to 07:00, wrap. The same start and end mean no quiet hours.
 */
const isInQuietHours = ({ start, end, timeZone }: { start: string; end: string; timeZone: string }, at: Date) => {
  if (start === end) return false
  const local = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at)

  return start < end ? local >= start && local < end : local >= start || local < end
}

export default isInQuietHours
