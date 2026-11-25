import type { SavedMessageRow } from '@jalwa/client/queries/selectSavedMessages'

import { daysFrom } from '../components/dateTime.ts'

export type ReminderItem =
  { type: 'header'; key: string; title: string } | { type: 'reminder'; key: string; saved: SavedMessageRow }

// A day's heading: Overdue for days gone by, Today, Tomorrow, then the date
export const dayTitleOf = (time: Date, now: Date) => {
  const days = daysFrom(now, time)
  if (days < 0) return 'Overdue'
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return time.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(time.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}

/**
 * The Reminders tab, as Apple Reminders lays them out: saved messages with a time, by day, the soonest first, and
 * done ones last, the latest first. The search matches the message's text or its room.
 */
const reminderItemsOf = (
  saved: SavedMessageRow[],
  { now, search, textOf }: { now: Date; search: string; textOf: (saved: SavedMessageRow) => string },
): ReminderItem[] => {
  const query = search.trim().toLowerCase()
  const reminders = saved.filter(
    (row) =>
      row.remind_at &&
      (!query || textOf(row).toLowerCase().includes(query) || (row.room_name ?? '').toLowerCase().includes(query)),
  )
  const byTime = (a: SavedMessageRow, b: SavedMessageRow) => (a.remind_at ?? '').localeCompare(b.remind_at ?? '')
  const waiting = reminders.filter((row) => !row.completed_at).sort(byTime)
  const done = reminders.filter((row) => row.completed_at).sort((a, b) => byTime(b, a))

  const items: ReminderItem[] = []
  let title: string | null = null
  for (const row of waiting) {
    const dayTitle = dayTitleOf(new Date(row.remind_at ?? ''), now)
    if (dayTitle !== title) items.push({ type: 'header', key: `header:${dayTitle}`, title: dayTitle })
    title = dayTitle
    items.push({ type: 'reminder', key: row.id, saved: row })
  }
  if (done.length > 0) items.push({ type: 'header', key: 'header:done', title: 'Done' })
  for (const row of done) items.push({ type: 'reminder', key: row.id, saved: row })
  return items
}

export default reminderItemsOf
