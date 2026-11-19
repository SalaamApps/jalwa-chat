// A synced timestamp, such as "2026-11-18 10:05:00.000Z", in the person's own time
const formatTime = (value: string | null) => {
  if (!value) return ''
  const date = new Date(value.replace(' ', 'T'))
  const isToday = date.toDateString() === new Date().toDateString()
  return isToday
    ? date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export default formatTime
